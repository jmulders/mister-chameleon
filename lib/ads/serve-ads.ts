/**
 * Ad-serving orchestrator for the decide endpoints.
 *
 * When an *advertiser* tenant is resolved, this replaces the normal CMS-variant
 * pipeline: for each requested block it picks an eligible ad (targeting + budget
 * + flight), records an impression (deduped), and renders the creative as a
 * self-contained block whose CTA points at the /api/ad/click redirect.
 *
 * Gates, in order: publisher approved → wallet has balance → per-slot ad exists.
 * Any miss yields no slot for that block (the publisher's own default shows).
 * Never throws: ad-serving must never break a page.
 */

import { impressionKey, viewBeaconUrl } from "./viewability";
import { renderBlockHtml }        from "@/lib/snippet/render-block-html";
import { cssVarsFromTokenRef }    from "@/lib/snippet/block-slot";
import type { CuratedBlockTokens } from "@/design-system/theme/block-token-set";
import { matchesTargeting, parseAdTargeting, usesBehaviouralTargeting, usesGeoTargeting, underFrequencyCap } from "./targeting";
import type { AdAudience }        from "./targeting";
import { evaluateCondition }      from "@/decision/rules/stored-rule";
import type { RuleEvaluationContext } from "@/decision/rules/field-registry";
import { PROFILING_FEE_CENTS, GEO_FEE_CENTS } from "./pricing";
import type { SlotMap, BlockSlot } from "@/lib/snippet/decide-response";
import { logger }                 from "@/lib/logger";
import { selectAd }               from "./select-ad";
import {
  fetchAdsForSlot,
  fetchRecentImpressions,
  isPublisherApproved,
  isWalletServable,
  recordAdEvent,
  recordAdCharge,
  hostFromOrigin,
}                                 from "./serve";
import type { Ad } from "./types";

/** Point an ad creative's primary CTA at the click-tracking redirect. */
function injectClickTracking(slotType: string, creative: Record<string, unknown>, trackUrl: string): Record<string, unknown> {
  const c = { ...creative };
  const setCtaArray = () => {
    const arr = Array.isArray(c.ctas) ? [...(c.ctas as Record<string, unknown>[])] : [];
    if (arr[0]) arr[0] = { ...arr[0], href: trackUrl };
    else arr[0] = { label: "Learn more", href: trackUrl };
    c.ctas = arr;
  };
  switch (slotType) {
    case "hero":
    case "conversion":
      setCtaArray();
      break;
    case "cta": {
      const cta = (c.cta as Record<string, unknown>) ?? {};
      c.cta = { ...cta, href: trackUrl };
      break;
    }
    case "notification":
      c.ctaHref = trackUrl;
      break;
    default:
      break; // proof / feature: no CTA to rewrite
  }
  return c;
}

/** Build the deterministic dedup key for one impression (per visitor+ad+minute). */

/**
 * Resolve the effective "inherit host style" flag for one creative: the
 * per-creative `inheritHost` boolean when present, otherwise the advertiser-level
 * default. Kept pure/exported so the inherit-vs-brand decision is unit-testable.
 */
export function resolveAdInherit(
  creative: Record<string, unknown> | null | undefined,
  defaultInherit: boolean,
): boolean {
  const flag = (creative as { inheritHost?: unknown } | null | undefined)?.inheritHost;
  return typeof flag === "boolean" ? flag : defaultInherit;
}

/**
 * Render a creative to a block slot with the advertiser-brand token layer.
 *
 * `inherit=false` (brand mode, default): the advertiser's site-wide tokens
 * (`siteTokens`) plus any per-creative token overrides govern the block — the
 * existing advertiser-brand styling, unchanged.
 *
 * `inherit=true` (host mode): renderBlockHtml wraps the creative in
 * INHERIT_HOST_STYLE_VARS so the host page's own colours win. The advertiser
 * tokens are still emitted on the container (as in the snippet path) but the
 * inherit wrapper shadows them for the block content — so this is an addition to,
 * not a replacement of, the brand model.
 *
 * Pure (no DB / no side effects) so the inherit-vs-brand output is testable.
 */
export function buildAdSlot(
  slotType: string,
  creative: Record<string, unknown>,
  siteTokens: Record<string, string> | undefined,
  inherit: boolean,
): BlockSlot | null {
  const html = renderBlockHtml(slotType, creative, { inherit });
  if (!html) return null;
  // Per-creative design tokens (creative.tokens) override the advertiser's
  // site-wide theme tokens on this block's container — the same mechanism CMS
  // variant blocks use.
  const creativeTokens = (creative as { tokens?: CuratedBlockTokens } | null)?.tokens;
  const perCreative = cssVarsFromTokenRef({ tokens: creativeTokens }) ?? {};
  const merged = { ...(siteTokens ?? {}), ...perCreative };
  return Object.keys(merged).length > 0
    ? { mode: "block", html, tokens: merged }
    : { mode: "block", html };
}

