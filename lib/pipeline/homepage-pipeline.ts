/**
 * Homepage Decision Pipeline
 *
 * Extracts the full server-side pipeline that was previously inlined inside
 * app/(site)/page.tsx so it can be shared between the homepage renderer and
 * the /demo debug page (and any future tenant-facing debug surface).
 *
 * ── What lives here ───────────────────────────────────────────────────────────
 *
 *   • Tenant resolution                  • Staged enrichment pipeline
 *   • Visitor history + scenario patch   • Decision context build
 *   • AI / rules / experiment providers  • Experience composition
 *   • Confidence gating                  • Debug snapshots (context, journey,
 *   • CMS provider + home page fetch       enrichment, billing, GA4, Leadinfo)
 *   • Page config assembly               • Cache stats
 *
 * ── What does NOT live here ───────────────────────────────────────────────────
 *
 *   • logServedVariants           — analytics side-effect, stays in page.tsx
 *   • upsertSession               — DB write, stays in page.tsx
 *   • recordPersonalizedSession   — billing side-effect, stays in page.tsx
 *
 * ── Usage ─────────────────────────────────────────────────────────────────────
 *
 *   import { runHomepagePipeline } from "@/lib/pipeline/homepage-pipeline";
 *
 *   // Inside a Next.js server component:
 *   const result = await runHomepagePipeline({ params });
 */

import "server-only";

import { headers, cookies, draftMode }     from "next/headers";
import { after }                            from "next/server";
import { isSupportedLocale, DEFAULT_LOCALE, LOCALE_COOKIE } from "@/lib/locale";
import { fetchVisitorHistory }             from "@/context/fetch-visitor-history";
import { startVisitorStoredContext }       from "@/context/visitor-stored-context";
import { emptyHistory }                    from "@/context/visitor-history";
import { resolveConsent }                  from "@/lib/consent/server-consent";
import { RulesDecisionProvider, ExperimentDecisionProvider } from "@/decision";
import { loadTenantRulesConfig }           from "@/decision/rules/load-tenant-rules";
import type { DecisionProvider }           from "@/decision/providers/decision-provider";
import type { ExperiencePlan }             from "@/decision/types";
import { buildDecisionContext }            from "@/decision/context/build-decision-context";
import type { EnrichmentDebugInfo }        from "@/decision/context/build-decision-context";
import { isBotUserAgent }                  from "@/decision/context/detect-bot";
import { isWarmupHeader, WARMUP_HEADER }   from "@/lib/warmup/warmup-request";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createCMSProvider, createPreviewCMSProvider, createDraftStatamicProvider } from "@/cms";
import { getDraft } from "@/lib/statamic-draft-store";
import { composeHomepageExperience }       from "@/experience";
import { substituteBlockCopy, effectiveCopyVariables } from "@/lib/blocks/substitute-context-tokens";
import type { CmsFallbackKeys }            from "@/experience";
import { applyConfidenceGating }           from "@/decision/apply-confidence-gating";
import { arrivalPlanOf }                   from "@/decision/arrival-rule";
import { emptyJourneyState }              from "@/lib/journey/types";
import { DEFAULT_HOMEPAGE_PLAN }          from "@/decision/rules/homepage-rules";
import { recordFailureSignal }            from "@/lib/observability/failure-signal-store";
import { resolveSession }                  from "@/data/session";
import { fetchRecentJourneyEvents }        from "@/lib/journey/fetch-journey-state";
import { buildFullContextSnapshot }        from "@/context/debug-snapshot";
import { LEADINFO_COOKIE }                 from "@/context/leadinfo-context";
import type { LeadinfoDebugInfo, Ga4HistoryDebugInfo } from "@/components/blocks/EnrichmentDebugPanel";
import {
  parseScenarioCookie,
  applyScenarioToHistory,
  applyScenarioToDecisionContext,
} from "@/lib/scenario/server-scenario";
import { evaluateAudienceSegments, startActiveAudienceSegments } from "@/audience-segments/evaluate";
import { applyAudienceSegments }    from "@/decision/decision-context";
import {
  resolveActiveKnownLead,
  injectKnownLeadContext,
  letterContextForLead,
  forceKnownLeadSegment,
} from "@/lib/abm/apply-known-lead";
import { LEAD_COOKIE, readLeadCookie } from "@/lib/abm/lead-cookie";
import { recordVisitorProfile, abmLeadToPerson } from "@/lib/lead-base/record-visitor-profile";
import { getKnownFirmographics, getReturningProfileSignals } from "@/lib/lead-base/visitor-profiles-store";
import { recordVisitorEvent }              from "@/lib/lead-base/visitor-events-store";
import { injectReturningVisitorContext }   from "@/lib/lead-base/returning-visitor-context";
import {
  assignPersonalizationGroup,
  applySessionCap,
  servesDefaultExperience,
}                                          from "@/lib/lead-base/holdout";
import { checkSessionSoftCapRemembered }   from "@/billing/plan-enforcement";
import { getDemoScenarioPlan, getSegmentDemoPlan } from "@/lib/demo/demo-scenario-plans";
import { getTenantAiRuntimeConfig }        from "@/ai/config";
import { createAiProvider }                from "@/ai/providers/create-ai-provider";
import { AiDecisionProvider }             from "@/decision/providers/ai-decision-provider";
import type { AiDecisionMeta }             from "@/decision/providers/ai-decision-provider";
import { ShadowAiDecisionProvider }        from "@/decision/providers/shadow-ai-decision-provider";
import { DEFAULT_CONFIDENCE_POLICY }       from "@/decision/ai-confidence-policy";
import { logger }                          from "@/lib/logger";
import {
  getTenantForRender,
  getActiveTenantWithDevOverride,
  resolveThemeForTenant,
  resolvedThemeToCSS,
  getEnabledContextBlocks,
  filterSectionsByTenant,
  getTenantFeatures,
} from "@/tenant/server";
import { THEME_SESSION_COOKIE }            from "@/lib/theme-session";
import { isThemePresetKey }                from "@/design-system/theme/presets";
import type { ThemePresetKey }             from "@/design-system/theme/presets";
import { buildTenantStagedEnrichers }      from "@/lib/enrichment/tenant-staged-enrichers";
import { buildHomepagePageConfig, homepageOwnedSlotKeys } from "@/page-config/assemblers/homepage";
import {
  getCmsCacheStats,
  CMS_CACHE_ENABLED,
  CMS_CACHE_TTL_MS,
} from "@/cache/cms-cache";
import {
  getDecisionPlanMeta,
  DECISION_CACHE_ENABLED,
  DECISION_CACHE_TTL_MS,
} from "@/cache/decision-cache";
import {
  SESSION_TTL_MS,
  SESSION_STALE_GRACE_MS,
} from "@/enrichment/session-enrichment-cache";
import { SANITY_REVALIDATE_SECONDS }       from "@/cms/providers/sanity-client";
import { resolveContextBlockVariant }      from "@/page-config/block-variants";

