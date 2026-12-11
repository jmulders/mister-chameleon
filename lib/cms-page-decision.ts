/**
 * CMS Page Decision Helper
 *
 * Runs a lightweight personalisation pipeline for CMS slug pages.
 *
 * ─── What this does ───────────────────────────────────────────────────────────
 *
 *   Resolves the active visitor's experience plan by running the rule engine,
 *   experiment assignments, and (optionally) AI — then applies the resulting
 *   variant keys to the page's context slots so TemplateRenderer uses
 *   engine-resolved keys instead of CMS fallback keys.
 *
 *   Scenario overrides (from the ScenarioControlPanel dev tool) are applied
 *   via the same two-pass pattern used by the homepage:
 *     Pass 1 — patches VisitorHistory BEFORE buildDecisionContext
 *     Pass 2 — patches RuleEvaluationContext AFTER buildDecisionContext
 *   When no scenario cookie is present both passes are no-ops (zero overhead).
 *
 * ─── What this intentionally SKIPS ───────────────────────────────────────────
 *
 *   The expensive enrichment pipeline from the homepage is NOT run here:
 *     • MaxMind GeoIP        — DB lookup (~5 ms, cold)
 *     • IPinfo Lite          — external API
 *     • Reverse Geocode      — external API
 *     • Weather              — external API
 *     • OpenKvK              — external API
 *     • Leadinfo             — client-side, runs in-browser
 *     • HubSpot CRM          — external API
 *     • GA4 Analytics Hist.  — external API
 *
 *   Why: CMS pages are rendered for every slug, including pages with no or
 *   minimal adaptive slots (blog posts, docs, legal pages).  Running the full
 *   enrichment pipeline on every such page would waste budget and latency.
 *
 *   What IS available without enrichment:
 *     • First-party behavioural history (page views, events, scores)
 *     • Session signals (UTM, referrer, device type, path)
 *     • The enrichment the homepage's pipeline cached for this session (geo,
 *       company, CRM), read-only and under the same consent. A visitor who has
 *       not been on a page that runs the pipeline has CDN header geo only.
 *     • Audience segment membership derived from stored history
 *     • Scenario overrides (dev tool)
 *
 *   This is sufficient for rule-based personalisation (e.g. "returning visitor
 *   with high engagement → proof variant focused on social trust").
 *
 * ─── Usage ───────────────────────────────────────────────────────────────────
 *
 *   ```ts
 *   // In app/(site)/[slug]/page.tsx:
 *   const pageConfig  = mapPageDataToPageConfig(page);
 *   const resolved    = await resolveSlugPageConfig(
 *     request, cookieHeader, slug, pageConfig, tenant, tenantId
 *   );
 *   return <TemplateRenderer pageConfig={resolved} />;
 *   ```
 *
 * ─── Graceful degradation ─────────────────────────────────────────────────────
 *
 *   Every failure path returns the original `pageConfig` unchanged so the page
 *   renders with CMS fallback keys rather than erroring.
 */

import fs   from "fs";
import path from "path";