export interface ServeAdsArgs {
  tenantId:     string;
  blockKeys:    string[];       // requested data-mc-block keys (= slot types)
  originHost:   string | null;  // publisher host (from Origin/Referer)
  platformBase: string;         // absolute base for the click redirect
  sessionId:    string | null;  // visitor mc_vid
  /**
   * True when sessionId is a stored visitor id (personalisation consent).
   * Without it the id is new on every page view, so a frequency cap cannot count.
   */
  visitorKnown?: boolean;
  /** Behavioural profile for targeting (null = no profile → targeted ads skip). */
  audience?:    AdAudience | null;
  /** Cost-safe rule-evaluation context (built only when a rule-targeted ad exists). */
  ruleCtx?:     RuleEvaluationContext | null;
  tokens?:      Record<string, string>;
  /**
   * Advertiser-level default for "inherit host style" (from the advertiser
   * tenant's design.inheritHostStyle). When true, creatives adopt the publisher
   * page's own colours instead of the advertiser palette — the same mechanism the
   * snippet uses (RenderOptions.inherit → INHERIT_HOST_STYLE_VARS). This is an
   * ADDITION to the advertiser-brand model: when false (default), the advertiser's
   * brand tokens govern as before. A per-creative `inheritHost` flag overrides it.
   */
  inherit?:     boolean;
}

/**
 * Returns a SlotMap of ad block slots for the requested blocks, or an empty map
 * when nothing can be served (not approved / no balance / no ads / no match).
 */
export async function serveAds(args: ServeAdsArgs): Promise<SlotMap> {
  const slots: SlotMap = {};
  try {
    const host = args.originHost;
    // Gate 1: the request must come from an approved publisher domain.
    if (!(await isPublisherApproved(args.tenantId, host))) return slots;
    // Gate 2: the advertiser must have wallet balance (billing lags; this stops
    // serving once the money runs out).
    if (!(await isWalletServable(args.tenantId))) return slots;

    const minuteBucket = Math.floor(Date.now() / 60_000);
    const now = new Date();

    // Targeting is matched against the visitor's profile. Untargeted ads serve
    // to everyone. Evaluating a BEHAVIOURAL-targeted ad against a real profile
    // "profiles" the visitor; evaluating a GEO-targeted ad against a resolved
    // country uses geo. Each is billed once per visitor/day (recorded below).
    let profiledVisitor = false, geoUsed = false;
    const matchTargeting = (ad: Ad): boolean => {
      const targeting = parseAdTargeting(ad.targeting);
      if (usesBehaviouralTargeting(targeting) && args.audience?.hasProfile) profiledVisitor = true;
      if (usesGeoTargeting(targeting) && args.audience?.country) geoUsed = true;
      if (!matchesTargeting(targeting, args.audience ?? null)) return false;
      // Advanced rule: AND-combined. Fail closed if we couldn't build a context.
      if (targeting.rule) {
        if (!args.ruleCtx) return false;
        try { if (!evaluateCondition(targeting.rule, args.ruleCtx)) return false; }
        catch { return false; }
      }
      return true;
    };

    for (const slotType of args.blockKeys) {
      const ads = await fetchAdsForSlot(args.tenantId, slotType);
      if (ads.length === 0) continue;

      // Frequency cap: how often this visitor saw each capped ad within its
      // window. One read per slot, only when an ad here has a cap and the
      // visitor is recognisable (an anonymous id is new on every page view).
      const caps = new Map(ads.map((a) => [a.id, parseAdTargeting(a.targeting).frequencyCap] as const));
      const capped = ads.filter((a) => caps.get(a.id));
      const seen = args.visitorKnown && args.sessionId && capped.length > 0
        ? await fetchRecentImpressions(args.sessionId, capped.map((a) => a.id), Math.max(...capped.map((a) => caps.get(a.id)!.hours)))
        : new Map<string, string[]>();
      const isFrequencyOk = (a: Ad) => underFrequencyCap(caps.get(a.id), seen.get(a.id) ?? [], now);

      const ad = selectAd(ads, { now, matchTargeting, isFrequencyOk });
      if (!ad) continue;

      // Impression (deduped across the per-page slot burst).
      void recordAdEvent({
        tenantId:        args.tenantId,
        adId:            ad.id,
        publisherDomain: host,
        eventType:       "impression",
        sessionId:       args.sessionId,
        eventKey:        impressionKey(ad.id, args.sessionId, minuteBucket),
        metadata:        { slot: slotType },
      });

      // Render the creative with a click-tracking CTA.
      const trackUrl = `${args.platformBase}/api/ad/click?ad=${encodeURIComponent(ad.id)}` +
        (host ? `&pub=${encodeURIComponent(host)}` : "") +
        (args.sessionId ? `&sid=${encodeURIComponent(args.sessionId)}` : "");
      const creative = injectClickTracking(slotType, ad.creative ?? {}, trackUrl);

      // Inherit-host mode (parallel to the snippet's inherit mode): the effective
      // flag is the per-creative override when set, otherwise the advertiser-level
      // default. In inherit mode the host page's style wins; in brand mode
      // (default) the advertiser's tokens govern — the existing behaviour.
      const inherit = resolveAdInherit(ad.creative, args.inherit ?? false);
      const slot = buildAdSlot(slotType, creative, args.tokens, inherit);
      if (!slot) continue;
      // Viewability: the snippet calls this once when half the ad has been in
      // view for a second. Tied to this impression by the minute bucket.
      slot.viewUrl = viewBeaconUrl(args.platformBase, ad.id, host, args.sessionId, minuteBucket);
      slots[slotType] = slot;
    }

    // Targeting fees: record once per visitor/day per kind (idempotent). The
    // billing rollup debits the advertiser wallet for new charges.
    if (args.sessionId) {
      if (profiledVisitor) void recordAdCharge(args.tenantId, args.sessionId, host, "profiling", PROFILING_FEE_CENTS);
      if (geoUsed)         void recordAdCharge(args.tenantId, args.sessionId, host, "geo", GEO_FEE_CENTS);
    }
  } catch (err) {
    logger.warn("[ads] serveAds failed", { tenantId: args.tenantId, error: String(err) });
  }
  return slots;
}

export { hostFromOrigin };