// ── GA4 service account helper ────────────────────────────────────────────────

/**
 * Hard time budget for the server-side decision. The per-stage try/catch blocks
 * below handle ERRORS (they fall back to the default plan), but they do not cap
 * SLOWNESS: a hanging dependency (CMS, enrichment, an AI-assisted slot) could
 * otherwise stall the whole server render. This budget guarantees the page never
 * waits longer than a fixed window for the decision — on timeout it serves the
 * DEFAULT experience (the same one a no-consent visitor gets), never a blank.
 *
 * Set generously: this is a hang-preventer, not a latency tuner. Tune via env if
 * a tenant's normal decision legitimately runs longer.
 */
const DECIDE_BUDGET_MS = Number(process.env.MC_DECIDE_BUDGET_MS) || 2000;

/**
 * Wrap a decision provider so getHomepagePlan can never exceed DECIDE_BUDGET_MS.
 * On timeout it resolves to DEFAULT_HOMEPAGE_PLAN and logs a warning, so the
 * degradation is both safe (default content) and observable (you know it fired).
 */
function withDecisionBudget(provider: DecisionProvider, tenantId: string): DecisionProvider {
  return {
    getHomepagePlan: (input) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const budget = new Promise<ExperiencePlan>((resolve) => {
        timer = setTimeout(() => {
          logger.warn("[pipeline] decision budget exceeded; serving default plan", {
            tenantId, budgetMs: DECIDE_BUDGET_MS,
          });
          // Failure signal — decide stalled past budget and fell back to default.
          void recordFailureSignal({ tenantId, surface: "decide", message: `decision budget exceeded (${DECIDE_BUDGET_MS}ms)` });
          resolve(DEFAULT_HOMEPAGE_PLAN);
        }, DECIDE_BUDGET_MS);
      });
      return Promise.race([provider.getHomepagePlan(input), budget]).finally(() => {
        if (timer) clearTimeout(timer);
      });
    },
  };
}

// ── Pipeline input ────────────────────────────────────────────────────────────

export interface HomepagePipelineInput {
  /** Next.js searchParams (from PageProps) */
  params: Record<string, string | string[] | undefined>;
  /**
   * Also build the debug data: the full context snapshot and the visitor's
   * recent journey events. Only the debug screen (engine-debug) shows them, so
   * only that page asks for them. The debug screen itself still needs the
   * tenant's debug overlay switched on in the admin.
   *
   * The homepage never read this data. With the tenant's debug level on "full"
   * it built the snapshot and paid one database read on every pageview
   * (measured on production, 16 Nov 2026). The owner's rule since then: debug
   * work starts when the debug screen is opened, not before.
   */
  includeDebug?: boolean;
}

// ── Pipeline result ───────────────────────────────────────────────────────────
//
// The return type is inferred from the return statement below (the object
// literal) to avoid having to keep two parallel type definitions in sync.
// Consumers can use `Awaited<ReturnType<typeof runHomepagePipeline>>` if they
// need the type explicitly.

// ── Main export ───────────────────────────────────────────────────────────────