import { resolveSession }          from "@/data/session";
import { fetchVisitorHistory }     from "@/context/fetch-visitor-history";
import { startVisitorStoredContext } from "@/context/visitor-stored-context";
import { emptyHistory }            from "@/context/visitor-history";
import { resolveConsent }          from "@/lib/consent/server-consent";
import {
  RulesDecisionProvider,
  ExperimentDecisionProvider,
  DEFAULT_CONFIDENCE_POLICY,
}                                  from "@/decision";
import { loadTenantRulesConfig }   from "@/decision/rules/load-tenant-rules";
import type { StoredRulesConfig }  from "@/decision/rules/stored-rule"; // used by _fileRulesConfig
import { buildDecisionContext }    from "@/decision/context/build-decision-context";
import { isBotUserAgent }          from "@/decision/context/detect-bot";
import {
  resolveActiveKnownLead,
  injectKnownLeadContext,
  letterContextForLead,
  forceKnownLeadSegment,
} from "@/lib/abm/apply-known-lead";
import { LEAD_COOKIE, readLeadCookie } from "@/lib/abm/lead-cookie";
import { recordVisitorProfile, abmLeadToPerson } from "@/lib/lead-base/record-visitor-profile";
import { recordVisitorEvent }      from "@/lib/lead-base/visitor-events-store";
import { getReturningProfileSignals } from "@/lib/lead-base/visitor-profiles-store";
import { injectReturningVisitorContext } from "@/lib/lead-base/returning-visitor-context";
import {
  assignPersonalizationGroup,
  applySessionCap,
  servesDefaultExperience,
}                                        from "@/lib/lead-base/holdout";
import { checkSessionSoftCapRemembered, countsAsPersonalizedSession, recordPersonalizedSession } from "@/billing/plan-enforcement";
import { after }                     from "next/server";
import { getTenantAiRuntimeConfig } from "@/ai/config";
import { createAiProvider }        from "@/ai/providers/create-ai-provider";
import { AiDecisionProvider }      from "@/decision/providers/ai-decision-provider";
import { ShadowAiDecisionProvider } from "@/decision/providers/shadow-ai-decision-provider";
import {
  parseScenarioCookie,
  applyScenarioToHistory,
  applyScenarioToDecisionContext,
}                                  from "@/lib/scenario/server-scenario";
import { evaluateAudienceSegments, startActiveAudienceSegments } from "@/audience-segments/evaluate";
import { applyAudienceSegments }    from "@/decision/decision-context";
import type { DecisionProvider }   from "@/decision/providers/decision-provider";
import type { ExperiencePlan }     from "@/decision/types";
import type { PageConfig, ResolvedContextSlot } from "@/page-config";
import type { TenantSettings }     from "@/tenant/types";
import { logger }                  from "@/lib/logger";
import { resolveHeroSlotKeys, isPageOwnedSlotKey, resolvePageOwnedSlotKeys } from "@/lib/page-hero-key";
import { buildTokenContextFromInput, type TokenContext } from "@/lib/tokens/parse-tokens";
import { getDemoScenarioPlan, getSegmentDemoPlan } from "@/lib/demo/demo-scenario-plans";

// ── File-based pageBannerKey resolver ─────────────────────────────────────────
//
// Resolves `pageBannerKey` by evaluating the conditions in runtime-rules.json
// against the current decision input.
//
// This is intentionally independent of the DB rule IDs.  DB rules are seeded
// from `generatePresetRulesConfig` which gives them IDs like `preset.google_campaign`.
// The runtime-rules.json file uses different IDs (`homepage.google`, etc.).
// Matching by rule ID therefore never works for preset-based tenants.
//
// Instead we instantiate a fresh RulesDecisionProvider from the file config and
// run getHomepagePlan() against the same input.  Because the file-based provider
// has been built specifically with pageBannerKey values on every rule and on the
// defaultPlan, the returned plan is guaranteed to carry a pageBannerKey.
//
// The file is read once per server process and memoized in `_fileRulesConfig`.

const RUNTIME_RULES_PATH = path.join(
  process.cwd(),
  "decision",
  "rules",
  "runtime-rules.json",
);

let _fileRulesConfig: StoredRulesConfig | null | undefined; // undefined = not yet loaded

function loadFileRulesConfig(): StoredRulesConfig | null {
  if (_fileRulesConfig !== undefined) return _fileRulesConfig;
  try {
    const raw = fs.readFileSync(RUNTIME_RULES_PATH, "utf8");
    _fileRulesConfig = JSON.parse(raw) as StoredRulesConfig;
  } catch {
    _fileRulesConfig = null;
  }
  return _fileRulesConfig;
}

/**
 * Derives the appropriate `pageBannerKey` for the current visitor by evaluating
 * runtime-rules.json conditions against the decision input.
 *
 * Returns undefined only when the file cannot be read or the provider throws —
 * both are silent failures; the hero slot keeps the CMS page-specific fallback.
 */
async function resolvePageBannerKey(
  input: Parameters<RulesDecisionProvider["getHomepagePlan"]>[0],
): Promise<string | undefined> {
  const config = loadFileRulesConfig();
  if (!config) return undefined;
  try {
    const provider = new RulesDecisionProvider(config);
    const plan = await provider.getHomepagePlan(input);
    return plan.pageBannerKey;
  } catch {
    return undefined;
  }
}

