/**
 * RulesDecisionProvider
 *
 * Resolves homepage plans from runtime-editable rules stored in
 * decision/rules/runtime-rules.json.
 *
 * ─── Evaluation pipeline ─────────────────────────────────────────────────────
 *
 *   1. Load rules from runtime-rules.json; fall back to SEED_RULES_CONFIG if
 *      the file is absent or fails validation.
 *   2. Sort compiled HomepageRules by priority (ascending).
 *   3. Iterate rules in priority order; return the plan of the first match.
 *   4. Return the stored defaultPlan when no rule matches.
 *
 * ─── Resilience layers ───────────────────────────────────────────────────────
 *
 *   Condition-level (evaluateCondition in stored-rule.ts)
 *     A field resolver that throws returns false for that leaf only; sibling
 *     OR branches are still evaluated.  An unknown field key also returns false
 *     with a logged warning.  Under normal operation, evaluateCondition never
 *     throws to its caller.
 *
 *   Rule-level (evaluateRules, this file)
 *     Each call to rule.match() is wrapped in try/catch.  This catches any
 *     error from hardcoded HomepageRule predicates (homepage-rules.ts) that
 *     bypass evaluateCondition, as well as any unexpected error that somehow
 *     escapes the condition-level handlers.  A throwing rule is skipped rather
 *     than aborting the evaluation loop.
 *
 *   Provider-level (getHomepagePlan, this file)
 *     An outer try/catch ensures the provider never rejects — it returns
 *     DEFAULT_HOMEPAGE_PLAN on any catastrophic failure (e.g. all rules throw,
 *     corrupt seed config, out-of-memory).
 *
 * ─── Context enrichment ──────────────────────────────────────────────────────
 *
 *   DecisionInput is widened to RuleEvaluationContext before evaluation.
 *   RuleEvaluationContext adds optional page-level fields (pathname, tenantId,
 *   pageType, templateKey).  Callers that want pathname-based or tenant-based
 *   rules can pass a RuleEvaluationContext — it extends DecisionInput and is
 *   accepted transparently.  Callers that pass a plain DecisionInput get the
 *   optional fields as undefined, which every field resolver handles gracefully.
 *
 * ─── Debug trace (development only) ─────────────────────────────────────────
 *
 *   In non-production environments, evaluateRules generates a RuleEvalTrace
 *   for every rule the engine touches.  These traces are emitted via
 *   logger.debug() so they appear in the dev terminal but never in production
 *   logs.
 *
 *   Per-rule trace log format:
 *
 *     Skipped rule  — compact single-line conditionSummary only; low noise.
 *     Matched rule  — full conditionDetail tree; enough to answer
 *                     "why did this rule fire?"
 *
 *   Example output for a matched two-condition group rule:
 *     [decision] Rule matched (priority 10) {
 *       ruleId: "homepage.google_mobile",
 *       ruleLabel: "Google on mobile",
 *       conditionSummary: "(Traffic source equals google AND Device type equals mobile) → ✓",
 *       conditionDetail: { kind: "group", logic: "and", matched: true, children: [...] },
 *       plan: { heroKey: "...", proofKey: "...", ctaKey: "..." }
 *     }
 *
 *   Example output for a skipped rule:
 *     [decision] Rule skipped (priority 5) {
 *       ruleId: "homepage.returning_cta_clicked",
 *       ruleLabel: "Returning visitor — CTA previously clicked",
 *       conditionSummary: "Returning visitor — CTA previously clicked → ✗"
 *     }
 *
 * ─── Fallback order ──────────────────────────────────────────────────────────
 *
 *   1. Valid runtime rules from runtime-rules.json (source: "runtime")
 *   2. Seed rules compiled from SEED_RULES_CONFIG   (source: "seed")
 *   3. DEFAULT_HOMEPAGE_PLAN                         (provider-level catch)
 */

import fs from "fs";
import path from "path";
import type { ExperiencePlan, DecisionInput } from "../types";
import type { DecisionProvider } from "./decision-provider";
import { DEFAULT_HOMEPAGE_PLAN, type HomepageRule } from "../rules/homepage-rules";
import {
  compileStoredRule,
  validateStoredConfig,
  SEED_RULES_CONFIG,
  type StoredRulesConfig,
  type StoredRule,
  type RuleContextWrite,
  type StoredPlan,
} from "../rules/stored-rule";
import type { RuleEvaluationContext } from "../rules/field-registry";
import type { ConsentState } from "@/tracking/consent-types";
import { extractSelectedPayload, extractBaseContext, type PayloadSourceContext } from "@/lib/webhooks/payload-fields";
import {
  generateRuleTrace,
  ruleTraceToLogMeta,
  summariseTrace,
  collectMatchedContextIds,
  type RuleEvalTrace,
} from "../rules/rule-trace";
import { logger } from "@/lib/logger";

// ── Trace guard ────────────────────────────────────────────────────────────────