export async function runHomepagePipeline({ params, includeDebug = false }: HomepagePipelineInput) {
  const h             = await headers();
  const cookieHeader  = h.get("cookie");
  // Keep-warm pings (from /api/cron/keep-warm) carry this header. They exist
  // only to keep the serverless function + data caches warm, so they must cost
  // nothing: no enrichment credit (billing is disabled below), no AI call, no
  // personalisation and no counted session (the caller reads isWarmup).
  const isWarmup      = isWarmupHeader(h.get(WARMUP_HEADER));
  const cookieStore   = await cookies();
  const localeRaw     = cookieStore.get(LOCALE_COOKIE)?.value ?? "";
  const locale        = isSupportedLocale(localeRaw) ? localeRaw : DEFAULT_LOCALE;

  // Build a synthetic Request so buildDecisionContext can extract UTM params,
  // user-agent, referer, etc. exactly as it would for a real page visit.
  const url = new URL("http://localhost:3000");
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string") url.searchParams.set(key, value);
  }
  const request = new Request(url.toString(), {
    headers: new Headers({
      "user-agent": h.get("user-agent") ?? "",
      referer:      h.get("referer") ?? "",
      cookie:       cookieHeader ?? "",
      // Carry the client-IP headers through — request-ip.ts reads
      // x-forwarded-for → x-real-ip, and without them server-side enrichment
      // (geo/company/weather/cbs-location) gets an empty IP and stalls.
      "x-forwarded-for": h.get("x-forwarded-for") ?? "",
      "x-real-ip":       h.get("x-real-ip") ?? "",
    }),
  });

  // sessionId — the 30-day visitor key. Drives personalisation continuity.
  // webSessionId — this visit, 30-minute window. The billing unit (essential,
  // always resolved). Keep them apart: billing on the visitor key charges once
  // for a month of visits.
  const { sessionId: persistentSessionId, webSessionId } = resolveSession(cookieHeader);

  // ── Tenant resolution ─────────────────────────────────────────────────────
  const { tenantConfig, devTenantOverride, devOverrideSource } =
    await getActiveTenantWithDevOverride(params, "homepage");

  // Full tenant settings (needed for the privacy ceiling) — resolved before the
  // history read so the anonymity boundary can gate it.
  //
  // From the cross-instance tenant cache (two minutes, dropped on every save in
  // the admin). This was a database read on every pageview, the first of the
  // steps the hero waited for. The direct read stays as the fallback for a
  // cache that has nothing yet.
  const tenant = await getTenantForRender(tenantConfig.tenantId);

  // ── Anonymity boundary ─────────────────────────────────────────────────────
  // The anonymous context layer (device, coarse geo, source/UTM/referrer, time)
  // always runs. Persistent, cross-session processing is gated on consent read
  // same-origin from the mc_consent cookie, capped by the tenant privacy ceiling:
  //   personalization -> persistent visitor id + history/journey + profile writes
  //   enrichment      -> firmographic (IP-to-company / Leadinfo / CRM) + its seed
  //   analytics       -> analytics event writes
  const consent = resolveConsent(cookieHeader, tenant?.privacy ?? null);
  // Without personalization consent, use an ephemeral per-request id: no
  // cross-session linkage, and nothing persistent is read or written for it.
  const sessionId = consent.personalization ? persistentSessionId : `anon_${crypto.randomUUID()}`;

  // ── Parallel DB kicks ─────────────────────────────────────────────────────
  //
  // Everything stored about this visitor comes in one read (migration 188):
  // history, behaviour state and profile. It is started once, here, and the
  // three readers below take their rows from it. Without consent nothing is
  // stored for the throwaway id, so nothing is read. While the migration is
  // not applied the promise resolves to null and each reader does its own
  // reads, as before.
  const storedContextPromise = ((consent.personalization || consent.enrichment) && sessionId)
    ? startVisitorStoredContext(tenantConfig.tenantId, sessionId)
    : undefined;
  const historyPromise = consent.personalization
    ? fetchVisitorHistory(sessionId, tenantConfig.tenantId, storedContextPromise)
    : Promise.resolve(emptyHistory());

  // The two reads of the visitor's stored profile need only the tenant and the
  // session, so they start here with the other reads instead of one after the
  // other further down. Both catch their own errors and resolve to null.
  //
  // Firmographic reuse is a persistent, identity-keyed read, gated on enrichment
  // consent. The returning-visitor signals are gated on personalization consent:
  // without it the session id is a fresh `anon_…` that no stored profile can
  // carry, so the read could only ever come back empty.
  const seedFirmographicsPromise = (consent.enrichment && sessionId)
    ? getKnownFirmographics(
        tenantConfig.tenantId,
        sessionId,
        tenant?.enrichment?.firmographicFreshnessDays ?? 30,
        storedContextPromise,
      )
    : Promise.resolve(null);
  const returningSignalsPromise = (consent.personalization && sessionId)
    ? getReturningProfileSignals(tenantConfig.tenantId, sessionId, storedContextPromise)
    : Promise.resolve(null);

  // Full firmographic enrichment chain — built once and shared with the snippet
  // decide path so both surfaces enrich identically. Loads its own platform
  // settings + tenant stage overrides internally, so it runs in parallel here.
  const stagedEnrichersPromise = buildTenantStagedEnrichers(tenant, tenantConfig.tenantId);

  const tenantRulesConfigPromise = (async () => {
    try {
      // No variant catalogue here. A runtime read passes allowUnknownVariantKeys,
      // and then validateStoredConfig does not look at the extra keys at all, so
      // fetching the catalogue first (seven queries, awaited, on every pageview)
      // bought nothing. The editor's save path still validates against it.
      return await loadTenantRulesConfig(tenantConfig.tenantId, undefined, { allowUnknownVariantKeys: true });
    } catch {
      return null;
    }
  })();

  // (tenant resolved above, before the anonymity-boundary gate)

  // ── Debug visibility ──────────────────────────────────────────────────────
  const debugOverlayEnabled =
    tenant?.debug?.showDebugOverlay === true &&
    tenant.debug.debugLevel !== "off";
  const debugLevel = debugOverlayEnabled
    ? (tenant!.debug!.debugLevel ?? "full") as "summary" | "full"
    : "off" as const;

  // ── Decision provider stack ───────────────────────────────────────────────
  const tenantRulesConfig   = await tenantRulesConfigPromise;
  const experimentsEnabled  = tenant?.experiments?.enabled ?? true;

  // Dev-only: ?_expBucket=1 forces the challenger bucket so experiments can be
  // verified without relying on random session hashing.  No-op in production.
  const devForceBucket =
    process.env.NODE_ENV !== "production" && params._expBucket === "1" ? 1 : undefined;

  // ── Cohort + monthly session cap ──────────────────────────────────────────
  //
  // Personalization holdout — a deterministic % of visitors are the control group
  // and get the default experience, so the performance report can measure true
  // causal lift. Inert when holdout pct is 0.
  //
  // The monthly session cap folds in here. Over the cap (and out of purchased
  // credits) the visitor also gets the default experience — but labelled "capped",
  // never "control", so the lift baseline stays a random sample. See
  // lib/lead-base/holdout.ts.
  //
  // This MUST run before the provider stack is built: "default experience" means
  // the tenant's defaultPlan, which is a constructor flag on RulesDecisionProvider.
  // Deciding afterwards only let us suppress ABM/segments/AI while the rules engine
  // kept adapting on source and device — i.e. the product, for free.
  //
  // The cap check is not free (three reads), but it replaces the ones
  // recordPersonalizedSession used to do on every pageview — that function now
  // takes this verdict as an argument. Net: same query count, and the answer is
  // computed BEFORE we decide instead of after we already personalised.
  //
  // The verdict is remembered for a minute (checkSessionSoftCapRemembered), so
  // a visitor does not wait four reads for it.
  const sessionCap = await checkSessionSoftCapRemembered(tenantConfig.tenantId);

  const personalizationGroup = applySessionCap(
    assignPersonalizationGroup(sessionId, tenant?.enrichment?.personalizationHoldoutPct ?? 0),
    sessionCap.overLimit,
  );
  // Both "control" and "capped" get the default experience — never compare to
  // "control" directly, or the cap silently stops being enforced.
  const isControl = servesDefaultExperience(personalizationGroup);

  // Serving exclusion: clear User-Agent bots get the default experience (no
  // personalization). Kept separate from `isControl` so the holdout distribution
  // is unaffected — bot measurement exclusion is handled in recordVisitorProfile.
  // A warm-up ping is nobody: it gets the default experience as well.
  //
  // The bot verdict is kept on its own: the caller needs it to count no session
  // for a visitor that was served the default page for being a bot.
  const isUaBot = isBotUserAgent(h.get("user-agent"));
  const forceDefaultForBot = isControl || isWarmup || isUaBot;

  const rulesProvider = new RulesDecisionProvider(tenantRulesConfig ?? undefined, forceDefaultForBot, tenantConfig.tenantId, sessionId, consent);
  const baseDecisionProvider = new ExperimentDecisionProvider(
    rulesProvider,
    sessionId,
    experimentsEnabled,
    tenantConfig.tenantId,
    devForceBucket,
  );

  const aiConfig = getTenantAiRuntimeConfig(tenant);
  const aiPolicy = {
    ...DEFAULT_CONFIDENCE_POLICY,
    minConfidence: aiConfig.confidenceThreshold,
  };

  let decisionProvider: DecisionProvider = baseDecisionProvider;

  // A warm-up ping never reaches an AI provider: every call costs money, and
  // a ping every few minutes would be most of the calls on a quiet site.
  const aiMode = isWarmup ? "off" : aiConfig.mode;

  if (aiMode === "shadow") {
    try {
      const aiProvider = createAiProvider(aiConfig.shadowProvider);
      decisionProvider = new ShadowAiDecisionProvider(
        baseDecisionProvider,
        aiProvider,
        sessionId,
        aiPolicy,
        tenantConfig.tenantId,
      );
    } catch (err) {
      logger.warn("[pipeline] Failed to construct ShadowAiDecisionProvider; using base", {
        sessionId, tenantId: tenantConfig.tenantId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  } else if (aiMode === "live") {
    try {
      const aiProvider = createAiProvider(aiConfig.liveProvider);
      decisionProvider = new AiDecisionProvider(
        baseDecisionProvider,
        aiProvider,
        sessionId,
        aiPolicy,
        false,
        tenantConfig.tenantId,
      );
    } catch (err) {
      logger.warn("[pipeline] Failed to construct AiDecisionProvider; using base", {
        sessionId, tenantId: tenantConfig.tenantId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // ── CMS provider ──────────────────────────────────────────────────────────
  // The AI's variant candidates come from the tenant's adaptive blocks. That
  // list needs only the tenant, so the read starts here, as soon as it is known
  // that an AI provider is active, and is picked up further down. It used to
  // start there, after the decision context was built: one more read in a row.
  const aiProviderActive = !isControl && (
    decisionProvider instanceof AiDecisionProvider ||
    decisionProvider instanceof ShadowAiDecisionProvider
  );
  const candidateBlocksPromise = aiProviderActive
    ? import("@/lib/adaptive-blocks/adaptive-blocks-store")
        .then(({ listAdaptiveBlocksRemembered }) => listAdaptiveBlocksRemembered(tenantConfig.tenantId, true))
        .catch((err: unknown) => {
          logger.warn("[pipeline] adaptive blocks for variant candidates failed to load", {
            tenantId: tenantConfig.tenantId,
            err:      err instanceof Error ? err.message : String(err),
          });
          return null;
        })
    : null;

  // The tenant's active audience segments are the same for every visitor and
  // need only the tenant. The control group gets none, so for everyone else the
  // read starts here and is picked up where the segments are evaluated, after
  // the decision context is built and patched.
  const audienceSegmentsPromise = isControl
    ? null
    : startActiveAudienceSegments(tenantConfig.tenantId);

  const { isEnabled: isPreview } = await draftMode();

  // Statamic Live Preview draft mode: _mc_draft=TOKEN means the Antlers
  // template serialised the current (unsaved) entry data and we should use
  // those blocks instead of reading from disk.  Works in production via the
  // Supabase-backed draft store; only queried when a token is present.
  // Accept both `_mc_draft` (legacy) and `mcdraft` (no leading underscore).
  // Some CDN/infra layers strip query params beginning with "_", so the
  // underscore-free alias is the reliable one for the Live Preview iframe.
  const mcDraftToken =
    typeof params._mc_draft === "string" ? params._mc_draft :
    typeof params.mcdraft   === "string" ? params.mcdraft   : null;
  const draftEntry = mcDraftToken ? await getDraft(mcDraftToken) : null;

  // Use draft blocks whenever a valid token resolves — even if blocks is
  // temporarily empty (e.g. editor cleared all blocks).  Only fall back to the
  // regular/preview provider when no draft token was present at all.
  const cmsProvider = draftEntry !== null
    ? createDraftStatamicProvider(draftEntry.blocks, undefined, tenantConfig.tenantId)
    : isPreview
      ? createPreviewCMSProvider(tenant?.cms, tenantConfig.tenantId, locale)
      : createCMSProvider(tenant?.cms, tenantConfig.tenantId, locale);

  const homePagePromise = cmsProvider.getPageBySlug("home", locale);

  // ── Await parallel results ────────────────────────────────────────────────
  const [history, stagedEnrichers] = await Promise.all([
    historyPromise,
    stagedEnrichersPromise,
  ]);

  // ── Scenario override — pass 1: history ──────────────────────────────────
  const realHistory       = history;
  const scenarioOverrides = parseScenarioCookie(cookieHeader);
  const effectiveHistory  = scenarioOverrides
    ? applyScenarioToHistory(history, scenarioOverrides)
    : history;

  // ── Billing client ────────────────────────────────────────────────────────
  const billingClient = (() => {
    // Never bill for keep-warm pings.
    if (isWarmup) return null;
    const url = process.env["NEXT_PUBLIC_SUPABASE_URL"];
    const key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
    if (!url || !key) {
      logger.warn("[pipeline] billingClient not created — SUPABASE env vars missing; billing disabled");
      return null;
    }
    return createSupabaseClient(url, key, { auth: { persistSession: false } });
  })();

  // ── Firmographics reuse — skip stable company enrichment for known visitors ─
  //
  // When this visitor already has fresh firmographics (written within the
  // tenant's freshness window, default 30 days), seed them so the
  // company-identification stages (OpenKvK, …) skip via their shouldRun gate.
  // That saves the external lookups and avoids re-charging recognition, while
  // volatile enrichment (current geo, weather) still runs every visit. Stale or
  // absent → null → full enrichment runs and refreshes the firmographics.
  // Firmographic reuse also seeds the firmographic stages, which are gated below.
  // Returning-visitor signals are the prior stored profile, loaded so the engine
  // can adapt content for someone we already know (closes the personalization
  // loop). Both reads were started with the parallel kicks above.
  const [seedFirmographics, returningSignals] = await Promise.all([
    seedFirmographicsPromise,
    returningSignalsPromise,
  ]);

  // ── Decision context ──────────────────────────────────────────────────────
  let debugInfo: EnrichmentDebugInfo | null = null;

  const rawInput = await buildDecisionContext({
    request,
    // Pass the real Cookie header explicitly — it is stripped from the synthetic
    // Request above (Cookie is a forbidden header), so mc_li / mc_cc / mc_tz would
    // otherwise be invisible to the decision context on this RSC path.
    cookieHeader,
    history:           effectiveHistory,
    tenantId:          tenantConfig.tenantId,
    templateKey:       "homepage",
    pageType:          "homepage",
    onDebugInfo:       (info) => { debugInfo = info; },
    ipOverrideEnabled: tenant?.enrichment?.testIpEnabled  ?? false,
    ipOverride:        tenant?.enrichment?.testIpAddress  ?? null,
    sessionId,
    // Firmographic (IP-to-company / Leadinfo / CRM) staged enrichment is gated on
    // enrichment consent; the anonymous context (header geo, device, time) always
    // runs inside buildDecisionContext regardless.
    stagedEnrichers: consent.enrichment ? stagedEnrichers : undefined,
    deferSlowEnrichmentOnMiss: true,
    // Guarantee the background cache-warm completes after the response flushes
    // on serverless (Vercel) rather than relying on a bare microtask.
    scheduleBackgroundWork: (fn) => after(fn),
    ...(seedFirmographics ? { seedEnrichment: seedFirmographics } : {}),
    timezone:          tenant?.timezone ?? null,
    billingClient,
  });

  // ── Scenario override — pass 2: request/enrichment fields ────────────────
  const postScenarioInput = scenarioOverrides
    ? applyScenarioToDecisionContext(rawInput, scenarioOverrides)
    : rawInput;

  // ── ABM known-lead — phase 1: firmographics BEFORE segment evaluation ─────
  //
  // Only with personalization consent: readLeadCookie() returns nothing without
  // it, so a cookie from before the visitor said no is not used.
  //
  // Resolve the lead referenced by the mc_lead cookie (set by /go/{token}) and
  // load its firmographics (companyName / companyIndustry / companySize /
  // targetAccountMatched) into the enrichment context, plus attach the knownLead
  // identity. Doing this BEFORE evaluateAudienceSegments lets segments defined on
  // firmographics auto-match the known account. Fail-open: any error → no-op.
  let abmLead: Awaited<ReturnType<typeof resolveActiveKnownLead>> = null;
  try {
    abmLead = await resolveActiveKnownLead(
      readLeadCookie(cookieStore.get(LEAD_COOKIE)?.value, consent),
    );
    if (abmLead && !isControl) {
      injectKnownLeadContext(
        postScenarioInput as unknown as import("@/decision/decision-context").DecisionContext,
        abmLead,
        await letterContextForLead(abmLead),
      );
    }
  } catch (err) {
    logger.warn("[pipeline] ABM known-lead context injection failed", {
      err: err instanceof Error ? err.message : String(err),
    });
  }

  // Returning-visitor context — also BEFORE segment evaluation so segments/rules
  // can target returning / hot / known leads. Skipped for the control group.
  try {
    if (!isControl) injectReturningVisitorContext(
      postScenarioInput as unknown as import("@/decision/decision-context").DecisionContext,
      returningSignals,
      tenant?.enrichment?.leadScoreHotThreshold ?? 60,
      tenant?.enrichment?.leadScoring,
    );
  } catch (err) {
    logger.warn("[pipeline] returning-visitor context injection failed", {
      err: err instanceof Error ? err.message : String(err),
    });
  }

  // ── Audience segment evaluation ───────────────────────────────────────────
  //
  // Must run AFTER all scenario overrides + known-lead firmographics so that
  // segment criteria are evaluated against the fully-patched context (correct
  // interest scores, enrichment, journey state, etc.).
  //
  // When the scenario explicitly overrides audienceSegmentIds, skip the DB
  // evaluation entirely — the override value is already baked in by
  // applyScenarioToDecisionContext above.
  const input = isControl
    // Control group: no audience segments → no segment-driven adaptation (the
    // default experience), so we can measure the lift of the personalized group.
    ? applyAudienceSegments(
        postScenarioInput as unknown as import("@/decision/decision-context").DecisionContext,
        "",
      ) as typeof postScenarioInput
    : scenarioOverrides?.audienceSegmentIds !== undefined
    ? postScenarioInput  // already set by applyScenarioToDecisionContext
    : applyAudienceSegments(
        postScenarioInput as unknown as import("@/decision/decision-context").DecisionContext,
        await evaluateAudienceSegments(postScenarioInput, tenantConfig.tenantId, audienceSegmentsPromise ?? undefined),
      ) as typeof postScenarioInput;

  // ── AI variant candidates from admin adaptive blocks ──────────────────────
  //
  // Populate input.variantCandidates so admin-authored adaptive variants with
  // complete decision metadata become aiReady and AI-selectable (merged with the
  // platform registry). Purely additive: this field was previously never set, so
  // on any failure — or when no block carries authored metadata — it stays
  // undefined and the AI falls back to platform-only candidates (prior behaviour,
  // no regression). Only runs when an AI provider is actually active.
  if (candidateBlocksPromise) {
    try {
      const [
        blocks,
        { resolveVariantCandidates },
        { adaptiveBlocksToResolveInput, hasAnyDecisionMeta },
      ] = await Promise.all([
        candidateBlocksPromise,
        import("@/ai/resolve-variant-candidates"),
        import("@/ai/adaptive-blocks-candidates"),
      ]);

      // A failed read was logged where it started; no blocks means platform-only
      // candidates, as before.
      const resolveInput = adaptiveBlocksToResolveInput(blocks ?? []);

      if (hasAnyDecisionMeta(resolveInput)) {
        (input as { variantCandidates?: import("@/ai/variant-meta").SlotCandidates }).variantCandidates =
          resolveVariantCandidates(resolveInput);
      }
    } catch (err) {
      logger.warn("[pipeline] variant candidate resolution failed; using platform-only", {
        tenantId: tenantConfig.tenantId,
        err:      err instanceof Error ? err.message : String(err),
      });
    }
  }

  // ── ABM known-lead — phase 2: force the explicitly-linked segment ─────────
  //
  // applyAudienceSegments above REPLACES audienceSegmentIds, so the lead's
  // explicit `segment_hint` is folded in here (after evaluation) on top of any
  // segments that auto-matched on the injected firmographics. Fail-open.
  if (abmLead && !isControl) {
    try {
      forceKnownLeadSegment(
        input as unknown as import("@/decision/decision-context").DecisionContext,
        abmLead,
      );
    } catch (err) {
      logger.warn("[pipeline] ABM known-lead segment force failed", {
        err: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // ── Lead Base — persist the visitor profile (post-response, fail-open) ─────
  //
  // Stores the GDPR-gated output of the engines into visitor_profiles, keyed on
  // mc_session_id (the shared GA4 visitor id). Runs via after() so it never
  // blocks render. See docs/lead-base-design.md.
  // Anonymity boundary: persist a visitor profile only with persistent-behaviour
  // or enrichment consent (no visitor_profiles row for a purely anonymous visit),
  // and an analytics/personalization visit event only with the matching consent.
  //
  // With a scenario cookie the recorder writes nothing: `input` is the context
  // after the override, and it reads the cookie from the header passed here.
  // The visit event below is still written. It holds the path, the referrer and
  // the UTM values of the real request, none of which a scenario touches.
  const persistProfile = consent.personalization || consent.enrichment;
  const persistEvent   = consent.analytics || consent.personalization;
  after(async () => {
    if (persistProfile) {
      await recordVisitorProfile({
        tenantId:     tenantConfig.tenantId,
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
      tenantId:    tenantConfig.tenantId,
      visitorKey:  sessionId,
      path:        "/",
      referrer:    h.get("referer") || null,
      utmSource:   reqUrl.searchParams.get("utm_source"),
      utmMedium:   reqUrl.searchParams.get("utm_medium"),
      utmCampaign: reqUrl.searchParams.get("utm_campaign"),
    });
  });

  // ── CMS home page ─────────────────────────────────────────────────────────
  const homePage = await homePagePromise;

  const cmsFallbackKeys: CmsFallbackKeys | undefined = homePage?.contextConfig
    ? {
        heroKey:  homePage.contextConfig.hero?.fallbackVariantKey,
        proofKey: homePage.contextConfig.proof?.fallbackVariantKey,
        ctaKey:   homePage.contextConfig.cta?.fallbackVariantKey,
      }
    : undefined;

  // ── Debug snapshot ────────────────────────────────────────────────────────
  const capturedDebugInfo = debugInfo as EnrichmentDebugInfo | null;
  const contextSnapshot = (includeDebug && debugLevel === "full")
    ? buildFullContextSnapshot(input, {
        enrichmentTrace:   capturedDebugInfo?.enrichmentTrace,
        scenarioOverrides: scenarioOverrides ?? null,
        rawCtx:            scenarioOverrides ? rawInput : undefined,
        forcedSegment:     abmLead?.segmentHint ?? null,
      })
    : null;

  const journeyDebugEvents = (includeDebug && debugLevel === "full")
    ? await fetchRecentJourneyEvents(sessionId, tenantConfig.tenantId, 20)
    : [];

  // ── Leadinfo debug info ───────────────────────────────────────────────────
  const isLeadinfoSimulation = params["_sim"] === "downstream";
  const enrichmentAny        = (input as unknown as { enrichment?: Record<string, unknown> }).enrichment;
  const liCookiePresent      = cookieHeader ? cookieHeader.includes(`${LEADINFO_COOKIE}=`) : false;

  const leadinfoDebugInfo: LeadinfoDebugInfo = {
    configured:      (tenant?.leadinfo?.enabled === true) && !!tenant?.leadinfo?.siteToken,
    cookiePresent:   liCookiePresent,
    matched:         (enrichmentAny?.leadinfoMatched as boolean | null) ?? null,
    companyName:     (enrichmentAny?.leadinfoCompanyName  as string | null) ?? null,
    companyDomain:   (enrichmentAny?.leadinfoCompanyDomain as string | null) ?? null,
    companyCountry:  (enrichmentAny?.leadinfoCompanyCountry as string | null) ?? null,
    pushToDataLayer: tenant?.leadinfo?.pushToDataLayer ?? false,
    storeInContext:  tenant?.leadinfo?.storeInContext  ?? true,
    dataSource:      liCookiePresent ? "real-browser" : "absent",
    simulationMode:  isLeadinfoSimulation ? "leadinfo_downstream" : undefined,
  };

  // ── GA4 history debug info ────────────────────────────────────────────────
  const ga4IsConfigured =
    tenant?.ga4?.history?.enabled === true &&
    !!tenant?.ga4?.history?.propertyId &&
    !!tenant?.ga4?.history?.serviceAccountJson;

  const ga4DimensionName = "customUser:" + (tenant?.ga4?.history?.visitorIdDimension ?? "visitor_id");

  let ga4HistoryDebugInfo: Ga4HistoryDebugInfo;

  if (!ga4IsConfigured) {
    ga4HistoryDebugInfo = {
      configured: false, visitorId: sessionId, dimensionName: ga4DimensionName,
      stageStatus: "not-configured", durationMs: 0,
    };
  } else if (capturedDebugInfo?.enrichmentSource === "session-cache") {
    ga4HistoryDebugInfo = {
      configured: true, visitorId: sessionId, dimensionName: ga4DimensionName,
      stageStatus: "session-cache", durationMs: 0,
    };
  } else {
    const ga4Stage =
      (capturedDebugInfo?.stageTrace ?? []).find((s) => s.label === "GA4 History") ?? null;

    if (!ga4Stage) {
      ga4HistoryDebugInfo = {
        configured: true, visitorId: sessionId, dimensionName: ga4DimensionName,
        stageStatus: "not-configured", durationMs: 0,
      };
    } else if (ga4Stage.skipped) {
      ga4HistoryDebugInfo = {
        configured: true, visitorId: sessionId, dimensionName: ga4DimensionName,
        stageStatus: "skipped", skipReason: ga4Stage.skipReason, durationMs: ga4Stage.durationMs,
      };
    } else if (ga4Stage.error) {
      ga4HistoryDebugInfo = {
        configured: true, visitorId: sessionId, dimensionName: ga4DimensionName,
        stageStatus: "error", error: ga4Stage.error, durationMs: ga4Stage.durationMs,
      };
    } else if (ga4Stage.output.gaHistorySource === "ga4") {
      ga4HistoryDebugInfo = {
        configured:            true,
        visitorId:             sessionId,
        dimensionName:         ga4DimensionName,
        stageStatus:           "ran-with-data",
        durationMs:            ga4Stage.durationMs,
        rowsReturned:          ga4Stage.output.gaRowsReturned ?? undefined,
        gaCurrentCity:         ga4Stage.output.gaCurrentCity ?? null,
        gaCurrentRegion:       ga4Stage.output.gaCurrentRegion ?? null,
        gaCurrentCountry:      ga4Stage.output.gaCurrentCountry ?? null,
        gaCurrentChannelGroup: ga4Stage.output.gaCurrentChannelGroup ?? null,
        gaLastKnownCity:       ga4Stage.output.gaLastKnownCity ?? null,
        gaLastKnownRegion:     ga4Stage.output.gaLastKnownRegion ?? null,
        gaLastKnownCountry:    ga4Stage.output.gaLastKnownCountry ?? null,
        gaLastChannelGroup:    ga4Stage.output.gaLastChannelGroup ?? null,
      };
    } else {
      ga4HistoryDebugInfo = {
        configured: true, visitorId: sessionId, dimensionName: ga4DimensionName,
        stageStatus: "ran-empty", durationMs: ga4Stage.durationMs, rowsReturned: 0,
      };
    }
  }

  // ── Demo scenario bypass ──────────────────────────────────────────────────
  //
  // When the Scenario Control Panel activates a preset, it stores `_scenarioKey`
  // in the mc_scenario cookie.  If the key maps to a known demo plan, we bypass
  // the rule engine and directly supply the hardcoded variant keys.
  //
  // This ensures visible content changes when switching scenarios regardless of
  // whether the tenant has any rules configured — which is the correct behaviour
  // for demo / sales sessions where rule setup hasn't been completed yet.
  //
  // The context overrides (funnelStage, intentScore, etc.) still apply via
  // applyScenarioToHistory / applyScenarioToDecisionContext above — the debug
  // panel will reflect the effective context correctly.
  // Bypass is OFF by default: the scenario overrides the CONTEXT (above) and the
  // real rule engine produces the plan — the same code path a real customer runs,
  // so the demo can't silently diverge. Only when `bypass: true` is explicitly set
  // (fallback for a tenant with no rules yet) do we serve the hardcoded demo plan.
  const demoPlan = scenarioOverrides?.bypass === true
    ? (getDemoScenarioPlan(scenarioOverrides?._scenarioKey)
        ?? getSegmentDemoPlan(scenarioOverrides?.audienceSegmentIds))
    : null;
  const effectiveDecisionProvider: DecisionProvider = demoPlan
    ? { getHomepagePlan: async () => demoPlan }
    : withDecisionBudget(decisionProvider, tenantConfig.tenantId);

  if (demoPlan) {
    logger.debug("[pipeline] Demo scenario bypass active", {
      tenantId:    tenantConfig.tenantId,
      scenarioKey: scenarioOverrides?._scenarioKey,
      segmentIds:  scenarioOverrides?.audienceSegmentIds,
      heroKey:     demoPlan.heroKey,
      ctaKey:      demoPlan.ctaKey,
    });
  }

  // ── Experience composition ────────────────────────────────────────────────
  //
  // Core slots the home page fills from its own block: the plan's key names a
  // variant of that block there, so the composer must not fall back for want
  // of a standalone block under that key.
  const ownedSlotKeys = homepageOwnedSlotKeys(filterSectionsByTenant(homePage?.sections ?? [], tenant));
  const composed = await composeHomepageExperience(
    input,
    effectiveDecisionProvider,
    cmsProvider,
    cmsFallbackKeys,
    {
      pageOwnedKeys: {
        hero:  ownedSlotKeys.get("hero"),
        proof: ownedSlotKeys.get("proof"),
        cta:   ownedSlotKeys.get("cta"),
      },
    },
  );

  // Substitute {context variables} in the descriptive copy against the visitor's
  // decision context, at the data level so the block components stay context-free.
  const copyVars = effectiveCopyVariables(tenant?.copyVariables, tenant?.customAttributes);
  // EP-Online raw-label display is licence-gated per tenant (band is always allowed).
  const copyOpts = { epLabelDisplayAllowed: tenant?.enrichment?.epLabelDisplayAllowed ?? false };
  const experience = {
    ...composed.experience,
    hero:  substituteBlockCopy(composed.experience.hero,  input, copyVars, copyOpts),
    proof: substituteBlockCopy(composed.experience.proof, input, copyVars, copyOpts),
    cta:   substituteBlockCopy(composed.experience.cta,   input, copyVars, copyOpts),
    ...(composed.experience.feature    ? { feature:    substituteBlockCopy(composed.experience.feature,    input, copyVars, copyOpts) } : {}),
    ...(composed.experience.conversion ? { conversion: substituteBlockCopy(composed.experience.conversion, input, copyVars, copyOpts) } : {}),
  };

  // ── Confidence gating ─────────────────────────────────────────────────────
  //
  // Gating is BYPASSED when a scenario override is active.  The scenario
  // control exists specifically to preview what different visitor segments
  // would see — gating that down to the fallback plan defeats the purpose
  // and is why variants appeared not to change when switching scenarios.
  //
  // Gating is also BYPASSED when a plan experiment is running in challenger
  // mode.  Experiments deliberately test on randomised traffic regardless of
  // confidence score — gating the challenger back to the default plan would
  // make experiments invisible and unverifiable.
  //
  // Real visitor sessions with no active experiment challenger are always gated.
  const appliedExperiment = baseDecisionProvider.lastAppliedPlanExperiment;
  const experimentChallenger = appliedExperiment?.isChallenger ?? false;

  const journeyForGating = effectiveHistory.journey ?? emptyJourneyState();
  const defaultPlan = {
    heroKey:  DEFAULT_HOMEPAGE_PLAN.heroKey,   // "hero_default"
    proofKey: DEFAULT_HOMEPAGE_PLAN.proofKey,  // "proof_default"
    ctaKey:   DEFAULT_HOMEPAGE_PLAN.ctaKey,    // "cta_default"
  };
  const { plan: gatedPlan, gating: adaptiveGating, anySlotGated, gatingSummary } =
    (scenarioOverrides || experimentChallenger)
      ? {
          plan:          experience.plan,
          gating:        { cta: true, proof: true, hero: true, theme: true, blockedReasons: [] },
          anySlotGated:  false,
          gatingSummary: experimentChallenger
            ? "Plan experiment challenger active — confidence gating bypassed."
            : "Scenario mode active — confidence gating bypassed.",
        }
      : applyConfidenceGating(
          experience.plan,
          journeyForGating,
          defaultPlan,
          // A rule that rests only on facts of the visit (where the visitor came
          // from, the time, the entry page, the recognised company, the place)
          // is as certain on the first page view as later, so its slots pass
          // the gate. Behaviour stays gated. See decision/arrival-rule.ts.
          arrivalPlanOf(
            rulesProvider.lastMatchedRuleId
              ? tenantRulesConfig?.rules?.find((r) => r.id === rulesProvider.lastMatchedRuleId)
              : null,
          ),
        );

  if (anySlotGated) {
    // Save the pre-gating keys so we know which slots actually changed.
    const prePlan = experience.plan;
    experience.plan = gatedPlan;

    // The composer fetched CMS content for the original plan keys BEFORE gating
    // ran.  Now that gating has replaced one or more keys, we must re-fetch the
    // CMS content for those slots — otherwise the page renders the old content
    // even though experience.plan now points to the fallback keys.
    const heroChanged  = gatedPlan.heroKey  !== prePlan.heroKey;
    const proofChanged = gatedPlan.proofKey !== prePlan.proofKey;
    const ctaChanged   = gatedPlan.ctaKey   !== prePlan.ctaKey;

    if (heroChanged || proofChanged || ctaChanged) {
      const [newHero, newProof, newCta] = await Promise.all([
        heroChanged  ? cmsProvider.getHeroVariant(gatedPlan.heroKey)   : Promise.resolve(null),
        proofChanged ? cmsProvider.getProofVariant(gatedPlan.proofKey) : Promise.resolve(null),
        ctaChanged   ? cmsProvider.getCTAVariant(gatedPlan.ctaKey)     : Promise.resolve(null),
      ]);
      if (newHero)  experience.hero  = newHero;
      if (newProof) experience.proof = newProof;
      if (newCta)   experience.cta   = newCta;
    }
  }

  // ── AI metadata ───────────────────────────────────────────────────────────
  const aiMeta: AiDecisionMeta | null =
    decisionProvider instanceof AiDecisionProvider ? decisionProvider.lastDecisionMeta : null;

  const aiPromptPayload: { userPrompt: string; signalCount: number } | null =
    decisionProvider instanceof AiDecisionProvider ? decisionProvider.lastPromptPayload : null;

  // ── Tenant features ───────────────────────────────────────────────────────
  const tenantFeatures = getTenantFeatures(tenant);

  // ── CMS sections + block gating ───────────────────────────────────────────
  const homeSections       = homePage?.sections ?? [];
  const enabledContextBlocks = getEnabledContextBlocks(tenant);
  const filteredSections     = filterSectionsByTenant(homeSections, tenant);

// ── Theme ─────────────────────────────────────────────────────────────────
  const _mcThemeCookieRe = new RegExp(`(?:^|;\\s*)${THEME_SESSION_COOKIE}=([^;]+)`);
  const _mcThemeRaw      = cookieHeader
    ? _mcThemeCookieRe.exec(cookieHeader)?.[1] ?? null
    : null;
  const activeThemeKey: ThemePresetKey | null =
    _mcThemeRaw && isThemePresetKey(_mcThemeRaw) ? (_mcThemeRaw as ThemePresetKey) : null;

  const resolvedTheme     = resolveThemeForTenant(tenant, activeThemeKey);
  const themeOverrideCount = Object.keys(
    resolvedThemeToCSS(resolvedTheme) ? resolvedTheme.vars : {},
  ).length;

  // ── Cache metadata ────────────────────────────────────────────────────────
  const cmsCacheStats    = getCmsCacheStats();
  const decisionPlanMeta = getDecisionPlanMeta(sessionId);
  const isDev            = process.env.NODE_ENV === "development";

  // ── Page config (used by homepage TemplateRenderer) ───────────────────────
  const { pageConfig, contextData } = buildHomepagePageConfig(
    experience,
    filteredSections,
    enabledContextBlocks,
    homePage
      ? { title: homePage.title, seoTitle: homePage.seoTitle, seoDescription: homePage.seoDescription }
      : undefined,
  );

  // ── Return all computed data ───────────────────────────────────────────────
  return {
    // Request / session
    sessionId,
    // Billing — the caller passes these straight to recordPersonalizedSession so
    // it does not re-query what we already know. personalizationGroup is
    // "capped" when the monthly bundle ran out (see lib/lead-base/holdout.ts).
    // Bill on webSessionId, never sessionId: one visit = one contextual session.
    webSessionId,
    // Whether this visitor may be written to analytics: consent for analytics,
    // and a persistent session id to hang the rows on (without personalization
    // consent the id above is a throwaway "anon_…" that no table accepts).
    //
    // Not under a scenario. The caller writes the session row from `input`
    // (source, device, visit type and UTM values, all of which a preset
    // overrides, in a row that is written once and never corrected) and logs
    // the variants a preset forced as if a visitor had earned them.
    analyticsAllowed: consent.analytics && consent.personalization && !scenarioOverrides,
    sessionCap,
    // A keep-warm ping, proven by its header. The caller counts no session
    // and writes no analytics for it.
    isWarmup,
    // A bot by User-Agent, the same verdict that forced the default plan
    // above. The caller counts no session for it.
    isUaBot,
    personalizationGroup,
    // Experiment
    appliedExperiment,
    experimentChallenger,
    locale,
    hostHeader: h.get("host"),
    isDev,

    // Tenant
    tenantConfig,
    devTenantOverride,
    devOverrideSource,
    tenant,
    tenantFeatures,

    // Debug visibility
    debugOverlayEnabled,
    debugLevel,

    // History / scenario
    history,
    realHistory,
    effectiveHistory,
    scenarioOverrides,

    // Decision context
    input,      // effective (post-scenario)
    rawInput,   // pre-scenario (for debug diff)

    // Experience
    experience,
    composed,
    gatedPlan,
    adaptiveGating,
    anySlotGated,
    gatingSummary,

    // AI
    aiConfig,
    aiMeta,
    aiPromptPayload,

    // CMS
    homePage,
    cmsFallbackKeys,
    filteredSections,
    enabledContextBlocks,

    // Debug data
    capturedDebugInfo,
    contextSnapshot,
    journeyDebugEvents,
    leadinfoDebugInfo,
    ga4HistoryDebugInfo,
    billingClient,

    // Theme
    resolvedTheme,
    themeOverrideCount,
    activeThemeKey,

    // Cache
    cmsCacheStats,
    decisionPlanMeta,

    // Visibility helpers (re-exported for debug panels)
    CMS_CACHE_ENABLED,
    CMS_CACHE_TTL_MS,
    DECISION_CACHE_ENABLED,
    DECISION_CACHE_TTL_MS,
    SESSION_TTL_MS,
    SESSION_STALE_GRACE_MS,
    SANITY_REVALIDATE_SECONDS,

    // Page config (homepage only)
    pageConfig,
    contextData,

    // For resolveContextBlockVariant display in debug
    resolveContextBlockVariant,
  };
}

/** Convenience type — use to annotate the result anywhere you need it */
export type HomepagePipelineResult = Awaited<ReturnType<typeof runHomepagePipeline>>;