// ── Slot → plan key mapping ────────────────────────────────────────────────────

/**
 * Maps an ExperiencePlan to the variant key for a given slot ID.
 * Returns undefined when the plan has no key for that slot
 * (e.g. plan has no featureKey / conversionKey defined).
 */
function planKeyForSlot(plan: ExperiencePlan, slotId: string): string | undefined {
  switch (slotId) {
    case "hero":         return plan.heroKey         ?? undefined;
    case "proof":        return plan.proofKey        ?? undefined;
    case "cta":          return plan.ctaKey          ?? undefined;
    case "notification": return plan.notificationKey ?? undefined;
    case "feature":      return ((plan as unknown) as Record<string, unknown>).featureKey    as string | undefined;
    case "conversion":   return ((plan as unknown) as Record<string, unknown>).conversionKey as string | undefined;
    default:             return undefined;
  }
}

// ── Main export ────────────────────────────────────────────────────────────────

/**
 * Result returned by `resolveSlugPageConfig`.
 *
 * `pageConfig`   — PageConfig with engine-resolved variantKeys on each active
 *                  context slot (or the original CMS fallback config on error).
 * `tokenContext` — Token substitution context built from the request-level signals
 *                  (device, source, UTMs, enrichment).  Null when the fast path is
 *                  taken (no context slots) or when the pipeline errors out.
 *                  Pass to `<TemplateRenderer tokenContext={…} />` so merge tags
 *                  like `{{device}}`, `{{company_short}}`, `{{source}}` resolve
 *                  correctly in variant copy on inner CMS pages.
 */
export interface SlugPageConfigResult {
  pageConfig:   PageConfig;
  tokenContext: TokenContext | null;
  /**
   * What the engine decided on this page, for the tenant's debug overlay
   * (cms-page.tsx renders it only when that is on). Absent on the fast path
   * and on a failure.
   */
  debug?: SlugPageDebug;
}

/** The decision on a CMS page, small enough to show in the page. */
export interface SlugPageDebug {
  pathname:   string | null;
  heroKey:    string | null;
  reason:     string | null;
  motivation: string | null;
  share:      number | null;
  isControl:  boolean;
}

/**
 * Run the lightweight decision pipeline for a CMS slug page and return a
 * PageConfig with engine-resolved variantKeys on each active context slot,
 * plus a TokenContext for merge-tag substitution in variant copy.
 *
 * When the page has no context slots, or when the pipeline fails, the original
 * `pageConfig` is returned unchanged — the page will render with CMS fallback
 * keys as before, with zero performance impact.
 *
 * @param request       The incoming Next.js Request object (for IP / UA detection)
 * @param cookieHeader  Raw Cookie header string (from `headers().get("cookie")`)
 * @param slug          The page slug, used as a tracing label
 * @param pageConfig    The CMS-assembled PageConfig (output of mapPageDataToPageConfig)
 * @param tenant        Loaded TenantSettings record (may be null for new tenants)
 * @param tenantId      Canonical tenant identifier string
 */