/**
 * Condition trace generation is gated behind this flag.
 *
 * logger.debug() already suppresses output in production, but the guard also
 * prevents the diagnostic tree-walk CPU cost on every production request.
 * Flip to true in any environment to enable per-request traces.
 */
const TRACE_ENABLED = process.env.NODE_ENV !== "production";

// ── Rules path ─────────────────────────────────────────────────────────────────

const RULES_PATH = path.join(
  process.cwd(),
  "decision",
  "rules",
  "runtime-rules.json",
);

// ── Rule loading ──────────────────────────────────────────────────────────────

/**
 * Build the compiled rule set from a StoredRulesConfig.
 *
 * Returns a `storedRuleMap` (ruleId → StoredRule) alongside the compiled
 * HomepageRules.  The map gives the trace machinery access to the raw
 * RuleCondition descriptors without adding a dependency between HomepageRule
 * and the stored-rule types (which would create a circular import).
 */
function buildFromConfig(config: StoredRulesConfig, source: "db" | "runtime" | "seed"): {
  rules:          HomepageRule[];
  webhookRules:   HomepageRule[];
  highlightRules: HomepageRule[];
  storedRuleMap:  ReadonlyMap<string, StoredRule>;
  defaultPlan:    ExperiencePlan;
  rulesEnabled:   boolean;
  source:         "db" | "runtime" | "seed";
} {
  const sorted = [...config.rules].sort((a, b) => a.priority - b.priority);
  // Webhook-only rules are pulled OUT of variant resolution entirely: they never
  // enter the first-match pass or context writes, so the variant decision is
  // exactly what it was before this rule existed. They fire in an independent
  // pass (see getHomepagePlan). A webhook-only rule without a webhook url is a
  // no-op and is simply not compiled into either set.
  //
  // Highlight-only rules leave the variant pass the same way: they only choose
  // plan.highlightKey, in their own first-match pass after the winner is known.
  // Theme-only rules leave it too: the theme decision reads them from the
  // config directly, so they switch the theme without serving content.
  const variant   = sorted.filter((r) => r.webhookOnly !== true && r.highlightOnly !== true && r.themeOnly !== true);
  const webhook   = sorted.filter((r) => r.webhookOnly === true && !!r.plan.webhook?.url);
  const highlight = sorted.filter((r) => r.highlightOnly === true && !!r.plan.highlightKey);
  return {
    rules:          variant.map(compileStoredRule),
    webhookRules:   webhook.map(compileStoredRule),
    highlightRules: highlight.map(compileStoredRule),
    storedRuleMap: new Map(sorted.map((r) => [r.id, r])),
    defaultPlan:   { ...config.defaultPlan },
    rulesEnabled:  config.rulesEnabled !== false,   // default true when absent
    source,
  };
}

/**
 * Load, validate, and compile the runtime rules from the JSON file.
 * Falls back to SEED_RULES_CONFIG when the file is absent or invalid.
 */