export async function resolveSlugPageConfig(
  request:      Request,
  cookieHeader: string | null,
  slug:         string,
  pageConfig:   PageConfig,
  tenant:       TenantSettings | null,
  tenantId:     string,
): Promise<SlugPageConfigResult> {
  // ── Fast path: skip engine when page has no context slots ──────────────────
  //
  // Most CMS pages (blog posts, docs, legal) have no adaptive slots at all.
  // Skip the entire pipeline rather than burning latency + credits.
  if (pageConfig.contextSlots.length === 0) {
    return { pageConfig, tokenContext: null };
  }

  try {
    // ── Session resolution + anonymity boundary ────────────────────────────────
    //
    // sessionId is the 30-day visitor key (personalisation continuity);
    // webSessionId is this visit (the billing unit, essential). See @/data/session.
    // The anonymous context layer always runs; persistent, cross-session
    // processing is gated on consent read same-origin from mc_consent (capped by
    // the tenant privacy ceiling). Without personalization consent we use an
    // ephemeral per-request id so nothing persistent is read or written.
    const { sessionId: persistentSessionId, webSessionId } = resolveSession(cookieHeader);
    const consent   = resolveConsent(cookieHeader, tenant?.privacy ?? null);
    const sessionId = consent.personalization ? persistentSessionId : `anon_${crypto.randomUUID()}`;

    // ── Scenario overrides ────────────────────────────────────────────────────
    //
    // The ScenarioControlPanel (client-side, dev-only) writes a `mc_scenario`
    // cookie whenever a preset is activated.  We parse it here so the same
    // scenario-driven variant switching that works on the homepage also works
    // on every CMS slug page.
    //
    // Two-pass application (mirrors homepage pattern):
    //   Pass 1 — applyScenarioToHistory patches VisitorHistory fields
    //            (journey stage, intent score, page views, etc.) BEFORE they
    //            enter buildDecisionContext.  The rule engine then evaluates the
    //            patched history as if the visitor actually had those signals.
    //   Pass 2 — applyScenarioToDecisionContext patches the enrichment /
    //            request-level fields (visitType, UTM, company, geo, interests)
    //            that buildDecisionContext assembles from HTTP + enrichment APIs.
    //
    // When no scenario cookie is present, both calls are pure no-ops (zero
    // overhead — no branch taken, no allocation).
    const scenarioOverrides = parseScenarioCookie(cookieHeader);

    // ── Parallel DB fetches ───────────────────────────────────────────────────
    //
    // Load visitor history and rules config concurrently — both are needed for
    // buildDecisionContext and the rules provider respectively.
    //
    // Everything stored about this visitor comes in one read (migration 188),
    // started here and shared with the returning-visitor signals further down,
    // which used to be a read of their own after this one. Null while the
    // migration is not applied: each reader then does its own reads.
    const storedContextPromise = ((consent.personalization || consent.enrichment) && sessionId)
      ? startVisitorStoredContext(tenantId, sessionId)
      : undefined;
    const [rawHistory, tenantRulesConfig] = await Promise.all([
      consent.personalization ? fetchVisitorHistory(sessionId, tenantId, storedContextPromise) : Promise.resolve(emptyHistory()),
      (async () => {
        try {
          // No variant catalogue: with allowUnknownVariantKeys the extra keys
          // are not used, see lib/pipeline/homepage-pipeline.ts.
          return await loadTenantRulesConfig(tenantId, undefined, { allowUnknownVariantKeys: true });
        } catch {
          return null;
        }
      })(),
    ]);

    // Pass 1: patch history with scenario overrides before it enters the context builder.
    const history = scenarioOverrides
      ? applyScenarioToHistory(rawHistory, scenarioOverrides)
      : rawHistory;

    // ── Cohort + monthly session cap ──────────────────────────────────────────
    //
    // Personalization holdout — control group gets the default experience.
    //
    // The monthly session cap folds in the same way as on the homepage: over the
    // bundle (and out of purchased credits) the visitor is labelled "capped" and
    // also gets the default. Enforcing on the homepage alone would leave every
    // CMS page personalising past the cap — the tenant's busiest pages served
    // for free.
    //
    // Runs before the provider stack because "default experience" means the
    // tenant's defaultPlan, which is a constructor flag on RulesDecisionProvider.
    // Remembered for a minute (see checkSessionSoftCapRemembered), so the page
    // does not wait four reads for it.
    const sessionCap = await checkSessionSoftCapRemembered(tenantId);
    const personalizationGroup = applySessionCap(
      assignPersonalizationGroup(sessionId, tenant?.enrichment?.personalizationHoldoutPct ?? 0),
      sessionCap.overLimit,
    );
    const isControl = servesDefaultExperience(personalizationGroup);

    // The tenant's active audience segments need only the tenant, so the read
    // starts here and is under way while the decision context is built. Same
    // as in the homepage pipeline. The control group gets no segments.
    const audienceSegmentsPromise = isControl ? null : startActiveAudienceSegments(tenantId);

    // ── Billing: count this visit ─────────────────────────────────────────────
    //
    // A contextual session is one visit to the site, not one visit to the
    // homepage. Until now only app/(site)/page.tsx recorded anything, so a
    // visitor who landed on /pricing from Google — adapted, the product working
    // exactly as sold — consumed nothing. Tenants whose traffic lands on inner
    // pages were using the bundle without spending it.
    //
    // Keyed on webSessionId, so the five pages of one visit are one row: the PK
    // is (tenant, month, session) and the insert is ON CONFLICT DO NOTHING. The
    // homepage records the same key, so a visit that touches both counts once.
    //
    // Skipped over the cap: the visitor got the default page, so there is
    // nothing to bill — and counting it would inflate the counter that decides
    // the cap in the first place.
    //
    // Skipped for a bot by User-Agent as well: it is served the default plan
    // below, and without cookies every request of it would be a new session.
    // The rule lives in countsAsPersonalizedSession(), shared with the homepage.
    const isUaBot = isBotUserAgent(request.headers.get("user-agent"));
    if (countsAsPersonalizedSession({ overLimit: sessionCap.overLimit, isBot: isUaBot })) {
      void recordPersonalizedSession(tenantId, webSessionId, sessionCap).catch(() => null);
    }

    // ── Decision provider stack ───────────────────────────────────────────────
    //
    // Rules → Experiments → (optionally) AI — mirrors the homepage stack but
    // without the enrichment pipeline.
    const experimentsEnabled = tenant?.experiments?.enabled ?? true;
    // Serving exclusion: clear UA bots get the default experience. Separate from
    // `isControl` so the holdout distribution is unaffected (bot measurement
    // exclusion lives in recordVisitorProfile).
    const forceDefaultForBot = isControl || isUaBot;

    const baseDecisionProvider = new ExperimentDecisionProvider(
      new RulesDecisionProvider(tenantRulesConfig ?? undefined, forceDefaultForBot, tenantId, sessionId, consent),
      sessionId,
      experimentsEnabled,
      tenantId,
    );

    // AI layer — same mode resolution as the homepage.
    const aiConfig = getTenantAiRuntimeConfig(tenant);
    const aiPolicy = { ...DEFAULT_CONFIDENCE_POLICY, minConfidence: aiConfig.confidenceThreshold };

    let decisionProvider: DecisionProvider = baseDecisionProvider;

    if (aiConfig.mode === "shadow") {
      try {
        const aiProvider = createAiProvider(aiConfig.shadowProvider);
        decisionProvider = new ShadowAiDecisionProvider(
          baseDecisionProvider,
          aiProvider,
          sessionId,
          aiPolicy,
          tenantId,
        );
      } catch (err) {
        logger.warn("[cms-page-decision] Failed to construct ShadowAiDecisionProvider; using base", {
          slug, tenantId, error: err instanceof Error ? err.message : String(err),
        });
      }
    } else if (aiConfig.mode === "live") {
      try {
        const aiProvider = createAiProvider(aiConfig.liveProvider);
        decisionProvider = new AiDecisionProvider(
          baseDecisionProvider,
          aiProvider,
          sessionId,
          aiPolicy,
          /* shadowOnly */ false,
          tenantId,
        );
      } catch (err) {
        logger.warn("[cms-page-decision] Failed to construct AiDecisionProvider; using base", {
          slug, tenantId, error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    // ── Decision context (no enrichment pipeline) ─────────────────────────────
    //
    // Omitting `stagedEnrichers` skips the entire enrichment stage.
    // The decision context will still contain session signals, device type,
    // UTM params, referrer, and all stored behavioral history.
    //
    // What the homepage's pipeline stored for this session is reused, read-only
    // (`reuseSessionEnrichment`). Until 26 Nov 2026 this call only had the CDN
    // header geo. A visitor whose company was recognised had the company's city
    // on the homepage and the city of their IP address on every page here, so
    // `{{location}}` named two different towns in one visit, and no rule on a
    // company field could match on an inner page.
    //
    // Under the same consent as on the homepage: enrichment consent is what
    // lets the pipeline run and store the entry, and without personalization
    // consent `sessionId` is a throwaway id that no entry can carry.
    //
    // Nothing in this call depends on the scenario cookie except `history`
    // (pass 1), so a preset starts from the enrichment the same request has
    // without it. See tests/scenario/scenario-keeps-real-enrichment.test.ts.
    const rawInput = await buildDecisionContext({
      request,
      // The Cookie header is stripped from a synthetic Request, so pass the real
      // one for the mc_li / mc_cc / mc_tz cookie-derived signals.
      cookieHeader,
      history,
      tenantId,
      templateKey: slug,
      pageType:    "cms_page",
      sessionId,
      reuseSessionEnrichment: consent.enrichment && consent.personalization,
      timezone:    tenant?.timezone ?? null,
    });

    // Pass 2: patch the enrichment / request-level fields with scenario overrides.
    const postScenarioInput = scenarioOverrides
      ? applyScenarioToDecisionContext(rawInput, scenarioOverrides)
      : rawInput;

    // ── ABM known-lead — phase 1: firmographics BEFORE segment evaluation ─────
    // A lead's personalized URL can target any page (e.g. /pricing), so fold the
    // lead into this page's context too. Inject firmographics first so segments
    // defined on them auto-match. Fail-open: any error → normal personalization.
    // Only with personalization consent (see lib/abm/lead-cookie.ts).
    const leadCookie = readLeadCookie(
      (request.headers.get("cookie") ?? "")
        .split(";").map((c) => c.trim())
        .find((c) => c.startsWith(`${LEAD_COOKIE}=`))
        ?.slice(`${LEAD_COOKIE}=`.length),
      consent,
    );

    let abmLead: Awaited<ReturnType<typeof resolveActiveKnownLead>> = null;
    try {
      abmLead = await resolveActiveKnownLead(leadCookie ? decodeURIComponent(leadCookie) : undefined);
      if (abmLead && !isControl) {
        injectKnownLeadContext(
          postScenarioInput as unknown as import("@/decision/decision-context").DecisionContext,
          abmLead,
          await letterContextForLead(abmLead),
        );
      }
    } catch {
      // ignore — normal personalization continues
    }

    // ── Returning-visitor context (close the personalization loop) ────────────
    // Load the prior stored profile and expose returning/hot/known signals before
    // segment evaluation so rules/segments can target them. Skipped for control.
    try {
      // Returning-visitor signals are a persistent, identity-keyed read — gated on
      // persistent-behaviour or enrichment consent.
      if (!isControl && (consent.personalization || consent.enrichment)) {
        const returningSignals = await getReturningProfileSignals(tenantId, sessionId, storedContextPromise);
        injectReturningVisitorContext(
          postScenarioInput as unknown as import("@/decision/decision-context").DecisionContext,
          returningSignals,
          tenant?.enrichment?.leadScoreHotThreshold ?? 60,
          tenant?.enrichment?.leadScoring,
        );
      }
    } catch {
      // ignore — normal personalization continues
    }

    // ── Audience segment evaluation ───────────────────────────────────────────
    // Same pattern as homepage-pipeline; control group → no segments (default exp).
    const input = isControl
      ? applyAudienceSegments(
          postScenarioInput as unknown as import("@/decision/decision-context").DecisionContext,
          "",
        ) as typeof postScenarioInput
      : scenarioOverrides?.audienceSegmentIds !== undefined
      ? postScenarioInput
      : applyAudienceSegments(
          postScenarioInput as unknown as import("@/decision/decision-context").DecisionContext,
          await evaluateAudienceSegments(postScenarioInput, tenantId, audienceSegmentsPromise ?? undefined),
        ) as typeof postScenarioInput;

    // ── ABM known-lead — phase 2: force the explicitly-linked segment ─────────
    // After applyAudienceSegments (which replaces the id set), fold in the lead's
    // explicit segment_hint on top of any auto-matched segments. Fail-open.
    if (abmLead && !isControl) {
      try {
        forceKnownLeadSegment(
          input as unknown as import("@/decision/decision-context").DecisionContext,
          abmLead,
        );
      } catch {
        // ignore — normal personalization continues
      }
    }

    // ── Lead Base — persist the profile on non-homepage pages too ─────────────
    // Same recorder as the homepage pipeline; runs post-response, fail-open. Keeps
    // the profile fresh (last seen, behaviour, segments) and links named leads on
    // any page with adaptive slots. See docs/lead-base-design.md.
    // Anonymity boundary: persist a profile only with persistent-behaviour or
    // enrichment consent; a visit event only with analytics/personalization.
    //
    // With a scenario cookie the recorder writes nothing, as on the homepage:
    // `input` is the context after the override. The visit event is still
    // written, from the real request.
    const persistProfile = consent.personalization || consent.enrichment;
    const persistEvent   = consent.analytics || consent.personalization;
    after(async () => {
      if (persistProfile) {
        await recordVisitorProfile({
          tenantId,
          visitorKey:   sessionId,
          cookieHeader,
          ctx:          input as unknown as import("@/decision/decision-context").DecisionContext,
          abmLeadId:    abmLead?.id ?? null,
          person:       abmLeadToPerson(abmLead?.profile),
          personalizationGroup,
          scoreConfig:  tenant?.enrichment?.leadScoring,
        });
      }
      if (!persistEvent) return;
      const reqUrl = new URL(request.url);
      await recordVisitorEvent({
        tenantId,
        visitorKey:  sessionId,
        path:        slug.startsWith("/") ? slug : `/${slug}`,
        referrer:    request.headers.get("referer") || null,
        utmSource:   reqUrl.searchParams.get("utm_source"),
        utmMedium:   reqUrl.searchParams.get("utm_medium"),
        utmCampaign: reqUrl.searchParams.get("utm_campaign"),
      });
    });

    // ── Get experience plan from decision engine ───────────────────────────────
    //
    // A preset from the ScenarioControlPanel changes the CONTEXT (the two passes
    // above). The tenant's own rules then produce the plan, the same path a real
    // visitor takes. So a preset shows on an inner page what it shows on the
    // homepage, and a demo cannot drift away from what the rules really do.
    //
    // Only when the scenario says `bypass: true` is the hardcoded demo plan for
    // its `_scenarioKey` served instead. That is the fallback for a tenant with
    // no rules yet, and what a tenant demo context asks for explicitly.
    //
    // This is the same switch as in homepage-pipeline.ts. Until 25 Nov 2026 this
    // file bypassed the rules for every preset key that had a demo plan. Several
    // presets share one demo plan there (a LinkedIn visit, a pricing visit and a
    // returning visit all got the plan for "considering"), so on an inner page
    // five of the nine presets of a tenant showed another audience's variant
    // than on its homepage.
    const demoPlan = scenarioOverrides?.bypass === true
      ? (getDemoScenarioPlan(scenarioOverrides?._scenarioKey)
          ?? getSegmentDemoPlan(scenarioOverrides?.audienceSegmentIds))
      : null;
    const effectiveDecisionProvider: DecisionProvider = demoPlan
      ? { getHomepagePlan: async () => demoPlan }
      : decisionProvider;

    if (demoPlan) {
      logger.debug("[cms-page-decision] Demo scenario bypass active", {
        slug,
        tenantId,
        scenarioKey: scenarioOverrides?._scenarioKey,
        segmentIds:  scenarioOverrides?.audienceSegmentIds,
        heroKey:     demoPlan.heroKey,
        ctaKey:      demoPlan.ctaKey,
      });
    }

    const plan: ExperiencePlan = await effectiveDecisionProvider.getHomepagePlan(input);

    // ── Resolve pageBannerKey for the hero slot ────────────────────────────────
    //
    // DB rules (seeded as preset rules with IDs like `preset.google_campaign`)
    // don't carry a `pageBannerKey` because they predate the field.  Even if
    // they did, their IDs differ from the runtime-rules.json IDs so any
    // ID-based enrichment would silently produce nothing.
    //
    // Instead: when the DB-sourced plan has no `pageBannerKey`, we derive one
    // by running the runtime-rules.json conditions against the same input.
    // This is visitor-signal-driven (same UTM, history, interest signals) so
    // the correct adaptive variant is always selected regardless of which rule
    // set is stored in the DB.
    const resolvedBannerKey: string | undefined =
      plan.pageBannerKey ?? await resolvePageBannerKey(input);

    // ── Apply plan variant keys to context slots ───────────────────────────────
    //
    // Replace each slot's CMS fallback variantKey with the engine-resolved key.
    //
    // Guard: only override slots whose CMS contextConfig gave them a non-null
    // fallback key.  A null variantKey means the CMS author intentionally
    // omitted that slot on this page (e.g. a blog post using `landing-page`
    // template that only defines a CTA, not a hero).  Without this guard,
    // the engine would inject a hero onto every page whose plan has a heroKey,
    // even pages where the author deliberately left the hero slot empty.
    const updatedSlots: ResolvedContextSlot[] = pageConfig.contextSlots.map((slot) => {
      if (slot.variantKey === null) return slot;  // CMS opted this slot out — respect it

      // ── Hero slot ─────────────────────────────────────────────────────────────
      //
      // CMS inner pages use compact page-banner hero variants (hero_page_banner_*).
      // These must NOT be replaced by the homepage-scale hero variants that the
      // rule engine's heroKey targets (e.g. hero_direct_brand, hero_background).
      //
      // Resolution order for the hero slot on CMS pages:
      //   1. resolvedBannerKey   — visitor-adaptive compact banner from rule engine
      //   2. slot.variantKey     — page-specific fallback set by the CMS author
      //
      // A page that names its own hero (`hero_page_<slug>`) keeps it, so the
      // page opens with a heading about that page. The banner then only fills
      // in when that hero has no content. See lib/page-hero-key.ts.
      if (slot.slotId === "hero") {
        return { ...slot, ...resolveHeroSlotKeys(slot.variantKey, resolvedBannerKey, plan.heroKey) };
      }

      // ── A section the page owns ────────────────────────────────────────────
      //
      // `feature_page_<slug>`, `proof_page_<slug>`, `cta_page_<slug>`: the page
      // keeps its own block here. The engine's pick for this slot would put a
      // homepage block in its place, so it is not applied. The audience is: the
      // block shows its variant for the hero the engine picked, when it has one.
      if (isPageOwnedSlotKey(slot.slotId, slot.variantKey)) {
        return { ...slot, ...resolvePageOwnedSlotKeys(slot.variantKey, plan.heroKey) };
      }

      const engineKey = planKeyForSlot(plan, slot.slotId);
      return engineKey ? { ...slot, variantKey: engineKey } : slot;
    });

    logger.debug("[cms-page-decision] Plan resolved", {
      slug,
      tenantId,
      sessionId,
      scenarioActive: !!scenarioOverrides,
      plan,
      updatedSlotCount: updatedSlots.filter((s, i) =>
        s.variantKey !== pageConfig.contextSlots[i]?.variantKey
      ).length,
    });

    // Build a TokenContext from the decision input so that merge tags like
    // {{device}}, {{company_short}}, {{source}}, {{campaign}} etc. resolve
    // correctly in variant copy rendered by TemplateRenderer on inner pages.
    const tokenContext = buildTokenContextFromInput(input);

    const decided = input as unknown as {
      pathname?: string | null;
      motivationContext?: { motivation?: string; share?: number } | null;
    };
    const debug: SlugPageDebug = {
      pathname:   decided.pathname ?? null,
      heroKey:    plan.heroKey ?? null,
      reason:     plan.reason ?? null,
      motivation: decided.motivationContext?.motivation ?? null,
      share:      decided.motivationContext?.share ?? null,
      isControl,
    };

    return { pageConfig: { ...pageConfig, contextSlots: updatedSlots }, tokenContext, debug };

  } catch (err) {
    // Always degrade gracefully — return the original CMS fallback config.
    logger.warn("[cms-page-decision] Pipeline failed; using CMS fallback keys", {
      slug,
      tenantId,
      error: err instanceof Error ? err.message : String(err),
    });
    return { pageConfig, tokenContext: null };
  }
}