function buildRuntimeRules(): {
  rules:          HomepageRule[];
  webhookRules:   HomepageRule[];
  highlightRules: HomepageRule[];
  storedRuleMap:  ReadonlyMap<string, StoredRule>;
  defaultPlan:    ExperiencePlan;
  rulesEnabled:   boolean;
  source:         "db" | "runtime" | "seed";
} {
  try {
    const raw       = fs.readFileSync(RULES_PATH, "utf8");
    const candidate = JSON.parse(raw) as unknown;
    const errors    = validateStoredConfig(candidate);

    if (errors.length === 0) {
      return buildFromConfig(candidate as StoredRulesConfig, "runtime");
    }

    logger.warn("[decision] runtime-rules.json invalid — falling back to seed rules", {
      errors: errors.map((e) => `${e.field}: ${e.message}`),
    });
  } catch (err) {
    logger.warn("[decision] Failed to read runtime-rules.json — falling back to seed rules", {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return buildFromConfig(SEED_RULES_CONFIG, "seed");
}

// ── Compiled-rules cache ────────────────────────────────────────────────────────
//
// The provider is constructed per request (homepage pipeline, cms-page-decision,
// snippet/decide), and getHomepagePlan used to compile ALL rules every call.
// Compilation is deterministic and depends only on the StoredRulesConfig, so the
// compiled result is cached module-level, keyed on tenant + config VERSION
// (updatedAt, or a stable hash when absent), and reused across requests.
//
//   - Validation stays at SAVE time (saveTenantRulesAction / loadTenantRulesConfig)
//     — never in this hot path.
//   - A new config version (a save bumps updatedAt) is a cache miss → recompile.
//   - Bounded LRU so many tenants/versions can't grow it without limit.
//   - The compiled objects are only READ during evaluation; the default plan is
//     cloned on return so a cached object can never be mutated across requests.

interface CompiledRules {
  rules:         HomepageRule[];
  webhookRules:  HomepageRule[];
  highlightRules: HomepageRule[];
  storedRuleMap: ReadonlyMap<string, StoredRule>;
  defaultPlan:   ExperiencePlan;
  rulesEnabled:  boolean;
  source:        "db" | "runtime" | "seed";
}

const COMPILE_CACHE_MAX = 200;
const compileCache = new Map<string, CompiledRules>();
let compileCount = 0;

/** Stable non-crypto hash of a config, used only when `updatedAt` is absent. */
function stableConfigHash(config: StoredRulesConfig): string {
  const s = JSON.stringify(config);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `h${(h >>> 0).toString(36)}:${s.length}`;
}

function cacheGetOrBuild(key: string, build: () => CompiledRules): CompiledRules {
  const hit = compileCache.get(key);
  if (hit) {
    // LRU touch: re-insert so it becomes the most-recently-used.
    compileCache.delete(key);
    compileCache.set(key, hit);
    return hit;
  }
  const built = build();
  compileCount++;
  compileCache.set(key, built);
  // Evict the oldest entries beyond the cap (Map preserves insertion order).
  while (compileCache.size > COMPILE_CACHE_MAX) {
    const oldest = compileCache.keys().next().value as string | undefined;
    if (oldest === undefined) break;
    compileCache.delete(oldest);
  }
  return built;
}

/** runtime-rules.json version marker (mtime), so a dev edit invalidates the cache. */
function runtimeRulesVersion(): string {
  try { return String(fs.statSync(RULES_PATH).mtimeMs); } catch { return "0"; }
}

/** Get the compiled rules for this config version, compiling only on a miss. */
function getCompiledRules(
  storedConfig: StoredRulesConfig | undefined,
  tenantId:     string | undefined,
): CompiledRules {
  if (storedConfig) {
    const version = storedConfig.updatedAt ?? stableConfigHash(storedConfig);
    return cacheGetOrBuild(`db:${tenantId ?? "-"}:${version}`, () => buildFromConfig(storedConfig, "db"));
  }
  return cacheGetOrBuild(`runtime:${runtimeRulesVersion()}`, buildRuntimeRules);
}

/** Test hook: how many times rules were actually compiled (cache misses). */
export function __getRuleCompileCount(): number { return compileCount; }
/** Test hook: clear the compiled-rules cache + reset the compile counter. */
export function __resetRuleCompileCache(): void { compileCache.clear(); compileCount = 0; }

// ── Provider ──────────────────────────────────────────────────────────────────

export class RulesDecisionProvider implements DecisionProvider {
  /**
   * Optional pre-loaded StoredRulesConfig to use instead of the JSON file.
   *
   * When supplied (e.g. from the DB-backed tenant rules), the provider skips
   * the runtime-rules.json read entirely and compiles from this config.
   * This is the mechanism that makes per-tenant rules + enabled flags work.
   *
   * When omitted (legacy path), the provider reads from runtime-rules.json as
   * before — backward compatible with existing callsites that pass no args.
   */
  private readonly _storedConfig: StoredRulesConfig | undefined;

  /**
   * When true, skip rule evaluation entirely and return the tenant's defaultPlan
   * — the same outcome as the tenant-level `rulesEnabled: false` switch.
   *
   * Used for visitors past the monthly session cap. Emptying audience segments
   * (what the holdout does) is NOT enough there: the rules engine still adapts on
   * source, device and visit type, so a Google visitor would keep getting the
   * Google hero. That is the product, delivered for free, to a tenant whose
   * bundle has run out.
   *
   * Separate from _storedConfig.rulesEnabled on purpose: that is the tenant's own
   * setting and must not be overwritten by a billing state.
   */
  private readonly _forceDefaultPlan: boolean;

  /**
   * Optional tenant id. When set, each rule match is recorded (fire-and-forget)
   * to the rule-fire log for the "do the rules actually fire" diagnostic. When
   * omitted (e.g. benchmarks, file-based runtime), no fire is recorded.
   */
  private readonly _tenantId: string | undefined;

  /**
   * Optional session id. When set together with a tenantId, sticky context
   * writes collected during phase A of evaluation are persisted to
   * visitor_behavior_state.rule_context (fire-and-forget). When omitted (e.g.
   * benchmarks, file-based runtime), no context is persisted.
   */
  private readonly _sessionId: string | undefined;

  /**
   * Optional visitor consent. Used only to gate the CONFIGURABLE webhook payload
   * fields (firmographic/scoring/person) — never the decision. When omitted, only
   * the anonymous base payload plus context-gated fields are sent (privacy-first).
   */
  private readonly _consent: ConsentState | undefined;

  constructor(
    storedConfig?:    StoredRulesConfig,
    forceDefaultPlan = false,
    tenantId?:        string,
    sessionId?:       string,
    consent?:         ConsentState,
  ) {
    this._storedConfig     = storedConfig;
    this._forceDefaultPlan = forceDefaultPlan;
    this._tenantId         = tenantId;
    this._sessionId        = sessionId;
    this._consent          = consent;
  }

  /**
   * The rule that matched on the most recent getHomepagePlan() call.
   *
   * Reset to null at the start of each call and populated when a rule fires.
   * Null when no rule matched (default plan was used) or before the first call.
   *
   * Read by buildDecisionTrace() to populate DecisionTrace.matchedRule.
   */
  public lastMatchedRuleInfo: {
    ruleId:            string;
    ruleLabel:         string;
    priority:          number;
    packId?:           string;
    precedenceLevel?:  string;
    matchedContextIds: string[];
  } | null = null;

  /**
   * Convenience getter: the rule ID that matched on the most recent call, or
   * null when no rule matched / before the first call.
   *
   * Used by ExperimentDecisionProvider to look up plan experiments for the
   * matched rule without needing to read the full lastMatchedRuleInfo object.
   */
  get lastMatchedRuleId(): string | null {
    return this.lastMatchedRuleInfo?.ruleId ?? null;
  }

  /**
   * Context IDs that were active (matched true) on the most recent call.
   *
   * Collected from the matched rule's trace; empty when no rule matched or
   * when the winning rule had no ContextCondition leaves.
   * Exposed for debug panels that want to display "active contexts".
   */
  public lastMatchedContextIds: string[] = [];

  /**
   * Whether the rules engine was enabled for the most recent call.
   *
   * true  — rules were evaluated normally.
   * false — the tenant-level master switch was off; all rules were skipped.
   * null  — before the first call.
   *
   * Exposed for debug panels and DecisionTrace enrichment.
   */
  public lastRulesEnabled: boolean | null = null;

  /**
   * IDs of rules skipped on the most recent call because rule.enabled === false.
   * Empty array when no individually-disabled rules were encountered.
   * Exposed for debug visibility.
   */
  public lastDisabledRuleIds: string[] = [];

  /**
   * Sticky context writes applied in phase A of the most recent call ("regels
   * die context schrijven"). Empty when no rule wrote sticky context. Persisted
   * fire-and-forget when a sessionId + tenantId are available; also exposed for
   * debug panels and tests.
   */
  public lastStickyContextWrites: RuleContextWrite[] = [];

  /**
   * IDs of the tag-only rules that matched (and wrote context) in phase A of
   * the most recent call. They never win the variant; exposed for debug
   * panels and tests.
   */
  public lastTagRuleIds: string[] = [];

  /**
   * ID of the highlight-only rule that set `highlightKey` on the most recent
   * call, or null when none matched. Exposed for debug panels and tests.
   */
  public lastHighlightRuleId: string | null = null;

  /**
   * Fire-once-per-session webhook markers collected during this request's webhook
   * passes. Persisted TOGETHER with the phase-A sticky writes in one flush per
   * request, so the two never race on the rule_context column.
   */
  private _pendingFiredWrites: RuleContextWrite[] = [];

  /**
   * Resolve a homepage ExperiencePlan for the given input.
   *
   * Accepts DecisionInput (the required interface type) or a
   * RuleEvaluationContext (which extends DecisionInput with optional page-level
   * fields).  The optional fields default to undefined when not supplied, and
   * all field resolvers in FIELD_REGISTRY handle that gracefully.
   *
   * Never throws — returns DEFAULT_HOMEPAGE_PLAN on any unrecoverable error.
   */
  async getHomepagePlan(input: DecisionInput): Promise<ExperiencePlan> {
    this.lastMatchedRuleInfo  = null; // reset per-call so stale state never leaks
    this.lastRulesEnabled     = null;
    this.lastDisabledRuleIds  = [];
    this.lastMatchedContextIds = [];
    this.lastStickyContextWrites = [];
    this.lastTagRuleIds = [];
    this.lastHighlightRuleId = null;
    this._pendingFiredWrites = [];

    try {
      // Compiled once per config version and reused across requests (see the
      // compiled-rules cache above). Validation already happened at save time.
      const { rules, webhookRules, highlightRules, storedRuleMap, defaultPlan, rulesEnabled, source } =
        getCompiledRules(this._storedConfig, this._tenantId);

      // ── Tenant-level master switch ──────────────────────────────────────────
      this.lastRulesEnabled = rulesEnabled;

      if (!rulesEnabled || this._forceDefaultPlan) {
        logger.debug("[decision] Rules engine skipped — using default plan", {
          rulesSource: source,
          reason:      !rulesEnabled ? "tenant_disabled" : "session_cap_reached",
        });
        // Clone: the cached defaultPlan object must never be handed out mutable.
        return { ...defaultPlan };
      }

      // Widen to RuleEvaluationContext so compiled predicates (which call
      // evaluateCondition internally) can resolve page-level fields when the
      // caller supplies them.  All new optional fields default to undefined,
      // which every field resolver handles safely.
      const ctx = input as RuleEvaluationContext;

      const matched = this.evaluateRules(ctx, rules, storedRuleMap, source);
      // A "view as" preview is an operator looking, not a visitor: it counts no
      // fires and sends no webhooks.
      const preview = Boolean(ctx.viewAsRuleId);

      // Tag-only rules that matched in phase A count as fired: they did their
      // work (the context write) even though they never pick a variant. This is
      // the meet-eerst counter of spec §9. Same gates as the winner's record.
      if (this._tenantId && !ctx.isBot && !preview && this.lastTagRuleIds.length > 0) {
        const tid = this._tenantId;
        for (const tagRuleId of this.lastTagRuleIds) {
          void import("@/lib/observability/rule-fire-store")
            .then((m) => m.recordRuleFire(tid, tagRuleId))
            .catch(() => { /* pre-migration / no DB: ignore */ });
        }
      }

      // ── Independent webhook pass (webhook-only rules) ─────────────────────────
      //
      // Every ENABLED webhook-only rule whose condition matches fires its webhook,
      // regardless of the variant winner above — they do not compete for the
      // variant. Fire-and-forget, fail-open, same gates as the rule-fire
      // diagnostic (real request, tenant, non-bot). Their matches are also
      // recorded in the rule-fire stats, since they genuinely fired.
      if (this._tenantId && !ctx.isBot && !preview && webhookRules.length > 0) {
        const tid = this._tenantId;
        for (const whRule of webhookRules) {
          if (whRule.enabled === false) continue;
          let hit = false;
          try { hit = whRule.match(ctx); } catch { continue; }
          if (!hit) continue;
          void import("@/lib/observability/rule-fire-store")
            .then((m) => m.recordRuleFire(tid, whRule.id))
            .catch(() => { /* pre-migration / no DB: ignore */ });
          this.fireMatchWebhook(tid, whRule, ctx);
        }
      }

      if (matched) {
        // Pull the raw stored rule to get pack/context metadata for the info object.
        const matchedStored = storedRuleMap.get(matched.id);

        this.lastMatchedRuleInfo = {
          ruleId:            matched.id,
          ruleLabel:         matched.label,
          priority:          matched.priority,
          packId:            matchedStored?.packId,
          precedenceLevel:   matchedStored?.precedenceLevel,
          matchedContextIds: this.lastMatchedContextIds,
        };

        // Rule-fire diagnostic: record which rule fired (fire-and-forget, never
        // awaited, never throws). Only when a tenantId is supplied. Dynamically
        // imported so the pure engine (and benchmarks) stay decoupled from the DB.
        // Bots (UA-bot OR cloud IP, i.e. ctx.isBot) are excluded so they never
        // pollute the rule-fire measurement (spec §6).
        if (this._tenantId && !ctx.isBot && !preview) {
          const tid = this._tenantId;
          void import("@/lib/observability/rule-fire-store")
            .then((m) => m.recordRuleFire(tid, matched.id))
            .catch(() => { /* pre-migration / no DB: ignore */ });

          // Inline webhook on the WINNING variant rule ("combine variant +
          // webhook" case): fire it when the rule that set the variant also
          // carries a plan.webhook. Independent webhook-only rules fire in a
          // separate pass above. No-op when the winner has no webhook.
          this.fireMatchWebhook(tid, matched, ctx);
        }

        const plan: ExperiencePlan = {
          ...matched.plan,
          reason: matched.reason,
        };
        this.flushRuleContextWrites();
        return this.withHighlight(plan, highlightRules, ctx);
      }

      logger.debug("[decision] No rule matched — using default plan", {
        rulesSource: source,
        source:      input.source,
        device:      input.device,
        visitType:   input.visitType,
      });

      // Clone: never hand out the cached defaultPlan object mutable.
      this.flushRuleContextWrites();
      return this.withHighlight({ ...defaultPlan }, highlightRules, ctx);
    } catch (err) {
      logger.error("[decision] Unexpected error during rule evaluation", {
        error:  err instanceof Error ? err.message : String(err),
        source: input.source,
      });

      return DEFAULT_HOMEPAGE_PLAN;
    }
  }

  /**
   * The highlight pass: the first enabled highlight-only rule (by priority)
   * whose condition matches sets `highlightKey` on the plan. It runs after the
   * variant winner is known and never changes the hero, proof or cta. A rule
   * that throws is skipped. Without a match the plan has no highlightKey, also
   * when the winner carried one.
   */
  private withHighlight(
    plan:           ExperiencePlan,
    highlightRules: readonly HomepageRule[],
    ctx:            RuleEvaluationContext,
  ): ExperiencePlan {
    const { highlightKey: _ignored, ...rest } = plan;
    for (const rule of highlightRules) {
      if (rule.enabled === false) continue;
      let hit = false;
      try { hit = rule.match(ctx); } catch { continue; }
      if (!hit) continue;
      const key = rule.plan.highlightKey;
      if (!key) continue;
      this.lastHighlightRuleId = rule.id;
      if (this._tenantId && !ctx.isBot) {
        const tid = this._tenantId;
        void import("@/lib/observability/rule-fire-store")
          .then((m) => m.recordRuleFire(tid, rule.id))
          .catch(() => { /* pre-migration / no DB: ignore */ });
      }
      return { ...rest, highlightKey: key };
    }
    this.lastHighlightRuleId = null;
    return rest;
  }

  /**
   * Fire a rule's outbound webhook for a match (fire-and-forget, fail-open).
   *
   * Shared by two callers: the variant WINNER that carries an inline webhook
   * ("combine variant + webhook") and each matching webhook-only rule in the
   * independent pass. No-op when the rule has no webhook url. Dynamically imports
   * the sender so the pure engine stays decoupled from the network layer. Never
   * blocks, retries, or affects the decision.
   */
  private fireMatchWebhook(
    tenantId: string,
    rule:     HomepageRule,
    ctx:      RuleEvaluationContext,
  ): void {
    const plan = rule.plan as StoredPlan;
    const webhookUrl = plan.webhook?.url;
    if (!webhookUrl) return;

    // Fire-once-per-session: deliver at most once per visitor session. Dedup via
    // a reserved rule_context marker (`__wh:<ruleId>`) that rides the existing
    // sticky-write persistence — no new column, no migration. The marker is
    // recorded on the pending batch and flushed once per request (single writer)
    // so it never races the phase-A sticky writes. Default off → per-pageview.
    // Degrades to per-pageview when no sessionId is available (marker not persisted).
    if (plan.webhook?.fireOncePerSession === true) {
      const firedKey = `__wh:${rule.id}`;
      if (ctx.ruleContext?.[firedKey] === true) return; // already fired this session
      if (ctx.ruleContext) ctx.ruleContext[firedKey] = true; // in-request dedup
      this._pendingFiredWrites.push({ key: firedKey, value: true, sticky: true, monotone: true });
    }

    const payloadCtx = ctx as unknown as PayloadSourceContext;

    // Always-sent non-PII context slice (source, device, visitType, pathname,
    // referrerDomain, utmSource, utmCampaign, audienceSegments) — operators get
    // these without ticking a payload field.
    const baseContext = extractBaseContext(payloadCtx);

    // Configurable payload: the operator-selected lead-base/context fields the
    // visitor's consent permits. Context fields already in baseContext are
    // dropped here so nothing is delivered twice (or under a different name).
    const selected = extractSelectedPayload(payloadCtx, plan.webhook?.payloadFields, this._consent);
    const fields = Object.fromEntries(
      Object.entries(selected).filter(([k]) => !(k in baseContext)),
    );

    void import("@/lib/webhooks/fire-rule-webhook")
      .then((m) => m.fireRuleWebhook(webhookUrl, {
        tenantId,
        rule: { id: rule.id, label: rule.label, priority: rule.priority },
        ...(Object.keys(fields).length ? { fields } : {}),
        // Variant keys are present for combine rules and absent for webhook-only
        // rules — include only what the plan actually carries.
        plan: {
          ...(plan.heroKey  ? { heroKey:  plan.heroKey }  : {}),
          ...(plan.proofKey ? { proofKey: plan.proofKey } : {}),
          ...(plan.ctaKey   ? { ctaKey:   plan.ctaKey }   : {}),
          ...(plan.themeKey ? { themeKey: plan.themeKey } : {}),
          ...(plan.themePresetId ? { themePresetId: plan.themePresetId } : {}),
        },
        context: baseContext,
      }, { secret: plan.webhook?.secret ?? null }))
      .catch(() => { /* delivery is best-effort */ });
  }

  /**
   * Iterate compiled rules in priority order and return the first that matches.
   *
   * ─── Match logic ───────────────────────────────────────────────────────────
   *
   *   Each call to rule.match() is individually guarded:
   *   - For compiled StoredRules, match() delegates to evaluateCondition(),
   *     which handles per-condition errors internally and never throws.
   *   - For hardcoded HomepageRule predicates (homepage-rules.ts), any
   *     exception is caught here, logged with the rule ID, and the rule is
   *     skipped so evaluation continues with the next candidate.
   *
   * ─── Trace logic (dev only) ────────────────────────────────────────────────
   *
   *   When TRACE_ENABLED is true, a RuleEvalTrace is generated for every rule
   *   the engine evaluates (regardless of whether it matched).  Traces are
   *   emitted via logger.debug():
   *
   *   - Skipped rules: compact one-liner (conditionSummary only).
   *     This keeps the dev terminal readable — skipped rules are expected.
   *
   *   - Matched rule: full structured trace (conditionSummary + conditionDetail)
   *     so the developer can see exactly why the rule fired and what field
   *     values were compared.
   *
   *   Trace failures are swallowed without affecting the match result — they
   *   are surfaced as a separate debug entry so the developer knows tracing
   *   partially failed without masking the actual evaluation outcome.
   *
   * Returns null when no rule matches, signalling that the default plan should
   * be used.
   */
  private evaluateRules(
    ctx:          RuleEvaluationContext,
    rules:        readonly HomepageRule[],
    storedRuleMap: ReadonlyMap<string, StoredRule>,
    rulesSource:  "db" | "runtime" | "seed",
  ): HomepageRule | null {
    // ── Phase A: context writes (regels die context schrijven, §5) ─────────────
    //
    // Apply setContext from every matching rule, in priority order, mutating the
    // overlay so later rules in this pass (and phase B's variant choice) see the
    // writes. These rules do NOT stop evaluation. Sticky writes are collected for
    // persistence; non-sticky writes live only within this request.
    //
    // The returned map holds the phase-A verdict of every rule that carries
    // setContext. Phase B reuses it instead of re-evaluating that rule against
    // the overlay it may have just written itself: a rule with
    // `flag X not_exists` + `setContext X` would otherwise match in A, write X,
    // and fail its own condition in B. Each writing rule is judged against the
    // writes of HIGHER-priority rules only, which is also what decided whether
    // its own writes were applied.
    const phaseAVerdicts = this.applyContextWrites(ctx, rules, storedRuleMap);

    // ── "View as" preview from the admin ───────────────────────────────────────
    // The operator asked to see the page as this rule's audience: serve it as if
    // it matched, even when it is switched off (its texts are what is checked).
    // Only a scenario cookie sets this, so real visitors never get here.
    if (ctx.viewAsRuleId) {
      const forced = rules.find((r) => r.id === ctx.viewAsRuleId && r.tagOnly !== true);
      if (forced) return forced;
    }

    // ── Phase B: variant selection (first-match-by-priority) ───────────────────
    for (const rule of rules) {
      // ── Per-rule enabled check ──────────────────────────────────────────────
      if (rule.enabled === false) {
        this.lastDisabledRuleIds.push(rule.id);
        logger.debug(`[decision] Rule disabled (priority ${rule.priority}) — skipping`, {
          ruleId:    rule.id,
          ruleLabel: rule.label,
          rulesSource,
        });
        continue;
      }

      // Tag-only rules wrote their context in phase A and never compete for
      // the variant, so lower-priority variant rules still get their turn.
      if (rule.tagOnly === true) continue;

      // ── Evaluate the rule (critical path) ──────────────────────────────────
      let matched = false;

      try {
        const verdict = phaseAVerdicts.get(rule.id);
        matched = verdict !== undefined ? verdict : rule.match(ctx);
      } catch (predicateError) {
        logger.warn("[decision] Rule predicate threw — skipping rule", {
          ruleId:    rule.id,
          ruleLabel: rule.label,
          error:
            predicateError instanceof Error
              ? predicateError.message
              : String(predicateError),
        });
        continue;
      }

      // ── Diagnostic trace (dev only, non-critical) ───────────────────────────
      if (TRACE_ENABLED) {
        this.traceRule(rule, matched, ctx, storedRuleMap, rulesSource);
      }

      if (matched) return rule;
    }

    return null;
  }

  /**
   * Phase A of evaluation — apply context writes from every matching rule.
   *
   * The overlay (`ctx.ruleContext`) is cloned to a mutable object so writes are
   * visible to later rules in this pass without mutating the persisted journey
   * state. For each enabled rule that matches AND carries `setContext`, its
   * writes are applied in order:
   *   - monotone write → skipped when the key already has a value (write-once).
   *   - otherwise       → last-write-wins.
   * Sticky writes (sticky !== false) are collected and persisted fire-and-forget.
   *
   * Also seeds the sticky `__entryPath` on the first view (when the overlay has
   * none yet and a pathname is known) so later views can read entryPath (§6).
   *
   * Returns the match verdict (rule id → matched) of every rule evaluated here,
   * i.e. every enabled rule carrying setContext whose predicate did not throw.
   * Phase B reuses these verdicts so a rule is never judged against its own
   * writes.
   */
  private applyContextWrites(
    ctx:           RuleEvaluationContext,
    rules:         readonly HomepageRule[],
    storedRuleMap: ReadonlyMap<string, StoredRule>,
  ): Map<string, boolean> {
    const verdicts = new Map<string, boolean>();
    // Clone so phase-A writes never mutate the persisted JourneyState.ruleContext.
    const overlay: Record<string, string | number | boolean> = { ...(ctx.ruleContext ?? {}) };
    ctx.ruleContext = overlay;

    const sticky: RuleContextWrite[] = [];

    const applyWrite = (w: RuleContextWrite): void => {
      const exists = Object.prototype.hasOwnProperty.call(overlay, w.key);
      if (w.monotone && exists) return; // write-once — never overwrite
      overlay[w.key] = w.value;
      if (w.sticky !== false) sticky.push(w);
    };

    // Seed the sticky landing page (write-once) before rule writes.
    if (typeof ctx.pathname === "string" && ctx.pathname !== "" &&
        !Object.prototype.hasOwnProperty.call(overlay, "__entryPath")) {
      applyWrite({ key: "__entryPath", value: ctx.pathname, sticky: true, monotone: true });
    }

    for (const rule of rules) {
      if (rule.enabled === false) continue; // phase B logs disabled rules
      // setContext lives on the raw StoredRule (HomepageRule.plan is narrowed).
      // Hardcoded HomepageRule predicates are absent from the map → no writes.
      const writes = storedRuleMap.get(rule.id)?.plan.setContext;
      if (!writes || writes.length === 0) continue;

      let matched = false;
      try {
        matched = rule.match(ctx);
      } catch {
        // A throwing predicate is skipped here; phase B logs it.
        continue;
      }
      verdicts.set(rule.id, matched);
      if (!matched) continue;

      for (const w of writes) applyWrite(w);
      if (rule.tagOnly === true) this.lastTagRuleIds.push(rule.id);
    }

    this.lastStickyContextWrites = sticky;
    // Persisted later via flushRuleContextWrites() — combined with any
    // fire-once webhook markers into a SINGLE rule_context write per request.
    return verdicts;
  }

  /**
   * Persist sticky context writes to visitor_behavior_state.rule_context.
   *
   * Fire-and-forget, never awaited, never throws — mirrors the rule-fire
   * recorder. Dynamically imported so the pure engine (and benchmarks) stay
   * decoupled from the DB. No-op unless both a sessionId and tenantId are set.
   */
  private persistStickyWrites(writes: readonly RuleContextWrite[]): void {
    if (writes.length === 0) return;
    if (!this._tenantId || !this._sessionId) return;
    const sid = this._sessionId;
    const tid = this._tenantId;
    void import("@/lib/journey/persist-rule-context")
      .then((m) => m.persistRuleContext(sid, tid, writes))
      .catch(() => { /* pre-migration / no DB: ignore */ });
  }

  /**
   * Persist this request's rule_context writes in a SINGLE call: the phase-A
   * sticky writes plus any fire-once webhook markers collected during the webhook
   * passes. One writer per request avoids racing the rule_context column.
   */
  private flushRuleContextWrites(): void {
    const writes = this._pendingFiredWrites.length > 0
      ? [...this.lastStickyContextWrites, ...this._pendingFiredWrites]
      : this.lastStickyContextWrites;
    this.persistStickyWrites(writes);
  }

  /**
   * Generate and emit a diagnostic trace for one evaluated rule.
   *
   * This method is only called when TRACE_ENABLED is true.  All exceptions
   * are caught — a trace failure must never propagate to the caller.
   *
   * Skipped rules are logged with a compact summary (low noise).
   * The matched rule is logged with the full structured condition tree
   * (complete picture of why it fired).
   */
  private traceRule(
    rule:         HomepageRule,
    matched:      boolean,
    ctx:          RuleEvaluationContext,
    storedRuleMap: ReadonlyMap<string, StoredRule>,
    rulesSource:  "db" | "runtime" | "seed",
  ): void {
    try {
      const stored = storedRuleMap.get(rule.id);

      if (stored) {
        // Compiled stored rule — generate the full condition trace with
        // pack/context/precedence metadata baked in.
        const ruleTrace: RuleEvalTrace = generateRuleTrace(stored, matched, stored.condition, ctx);

        // Accumulate matched context IDs on the provider for debug panels.
        if (matched && ruleTrace.matchedContextIds.length > 0) {
          this.lastMatchedContextIds = [
            ...this.lastMatchedContextIds,
            ...ruleTrace.matchedContextIds,
          ];
        }

        if (matched) {
          // Full detail for the matched rule so the developer can answer
          // "exactly why did this rule fire and what were the field values?"
          logger.debug(`[decision] Rule matched (priority ${rule.priority})`, {
            ...ruleTraceToLogMeta(ruleTrace),
            rulesSource,
            plan: rule.plan,
          });
        } else {
          // Compact summary for skipped rules — readable without being noisy.
          logger.debug(`[decision] Rule skipped (priority ${rule.priority})`, {
            ruleId:           rule.id,
            ruleLabel:        rule.label,
            conditionSummary: summariseTrace(ruleTrace.condition),
            ...(stored.packId ? { packId: stored.packId } : {}),
          });
        }
      } else {
        // Hardcoded HomepageRule predicate (homepage-rules.ts) — no condition
        // descriptor available, so we emit a basic matched / skipped entry.
        const label = matched
          ? `[decision] Rule matched (priority ${rule.priority})`
          : `[decision] Rule skipped (priority ${rule.priority})`;

        logger.debug(label, {
          ruleId:    rule.id,
          ruleLabel: rule.label,
          matched,
          rulesSource,
          ...(matched ? { plan: rule.plan } : {}),
        });
      }
    } catch (traceErr) {
      // Trace generation failed — log a minimal entry so the developer knows
      // something went wrong without masking the underlying evaluation result.
      logger.debug("[decision] Trace generation failed for rule", {
        ruleId: rule.id,
        error:  traceErr instanceof Error ? traceErr.message : String(traceErr),
      });
    }
  }
}
