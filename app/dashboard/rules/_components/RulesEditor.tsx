"use client";

/**
 * RulesEditor
 *
 * Internal UI for inspecting and editing homepage decision rules.
 * Supports creating, editing, reordering, and deleting rules.
 *
 * ─── Field metadata ─────────────────────────────────────────────────────────────
 *
 *   All field labels, valid operators, and allowed values come from
 *   FIELD_REGISTRY (decision/rules/field-registry.ts) - the single source of
 *   truth shared with the validator and the runtime evaluator.
 *
 * ─── Multi-condition model ─────────────────────────────────────────────────────
 *
 *   Internally the editor works with an EditorGroup - a flat list of leaf
 *   conditions (field or named) plus an AND / OR logic selector.
 *
 *   On save the group is serialised back to the most compact RuleCondition:
 *     • 1 leaf  → the leaf itself (preserves backwards-compatibility with
 *                 existing single-condition rules stored before R4)
 *     • 2+ leaves → GroupCondition { type: "group", logic, conditions }
 *
 *   On load any existing RuleCondition is converted to EditorGroup:
 *     • field / named → single-leaf group with logic = "and"
 *     • group         → uses stored logic; only direct field/named children
 *                       are editable (nested sub-groups are silently dropped;
 *                       the flat editor cannot express them)
 *
 * ─── Safety ────────────────────────────────────────────────────────────────────
 *
 *   All variant key selects are bound to the explicit ALLOWED_* constants.
 *   Condition fields, operators, and values are constrained to what the field
 *   registry permits for the selected field.
 *
 *   The final save is validated server-side in saveRulesAction() regardless
 *   of client-side state; the server is the authoritative validator.
 *
 * ─── Persistence ───────────────────────────────────────────────────────────────
 *
 *   Changes are held in local React state until the user clicks "Save changes".
 *   Saving calls saveRulesAction() which writes to decision/rules/runtime-rules.json.
 */

import { SparklesIcon } from "@/components/admin/icons";
import { useState, useCallback, useId, useRef, useEffect, useMemo, createContext, useContext } from "react";
import { isSafeWebhookUrl } from "@/lib/webhooks/webhook-url";
import { PAYLOAD_FIELD_CATALOG } from "@/lib/webhooks/payload-fields";
import {
  saveRulesAction,
  resetRulesAction,
} from "../actions";
import type {
  StoredRulesConfig,
  StoredRule,
  StoredPlan,
  StoredDefaultPlan,
  RuleCondition,
  FieldCondition,
  NamedCondition,
  ContextCondition,
  FlagCondition,
  AttributeCondition,
  RuleContextWrite,
  ConditionField,
  NamedConditionId,
  FieldConditionValue,
} from "@/decision/rules/stored-rule";
import {
  NAMED_CONDITIONS,
  ALLOWED_HERO_KEYS,
  ALLOWED_PROOF_KEYS,
  ALLOWED_CTA_KEYS,
  formatCondition,
} from "@/decision/rules/stored-rule";
import type { VariantCatalogue, VariantEntry, VariantSource } from "@/decision/rules/variant-catalogue";
import { SOURCE_LABELS, buildPlatformCatalogue } from "@/decision/rules/variant-catalogue";
import { analyzeRulesConfig, type RuleFireStat } from "@/decision/rules/config-health";
import { ConfigHealthPanel } from "./ConfigHealthPanel";
import type { AudienceCoverage } from "@/lib/adaptive-blocks/page-audience-matrix";
import { PRESET_PLANS }                           from "@/decision/rules/preset-plans";
import {
  FIELD_REGISTRY,
  FIELD_KEYS_BY_GROUP,
  ALL_FIELD_KEYS,
  FIELD_OPERATORS,
  NO_VALUE_OPERATORS,
  ARRAY_VALUE_OPERATORS,
  NUMERIC_OPERATORS,
  STRING_ONLY_OPERATORS,
} from "@/decision/rules/field-registry";
import type {
  RuleFieldKey,
  FieldOperator,
  FieldGroup,
} from "@/decision/rules/field-registry";
import type {
  HeroVariantKey,
  ProofVariantKey,
  CTAVariantKey,
  FeatureVariantKey,
  ConversionVariantKey,
  NotificationVariantKey,
} from "@/decision/types";
import {
  CONTEXT_REGISTRY,
  ALL_CONTEXT_IDS,
} from "@/decision/rules/context-library";
import type { ContextId } from "@/decision/rules/context-library";
import {
  RULE_PACK_REGISTRY,
  PRECEDENCE_TIERS,
  inferPrecedenceLevel,
} from "@/decision/rules/rule-packs";
import type { PrecedenceLevel } from "@/decision/rules/rule-packs";
import { allocateUniquePriority } from "@/decision/rules/allocate-priority";
import type { CustomAttributeDeclaration } from "@/tenant/types";
import { PRESET_CONDITIONS } from "@/decision/rules/preset-conditions";
import { RecipeGallery } from "./RecipeGallery";
import type { RecipeRuleDraft } from "./RecipeGallery";
import {
  inputCls, selectCls, GROUP_LABELS, COMMON_FIELD_KEYS,
  FieldPicker, FieldValueInput, deriveDefaultValue,
} from "./field-controls";
import { freshRuleId } from "./rule-id";

// ── Internal editor model ──────────────────────────────────────────────────────
//
// The editor always works with a flat list of leaf conditions.  No nested groups
// are exposed in this editor - a GroupCondition arriving from storage that contains
// nested group children will have those nested children stripped on load.

/** A leaf is any non-group condition - the only editable unit in this UI. */
type EditorLeaf = FieldCondition | NamedCondition | ContextCondition | FlagCondition | AttributeCondition;

// ── Rule-written context keys (regels die context schrijven) ────────────────────
//
// Keys prefixed with "__" are internal, engine-managed (e.g. __entryPath). They
// are reserved: the editor never lists them and strips the prefix from any typed
// input, so team members can neither pick nor overwrite them.

/** True for engine-internal keys that must not be author-editable. */
function isReservedContextKey(key: string): boolean {
  return key.startsWith("__");
}

/** Remove a leading "__"/"_" so authors can never enter a reserved key. */
function sanitizeContextKey(raw: string): string {
  return raw.replace(/^_+/, "");
}

/** Registry field keys offered as override targets in the context editors. */
const OVERRIDE_KEY_SUGGESTIONS: readonly string[] =
  (ALL_FIELD_KEYS as readonly string[]).filter((k) => !isReservedContextKey(k));

/** Operators valid for a flag condition - scalar only, so array ops are excluded. */
const FLAG_OPERATORS: readonly FieldOperator[] =
  (FIELD_OPERATORS as readonly FieldOperator[]).filter((op) => !ARRAY_VALUE_OPERATORS.has(op));

/**
 * The internal flat model for a rule's condition block.
 *
 * `logic`  - "and" → all leaves must match; "or" → any leaf must match.
 * `leaves` - ordered list of field / named conditions.  Always ≥ 1 entry.
 */
type EditorGroup = {
  logic:  "and" | "or";
  leaves: EditorLeaf[];
};

/** Convert any stored RuleCondition to the flat EditorGroup model. */
function toEditorGroup(condition: RuleCondition): EditorGroup {
  if (condition.type === "group") {
    // Only include direct leaf children - nested sub-groups are not editable here.
    const leaves = condition.conditions.filter(
      (c): c is EditorLeaf =>
        c.type === "field" || c.type === "named" || c.type === "context" || c.type === "flag" || c.type === "attribute",
    );
    return {
      logic:  condition.logic,
      leaves: leaves.length > 0 ? [...leaves] : [defaultLeaf()],
    };
  }
  // field or named - single-leaf group
  return { logic: "and", leaves: [condition as EditorLeaf] };
}

/**
 * Serialise an EditorGroup back to the most compact RuleCondition.
 *   1 leaf  → the leaf itself (no group wrapper, backwards-compatible)
 *   2+ leaves → GroupCondition
 */
function fromEditorGroup(group: EditorGroup): RuleCondition {
  if (group.leaves.length === 1) return group.leaves[0];
  return { type: "group", logic: group.logic, conditions: group.leaves };
}

/** The default leaf added when a user clicks "+ Add condition". */
function defaultLeaf(): EditorLeaf {
  return { type: "field", field: "source", operator: "equals", value: "google" };
}

// ── Editable rule (client-side draft) ─────────────────────────────────────────

/** A StoredRule that may be in an incomplete/invalid draft state during editing. */
type EditableRule = StoredRule & {
  _editOpen: boolean;
};

// ── Variant key labels ─────────────────────────────────────────────────────────

const HERO_KEY_LABELS: Record<HeroVariantKey, string> = {
  // ── Platform defaults ──────────────────────────────────────────────────────
  hero_default:             "Default · generic awareness entry",
  hero_google_problem:      "Google Problem · search / solution intent",
  hero_linkedin_vision:     "LinkedIn Vision · thought-leadership intent",
  hero_direct_brand:        "Direct Brand · unattributed / returning",
  hero_consideration:       "Consideration · mid-funnel evaluation",
  hero_intent_direct:       "Intent Direct · high-intent, direct apply",
  hero_customer_onboarding: "Customer Onboarding · post-conversion",
  // ── Vertical service-CTA blueprint ────────────────────────────────────────
  hero_service:             "Service: returning service-intent visitor",
  // ── B2B SaaS blueprint ────────────────────────────────────────────────────
  hero_saas_default:            "SaaS Default · platform intro",
  hero_saas_consideration:      "SaaS Consideration · evaluating fit",
  hero_saas_intent:             "SaaS Intent · ready to trial",
  hero_saas_trial:              "SaaS Trial · start free trial",
  hero_saas_customer_onboarding:"SaaS Onboarding · activation mode",
  // ── Careers / Werken-bij blueprint ───────────────────────────────────────
  hero_careers_default:      "Careers Default · brand intro, culture showcase",
  hero_careers_job_match:    "Careers Job Match · role-led messaging",
  hero_careers_high_intent:  "Careers High Intent · direct apply CTA",
  hero_careers_reassurance:  "Careers Reassurance · drop-off recovery",
  // ── Per-preset demo variants ─────────────────────────────────────────────
  hero_trial_ready:          "Trial Ready · proefperiode staat klaar",
  hero_returning:            "Returning · welkom terug",
  hero_enterprise:           "Enterprise · personalisatie op schaal",
  hero_form_dropoff:         "Form Drop-off · nog vragen?",
  hero_customer_expansion:   "Customer Expansion · meer uit je site",
  hero_post_conversion:      "Post-Conversion · bedankt, we gaan aan de slag",
  hero_high_friction:        "High Friction · even vastgelopen",
  hero_churn_risk:           "Churn Risk · we zien je graag blijven",
  hero_careers_job_interest: "Careers Job Interest · deze rol past",
  hero_careers_submitted:    "Careers Submitted · sollicitatie ontvangen",
  // One banner per demo role
  hero_role_marketeer:       "Demo role · marketer",
  hero_role_bureau:          "Demo role · agency owner",
  hero_role_technisch:       "Demo role · technical lead",
  hero_company_known:        "Demo · company recognised",
};

const PROOF_KEY_LABELS: Record<ProofVariantKey, string> = {
  // ── Platform defaults ──────────────────────────────────────────────────────
  proof_default:     "Default · general trust building",
  proof_cases:       "Cases · concrete case studies & ROI numbers",
  proof_vision:      "Vision · analyst quotes & industry recognition",
  proof_platform:    "Platform · scale & reliability stats",
  proof_stats:       "Stats · performance metrics",
  proof_reassurance: "Reassurance · low-pressure fallback",
  // ── Vertical service-CTA blueprint ────────────────────────────────────────
  proof_service:     "Service: service credibility and reassurance",
  // ── B2B SaaS blueprint ────────────────────────────────────────────────────
  proof_saas_default:       "SaaS Default · platform value & credibility",
  proof_saas_consideration: "SaaS Consideration · use cases & fit signals",
  proof_saas_intent:        "SaaS Intent · ROI & conversion impact",
  proof_saas_reassurance:   "SaaS Reassurance · safe fallback",
  // ── Careers / Werken-bij blueprint ───────────────────────────────────────
  proof_careers_default:     "Careers Default · culture & employer credibility",
  proof_careers_team:        "Careers Team · team spotlights & department proof",
  proof_careers_reassurance: "Careers Reassurance · process transparency",
  proof_role_marketeer:      "Demo role · marketer",
  proof_role_bureau:         "Demo role · agency owner",
  proof_role_technisch:      "Demo role · technical lead",
};

const CTA_KEY_LABELS: Record<CTAVariantKey, string> = {
  // ── Platform defaults ──────────────────────────────────────────────────────
  cta_default:    "Default · low-friction awareness CTA",
  cta_guide:      "Guide · get the free personalisation guide",
  cta_platform:   "Platform · start building for free",
  cta_meeting:    "Meeting · book a 20-minute intro call",
  cta_demo:       "Demo · bekijk een gratis demo",
  cta_onboarding: "Onboarding · start je onboarding",
  cta_expansion:  "Expansion · bekijk uitbreidingsopties",
  // ── Vertical service-CTA blueprint ────────────────────────────────────────
  cta_service:    "Service: book service or request a quote",
  // ── B2B SaaS blueprint ────────────────────────────────────────────────────
  cta_saas_default:    "SaaS Default · learn more / see how it works",
  cta_saas_demo:       "SaaS Demo · book a product demo",
  cta_saas_trial:      "SaaS Trial · start free trial",
  cta_saas_onboarding: "SaaS Onboarding · next onboarding step",
  cta_saas_expansion:  "SaaS Expansion · expand plan",
  // ── Careers / Werken-bij blueprint ───────────────────────────────────────
  cta_careers_browse:  "Careers Browse · Bekijk vacatures",
  cta_careers_apply:   "Careers Apply · Solliciteer nu",
  cta_careers_open:    "Careers Open · Stuur open sollicitatie",
  cta_careers_contact: "Careers Contact · Stel een vraag",
  cta_role_marketeer:  "Demo role · marketer",
  cta_role_bureau:     "Demo role · agency owner",
  cta_role_technisch:  "Demo role · technical lead",
};

const FEATURE_KEY_LABELS: Record<FeatureVariantKey, string> = {
  feature_grid_primary: "Feature Grid · full feature overview (awareness / orientation)",
  feature_highlights:   "Feature Highlights · condensed differentiators (mid-funnel)",
  feature_comparison:   "Feature Comparison · side-by-side plan table (high intent / trial)",
  feature_service:      "Service: service offering and USPs",
};

const CONVERSION_KEY_LABELS: Record<ConversionVariantKey, string> = {
  conversion_signup:  "Conversion Signup · email / account signup form",
  conversion_demo:    "Conversion Demo · demo request or booking embed",
  conversion_contact: "Conversion Contact · contact / enquiry form",
};

const NOTIFICATION_KEY_LABELS: Record<NotificationVariantKey, string> = {
  notification_default:   "Notification Default: standard announcement bar",
  notification_offer:     "Notification Offer: promotional offer message",
  notification_urgency:   "Notification Urgency: time-sensitive or scarcity message",
  notification_returning: "Notification Returning: welcome-back message for returning visitors",
};

// GROUP_LABELS and COMMON_FIELD_KEYS moved to ./field-controls (shared with the
// scenario-preset editor); imported above.

/**
 * A short, human-readable summary of what a rule's plan does - the "THEN" half
 * of the live sentence preview. Variant keys, then any context writes.
 */
function formatPlanSummary(plan: StoredPlan): string {
  const parts = [`hero ${plan.heroKey}`, `proof ${plan.proofKey}`, `cta ${plan.ctaKey}`];
  if (plan.featureKey)      parts.push(`feature ${plan.featureKey}`);
  if (plan.conversionKey)   parts.push(`conversion ${plan.conversionKey}`);
  if (plan.notificationKey) parts.push(`notification ${plan.notificationKey}`);
  if (plan.themeKey)        parts.push(`theme ${plan.themeKey}`);
  let summary = parts.join(" · ");
  const writes = plan.setContext ?? [];
  if (writes.length > 0) {
    summary += " · set " + writes.map((w) => `${w.key}=${String(w.value)}`).join(", ");
  }
  return summary;
}

/** Join phrases as "a, b and c" for the plain-language rule sentence. */
function joinWithAnd(parts: readonly string[]): string {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** A compact "slot: key" plan phrase for the summary sentence (presentation only). */
function formatPlanSentence(plan: StoredPlan): string {
  const parts = [`hero: ${plan.heroKey}`, `proof: ${plan.proofKey}`, `cta: ${plan.ctaKey}`];
  if (plan.featureKey)    parts.push(`feature: ${plan.featureKey}`);
  if (plan.conversionKey) parts.push(`conversion: ${plan.conversionKey}`);
  if (plan.notificationKey) parts.push(`notification: ${plan.notificationKey}`);
  if (plan.themeKey)      parts.push(`theme: ${plan.themeKey}`);
  return joinWithAnd(parts);
}

// Readable operator words for the summary sentence (presentation only; the
// shared formatCondition keeps its own wording for debug output).
const READABLE_OPERATORS: Record<FieldOperator, string> = {
  equals:                "is",
  not_equals:            "is not",
  in:                    "is one of",
  not_in:                "is not one of",
  greater_than:          "is greater than",
  greater_than_or_equal: "is at least",
  less_than:             "is less than",
  less_than_or_equal:    "is at most",
  contains:              "contains",
  not_contains:          "does not contain",
  exists:                "is set",
  not_exists:            "is not set",
};

function readableValue(value: unknown): string {
  if (Array.isArray(value)) return (value as (string | number)[]).join(", ");
  return String(value ?? "");
}

function readableLeaf(label: string, op: FieldOperator, value: unknown): string {
  const word = READABLE_OPERATORS[op] ?? op;
  return op === "exists" || op === "not_exists"
    ? `${label} ${word}`
    : `${label} ${word} ${readableValue(value)}`;
}

/**
 * Presentation-only readable rendering of a condition for the summary sentence:
 * uses field labels, readable operator words ("is" not "equals"), and no
 * "ctx:" / "flag" / "attr" prefixes. Does NOT touch the shared formatCondition,
 * which stays the source of truth for storage-adjacent debug output.
 */
function formatConditionReadable(condition: RuleCondition): string {
  switch (condition.type) {
    case "field":
      return readableLeaf(
        FIELD_REGISTRY[condition.field]?.label ?? condition.field,
        condition.operator ?? "equals",
        condition.value,
      );
    case "flag":
    case "attribute":
      return readableLeaf(condition.name, condition.operator ?? "equals", condition.value);
    case "named":
      // NAMED_CONDITIONS label is already human and prefix-free.
      return formatCondition(condition);
    case "context": {
      // Drop the "ctx: " prefix the shared formatter adds.
      const s = formatCondition(condition);
      return s.startsWith("ctx: ") ? s.slice(5) : s;
    }
    case "group": {
      const sep   = condition.logic === "or" ? " or " : " and ";
      const parts = condition.conditions.map(formatConditionReadable);
      return parts.length === 1 ? parts[0] : parts.join(sep);
    }
    default:
      // context_library and any future types: fall back to the shared formatter.
      return formatCondition(condition as RuleCondition);
  }
}

/**
 * Read the rule as a plain-language sentence for the read-only summary at the top
 * of the card. Uses the presentation-only formatConditionReadable for the "when"
 * half and the plan keys for the "show" half.
 */
function formatRuleSentence(condition: RuleCondition, plan: StoredPlan): string {
  return `When ${formatConditionReadable(condition)}, show ${formatPlanSentence(plan)}.`;
}

// ── Operator labels ────────────────────────────────────────────────────────────

const OPERATOR_LABELS: Record<FieldOperator, string> = {
  equals:                "equals",
  not_equals:            "does not equal",
  in:                    "is one of",
  not_in:                "is not one of",
  greater_than:          "is greater than",
  greater_than_or_equal: "is ≥",
  less_than:             "is less than",
  less_than_or_equal:    "is ≤",
  contains:              "contains",
  not_contains:          "does not contain",
  exists:                "exists (not null)",
  not_exists:            "does not exist (null)",
};

// ── New rule template ──────────────────────────────────────────────────────────

/**
 * Build a new blank EditableRule with a priority that is guaranteed not to
 * collide with any of the existing rules.
 *
 * Priority is computed as `max(existing priorities) + 10`, rounded up to the
 * nearest 10 for readability.  This avoids the duplicate-priority validation
 * error that arose when a module-level counter was used (the counter reset to
 * 100 on every full page reload, colliding with previously-saved rules that
 * were already at priority 110+).
 */
function newEditableRule(existingRules: EditableRule[]): EditableRule {
  const maxPriority = existingRules.length > 0
    ? Math.max(...existingRules.map((r) => r.priority))
    : 100;
  // Round up to the next clean multiple of 10 above maxPriority.
  const nextPriority = Math.ceil((maxPriority + 1) / 10) * 10;
  return {
    id:        freshRuleId("homepage.rule"),
    priority:  nextPriority,
    label:     "",
    condition: { type: "field", field: "source", operator: "equals", value: "google" },
    plan: {
      heroKey:  "hero_direct_brand",
      proofKey: "proof_platform",
      ctaKey:   "cta_meeting",
    },
    reason:    "",
    source:    "tenant",
    _editOpen: true,
  };
}

/** Rule id → the rule as JSON, to see later which rules changed. */
function rulesSnapshot(rules: readonly StoredRule[]): Map<string, string> {
  return new Map(rules.map((r) => [r.id, JSON.stringify(r)]));
}

// ── Main component ─────────────────────────────────────────────────────────────

interface RulesEditorProps {
  /** Page-level controls shown directly under the title, e.g. the master switch. */
  toolbar?: React.ReactNode;
  initialConfig:     StoredRulesConfig;
  /**
   * `initialConfig` is the seed rather than what is in effect: "none" = no
   * rules saved yet, "invalid" = the saved rules could not be loaded. The
   * editor then says so and allows saving without first making an edit.
   */
  unsavedSeed?:      "none" | "invalid";
  variantCatalogue?: VariantCatalogue;
  /**
   * Override the default saveRulesAction with a tenant-scoped action.
   * Provided by admin/tenants/[tenantId]/rules/page.tsx; when absent
   * the component falls back to the global saveRulesAction.
   */
  saveAction?:  (config: unknown) => Promise<{ ok: true } | { ok: false; error: string; fieldErrors?: string[] }>;
  /** Override the default resetRulesAction with a tenant-scoped one. */
  resetAction?: () => Promise<{ ok: true } | { ok: false; error: string }>;
  /** Plan limits for this tenant - enables active-rule counter and limit enforcement. */
  planLimits?: { maxRules?: number };
  /**
   * Tenant-declared custom attributes (TenantSettings.customAttributes). Feeds
   * the Attribute condition editor. Kept as its own prop, not folded into the
   * variant catalogue: attributes are a separate axis. Empty/omitted hides the
   * Attribute condition type from the picker.
   */
  attributeCatalogue?: readonly CustomAttributeDeclaration[];
  /**
   * Per-rule fire stats (from rule_fire_daily), keyed by rule id. Feeds the
   * config-health "never-fired" check. Omitted → that check is dormant.
   */
  fireStats?: Record<string, RuleFireStat>;
  /**
   * AI rule suggestion (D1 fase 2). When provided, a "Suggest rule" action asks
   * the AI to propose ONE validated rule, which is inserted as an editable,
   * UNSAVED draft. Never persists — the operator adjusts and saves via the
   * normal Save. Omitted → the suggestion UI is hidden (e.g. the global
   * dashboard editor, which is not tenant-scoped).
   */
  suggestAction?: (
    brief:    { audience: string; goal?: string; note?: string },
    existing: { id: string; priority: number }[],
  ) => Promise<{ ok: true; rule: StoredRule } | { ok: false; error: string }>;
  /**
   * Per hero key (the audience a rule picks), the pages with their own text
   * for it, and the Pages × audiences view to link to. Shown under each rule.
   * Omitted (the global dashboard editor) → no line.
   */
  audiencePages?: AudiencePagesInfo;
  /**
   * Scroll to this rule and outline it (from `?rule=<id>`, linked from the
   * rules list in Pages × audiences). Unknown id → nothing happens.
   */
  focusRuleId?: string;
}

interface AudiencePagesInfo {
  coverage:   Record<string, AudienceCoverage>;
  /** The blocks page in the Pages × audiences view; `&audience=<key>` opens a column. */
  matrixHref: string;
}

/** Hands the audience coverage to each RuleCard without prop-drilling. */
const AudiencePagesContext = createContext<AudiencePagesInfo | null>(null);

const SLOT_LETTER: Record<string, string> = { hero: "H", cta: "C", feature: "F", proof: "P", conversion: "Cv", notification: "N" };

/**
 * Under a rule: what its audience changes on the pages. The hero key a rule
 * picks is the audience; a page section with a variant for it shows that
 * variant to this visitor. Links to the Pages × audiences column.
 */
function AudiencePagesLine({ heroKey }: { heroKey: string | undefined }) {
  const info = useContext(AudiencePagesContext);
  if (!info || !heroKey) return null;
  const cov = info.coverage[heroKey];
  const href = `${info.matrixHref}&audience=${encodeURIComponent(heroKey)}`;
  if (!cov || cov.pages.length === 0) {
    return (
      <p className="mt-1 text-[11px] text-neutral-400">
        Same text for everyone on every page: no page section has a variant for <span className="font-mono">{heroKey}</span>.
      </p>
    );
  }
  const shown = cov.pages.slice(0, 6);
  const more  = cov.pages.length - shown.length;
  return (
    <p className="mt-1 text-[11px] text-neutral-500">
      Shows <span className="font-medium text-neutral-700">{cov.label}</span>
      {" · "}own text on {cov.pages.length} page{cov.pages.length === 1 ? "" : "s"}:{" "}
      {shown.map((p, i) => (
        <span key={p.name}>
          {i > 0 && ", "}
          {p.name}
          <span className="text-neutral-400" title={p.slots.join(", ")}> ({p.slots.map((sl) => SLOT_LETTER[sl] ?? sl).join("")})</span>
        </span>
      ))}
      {more > 0 && <> and {more} more</>}
      {" "}
      <a href={href} className="-m-1.5 inline-block p-1.5 font-medium text-indigo-600 hover:text-indigo-700" title="Open this audience in Pages × audiences">
        →
      </a>
    </p>
  );
}

/**
 * Provides the tenant's declared attributes to the deeply-nested Attribute
 * condition editor without prop-drilling through RuleCard / FlatGroupEditor /
 * ConditionRow.
 */
const AttributeCatalogueContext = createContext<readonly CustomAttributeDeclaration[]>([]);

export function RulesEditor({ toolbar, initialConfig, unsavedSeed, variantCatalogue, saveAction, resetAction, planLimits, attributeCatalogue, fireStats, suggestAction, audiencePages, focusRuleId }: RulesEditorProps) {
  const attributeDecls = attributeCatalogue ?? [];
  const catalogue     = variantCatalogue ?? buildPlatformCatalogue();
  const doSaveAction  = saveAction  ?? saveRulesAction;
  const doResetAction = resetAction ?? resetRulesAction;
  const maxRules      = planLimits?.maxRules;
  const [rules, setRules] = useState<EditableRule[]>(
    () => initialConfig.rules.map((r) => ({ ...r, _editOpen: false })),
  );
  const [defaultPlan, setDefaultPlan] = useState<StoredDefaultPlan>(initialConfig.defaultPlan);
  // Each rule as last saved, to tell which preset rules the tenant changed.
  const savedRulesRef = useRef<Map<string, string>>(rulesSnapshot(initialConfig.rules));
  const [defaultEditOpen, setDefaultEditOpen] = useState(false);

  // ── Config-health findings (D7 spoor 1) ──────────────────────────────────────
  // Deterministic, recomputed live from the CURRENT (unsaved) config, so problems
  // (duplicate priorities, unknown fields, dead variants, shadowing, never-fired)
  // show before Save and before validateStoredConfig rejects the whole config.
  const healthFindings = useMemo(
    () => analyzeRulesConfig(
      {
        schemaVersion: 1,
        updatedAt:     "",
        rules:         rules.map(({ _editOpen: _drop, ...r }) => r),
        defaultPlan,
      } as StoredRulesConfig,
      {
        variantKeys: {
          hero:  catalogue.hero.map((e)  => e.key),
          proof: catalogue.proof.map((e) => e.key),
          cta:   catalogue.cta.map((e)   => e.key),
        },
        // Only the tenant's own variants are worth flagging as unused: not the
        // platform's built-in keys, and not shared or platform blocks the tenant
        // merely inherits (source "cms-shared").
        deadVariantKeys: {
          hero:  catalogue.hero.filter((e)  => e.source === "cms-tenant").map((e) => e.key),
          proof: catalogue.proof.filter((e) => e.source === "cms-tenant").map((e) => e.key),
          cta:   catalogue.cta.filter((e)   => e.source === "cms-tenant").map((e) => e.key),
        },
        ...(fireStats ? { fireStats } : {}),
      },
    ),
    [rules, defaultPlan, catalogue, fireStats],
  );
  const [isDirty, setIsDirty] = useState(false);
  // Seed shown instead of saved rules: Save is allowed straight away, but the
  // leave-page guard stays tied to real edits (isDirty).
  const [seedPending, setSeedPending] = useState<"none" | "invalid" | undefined>(unsavedSeed);
  const canSave = isDirty || seedPending !== undefined;
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<string[]>([]);
  const [confirmReset, setConfirmReset] = useState(false);
  const [packFilter, setPackFilter]     = useState<string>("all");
  const [tierFilter, setTierFilter]     = useState<string>("all");
  const [variantFilter, setVariantFilter] = useState<string>("all");
  const [webhookFilter, setWebhookFilter] = useState<string>("all"); // all | webhook
  const [showContextLib, setShowContextLib] = useState(false);
  const [galleryOpen, setGalleryOpen]       = useState(false);
  // ── Bulk selection state ───────────────────────────────────────────────────
  const [selectedIds, setSelectedIds]     = useState<Set<string>>(new Set());
  const [bulkPackId,  setBulkPackId]      = useState<string>("");
  const [limitError,  setLimitError]      = useState<string | null>(null);
  // ── AI rule suggestion (D1 fase 2) ───────────────────────────────────────────
  const [suggestOpen,     setSuggestOpen]     = useState(false);
  const [suggestBusy,     setSuggestBusy]     = useState(false);
  const [suggestError,    setSuggestError]    = useState<string | null>(null);
  const [suggestAudience, setSuggestAudience] = useState("");
  const [suggestGoal,     setSuggestGoal]     = useState("");

  // ── Unsaved-changes guard ────────────────────────────────────────────────────
  // Warn before the page unloads (refresh / close / external navigation) while
  // there are unsaved edits, so a long rule form isn't lost by accident. Only
  // armed while dirty; the listener is torn down as soon as changes are saved.
  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Legacy browsers require returnValue to be set to trigger the prompt.
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  // ── Mutation helpers ─────────────────────────────────────────────────────────

  const markDirty = useCallback(() => {
    setIsDirty(true);
    setSaveStatus("idle");
    setSaveError(null);
    setFieldErrors([]);
  }, []);

  const updateRule = useCallback(
    (id: string, patch: Partial<EditableRule>) => {
      setRules((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
      markDirty();
    },
    [markDirty],
  );

  const toggleEdit = useCallback((id: string) => {
    setRules((prev) =>
      prev.map((r) => (r.id === id ? { ...r, _editOpen: !r._editOpen } : r)),
    );
  }, []);

  const deleteRule = useCallback(
    (id: string) => {
      setRules((prev) => prev.filter((r) => r.id !== id));
      markDirty();
    },
    [markDirty],
  );

  // Card DOM nodes keyed by rule id, so a freshly-added rule can be scrolled
  // into view. A "pending scroll" id is set on add and consumed by the effect
  // below once the new card has rendered.
  const cardRefs        = useRef<Map<string, HTMLDivElement>>(new Map());
  const [pendingScrollId, setPendingScrollId] = useState<string | null>(null);

  useEffect(() => {
    if (!pendingScrollId) return;
    const el = cardRefs.current.get(pendingScrollId);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
    setPendingScrollId(null);
  }, [pendingScrollId]);

  // A rule asked for in the address (?rule=<id>): outline it and scroll to it,
  // a moment after load so the page's own scroll to the top does not undo it.
  const [focusedId, setFocusedId] = useState<string | null>(
    focusRuleId && initialConfig.rules.some((r) => r.id === focusRuleId) ? focusRuleId : null,
  );
  useEffect(() => {
    if (!focusedId) return;
    const t = window.setTimeout(() => {
      cardRefs.current.get(focusedId)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 300);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addRule = useCallback(() => {
    const rule = newEditableRule(rules); // _editOpen: true → new rule renders expanded
    setRules((prev) => [...prev, rule]);
    setPendingScrollId(rule.id);          // scroll to it once rendered
    markDirty();
  }, [rules, markDirty]);

  // Add a rule from a recipe (template-first flow). The gallery has already
  // allocated a unique priority and scoped the plan to the tenant catalogue, so
  // the result is valid-by-construction.
  const addRecipeRule = useCallback((draft: RecipeRuleDraft) => {
    const rule: EditableRule = {
      id:              freshRuleId(`homepage.recipe_${draft.recipe.key}`),
      priority:        draft.priority,
      precedenceLevel: draft.recipe.tier,
      packId:          draft.recipe.packId,
      label:           draft.recipe.title,
      condition:       draft.recipe.condition,
      plan:            draft.plan,
      reason:          draft.recipe.reason,
      enabled:         true,
      source:          "tenant",
      _editOpen:       true,
    };
    setRules((prev) => [...prev, rule]);
    setPendingScrollId(rule.id);
    markDirty();
  }, [markDirty]);

  // ── AI rule suggestion (D1 fase 2) ───────────────────────────────────────────
  // Insert an AI-proposed rule as an editable, UNSAVED draft. The suggestion is
  // already validated + assigned a non-colliding id/priority server-side; the
  // operator adjusts and saves via the normal Save path. Never auto-persisted.
  const addSuggestedRule = useCallback((rule: StoredRule) => {
    const editable: EditableRule = { ...rule, _editOpen: true };
    setRules((prev) => [...prev, editable]);
    setPendingScrollId(rule.id);
    markDirty();
  }, [markDirty]);

  const handleSuggest = useCallback(async () => {
    if (!suggestAction) return;
    const audience = suggestAudience.trim();
    if (!audience) {
      setSuggestError("Geef een korte omschrijving van de doelgroep.");
      return;
    }
    setSuggestBusy(true);
    setSuggestError(null);
    try {
      const brief = { audience, ...(suggestGoal.trim() ? { goal: suggestGoal.trim() } : {}) };
      // Pass the CURRENT editor rules so the assigned id/priority never collide
      // with what is on screen (including unsaved rules).
      const existing = rules.map((r) => ({ id: r.id, priority: r.priority }));
      const res = await suggestAction(brief, existing);
      if (!res.ok) {
        setSuggestError(res.error);
        return;
      }
      addSuggestedRule(res.rule);
      // Reset + close the panel; the new draft is now open in the list.
      setSuggestOpen(false);
      setSuggestAudience("");
      setSuggestGoal("");
    } catch (err) {
      setSuggestError(err instanceof Error ? err.message : String(err));
    } finally {
      setSuggestBusy(false);
    }
  }, [suggestAction, suggestAudience, suggestGoal, rules, addSuggestedRule]);

  const moveRule = useCallback(
    (id: string, direction: "up" | "down") => {
      setRules((prev) => {
        const sorted = [...prev].sort((a, b) => a.priority - b.priority);
        const idx = sorted.findIndex((r) => r.id === id);
        if (direction === "up" && idx > 0) {
          const swapPriority = sorted[idx - 1].priority;
          sorted[idx - 1] = { ...sorted[idx - 1], priority: sorted[idx].priority };
          sorted[idx]     = { ...sorted[idx], priority: swapPriority };
        }
        if (direction === "down" && idx < sorted.length - 1) {
          const swapPriority = sorted[idx + 1].priority;
          sorted[idx + 1] = { ...sorted[idx + 1], priority: sorted[idx].priority };
          sorted[idx]     = { ...sorted[idx], priority: swapPriority };
        }
        return sorted;
      });
      markDirty();
    },
    [markDirty],
  );

  // ── Enable / disable individual rule (with limit check) ──────────────────────

  const toggleEnabled = useCallback((id: string) => {
    setLimitError(null);
    setRules((prev) => {
      const rule = prev.find((r) => r.id === id);
      if (!rule) return prev;
      const isCurrentlyEnabled = rule.enabled !== false;
      if (!isCurrentlyEnabled) {
        // Trying to enable - check plan limit
        const enabledCount = prev.filter((r) => r.enabled !== false).length;
        if (maxRules !== undefined && enabledCount >= maxRules) {
          setLimitError(
            `Plan limit reached: your plan allows ${maxRules} active rule${maxRules === 1 ? "" : "s"}. ` +
            `Disable another rule first, or upgrade your plan.`,
          );
          return prev; // block the change
        }
      }
      return prev.map((r) => r.id === id ? { ...r, enabled: isCurrentlyEnabled ? false : undefined } : r);
    });
    markDirty();
  }, [markDirty, maxRules]);

  // ── Bulk selection helpers ────────────────────────────────────────────────────

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) { next.delete(id); } else { next.add(id); }
      return next;
    });
  }, []);

  const selectAll = useCallback(() => {
    setSelectedIds(new Set(rules.map((r) => r.id)));
  }, [rules]);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
    setBulkPackId("");
  }, []);

  const bulkEnable = useCallback(() => {
    setLimitError(null);
    setRules((prev) => {
      const currentEnabled = prev.filter((r) => r.enabled !== false).length;
      const toEnable       = [...selectedIds].filter((id) => {
        const r = prev.find((x) => x.id === id);
        return r && r.enabled === false;
      });
      if (maxRules !== undefined && currentEnabled + toEnable.length > maxRules) {
        setLimitError(
          `Cannot enable ${toEnable.length} rule${toEnable.length === 1 ? "" : "s"}: ` +
          `that would bring the total to ${currentEnabled + toEnable.length}, exceeding your plan limit of ${maxRules}.`,
        );
        return prev;
      }
      return prev.map((r) =>
        selectedIds.has(r.id) ? { ...r, enabled: undefined } : r,
      );
    });
    markDirty();
    setSelectedIds(new Set());
  }, [selectedIds, markDirty, maxRules]);

  const bulkDisable = useCallback(() => {
    setLimitError(null);
    setRules((prev) =>
      prev.map((r) => selectedIds.has(r.id) ? { ...r, enabled: false } : r),
    );
    markDirty();
    setSelectedIds(new Set());
  }, [selectedIds, markDirty]);

  const bulkAssignPack = useCallback(() => {
    if (!bulkPackId) return;
    setRules((prev) =>
      prev.map((r) =>
        selectedIds.has(r.id)
          ? { ...r, packId: bulkPackId === "__clear" ? undefined : bulkPackId }
          : r,
      ),
    );
    markDirty();
    setSelectedIds(new Set());
    setBulkPackId("");
  }, [selectedIds, bulkPackId, markDirty]);

  // ── Save ─────────────────────────────────────────────────────────────────────

  const handleSave = useCallback(async () => {
    setSaveStatus("saving");
    setSaveError(null);
    setFieldErrors([]);

    // A preset rule the tenant changed becomes the tenant's own: seeding the
    // presets again replaces source "blueprint" rules and would undo the edit.
    const stored = rules.map(({ _editOpen: _, ...r }) => r);
    const stamped = stored.map((r) =>
      r.source === "blueprint" && savedRulesRef.current.get(r.id) !== JSON.stringify(r)
        ? { ...r, source: "tenant" as const }
        : r,
    );

    const config: StoredRulesConfig = {
      schemaVersion: 1,
      updatedAt:     new Date().toISOString(),
      rules:         stamped,
      defaultPlan,
    };

    const result = await doSaveAction(config);

    if (result.ok) {
      savedRulesRef.current = rulesSnapshot(stamped);
      setRules((prev) => prev.map((r) => {
        const s = stamped.find((x) => x.id === r.id);
        return s && s.source !== r.source ? { ...r, source: s.source } : r;
      }));
      setSaveStatus("saved");
      setIsDirty(false);
      setSeedPending(undefined);
    } else {
      setSaveStatus("error");
      setSaveError(result.error);
      if ("fieldErrors" in result && result.fieldErrors) {
        setFieldErrors(result.fieldErrors);
      }
    }
  }, [rules, defaultPlan, doSaveAction]);

  // ── Reset ────────────────────────────────────────────────────────────────────

  const handleReset = useCallback(async () => {
    setSaveStatus("saving");
    const result = await doResetAction();
    if (result.ok) {
      window.location.reload();
    } else {
      setSaveStatus("error");
      setSaveError(result.error);
    }
    setConfirmReset(false);
  }, [doResetAction]);

  // ── Render ───────────────────────────────────────────────────────────────────

  const sortedRules   = [...rules].sort((a, b) => a.priority - b.priority);
  const enabledCount  = rules.filter((r) => r.enabled !== false).length;
  const isOverLimit   = maxRules !== undefined && enabledCount > maxRules;
  const isAtLimit     = maxRules !== undefined && enabledCount >= maxRules;

  // All variant/adaptive-slot keys any rule points at (heroKey, proofKey, ctaKey,
  // featureKey, conversionKey, notificationKey - any *Key on the plan). Powers the
  // "filter by variant" dropdown so you can see which rules use a given block.
  const planVariantKeys = (plan: Record<string, unknown>): string[] =>
    Object.entries(plan)
      .filter(([k, v]) => k.endsWith("Key") && typeof v === "string" && v !== "")
      .map(([, v]) => v as string);

  const usedVariantKeys = Array.from(
    new Set(rules.flatMap((r) => planVariantKeys(r.plan as unknown as Record<string, unknown>))),
  ).sort();

  const filteredRules = sortedRules.filter((r) => {
    if (packFilter !== "all" && r.packId !== packFilter) return false;
    if (tierFilter !== "all") {
      const effectiveTier = r.precedenceLevel ?? inferPrecedenceLevel(r.priority);
      if (effectiveTier !== tierFilter) return false;
    }
    if (variantFilter !== "all"
        && !planVariantKeys(r.plan as unknown as Record<string, unknown>).includes(variantFilter)) {
      return false;
    }
    if (webhookFilter === "webhook" && !r.plan?.webhook?.url) return false;
    return true;
  });

  return (
    <AudiencePagesContext.Provider value={audiencePages ?? null}>
    <AttributeCatalogueContext.Provider value={attributeDecls}>
    {/* pb clearance so the floating save bar never covers the last rule's controls. */}
    <div className="flex flex-col gap-8 pb-28">
      {/* ── Page header ─────────────────────────────────────────────────── */}
      <div className="flex flex-col items-start justify-between gap-4 sm:flex-row">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold text-neutral-900">Decision Rules</h1>
          <p className="text-sm text-neutral-500">
            Rules that map visitor signals to content variants, adaptive slots, and
            theme overrides. Evaluated across all page templates in priority order ·
            first match wins.
          </p>
        </div>
        <SaveBar
          isDirty={canSave}
          saveStatus={saveStatus}
          onSave={handleSave}
          onReset={() => setConfirmReset(true)}
        />
      </div>

      {toolbar}

      {/* ── Seed shown instead of saved rules ───────────────────────────── */}
      {seedPending && (
        <div
          role="status"
          data-testid="rules-unsaved-seed"
          className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          {seedPending === "none" ? (
            <>
              <p className="font-medium">These rules are not active yet.</p>
              <p className="mt-1">
                Nothing has been saved for this tenant, so visitors get the platform&apos;s built-in
                rule set. The rules below are a starting point: adjust them and press Save changes to
                put them in effect.
              </p>
            </>
          ) : (
            <>
              <p className="font-medium">The saved rules could not be loaded.</p>
              <p className="mt-1">
                The editor shows the default rules instead. Saving replaces the saved rules with what
                you see here.
              </p>
            </>
          )}
        </div>
      )}

      {/* ── Status messages ─────────────────────────────────────────────── */}
      {saveStatus === "error" && saveError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm">
          <p className="font-medium text-red-800">{saveError}</p>
          {fieldErrors.length > 0 && (
            <ul className="mt-2 list-inside list-disc space-y-0.5 text-red-700">
              {fieldErrors.map((e, i) => (
                <li key={i} className="font-mono text-xs">{e}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {saveStatus === "saved" && (
        <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
          Rules saved successfully.
        </div>
      )}

      {/* ── Config health (deterministic linter) ────────────────────────── */}
      <ConfigHealthPanel findings={healthFindings} />

      {/* ── Rules ───────────────────────────────────────────────────────── */}
      <section data-tour="rules-list">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-neutral-800">Rules</h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              {/* Active counter */}
              {maxRules !== undefined ? (
                <span className={isOverLimit ? "text-red-600 font-semibold" : isAtLimit ? "text-amber-600 font-medium" : ""}>
                  {enabledCount} / {maxRules} active
                </span>
              ) : (
                <span>{enabledCount} active</span>
              )}
              {" · "}
              {filteredRules.length === sortedRules.length
                ? `${sortedRules.length} total · evaluated top to bottom`
                : `${filteredRules.length} of ${sortedRules.length} shown · filtered`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowContextLib((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-600 shadow-sm hover:bg-neutral-50 transition-colors"
              title="Context Library · named reusable predicates"
            >
              <span aria-hidden className="text-neutral-400">≡</span>
              Contexts
            </button>
            {suggestAction && (
              <button
                type="button"
                onClick={() => { setSuggestOpen((v) => !v); setSuggestError(null); }}
                aria-expanded={suggestOpen}
                className="inline-flex items-center gap-1.5 rounded-lg border border-brand-300 bg-brand-50 px-3 py-1.5 text-sm font-medium text-brand-700 shadow-sm hover:bg-brand-100 transition-colors"
                title="Let AI propose a rule as an editable draft"
              >
                <SparklesIcon className="size-4 text-brand-500" />
                Suggest rule
              </button>
            )}
            <button
              type="button"
              onClick={() => setGalleryOpen(true)}
              data-tour="rules-add"
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700 shadow-sm hover:bg-neutral-50 transition-colors"
            >
              <span aria-hidden className="text-neutral-400">+</span>
              Add rule
            </button>
          </div>
        </div>

        {/* ── AI rule suggestion panel (D1 fase 2) ─────────────────────────── */}
        {suggestAction && suggestOpen && (
          <div className="mb-4 rounded-lg border border-brand-200 bg-brand-50/50 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-neutral-800">Suggest a rule with AI</h3>
                <p className="mt-0.5 text-xs text-neutral-500">
                  Describe the audience and goal. The AI proposes ONE rule as an
                  editable draft — nothing is saved until you review and press Save.
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-brand-100 px-2 py-0.5 text-[11px] font-medium text-brand-700">
                6 credits · Brainpower
              </span>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-neutral-600">Audience / segment <span className="text-red-500">*</span></span>
                <input
                  type="text"
                  value={suggestAudience}
                  onChange={(e) => setSuggestAudience(e.target.value)}
                  placeholder="e.g. returning visitors from Google in evaluation"
                  disabled={suggestBusy}
                  className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-sm text-neutral-800 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200 disabled:opacity-60"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-neutral-600">Primary goal (optional)</span>
                <input
                  type="text"
                  value={suggestGoal}
                  onChange={(e) => setSuggestGoal(e.target.value)}
                  placeholder="e.g. push a product demo"
                  disabled={suggestBusy}
                  className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-sm text-neutral-800 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200 disabled:opacity-60"
                />
              </label>
            </div>

            {suggestError && (
              <div className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {suggestError}
              </div>
            )}

            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={handleSuggest}
                disabled={suggestBusy || suggestAudience.trim() === ""}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
              >
                {suggestBusy ? "Proposing…" : "Propose rule"}
              </button>
              <button
                type="button"
                onClick={() => { setSuggestOpen(false); setSuggestError(null); }}
                disabled={suggestBusy}
                className="inline-flex items-center rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-600 shadow-sm hover:bg-neutral-50 disabled:opacity-60 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* ── Filter toolbar ─────────────────────────────────────────── */}
        {/* Grouped in a subtle container so the dense filter strip reads as one
            unit, visually separate from the header actions and the rule list. */}
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50/60 px-3 py-2">
          <span className="text-xs text-neutral-500 font-medium shrink-0">Filter:</span>
          <select
            value={packFilter}
            onChange={(e) => setPackFilter(e.target.value)}
            className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-700 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
            aria-label="Filter by pack"
          >
            <option value="all">All packs</option>
            {Object.values(RULE_PACK_REGISTRY).map((pack) => (
              <option key={pack.id} value={pack.id}>{pack.label}</option>
            ))}
            <option value="">No pack</option>
          </select>
          <select
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value)}
            className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-700 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
            aria-label="Filter by precedence tier"
          >
            <option value="all">All tiers</option>
            {(Object.entries(PRECEDENCE_TIERS) as [PrecedenceLevel, typeof PRECEDENCE_TIERS[PrecedenceLevel]][]).map(([level, meta]) => (
              <option key={level} value={level}>{meta.label}</option>
            ))}
          </select>
          {usedVariantKeys.length > 0 && (
            <select
              value={variantFilter}
              onChange={(e) => setVariantFilter(e.target.value)}
              className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-700 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
              aria-label="Filter by adaptive block / variant"
            >
              <option value="all">All blocks &amp; variants</option>
              {usedVariantKeys.map((k) => (
                <option key={k} value={k}>{k}</option>
              ))}
            </select>
          )}
          <select
            value={webhookFilter}
            onChange={(e) => setWebhookFilter(e.target.value)}
            className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-700 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
            aria-label="Filter by webhook action"
          >
            <option value="all">All rules</option>
            <option value="webhook">With webhook</option>
          </select>
          {(packFilter !== "all" || tierFilter !== "all" || variantFilter !== "all" || webhookFilter !== "all") && (
            <button
              type="button"
              onClick={() => { setPackFilter("all"); setTierFilter("all"); setVariantFilter("all"); setWebhookFilter("all"); }}
              className="text-xs font-medium text-brand-600 hover:text-brand-800 transition-colors"
            >
              Clear filters
            </button>
          )}
        </div>

        {/* ── Over-limit warning ────────────────────────────────────── */}
        {isOverLimit && (
          <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm">
            <p className="font-medium text-red-800">
              Over plan limit · {enabledCount - maxRules!} rule{enabledCount - maxRules! === 1 ? "" : "s"} over your allowance of {maxRules} active.
            </p>
            <p className="mt-1 text-xs text-red-700">
              Disable {enabledCount - maxRules!} rule{enabledCount - maxRules! === 1 ? "" : "s"} to stay within your plan, or upgrade.
            </p>
          </div>
        )}

        {/* ── Limit-blocked error ────────────────────────────────────── */}
        {limitError && (
          <div className="mb-3 flex items-start justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm">
            <p className="text-amber-800">{limitError}</p>
            <button
              type="button"
              onClick={() => setLimitError(null)}
              className="shrink-0 text-xs font-medium text-amber-600 hover:text-amber-800 transition-colors"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* ── Context Library panel ──────────────────────────────────── */}
        {showContextLib && (
          <ContextLibraryPanel onClose={() => setShowContextLib(false)} />
        )}

        {/* ── Bulk action toolbar ────────────────────────────────────── */}
        {selectedIds.size > 0 && (
          <div className="mb-1 flex flex-wrap items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2">
            <span className="text-xs font-medium text-neutral-600 shrink-0">
              {selectedIds.size} of {sortedRules.length} selected
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={bulkEnable}
                className="inline-flex items-center gap-1 rounded border border-green-300 bg-green-50 px-2.5 py-1 text-xs font-medium text-green-700 hover:bg-green-100 transition-colors"
              >
                Enable
              </button>
              <button
                type="button"
                onClick={bulkDisable}
                className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-600 hover:bg-neutral-100 transition-colors"
              >
                Disable
              </button>
              <span className="select-none text-neutral-300">|</span>
              <select
                value={bulkPackId}
                onChange={(e) => setBulkPackId(e.target.value)}
                className="rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-700 focus:outline-none"
                aria-label="Bulk assign pack"
              >
                <option value="">Assign to pack…</option>
                {Object.values(RULE_PACK_REGISTRY).map((pack) => (
                  <option key={pack.id} value={pack.id}>{pack.label}</option>
                ))}
                <option value="__clear">· Remove from pack ·</option>
              </select>
              <button
                type="button"
                onClick={bulkAssignPack}
                disabled={!bulkPackId}
                className="inline-flex items-center rounded border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-600 hover:bg-neutral-100 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Apply
              </button>
            </div>
            <button
              type="button"
              onClick={selectAll}
              className="text-xs font-medium text-brand-600 hover:text-brand-800 transition-colors"
            >
              Select all
            </button>
            <button
              type="button"
              onClick={clearSelection}
              className="ml-auto text-xs text-neutral-400 hover:text-neutral-700 transition-colors shrink-0"
            >
              Clear
            </button>
          </div>
        )}

        <div className="flex flex-col gap-3">
          {filteredRules.length === 0 && sortedRules.length === 0 && (
            <div className="rounded-lg border border-dashed border-neutral-300 py-10 text-center text-sm text-neutral-400">
              No rules yet. Click &ldquo;Add rule&rdquo; to create one.
            </div>
          )}
          {filteredRules.length === 0 && sortedRules.length > 0 && (
            <div className="rounded-lg border border-dashed border-neutral-300 py-8 text-center text-sm text-neutral-400">
              No rules match the current filters.
            </div>
          )}
          {filteredRules.map((rule, idx) => (
            <RuleCard
              key={rule.id}
              rule={rule}
              index={idx}
              total={sortedRules.length}
              catalogue={catalogue}
              onChange={(patch) => updateRule(rule.id, patch)}
              onToggleEdit={() => toggleEdit(rule.id)}
              onDelete={() => deleteRule(rule.id)}
              onMove={(dir) => moveRule(rule.id, dir)}
              isSelected={selectedIds.has(rule.id)}
              onSelect={() => toggleSelect(rule.id)}
              onToggleEnabled={() => toggleEnabled(rule.id)}
              isAtLimit={isAtLimit}
              siblingRules={rules.filter((r) => r.id !== rule.id).map((r) => ({ priority: r.priority }))}
              isFocused={focusedId === rule.id}
              onClearFocus={() => setFocusedId(null)}
              cardRef={(el) => {
                if (el) cardRefs.current.set(rule.id, el);
                else    cardRefs.current.delete(rule.id);
              }}
            />
          ))}
        </div>
      </section>

      {/* ── Default plan ────────────────────────────────────────────────── */}
      <section data-tour="rules-default">
        <div className="mb-3">
          <h2 className="text-base font-semibold text-neutral-800">Default plan</h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Applied when no rule matches (direct traffic, unknown sources).
          </p>
        </div>
        <DefaultPlanCard
          plan={defaultPlan}
          editOpen={defaultEditOpen}
          catalogue={catalogue}
          onToggleEdit={() => setDefaultEditOpen((v) => !v)}
          onChange={(patch) => {
            setDefaultPlan((prev) => ({ ...prev, ...patch }));
            markDirty();
          }}
        />
      </section>

      {/* ── Reset confirmation ───────────────────────────────────────────── */}
      {confirmReset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-sm rounded-xl border border-neutral-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-neutral-900 mb-2">Reset to defaults?</h3>
            <p className="text-sm text-neutral-600 mb-6">
              This will overwrite your saved rules with the code-defined defaults and reload the page.
              Any unsaved changes will be lost.
            </p>
            <div className="flex gap-3 justify-end">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 transition-colors"
              >
                Reset
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Template-first "Add rule" gallery ───────────────────────────── */}
      <RecipeGallery
        open={galleryOpen}
        catalogue={catalogue}
        existingRules={rules}
        onClose={() => setGalleryOpen(false)}
        onAdvanced={addRule}
        onCreate={addRecipeRule}
      />

      {/* ── Floating save bar — keeps Save reachable while editing a long rule ─ */}
      {/* Fixed, so the save bar is always in view while editing a long rule list. */}
      {/* Anchored bottom-right to stay clear of the left nav in every mount of this */}
      {/* shared editor. Reuses the same SaveBar handlers as the header. */}
      {canSave && (
        <div
          role="region"
          aria-label="Unsaved changes"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-xl border border-neutral-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur supports-[backdrop-filter]:bg-white/85"
        >
          <SaveBar
            isDirty={canSave}
            saveStatus={saveStatus}
            onSave={handleSave}
            onReset={() => setConfirmReset(true)}
          />
        </div>
      )}
    </div>
    </AttributeCatalogueContext.Provider>
    </AudiencePagesContext.Provider>
  );
}

// ── SaveBar ────────────────────────────────────────────────────────────────────

function SaveBar({
  isDirty,
  saveStatus,
  onSave,
  onReset,
}: {
  isDirty:    boolean;
  saveStatus: "idle" | "saving" | "saved" | "error";
  onSave:     () => void;
  onReset:    () => void;
}) {
  return (
    <div data-tour="rules-save" className="flex items-center gap-3 shrink-0">
      {isDirty && (
        <span className="text-xs text-amber-600 font-medium">Unsaved changes</span>
      )}
      <button
        type="button"
        onClick={onReset}
        disabled={saveStatus === "saving"}
        className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-600 hover:bg-neutral-50 transition-colors disabled:opacity-50"
      >
        Reset to defaults
      </button>
      <button
        type="button"
        onClick={onSave}
        disabled={saveStatus === "saving" || !isDirty}
        className="rounded-lg bg-brand-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-brand-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {saveStatus === "saving" ? "Saving…" : "Save changes"}
      </button>
    </div>
  );
}

// ── RuleCard ───────────────────────────────────────────────────────────────────

interface RuleCardProps {
  rule:            EditableRule;
  index:           number;
  total:           number;
  catalogue:       VariantCatalogue;
  onChange:        (patch: Partial<EditableRule>) => void;
  onToggleEdit:    () => void;
  onDelete:        () => void;
  onMove:          (dir: "up" | "down") => void;
  isSelected:      boolean;
  onSelect:        () => void;
  onToggleEnabled: () => void;
  isAtLimit:       boolean;
  /** Priorities of every OTHER rule, for the live priority collision hint. */
  siblingRules:    readonly { priority: number }[];
  cardRef?:        (el: HTMLDivElement | null) => void;
  /** Outlined: the rule the address asked for (?rule=<id>). */
  isFocused?:      boolean;
  onClearFocus?:   () => void;
}

// ── Advanced-feature detection (progressive disclosure) ─────────────────────────

/** True when any leaf in the condition tree is not a plain field condition. */
function conditionHasNonFieldLeaf(c: RuleCondition): boolean {
  if (c.type === "group") return c.conditions.some(conditionHasNonFieldLeaf);
  return c.type !== "field";
}

/**
 * True when a rule already uses an "advanced" feature - an extended variant
 * slot, form/email targeting, context writes, a pack/precedence override, or a
 * non-field condition type. Used to auto-open the Advanced panel so nothing in
 * use is ever hidden behind the toggle.
 */
function ruleUsesAdvanced(rule: StoredRule): boolean {
  const p = rule.plan;
  if (
    p.featureKey || p.conversionKey || p.notificationKey || p.pageBannerKey ||
    p.themeKey || p.pricingEmphasis || p.pricingCtaMode
  ) return true;
  if (p.formVariants  && Object.keys(p.formVariants).length  > 0) return true;
  if (p.emailVariants && Object.keys(p.emailVariants).length > 0) return true;
  if (p.setContext    && p.setContext.length > 0)                 return true;
  if (p.webhook?.url)                                             return true;
  if (rule.tagOnly)                                               return true;
  if (rule.themeOnly)                                             return true;
  if (rule.highlightOnly || p.highlightKey)                       return true;
  if (rule.packId || rule.precedenceLevel)                       return true;
  return conditionHasNonFieldLeaf(rule.condition);
}

function RuleCard({
  rule,
  index,
  total,
  catalogue,
  onChange,
  onToggleEdit,
  onDelete,
  onMove,
  isSelected,
  onSelect,
  onToggleEnabled,
  isAtLimit,
  siblingRules,
  cardRef,
  isFocused = false,
  onClearFocus,
}: RuleCardProps) {
  const isFirst        = index === 0;
  const isLast         = index === total - 1;
  const isDisabled     = rule.enabled === false;
  const conditionLabel = formatCondition(rule.condition);

  // Live priority hint: is this number already used, and what is the next free
  // number within this rule's tier (reuses allocateUniquePriority).
  const priorityTier   = rule.precedenceLevel ?? inferPrecedenceLevel(rule.priority) ?? "decorative";
  const priorityTaken  = siblingRules.some((r) => r.priority === rule.priority);
  const nextFreePriority = allocateUniquePriority(siblingRules, priorityTier);

  // Progressive disclosure: advanced sections (packs/precedence, extended
  // variant slots, form/email targeting, context writes, uncommon condition
  // types) stay hidden until toggled - but auto-open when the rule already uses
  // one so nothing in use is concealed. Presentation only; data is untouched.
  const [advanced, setAdvanced] = useState(() => ruleUsesAdvanced(rule));

  return (
    <div
      ref={cardRef}
      onClick={isFocused ? onClearFocus : undefined}
      className={`rounded-xl border bg-white shadow-sm overflow-hidden transition-opacity${isDisabled ? " opacity-60" : ""}${
        isFocused ? " border-indigo-400 ring-2 ring-indigo-200" : " border-neutral-200"
      }`}
    >
      {/* ── Summary row ───────────────────────────────────────────────── */}
      <div className="flex items-start gap-3 px-4 py-3">
        {/* Selection checkbox · nudge down so it aligns with the first text line */}
        <input
          type="checkbox"
          checked={isSelected}
          onChange={onSelect}
          onClick={(e) => e.stopPropagation()}
          className="shrink-0 mt-1 h-4 w-4 rounded border-neutral-300 text-brand-600 focus:ring-brand-500 cursor-pointer"
          aria-label={`Select rule: ${rule.label || "Unnamed rule"}`}
        />

        <span className="shrink-0 w-8 h-8 flex items-center justify-center rounded-full bg-neutral-100 text-xs font-mono font-semibold text-neutral-600">
          {rule.priority}
        </span>

        <div className="flex-1 min-w-0">
          <div className="flex items-baseline gap-x-2 gap-y-1 flex-wrap">
            <p className="text-sm font-medium text-neutral-900">
              {rule.label || <span className="italic text-neutral-400">Unnamed rule</span>}
            </p>
            {isDisabled && (
              <span className="inline-flex items-center rounded-full border border-neutral-200 bg-neutral-100 px-2 py-0.5 text-[10px] font-medium text-neutral-500">
                disabled
              </span>
            )}
            {rule.packId && RULE_PACK_REGISTRY[rule.packId] && (
              <PackBadge packId={rule.packId} />
            )}
            {rule.plan?.webhook?.url && (
              <span
                className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700"
                title={rule.webhookOnly ? "Webhook-only rule (does not set a variant)" : "Fires an outbound webhook when it wins"}
              >
                {rule.webhookOnly ? "Webhook-only" : "Webhook"}
              </span>
            )}
            {rule.highlightOnly === true && (
              <span
                className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700"
                title={`Highlight-only rule: shows ${rule.plan.highlightKey ?? "a highlight"} in the highlight slot, whatever rule sets the hero, proof and cta`}
              >
                Highlight
              </span>
            )}
            {rule.tagOnly === true && (
              <span
                className="inline-flex items-center rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[10px] font-medium text-teal-700"
                title="Tag-only rule (writes context, does not set a variant)"
              >
                Tag-only
              </span>
            )}
            {rule.themeOnly === true && (
              <span
                className="inline-flex items-center rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-medium text-violet-700"
                title="Theme-only rule (switches the theme, does not set a variant). Managed on Theme switching."
              >
                Theme-only
              </span>
            )}
            <TierChip priority={rule.priority} precedenceLevel={rule.precedenceLevel} />
          </div>
          <p
            className="text-xs text-neutral-500 mt-0.5 font-mono truncate"
            title={conditionLabel}
          >
            {conditionLabel}
          </p>
          {/* What the rule's audience changes on the pages (variant-setting rules only). */}
          {!rule.tagOnly && !rule.webhookOnly && !rule.highlightOnly && !rule.themeOnly && (
            <AudiencePagesLine heroKey={rule.plan?.heroKey} />
          )}
        </div>

        {/* Plan badges · only show at xl+ so they don't crowd narrower viewports */}
        <div className="hidden xl:flex items-start gap-1.5 shrink-0 flex-wrap max-w-xs justify-end">
          <PlanBadge block="hero"  value={rule.plan.heroKey} />
          <PlanBadge block="proof" value={rule.plan.proofKey} />
          <PlanBadge block="cta"   value={rule.plan.ctaKey} />
          {rule.plan.featureKey      && <PlanBadge block="feature"      value={rule.plan.featureKey} />}
          {rule.plan.conversionKey   && <PlanBadge block="conversion"   value={rule.plan.conversionKey} />}
          {rule.plan.notificationKey && <PlanBadge block="notification" value={rule.plan.notificationKey} />}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Enable / Disable toggle */}
          <button
            type="button"
            onClick={onToggleEnabled}
            title={isDisabled
              ? (isAtLimit ? "Plan limit reached · disable another rule first" : "Enable this rule")
              : "Disable this rule"
            }
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
              isDisabled
                ? "border-green-300 bg-green-50 text-green-700 hover:bg-green-100"
                : "border-neutral-300 bg-white text-neutral-600 hover:bg-neutral-50"
            }`}
          >
            {isDisabled ? "Enable" : "Disable"}
          </button>
          <IconButton label="Move up"   onClick={() => onMove("up")}   disabled={isFirst} icon={<ArrowUpIcon />} />
          <IconButton label="Move down" onClick={() => onMove("down")} disabled={isLast}  icon={<ArrowDownIcon />} />
          <button
            type="button"
            onClick={onToggleEdit}
            className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50 transition-colors"
          >
            {rule._editOpen ? "Done" : "Edit"}
          </button>
        </div>
      </div>

      {/* ── Edit panel ────────────────────────────────────────────────── */}
      {rule._editOpen && (
        <div className="space-y-6 border-t border-neutral-100 bg-white px-5 py-6">

          {/* Header: rule name + tier chip + enabled toggle + advanced options */}
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={rule.label}
              onChange={(e) => onChange({ label: e.target.value })}
              placeholder="Rule name"
              aria-label="Rule name"
              className="min-w-[14rem] flex-1 rounded-md border border-transparent bg-transparent px-2 py-1 text-base font-medium text-neutral-900 outline-none hover:border-neutral-200 focus:border-brand-500 focus:bg-white focus:ring-2 focus:ring-brand-200"
            />
            <TierChip priority={rule.priority} precedenceLevel={rule.precedenceLevel} />
            <button
              type="button"
              role="switch"
              aria-checked={!isDisabled}
              onClick={onToggleEnabled}
              className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                isDisabled
                  ? "bg-neutral-100 text-neutral-500 hover:bg-neutral-200"
                  : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${isDisabled ? "bg-neutral-400" : "bg-emerald-500"}`} />
              {isDisabled ? "Disabled" : "Enabled"}
            </button>
            <label className="flex shrink-0 cursor-pointer select-none items-center gap-2 text-xs font-medium text-neutral-500">
              <input
                type="checkbox"
                checked={advanced}
                onChange={(e) => setAdvanced(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-neutral-300 text-brand-600 focus:ring-brand-500"
              />
              Advanced options
            </label>
          </div>

          {/* Read-only plain-language summary, live as you edit */}
          <p className="rounded-md border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-sm leading-relaxed text-neutral-700">
            {formatRuleSentence(rule.condition, rule.plan)}
          </p>

          {/* ── When ────────────────────────────────────────────────────────── */}
          <section className="space-y-3">
            <SectionTitle>When</SectionTitle>
            <FlatGroupEditor
              condition={rule.condition}
              advanced={advanced}
              onChange={(condition) => onChange({ condition })}
            />
          </section>

          {/* ── Then show ───────────────────────────────────────────────────── */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <SectionTitle>Then show</SectionTitle>
              {advanced && (
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const key = e.target.value;
                    if (!key) return;
                    const preset = PRESET_PLANS[key];
                    if (!preset) return;
                    onChange({
                      plan: {
                        ...rule.plan,
                        heroKey:       preset.heroKey,
                        proofKey:      preset.proofKey,
                        ctaKey:        preset.ctaKey,
                        featureKey:    preset.featureKey,
                        conversionKey: preset.conversionKey,
                        pricingEmphasis: preset.pricingEmphasis,
                        pricingCtaMode:  preset.pricingCtaMode,
                      },
                    });
                    e.target.value = "";
                  }}
                  className="rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-600 hover:border-neutral-400 focus:outline-none focus:ring-1 focus:ring-neutral-400"
                  title="Fill all plan fields from a scenario preset"
                >
                  <option value="" disabled>Fill from preset</option>
                  <optgroup label="Generic / B2B SaaS">
                    {PRESET_CONDITIONS.filter((p) => p.group === "generic").map((p) => (
                      <option key={p.key} value={p.key}>{p.label}</option>
                    ))}
                  </optgroup>
                  <optgroup label="Careers">
                    {PRESET_CONDITIONS.filter((p) => p.group === "careers").map((p) => (
                      <option key={p.key} value={p.key}>{p.label}</option>
                    ))}
                  </optgroup>
                </select>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field label="Hero variant">
                <select
                  value={rule.plan.heroKey}
                  onChange={(e) =>
                    onChange({ plan: { ...rule.plan, heroKey: e.target.value as HeroVariantKey } })
                  }
                  className={selectCls}
                >
                  <VariantOptions entries={catalogue.hero} />
                </select>
              </Field>

              <Field label="Proof variant">
                <select
                  value={rule.plan.proofKey}
                  onChange={(e) =>
                    onChange({ plan: { ...rule.plan, proofKey: e.target.value as ProofVariantKey } })
                  }
                  className={selectCls}
                >
                  <VariantOptions entries={catalogue.proof} />
                </select>
              </Field>

              <Field label="CTA variant">
                <select
                  value={rule.plan.ctaKey}
                  onChange={(e) =>
                    onChange({ plan: { ...rule.plan, ctaKey: e.target.value as CTAVariantKey } })
                  }
                  className={selectCls}
                >
                  <VariantOptions entries={catalogue.cta} />
                </select>
              </Field>

              {advanced && (<>
                <Field label="Feature variant" hint="Optional. Leave blank to omit this slot.">
                  <select
                    value={rule.plan.featureKey ?? ""}
                    onChange={(e) =>
                      onChange({
                        plan: {
                          ...rule.plan,
                          featureKey: (e.target.value as FeatureVariantKey) || undefined,
                        },
                      })
                    }
                    className={selectCls}
                  >
                    <option value="">None (slot omitted)</option>
                    {catalogue.feature.map((entry) => (
                      <option key={entry.key} value={entry.key}>{entry.label}</option>
                    ))}
                  </select>
                </Field>

                <Field label="Conversion variant" hint="Optional. Leave blank to omit this slot.">
                  <select
                    value={rule.plan.conversionKey ?? ""}
                    onChange={(e) =>
                      onChange({
                        plan: {
                          ...rule.plan,
                          conversionKey: (e.target.value as ConversionVariantKey) || undefined,
                        },
                      })
                    }
                    className={selectCls}
                  >
                    <option value="">None (slot omitted)</option>
                    {catalogue.conversion.map((entry) => (
                      <option key={entry.key} value={entry.key}>{entry.label}</option>
                    ))}
                  </select>
                </Field>

                <Field label="Notification variant" hint="Optional. Leave blank to omit this slot.">
                  <select
                    value={rule.plan.notificationKey ?? ""}
                    onChange={(e) =>
                      onChange({
                        plan: {
                          ...rule.plan,
                          notificationKey: (e.target.value as NotificationVariantKey) || undefined,
                        },
                      })
                    }
                    className={selectCls}
                  >
                    <option value="">None (slot omitted)</option>
                    {catalogue.notification.map((entry) => (
                      <option key={entry.key} value={entry.key}>{entry.label}</option>
                    ))}
                  </select>
                </Field>
              </>)}
            </div>

            {advanced && (<>
              <VariantTargetFields
                title="Form variants"
                groups={catalogue.forms}
                value={rule.plan.formVariants}
                onChange={(next) => onChange({ plan: { ...rule.plan, formVariants: next } })}
                formatLabel={formatFormKey}
                emptyHint="No variants yet. Add them on the form page to target one here."
                defaultOptionLabel="Default form"
              />
              <VariantTargetFields
                title="Email variants"
                groups={catalogue.emails}
                value={rule.plan.emailVariants}
                onChange={(next) => onChange({ plan: { ...rule.plan, emailVariants: next } })}
                formatLabel={formatEmailKey}
                emptyHint="No variants yet. Add them on the email page to target one here."
                defaultOptionLabel="Default email"
              />

              <SetContextFields
                value={rule.plan.setContext}
                onChange={(next) => onChange({ plan: { ...rule.plan, setContext: next } })}
              />
              {((rule.plan.setContext?.length ?? 0) > 0 || rule.tagOnly === true) && (
                <label className="flex items-start gap-2 text-xs text-neutral-700">
                  <input
                    type="checkbox"
                    checked={rule.tagOnly === true}
                    onChange={(e) => onChange({
                      tagOnly:     e.target.checked ? true : undefined,
                      // The two modes exclude each other (validateStoredConfig).
                      ...(e.target.checked ? { webhookOnly: undefined } : {}),
                    })}
                    className="mt-0.5 rounded border-neutral-300 text-brand-600 focus:ring-brand-500"
                  />
                  <span>
                    <span className="font-medium">Tag-only rule</span>: only write the context above when the condition matches, and do <span className="font-medium">not</span> pick a variant. Lower-priority rules still get their turn, and matches still count in the rule statistics. The variant plan of this rule is ignored.
                  </span>
                </label>
              )}
              {rule.tagOnly === true && (rule.plan.setContext?.length ?? 0) === 0 && (
                <p className="text-xs font-medium text-amber-600">
                  A tag-only rule needs at least one context write, otherwise it cannot be saved.
                </p>
              )}

              <Field
                label="Outbound webhook (optional)"
                hint="POST this rule's match event to an https URL when the rule fires. Fire-and-forget — it never blocks or changes the decision."
              >
                <input
                  type="url"
                  value={rule.plan.webhook?.url ?? ""}
                  onChange={(e) => {
                    const url = e.target.value.trim();
                    // Preserve secret / payloadFields when the URL changes.
                    onChange({ plan: { ...rule.plan, webhook: url ? { ...rule.plan.webhook, url } : undefined } });
                  }}
                  placeholder="https://hooks.example.com/mc/rule-matched"
                  className={inputCls}
                />
                {rule.plan.webhook?.url && !isSafeWebhookUrl(rule.plan.webhook.url) && (
                  <span className="mt-1 block text-xs font-medium text-amber-600">
                    Must be an absolute https URL to a public host (no localhost / private IPs).
                  </span>
                )}
                {rule.plan.webhook?.url && (
                  <label className="mt-2 flex items-start gap-2 text-xs text-neutral-700">
                    <input
                      type="checkbox"
                      checked={rule.webhookOnly === true}
                      onChange={(e) => onChange({
                        webhookOnly: e.target.checked ? true : undefined,
                        ...(e.target.checked ? { tagOnly: undefined } : {}),
                      })}
                      className="mt-0.5 rounded border-neutral-300 text-brand-600 focus:ring-brand-500"
                    />
                    <span>
                      <span className="font-medium">Webhook-only rule</span> — fire this webhook whenever the condition matches, but do <span className="font-medium">not</span> set a personalization variant. The rule is evaluated independently of the first-match variant decision, so it never competes with your personalization rules.
                    </span>
                  </label>
                )}
                {rule.plan.webhook?.url && (
                  <label className="mt-2 flex items-start gap-2 text-xs text-neutral-700">
                    <input
                      type="checkbox"
                      checked={rule.plan.webhook?.fireOncePerSession === true}
                      onChange={(e) => onChange({ plan: { ...rule.plan, webhook: { ...rule.plan.webhook, url: rule.plan.webhook!.url, fireOncePerSession: e.target.checked ? true : undefined } } })}
                      className="mt-0.5 rounded border-neutral-300 text-brand-600 focus:ring-brand-500"
                    />
                    <span>
                      <span className="font-medium">Fire once per session</span> — deliver this webhook at most once per visitor session instead of on every pageview.
                    </span>
                  </label>
                )}
                {rule.plan.webhook?.url && (
                  <div className="mt-2">
                    <p className="text-xs font-medium text-neutral-600">Payload fields</p>
                    <p className="text-[11px] text-neutral-400">Added to the payload when the visitor&apos;s consent permits (firmographic = enrichment, scoring = personalization, person = personalization + enrichment).</p>
                    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
                      {PAYLOAD_FIELD_CATALOG.map((f) => {
                        const selected = rule.plan.webhook?.payloadFields ?? [];
                        const on = selected.includes(f.key);
                        return (
                          <label key={f.key} className="inline-flex items-center gap-1 text-xs text-neutral-700">
                            <input
                              type="checkbox"
                              checked={on}
                              onChange={(e) => {
                                const next = e.target.checked ? [...selected, f.key] : selected.filter((k) => k !== f.key);
                                onChange({ plan: { ...rule.plan, webhook: { ...rule.plan.webhook, url: rule.plan.webhook!.url, payloadFields: next.length ? next : undefined } } });
                              }}
                              className="rounded border-neutral-300 text-brand-600 focus:ring-brand-500"
                            />
                            <span title={f.gate ? `consent-gated: ${f.gate}` : undefined}>
                              {f.label}{f.gate && <span className="text-amber-600">*</span>}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                    <p className="mt-1 text-[11px] text-neutral-400"><span className="text-amber-600">*</span> consent-gated</p>
                  </div>
                )}
              </Field>
            </>)}
          </section>

          {/* ── Priority ────────────────────────────────────────────────────── */}
          <section className="space-y-3">
            <SectionTitle>Priority</SectionTitle>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Priority" hint="Lower number = higher priority. Must be unique.">
                <input
                  type="number"
                  value={rule.priority}
                  min={1}
                  max={9999}
                  onChange={(e) =>
                    onChange({ priority: Math.max(1, parseInt(e.target.value, 10) || 1) })
                  }
                  className={inputCls}
                />
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                  {priorityTaken ? (
                    <span className="text-xs font-medium text-amber-600">
                      Priority {rule.priority} is already used by another rule.
                    </span>
                  ) : (
                    <span className="text-xs text-neutral-400">Priority {rule.priority} is free.</span>
                  )}
                  {priorityTaken && nextFreePriority !== rule.priority && (
                    <button
                      type="button"
                      onClick={() => onChange({ priority: nextFreePriority })}
                      className="rounded border border-brand-200 bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700 hover:bg-brand-100 transition-colors"
                    >
                      Use next free: {nextFreePriority}
                    </button>
                  )}
                </div>
              </Field>

              <Field label="Reason" hint="Shown in debug output and analytics events.">
                <input
                  type="text"
                  value={rule.reason}
                  onChange={(e) => onChange({ reason: e.target.value })}
                  placeholder="e.g. Traffic source indicates search or problem intent."
                  className={inputCls}
                />
              </Field>
            </div>

            {advanced && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Rule pack" hint="Organisational group for admin filtering. Does not affect evaluation.">
                  <select
                    value={rule.packId ?? ""}
                    onChange={(e) => onChange({ packId: e.target.value || undefined })}
                    className={selectCls}
                  >
                    <option value="">None</option>
                    {Object.values(RULE_PACK_REGISTRY).map((pack) => (
                      <option key={pack.id} value={pack.id}>{pack.label}</option>
                    ))}
                  </select>
                </Field>

                <Field label="Precedence tier" hint="Overrides the tier inferred from priority. Leave blank to infer automatically.">
                  <select
                    value={rule.precedenceLevel ?? ""}
                    onChange={(e) =>
                      onChange({ precedenceLevel: (e.target.value as PrecedenceLevel) || undefined })
                    }
                    className={selectCls}
                  >
                    <option value="">Infer from priority</option>
                    {(Object.entries(PRECEDENCE_TIERS) as [PrecedenceLevel, typeof PRECEDENCE_TIERS[PrecedenceLevel]][]).map(([level, meta]) => (
                      <option key={level} value={level}>
                        {meta.label} ({meta.range[0]}-{meta.range[1]})
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            )}
          </section>

          <div className="flex justify-end border-t border-neutral-200 pt-4">
            <button
              type="button"
              onClick={onDelete}
              className="text-sm font-medium text-red-600 hover:text-red-800 transition-colors"
            >
              Delete rule
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── DefaultPlanCard ────────────────────────────────────────────────────────────

function DefaultPlanCard({
  plan,
  editOpen,
  catalogue,
  onToggleEdit,
  onChange,
}: {
  plan:         StoredDefaultPlan;
  editOpen:     boolean;
  catalogue:    VariantCatalogue;
  onToggleEdit: () => void;
  onChange:     (patch: Partial<StoredDefaultPlan>) => void;
}) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-3">
        <span className="shrink-0 w-8 h-8 flex items-center justify-center rounded-full border border-dashed border-neutral-300 text-xs font-mono text-neutral-400">
          ·
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-neutral-900">Default (no match)</p>
          <p className="text-xs text-neutral-500 mt-0.5">Applied when no rule fires.</p>
        </div>
        <div className="hidden sm:flex items-center gap-1.5 shrink-0 flex-wrap">
          <PlanBadge block="hero"  value={plan.heroKey} />
          <PlanBadge block="proof" value={plan.proofKey} />
          <PlanBadge block="cta"   value={plan.ctaKey} />
          {plan.featureKey      && <PlanBadge block="feature"      value={plan.featureKey} />}
          {plan.conversionKey   && <PlanBadge block="conversion"   value={plan.conversionKey} />}
          {plan.notificationKey && <PlanBadge block="notification" value={plan.notificationKey} />}
        </div>
        <button
          type="button"
          onClick={onToggleEdit}
          className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50 transition-colors"
        >
          {editOpen ? "Done" : "Edit"}
        </button>
      </div>

      {editOpen && (
        <div className="border-t border-neutral-100 bg-neutral-50 px-5 py-5 space-y-5">
          <Field label="Reason" hint="Shown in debug output and analytics events.">
            <input
              type="text"
              value={plan.reason}
              onChange={(e) => onChange({ reason: e.target.value })}
              className={inputCls}
            />
          </Field>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {/* Core slots */}
              <Field label="Hero variant">
                <select
                  value={plan.heroKey}
                  onChange={(e) => onChange({ heroKey: e.target.value as HeroVariantKey })}
                  className={selectCls}
                >
                  <VariantOptions entries={catalogue.hero} />
                </select>
              </Field>
              <Field label="Proof variant">
                <select
                  value={plan.proofKey}
                  onChange={(e) => onChange({ proofKey: e.target.value as ProofVariantKey })}
                  className={selectCls}
                >
                  <VariantOptions entries={catalogue.proof} />
                </select>
              </Field>
              <Field label="CTA variant">
                <select
                  value={plan.ctaKey}
                  onChange={(e) => onChange({ ctaKey: e.target.value as CTAVariantKey })}
                  className={selectCls}
                >
                  <VariantOptions entries={catalogue.cta} />
                </select>
              </Field>
              {/* Extended slots */}
              <Field label="Feature variant" hint="Optional · omit to skip this slot.">
                <select
                  value={plan.featureKey ?? ""}
                  onChange={(e) =>
                    onChange({ featureKey: (e.target.value as FeatureVariantKey) || undefined })
                  }
                  className={selectCls}
                >
                  <option value="">None (slot omitted)</option>
                  {catalogue.feature.map((entry) => (
                    <option key={entry.key} value={entry.key}>{entry.label}</option>
                  ))}
                </select>
              </Field>
              <Field label="Conversion variant" hint="Optional · omit to skip this slot.">
                <select
                  value={plan.conversionKey ?? ""}
                  onChange={(e) =>
                    onChange({ conversionKey: (e.target.value as ConversionVariantKey) || undefined })
                  }
                  className={selectCls}
                >
                  <option value="">None (slot omitted)</option>
                  {catalogue.conversion.map((entry) => (
                    <option key={entry.key} value={entry.key}>{entry.label}</option>
                  ))}
                </select>
              </Field>
              <Field label="Notification variant" hint="Optional. Omit to skip this slot.">
                <select
                  value={plan.notificationKey ?? ""}
                  onChange={(e) =>
                    onChange({ notificationKey: (e.target.value as NotificationVariantKey) || undefined })
                  }
                  className={selectCls}
                >
                  <option value="">None (slot omitted)</option>
                  {catalogue.notification.map((entry) => (
                    <option key={entry.key} value={entry.key}>{entry.label}</option>
                  ))}
                </select>
              </Field>
          </div>

          {/* Form + email variants: default variant per key */}
          <VariantTargetFields
                title="Form variants"
                groups={catalogue.forms}
                value={plan.formVariants}
                onChange={(next) => onChange({ formVariants: next })}
                formatLabel={formatFormKey}
                emptyHint="No variants yet. Add them on the form page to target one here."
                defaultOptionLabel="Default form"
              />
              <VariantTargetFields
                title="Email variants"
                groups={catalogue.emails}
                value={plan.emailVariants}
                onChange={(next) => onChange({ emailVariants: next })}
                formatLabel={formatEmailKey}
                emptyHint="No variants yet. Add them on the email page to target one here."
                defaultOptionLabel="Default email"
              />

          {/* Context writes for the default plan */}
          <SetContextFields
            value={plan.setContext}
            onChange={(next) => onChange({ setContext: next })}
          />
        </div>
      )}
    </div>
  );
}

// ── FlatGroupEditor ────────────────────────────────────────────────────────────

/**
 * Multi-condition editor for a rule's condition block.
 *
 * Renders a flat list of leaf conditions (field or named) with an AND / OR
 * logic toggle at the top when more than one condition is present.
 *
 * The internal EditorGroup model is derived from the incoming RuleCondition prop
 * on every render - the parent holds the source-of-truth condition and all
 * mutations propagate upward via onChange.
 *
 * Save behaviour:
 *   • 1 condition  → saved as the leaf itself (no group wrapper)
 *   • 2+ conditions → saved as GroupCondition { type: "group", logic, conditions }
 */
function FlatGroupEditor({
  condition,
  onChange,
  advanced = false,
}: {
  condition: RuleCondition;
  onChange:  (c: RuleCondition) => void;
  advanced?: boolean;
}) {
  const group = toEditorGroup(condition);

  const emit = (next: EditorGroup) => onChange(fromEditorGroup(next));

  const handleLogicChange = (logic: "and" | "or") => {
    emit({ ...group, logic });
  };

  const handleLeafChange = (i: number, leaf: EditorLeaf) => {
    const leaves = group.leaves.map((l, idx) => (idx === i ? leaf : l));
    emit({ ...group, leaves });
  };

  const handleAddLeaf = () => {
    emit({ ...group, leaves: [...group.leaves, defaultLeaf()] });
  };

  const handleRemoveLeaf = (i: number) => {
    if (group.leaves.length <= 1) return;
    const leaves = group.leaves.filter((_, idx) => idx !== i);
    emit({ ...group, leaves });
  };

  const isMulti = group.leaves.length > 1;

  const genericPresets = PRESET_CONDITIONS.filter((p) => p.group === "generic");
  const careersPresets = PRESET_CONDITIONS.filter((p) => p.group === "careers");

  const handlePresetSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const key = e.target.value;
    if (!key) return;
    const preset = PRESET_CONDITIONS.find((p) => p.key === key);
    if (!preset) return;
    emit({ logic: preset.logic, leaves: [...preset.leaves] });
    // Reset the select back to the placeholder so it can be re-used.
    e.target.value = "";
  };

  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border border-neutral-200 bg-white px-4 py-3">
      <legend className="text-xs font-semibold uppercase tracking-wide text-neutral-500 px-1">
        {isMulti ? "Conditions" : "Condition"}
      </legend>

      {/* ── Quick preset selector (advanced power-shortcut) ───────────── */}
      {advanced && (
        <div className="flex items-center justify-between gap-2 -mt-1">
          <span className="text-xs text-neutral-400">Start from a preset or build manually below.</span>
          <select
            defaultValue=""
            onChange={handlePresetSelect}
            className="rounded-md border border-neutral-200 bg-neutral-50 px-2 py-1 text-xs text-neutral-500 shadow-sm hover:border-neutral-300 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200 cursor-pointer"
            aria-label="Apply a quick preset condition"
            title="Replace conditions with a scenario preset"
          >
            <option value="" disabled>Quick preset…</option>
            <optgroup label="Generic / B2B SaaS">
              {genericPresets.map((p) => (
                <option key={p.key} value={p.key}>{p.icon} {p.label}</option>
              ))}
            </optgroup>
            <optgroup label="Careers">
              {careersPresets.map((p) => (
                <option key={p.key} value={p.key}>{p.icon} {p.label}</option>
              ))}
            </optgroup>
          </select>
        </div>
      )}

      {/* ── AND / OR logic selector (only shown for 2+ conditions) ───── */}
      {isMulti && (
        <div className="flex items-center gap-2 rounded-md bg-neutral-50 border border-neutral-200 px-3 py-2">
          <span className="text-xs text-neutral-500 font-medium shrink-0">Match</span>
          <div role="radiogroup" aria-label="Match all or any conditions" className="inline-flex rounded-md border border-neutral-300 bg-white p-0.5">
            {(["and", "or"] as const).map((lg) => {
              const active = group.logic === lg;
              return (
                <button
                  key={lg}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => handleLogicChange(lg)}
                  className={`rounded px-2.5 py-0.5 text-xs font-medium transition-colors ${
                    active ? "bg-brand-600 text-white" : "text-neutral-600 hover:text-neutral-900"
                  }`}
                >
                  {lg === "and" ? "All" : "Any"}
                </button>
              );
            })}
          </div>
          <span className="text-xs text-neutral-500 shrink-0">of the following conditions</span>
        </div>
      )}

      {/* ── Condition rows ────────────────────────────────────────────── */}
      <div className="flex flex-col gap-2">
        {group.leaves.map((leaf, i) => (
          <ConditionRow
            key={i}
            leaf={leaf}
            index={i}
            isOnly={!isMulti}
            showLogicLabel={isMulti && i > 0}
            logic={group.logic}
            advanced={advanced}
            onChange={(next) => handleLeafChange(i, next)}
            onRemove={() => handleRemoveLeaf(i)}
          />
        ))}
      </div>

      {/* ── Add condition ────────────────────────────────────────────── */}
      <button
        type="button"
        onClick={handleAddLeaf}
        className="mt-1 self-start text-xs font-medium text-brand-600 hover:text-brand-800 transition-colors"
      >
        + Add condition
      </button>
    </fieldset>
  );
}

// ── ConditionRow ───────────────────────────────────────────────────────────────

/**
 * A single leaf condition within a FlatGroupEditor.
 *
 * Renders a type selector (field / named) in the header bar alongside the
 * remove button, then the appropriate body: FieldConditionEditor for field
 * conditions or a named-condition selector for named ones.
 *
 * `isOnly`           - true when this is the only condition in the group;
 *                      hides the Remove button (can't reduce to zero conditions).
 * `showLogicLabel`   - true for all rows after the first when multi-condition;
 *                      renders a small AND/OR badge as a visual separator.
 */
function ConditionRow({
  leaf,
  isOnly,
  showLogicLabel,
  logic,
  advanced,
  onChange,
  onRemove,
}: {
  leaf:           EditorLeaf;
  index:          number;
  isOnly:         boolean;
  showLogicLabel: boolean;
  logic:          "and" | "or";
  advanced:       boolean;
  onChange:       (l: EditorLeaf) => void;
  onRemove:       () => void;
}) {
  const namedConditions = Object.entries(NAMED_CONDITIONS) as [
    NamedConditionId,
    { label: string; description: string },
  ][];

  const attributeDecls = useContext(AttributeCatalogueContext);

  const handleTypeChange = (type: "field" | "named" | "context" | "flag" | "attribute") => {
    if (type === "field") {
      onChange({ type: "field", field: "source", operator: "equals", value: "google" });
    } else if (type === "named") {
      onChange({ type: "named", name: "returning_cta_clicked" });
    } else if (type === "flag") {
      onChange({ type: "flag", name: "", operator: "equals", value: true });
    } else if (type === "attribute") {
      const first = attributeDecls[0];
      onChange({
        type: "attribute",
        name: first?.name ?? "",
        operator: "equals",
        value: first?.type === "boolean" ? true : first?.type === "number" ? 0 : "",
      });
    } else {
      onChange({ type: "context", contextId: ALL_CONTEXT_IDS[0] as ContextId });
    }
  };

  return (
    <div>
      {/* AND / OR connector label between rows */}
      {showLogicLabel && (
        <div className="flex items-center gap-2 py-1 pl-1">
          <span className="inline-flex items-center rounded border border-neutral-300 bg-neutral-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-neutral-500 uppercase tracking-wider">
            {logic}
          </span>
        </div>
      )}

      {/* Condition card */}
      <div className="rounded-lg border border-neutral-200 bg-neutral-50 overflow-hidden">
        {/* Header: type selector (advanced) + remove */}
        <div className="flex items-center justify-between gap-2 border-b border-neutral-200 bg-white px-3 py-2">
          {advanced ? (
            <select
              value={leaf.type}
              onChange={(e) => handleTypeChange(e.target.value as "field" | "named" | "context" | "flag" | "attribute")}
              className="rounded-md border border-neutral-300 bg-white px-2 py-1 text-xs font-medium text-neutral-700 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
              aria-label="Condition type"
            >
              <option value="field">Field condition</option>
              <option value="named">Named condition</option>
              <option value="context">Context condition</option>
              <option value="flag">Flag condition</option>
              {(attributeDecls.length > 0 || leaf.type === "attribute") && (
                <option value="attribute">Attribute condition</option>
              )}
            </select>
          ) : (
            // Calm view: field conditions only. Named/Context/Flag types live
            // behind the Advanced toggle. A static label keeps the header honest
            // for the rare rule that already uses another type.
            <span className="text-xs font-medium text-neutral-500">
              {leaf.type === "field"   ? "Field condition"
               : leaf.type === "named"   ? "Named condition"
               : leaf.type === "context" ? "Context condition"
               : leaf.type === "attribute" ? "Attribute condition"
               : "Flag condition"}
            </span>
          )}

          {!isOnly && (
            <button
              type="button"
              onClick={onRemove}
              className="text-xs font-medium text-neutral-400 hover:text-red-600 transition-colors"
              aria-label="Remove condition"
            >
              Remove
            </button>
          )}
        </div>

        {/* Body */}
        <div className="px-3 py-3 flex flex-col gap-3">
          {leaf.type === "field" && (
            <FieldConditionEditor
              field={leaf.field}
              operator={leaf.operator ?? "equals"}
              value={leaf.value}
              onChange={(field, operator, value) =>
                onChange({ type: "field", field, operator, value })
              }
            />
          )}

          {leaf.type === "named" && (
            <Field label="Named condition">
              <select
                value={leaf.name}
                onChange={(e) =>
                  onChange({ type: "named", name: e.target.value as NamedConditionId })
                }
                className={selectCls}
              >
                {namedConditions.map(([name, meta]) => (
                  <option key={name} value={name}>{meta.label}</option>
                ))}
              </select>
              <p className="mt-1.5 text-xs text-neutral-500">
                {NAMED_CONDITIONS[leaf.name].description}
              </p>
            </Field>
          )}

          {leaf.type === "context" && (
            <Field
              label="Context"
              hint="Reusable named predicate from the Context Library. Evaluated once per request."
            >
              <select
                value={leaf.contextId}
                onChange={(e) =>
                  onChange({ type: "context", contextId: e.target.value as ContextId })
                }
                className={selectCls}
              >
                {ALL_CONTEXT_IDS.map((id) => {
                  const ctx = CONTEXT_REGISTRY[id];
                  return (
                    <option key={id} value={id}>
                      {ctx?.label ?? id}
                    </option>
                  );
                })}
              </select>
              {leaf.contextId && CONTEXT_REGISTRY[leaf.contextId] && (
                <p className="mt-1.5 text-xs text-neutral-500">
                  {CONTEXT_REGISTRY[leaf.contextId].description}
                </p>
              )}
            </Field>
          )}

          {leaf.type === "flag" && (
            <FlagConditionEditor
              name={leaf.name}
              operator={leaf.operator ?? "equals"}
              value={leaf.value}
              onChange={(name, operator, value) =>
                onChange({ type: "flag", name, operator, value })
              }
            />
          )}

          {leaf.type === "attribute" && (
            <AttributeConditionEditor
              declarations={attributeDecls}
              name={leaf.name}
              operator={leaf.operator ?? "equals"}
              value={leaf.value}
              onChange={(name, operator, value) =>
                onChange({ type: "attribute", name, operator, value })
              }
            />
          )}
        </div>
      </div>
    </div>
  );
}

// ── FlagConditionEditor ──────────────────────────────────────────────────────────

/**
 * Editor for a FlagCondition - reads a rule-written flag from ctx.ruleContext.
 *
 * Flag names are free-form (own flags like "gericht_binnengekomen"), so the name
 * is a text input with a datalist of override-target suggestions. Reserved
 * internal keys (prefixed "__", e.g. __entryPath) are never suggested and are
 * stripped from typed input - team members cannot read or target them here.
 * Operators mirror field conditions minus the array (in/not_in) operators.
 */
function FlagConditionEditor({
  name,
  operator,
  value,
  onChange,
}: {
  name:     string;
  operator: FieldOperator;
  value:    string | number | boolean | undefined;
  onChange: (name: string, operator: FieldOperator, value: string | number | boolean | undefined) => void;
}) {
  const listId = useId();
  const effectiveOp: FieldOperator = FLAG_OPERATORS.includes(operator) ? operator : "equals";

  const handleOperatorChange = (newOp: FieldOperator) => {
    // Adjust the value to fit the new operator: none for existence checks,
    // number for ordering, string for substring, else keep/seed a scalar.
    let newValue: string | number | boolean | undefined = value;
    if (NO_VALUE_OPERATORS.has(newOp))            newValue = undefined;
    else if (NUMERIC_OPERATORS.has(newOp))        newValue = typeof value === "number" ? value : 0;
    else if (STRING_ONLY_OPERATORS.has(newOp))    newValue = typeof value === "string" ? value : "";
    else if (value === undefined)                 newValue = true;
    onChange(name, newOp, newValue);
  };

  return (
    <>
      <Field
        label="Flag name"
        hint="Own flag written by a rule (e.g. gericht_binnengekomen). Internal keys (__) are reserved."
      >
        <input
          type="text"
          value={name}
          list={listId}
          placeholder="gericht_binnengekomen"
          onChange={(e) => onChange(sanitizeContextKey(e.target.value), effectiveOp, value)}
          className={inputCls}
        />
        <datalist id={listId}>
          {OVERRIDE_KEY_SUGGESTIONS.map((k) => (
            <option key={k} value={k} />
          ))}
        </datalist>
      </Field>

      <Field label="Operator">
        <select
          value={effectiveOp}
          onChange={(e) => handleOperatorChange(e.target.value as FieldOperator)}
          className={selectCls}
        >
          {FLAG_OPERATORS.map((op) => (
            <option key={op} value={op}>{OPERATOR_LABELS[op]}</option>
          ))}
        </select>
      </Field>

      {!NO_VALUE_OPERATORS.has(effectiveOp) && (
        <Field label="Value">
          <ScalarValueInput
            operator={effectiveOp}
            value={value}
            onChange={(v) => onChange(name, effectiveOp, v)}
          />
        </Field>
      )}
    </>
  );
}

// ── AttributeConditionEditor ─────────────────────────────────────────────────────

/**
 * Editor for an AttributeCondition - reads a per-request domain attribute from
 * ctx.customAttributes. Unlike a flag, the name is picked from the tenant's
 * declared attributes (not free-form). When the selected attribute declares
 * allowedValues, the value becomes a dropdown; otherwise it is a scalar input.
 * Operators mirror flag conditions (scalar, no array ops).
 */
function AttributeConditionEditor({
  declarations,
  name,
  operator,
  value,
  onChange,
}: {
  declarations: readonly CustomAttributeDeclaration[];
  name:         string;
  operator:     FieldOperator;
  value:        string | number | boolean | undefined;
  onChange:     (name: string, operator: FieldOperator, value: string | number | boolean | undefined) => void;
}) {
  const decl = declarations.find((d) => d.name === name);

  // Offer only operators that fit the declared type: existence + equality always,
  // ordering for number, substring for string. Falls back to all scalar ops when
  // the attribute has no declaration yet.
  const allowedOps: readonly FieldOperator[] = FLAG_OPERATORS.filter((op) => {
    if (!decl) return true;
    if (NO_VALUE_OPERATORS.has(op)) return true;
    if (NUMERIC_OPERATORS.has(op)) return decl.type === "number";
    if (STRING_ONLY_OPERATORS.has(op)) return decl.type === "string";
    return true; // equals / not_equals
  });
  const effectiveOp: FieldOperator = allowedOps.includes(operator) ? operator : "equals";

  const handleOperatorChange = (newOp: FieldOperator) => {
    let newValue: string | number | boolean | undefined = value;
    if (NO_VALUE_OPERATORS.has(newOp))         newValue = undefined;
    else if (NUMERIC_OPERATORS.has(newOp))     newValue = typeof value === "number" ? value : 0;
    else if (STRING_ONLY_OPERATORS.has(newOp)) newValue = typeof value === "string" ? value : "";
    else if (value === undefined)              newValue = decl?.type === "boolean" ? true : decl?.type === "number" ? 0 : "";
    onChange(name, newOp, newValue);
  };

  const hasAllowed = !!decl?.allowedValues && decl.allowedValues.length > 0;

  return (
    <>
      <Field label="Attribute" hint="A domain attribute declared under Personalization > Custom attributes.">
        <select
          value={name}
          onChange={(e) => onChange(e.target.value, effectiveOp, value)}
          className={selectCls}
        >
          {declarations.length === 0 && <option value="">No attributes declared</option>}
          {declarations.map((d) => (
            <option key={d.name} value={d.name}>{d.label ? `${d.label} (${d.name})` : d.name}</option>
          ))}
        </select>
      </Field>

      <Field label="Operator">
        <select
          value={effectiveOp}
          onChange={(e) => handleOperatorChange(e.target.value as FieldOperator)}
          className={selectCls}
        >
          {allowedOps.map((op) => (
            <option key={op} value={op}>{OPERATOR_LABELS[op]}</option>
          ))}
        </select>
      </Field>

      {!NO_VALUE_OPERATORS.has(effectiveOp) && (
        <Field label="Value">
          {hasAllowed ? (
            <select
              value={value === undefined ? "" : String(value)}
              onChange={(e) => {
                const raw = e.target.value;
                onChange(name, effectiveOp, decl?.type === "number" ? Number(raw) : raw);
              }}
              className={selectCls}
            >
              <option value="">Select a value</option>
              {decl!.allowedValues!.map((v) => (
                <option key={String(v)} value={String(v)}>{String(v)}</option>
              ))}
            </select>
          ) : (
            <ScalarValueInput
              operator={effectiveOp}
              value={value}
              onChange={(v) => onChange(name, effectiveOp, v)}
            />
          )}
        </Field>
      )}
    </>
  );
}

// ── ScalarValueInput ─────────────────────────────────────────────────────────────

/**
 * Scalar value input (string | number | boolean) for flag conditions and context
 * writes. Picks the widget from the operator (numeric/string) or an explicit
 * `kind` override, defaulting to a text/number/boolean chooser.
 */
function ScalarValueInput({
  operator,
  value,
  onChange,
}: {
  operator?: FieldOperator;
  value:     string | number | boolean | undefined;
  onChange:  (v: string | number | boolean | undefined) => void;
}) {
  // Numeric ordering operators force a number input.
  if (operator && NUMERIC_OPERATORS.has(operator)) {
    return (
      <input
        type="number"
        value={typeof value === "number" ? value : ""}
        placeholder="0"
        onChange={(e) => {
          const n = parseFloat(e.target.value);
          onChange(Number.isFinite(n) ? n : undefined);
        }}
        className={inputCls}
      />
    );
  }
  // Substring operators force a string input.
  if (operator && STRING_ONLY_OPERATORS.has(operator)) {
    return (
      <input
        type="text"
        value={typeof value === "string" ? value : ""}
        placeholder="enter text…"
        onChange={(e) => onChange(e.target.value)}
        className={inputCls}
      />
    );
  }

  // equals / not_equals (or no operator): a type chooser + matching input, so the
  // author controls whether the value is text, a number, or a boolean.
  const kind: "text" | "number" | "boolean" =
    typeof value === "boolean" ? "boolean" : typeof value === "number" ? "number" : "text";

  const changeKind = (k: "text" | "number" | "boolean") => {
    if (k === "boolean")      onChange(typeof value === "boolean" ? value : true);
    else if (k === "number")  onChange(typeof value === "number" ? value : 0);
    else                      onChange(typeof value === "string" ? value : "");
  };

  return (
    <div className="flex gap-2">
      <select
        value={kind}
        onChange={(e) => changeKind(e.target.value as "text" | "number" | "boolean")}
        className={`${selectCls} max-w-[8rem]`}
        aria-label="Value type"
      >
        <option value="text">Text</option>
        <option value="number">Number</option>
        <option value="boolean">Boolean</option>
      </select>
      {kind === "boolean" ? (
        <select
          value={String(value ?? "true")}
          onChange={(e) => onChange(e.target.value === "true")}
          className={selectCls}
        >
          <option value="true">true</option>
          <option value="false">false</option>
        </select>
      ) : kind === "number" ? (
        <input
          type="number"
          value={typeof value === "number" ? value : ""}
          placeholder="0"
          onChange={(e) => {
            const n = parseFloat(e.target.value);
            onChange(Number.isFinite(n) ? n : undefined);
          }}
          className={inputCls}
        />
      ) : (
        <input
          type="text"
          value={typeof value === "string" ? value : ""}
          placeholder="enter value…"
          onChange={(e) => onChange(e.target.value)}
          className={inputCls}
        />
      )}
    </div>
  );
}

// ── FieldConditionEditor ───────────────────────────────────────────────────────

/**
 * Registry-driven field condition editor.
 *
 * Field picker    - groups all FIELD_REGISTRY entries into <optgroup> sections.
 * Operator picker - constrained to operators valid for the selected field
 *                   (from fieldDef.operators).
 * Value input     - adapts to field kind and operator:
 *                     categorical + equals/not_equals  → <select> from allowedValues
 *                     boolean                          → <select> true / false
 *                     number or ordering operator      → <input type="number">
 *                     in / not_in                      → <input> comma-separated
 *                     nullable_string / other          → <input type="text">
 *                     exists / not_exists              → no value input shown
 */
/**
 * FieldPicker
 *
 * Searchable, grouped combobox for the ~180 registry fields. Replaces a flat
 * <select>. The trigger shows a group breadcrumb ("Behaviour › Visit type"); the
 * popover offers a search box and the fields grouped by FIELD_KEYS_BY_GROUP, with
 * a curated "Common" shortlist first. Keyboard: open with Enter/Space/ArrowDown,
 * type to filter, ArrowUp/Down to move, Enter to select, Escape to close.
 */
// FieldPicker moved to ./field-controls (shared); imported above.

function FieldConditionEditor({
  field,
  operator,
  value,
  onChange,
}: {
  field:    ConditionField;
  operator: FieldOperator;
  value:    FieldConditionValue | undefined;
  onChange: (field: ConditionField, operator: FieldOperator, value: FieldConditionValue | undefined) => void;
}) {
  const fieldDef       = FIELD_REGISTRY[field as RuleFieldKey];
  const validOperators = fieldDef?.operators ?? (["equals"] as readonly FieldOperator[]);

  // Clamp operator to what the selected field allows
  const effectiveOp: FieldOperator = validOperators.includes(operator)
    ? operator
    : validOperators[0];

  const handleFieldChange = (newField: RuleFieldKey) => {
    const def      = FIELD_REGISTRY[newField];
    const firstOp  = def.operators[0];
    const firstVal = deriveDefaultValue(def, firstOp);
    onChange(newField, firstOp, firstVal);
  };

  const handleOperatorChange = (newOp: FieldOperator) => {
    const newValue = NO_VALUE_OPERATORS.has(newOp)
      ? undefined
      : NO_VALUE_OPERATORS.has(effectiveOp)
        ? deriveDefaultValue(fieldDef, newOp)
        : value;
    onChange(field, newOp, newValue);
  };

  const handleValueChange = (newValue: FieldConditionValue | undefined) => {
    onChange(field, effectiveOp, newValue);
  };

  return (
    <>
      {/* Searchable, grouped field picker with a group breadcrumb in the trigger. */}
      <Field label="Field">
        <FieldPicker value={field as RuleFieldKey} onChange={handleFieldChange} />
        {fieldDef && (
          <p className="mt-1 text-xs text-neutral-400">{fieldDef.description}</p>
        )}
      </Field>

      {/* Operator picker */}
      <Field label="Operator">
        <select
          value={effectiveOp}
          onChange={(e) => handleOperatorChange(e.target.value as FieldOperator)}
          className={selectCls}
        >
          {validOperators.map((op) => (
            <option key={op} value={op}>
              {OPERATOR_LABELS[op]}
            </option>
          ))}
        </select>
      </Field>

      {/* Value input · hidden for existence operators */}
      {!NO_VALUE_OPERATORS.has(effectiveOp) && (
        <Field
          label="Value"
          hint={
            ARRAY_VALUE_OPERATORS.has(effectiveOp)
              ? "Separate multiple values with commas"
              : undefined
          }
        >
          <FieldValueInput
            fieldDef={fieldDef}
            operator={effectiveOp}
            value={value}
            onChange={handleValueChange}
          />
        </Field>
      )}
    </>
  );
}

// FieldValueInput and deriveDefaultValue moved to ./field-controls (shared);
// imported above.

// ── VariantOptions ─────────────────────────────────────────────────────────────

/**
 * Renders <optgroup> / <option> elements for a slot's variant catalogue entries.
 *
 * Entries are grouped by source ("Platform", "CMS / Tenant", "CMS / Shared").
 * Groups with only one source level that spans all entries skip the <optgroup>
 * wrapper (platform-only catalogue) to keep the select clean.
 */
// ── VariantTargetFields ─────────────────────────────────────────────────────────

const EMAIL_TEMPLATE_LABELS: Record<string, string> = {
  abm_intro:            "ABM intro",
  application_followup: "Application follow-up",
  contact_followup:     "Contact follow-up",
  appointment_followup: "Appointment follow-up",
};

function formatFormKey(key: string): string {
  return key.charAt(0).toUpperCase() + key.slice(1);
}
function formatEmailKey(key: string): string {
  return EMAIL_TEMPLATE_LABELS[key] ?? key;
}

/**
 * Targeting for a family of tenant-authored variants (forms or emails), grouped
 * under one collapsible sub-section. Forms and emails are categories of keys,
 * not single content slots like hero/proof/cta, so they read as one block. One
 * select per key sets plan.<family>Variants[key]. A key with no authored
 * variants is shown disabled with a hint, so the feature stays discoverable.
 * Collapsed by default unless the rule already targets a variant here.
 */
function VariantTargetFields({
  title,
  groups,
  value,
  onChange,
  formatLabel,
  emptyHint,
  defaultOptionLabel,
}: {
  title:              string;
  groups:             Record<string, VariantEntry[]> | undefined;
  value:              Record<string, string> | undefined;
  onChange:           (next: Record<string, string> | undefined) => void;
  formatLabel:        (key: string) => string;
  emptyHint:          string;
  defaultOptionLabel: string;
}) {
  const keys = groups ? Object.keys(groups) : [];
  const activeCount = keys.filter((k) => !!value?.[k]).length;
  const [open, setOpen] = useState(() => activeCount > 0);
  if (keys.length === 0) return null;

  function setKey(key: string, variantKey: string) {
    const next: Record<string, string> = { ...(value ?? {}) };
    if (variantKey) next[key] = variantKey;
    else delete next[key];
    onChange(Object.keys(next).length > 0 ? next : undefined);
  }

  return (
    <div className="mt-1 border-t border-neutral-200 pt-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between text-left"
      >
        <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
          {title}
          {activeCount > 0 && (
            <span className="ml-2 font-normal normal-case text-neutral-400">
              {activeCount} targeted
            </span>
          )}
        </span>
        <span className="text-[11px] text-neutral-400">{open ? "Hide" : "Edit"}</span>
      </button>

      {open && (
        <div className="mt-3 flex flex-col gap-4">
          {keys.map((key) => {
            const entries = groups?.[key] ?? [];
            const empty   = entries.length === 0;
            return (
              <Field
                key={key}
                label={formatLabel(key)}
                hint={empty ? emptyHint : "Optional. Applied when this rule fires."}
              >
                <select
                  value={value?.[key] ?? ""}
                  onChange={(e) => setKey(key, e.target.value)}
                  className={selectCls}
                  disabled={empty}
                >
                  <option value="">{defaultOptionLabel}</option>
                  {entries.map((entry) => (
                    <option key={entry.key} value={entry.key}>
                      {entry.key}{entry.label && entry.label !== entry.key ? ` · ${entry.label}` : ""}
                    </option>
                  ))}
                </select>
              </Field>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── SetContextFields ("Set context") ──────────────────────────────────────────────

/**
 * Editor for plan.setContext - the context a rule writes when it fires ("regels
 * die context schrijven"). Rows of (key, value, sticky, monotone).
 *
 *   key      - an own flag name or a registry field key to override. Reserved
 *              internal keys ("__…") are never suggested and stripped on input.
 *   value    - scalar (text / number / boolean).
 *   sticky   - persists for the session (default on). Off = request-only.
 *   monotone - write-once: never overwrites an existing value for the key, so a
 *              latch flag does not fall back on a later view.
 *
 * Collapsed by default unless the rule already writes context.
 */
function SetContextFields({
  value,
  onChange,
}: {
  value:    RuleContextWrite[] | undefined;
  onChange: (next: RuleContextWrite[] | undefined) => void;
}) {
  const listId = useId();
  const rows = value ?? [];
  const [open, setOpen] = useState(() => rows.length > 0);

  function commit(next: RuleContextWrite[]) {
    onChange(next.length > 0 ? next : undefined);
  }

  function updateRow(i: number, patch: Partial<RuleContextWrite>) {
    commit(rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  }

  function removeRow(i: number) {
    commit(rows.filter((_, idx) => idx !== i));
  }

  function addRow() {
    setOpen(true);
    commit([...rows, { key: "", value: true, sticky: true }]);
  }

  return (
    <div className="mt-1 border-t border-neutral-200 pt-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between text-left"
      >
        <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
          Set context
          {rows.length > 0 && (
            <span className="ml-2 font-normal normal-case text-neutral-400">
              {rows.length} {rows.length === 1 ? "write" : "writes"}
            </span>
          )}
        </span>
        <span className="text-[11px] text-neutral-400">{open ? "Hide" : "Edit"}</span>
      </button>

      {open && (
        <div className="mt-3 flex flex-col gap-3">
          <p className="text-xs text-neutral-400">
            Sets context when this rule fires · an own flag or an override of a
            derived field. Overrides bypass the normal derivation (advanced).
          </p>

          {rows.map((row, i) => {
            const isOverride = OVERRIDE_KEY_SUGGESTIONS.includes(row.key);
            const fieldDef   = isOverride ? FIELD_REGISTRY[row.key as RuleFieldKey] : undefined;
            return (
              <div key={i} className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
                    Write {i + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeRow(i)}
                    className="text-xs font-medium text-neutral-400 hover:text-red-600 transition-colors"
                  >
                    Remove
                  </button>
                </div>

                <Field
                  label="Key"
                  hint={isOverride ? undefined : "Own flag name. Internal keys (__) are reserved."}
                >
                  <input
                    type="text"
                    value={row.key}
                    list={listId}
                    placeholder="gericht_binnengekomen"
                    onChange={(e) => {
                      const key = sanitizeContextKey(e.target.value);
                      const def = OVERRIDE_KEY_SUGGESTIONS.includes(key)
                        ? FIELD_REGISTRY[key as RuleFieldKey]
                        : undefined;
                      const patch: Partial<RuleContextWrite> = { key };
                      // When the key becomes a registry override, seed a value that
                      // fits the field kind if the current one doesn't (avoids a
                      // boolean landing on a categorical field like funnelStage).
                      if (def) {
                        const v = row.value;
                        const fits =
                          def.kind === "number"      ? typeof v === "number" :
                          def.kind === "boolean"     ? typeof v === "boolean" :
                          def.kind === "categorical" ? typeof v === "string" && (!def.allowedValues || def.allowedValues.includes(v)) :
                          typeof v === "string";
                        if (!fits) patch.value = deriveDefaultValue(def, "equals") as string | number | boolean;
                      }
                      updateRow(i, patch);
                    }}
                    className={inputCls}
                  />
                </Field>

                {/* Override warning · writing a registry field bypasses its derivation. */}
                {fieldDef && (
                  <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    <span aria-hidden className="mt-px">⚠</span>
                    <span>
                      Override of derived field <span className="font-mono font-semibold">{row.key}</span> ({fieldDef.label}).
                      This bypasses the normal derivation for the session · advanced use only.
                    </span>
                  </div>
                )}

                <Field label="Value">
                  {fieldDef ? (
                    // Registry override - drive the widget off the field kind so a
                    // fixed-value field (e.g. funnelStage) becomes an allowedValues
                    // dropdown and a boolean/number gets the right input.
                    <FieldValueInput
                      fieldDef={fieldDef}
                      operator="equals"
                      value={row.value}
                      onChange={(v) => {
                        const scalar = Array.isArray(v) ? v[0] : v;
                        updateRow(i, { value: (scalar ?? "") as string | number | boolean });
                      }}
                    />
                  ) : (
                    <ScalarValueInput
                      value={row.value}
                      onChange={(v) => updateRow(i, { value: v ?? "" })}
                    />
                  )}
                </Field>

                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-1.5 text-xs text-neutral-600">
                    <input
                      type="checkbox"
                      checked={row.sticky !== false}
                      onChange={(e) => updateRow(i, { sticky: e.target.checked })}
                    />
                    Sticky <span className="text-neutral-400">(persists for the session)</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-xs text-neutral-600">
                    <input
                      type="checkbox"
                      checked={row.monotone === true}
                      onChange={(e) => updateRow(i, { monotone: e.target.checked })}
                    />
                    Monotone <span className="text-neutral-400">(write-once, never falls back)</span>
                  </label>
                </div>
              </div>
            );
          })}

          <datalist id={listId}>
            {OVERRIDE_KEY_SUGGESTIONS.map((k) => (
              <option key={k} value={k} />
            ))}
          </datalist>

          <button
            type="button"
            onClick={addRow}
            className="self-start rounded-md border border-dashed border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-600 hover:border-brand-400 hover:text-brand-600 transition-colors"
          >
            + Add context write
          </button>
        </div>
      )}
    </div>
  );
}

function VariantOptions({ entries }: { entries: VariantEntry[] }) {
  // Determine the distinct source values in the order they appear.
  const sources: VariantSource[] = [];
  for (const e of entries) {
    if (!sources.includes(e.source)) sources.push(e.source);
  }

  // Single source → flat list (no optgroups needed).
  if (sources.length <= 1) {
    return (
      <>
        {entries.map((e) => (
          <option key={e.key} value={e.key}>
            {e.key} · {e.label}
          </option>
        ))}
      </>
    );
  }

  // Multiple sources → group by source.
  return (
    <>
      {sources.map((src) => {
        const group = entries.filter((e) => e.source === src);
        return (
          <optgroup key={src} label={SOURCE_LABELS[src]}>
            {group.map((e) => (
              <option key={e.key} value={e.key}>
                {e.key} · {e.label}
              </option>
            ))}
          </optgroup>
        );
      })}
    </>
  );
}

// ── PackBadge ──────────────────────────────────────────────────────────────────

const PACK_BADGE_COLORS: Record<string, string> = {
  purple:  "bg-purple-50 text-purple-700 border-purple-200",
  blue:    "bg-blue-50   text-blue-700   border-blue-200",
  slate:   "bg-slate-100 text-slate-600  border-slate-300",
  green:   "bg-green-50  text-green-700  border-green-200",
  amber:   "bg-amber-50  text-amber-700  border-amber-200",
  neutral: "bg-neutral-100 text-neutral-600 border-neutral-300",
};

function PackBadge({ packId }: { packId: string }) {
  const pack  = RULE_PACK_REGISTRY[packId];
  if (!pack) return null;
  const color = PACK_BADGE_COLORS[pack.color ?? "neutral"] ?? PACK_BADGE_COLORS.neutral;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${color}`}
      title={pack.description}
    >
      {pack.label}
    </span>
  );
}

// ── TierChip ───────────────────────────────────────────────────────────────────

const TIER_CHIP_COLORS: Record<string, string> = {
  red:     "bg-red-50    text-red-700    border-red-200",
  orange:  "bg-orange-50 text-orange-700 border-orange-200",
  blue:    "bg-blue-50   text-blue-700   border-blue-200",
  neutral: "bg-neutral-100 text-neutral-500 border-neutral-200",
};

function TierChip({
  priority,
  precedenceLevel,
}: {
  priority:         number;
  precedenceLevel?: PrecedenceLevel;
}) {
  const level = precedenceLevel ?? inferPrecedenceLevel(priority);
  if (!level) return null;
  const meta  = PRECEDENCE_TIERS[level];
  const color = TIER_CHIP_COLORS[meta.color] ?? TIER_CHIP_COLORS.neutral;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${color}`}
      title={meta.description}
    >
      {meta.label}
    </span>
  );
}

// ── ContextLibraryPanel ────────────────────────────────────────────────────────

/**
 * Read-only reference panel listing all registered context definitions.
 * Shows each context's label, description, ID, and tags.
 */
function ContextLibraryPanel({ onClose }: { onClose: () => void }) {
  const TAG_COLORS: Record<string, string> = {
    traffic:    "bg-blue-50   text-blue-700   border-blue-200",
    source:     "bg-sky-50    text-sky-700    border-sky-200",
    paid:       "bg-amber-50  text-amber-700  border-amber-200",
    visitor:    "bg-violet-50 text-violet-700 border-violet-200",
    history:    "bg-purple-50 text-purple-700 border-purple-200",
    engagement: "bg-green-50  text-green-700  border-green-200",
    intent:     "bg-orange-50 text-orange-700 border-orange-200",
    device:     "bg-slate-100 text-slate-600  border-slate-300",
    default:    "bg-neutral-100 text-neutral-500 border-neutral-200",
  };

  return (
    <div className="mb-4 rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-neutral-100 bg-neutral-50 px-4 py-3">
        <div>
          <h3 className="text-sm font-semibold text-neutral-800">Context Library</h3>
          <p className="text-xs text-neutral-500 mt-0.5">
            Reusable named predicates · reference them in rules with a &ldquo;Context condition&rdquo;.
            Evaluated once per request and cached.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-xs text-neutral-400 hover:text-neutral-700 transition-colors shrink-0"
          aria-label="Close context library"
        >
          Close
        </button>
      </div>

      {/* Context grid */}
      <div className="grid grid-cols-1 gap-px bg-neutral-100 md:grid-cols-2 lg:grid-cols-3">
        {ALL_CONTEXT_IDS.map((id) => {
          const ctx = CONTEXT_REGISTRY[id];
          if (!ctx) return null;
          return (
            <div key={id} className="bg-white px-4 py-3 flex flex-col gap-1.5">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-semibold text-neutral-800">{ctx.label}</p>
                <code className="shrink-0 rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[10px] text-neutral-500">
                  {id}
                </code>
              </div>
              <p className="text-xs text-neutral-500 leading-relaxed">{ctx.description}</p>
              {ctx.tags && ctx.tags.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-0.5">
                  {ctx.tags.map((tag) => (
                    <span
                      key={tag}
                      className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${TAG_COLORS[tag] ?? TAG_COLORS.default}`}
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── PlanBadge ──────────────────────────────────────────────────────────────────

type PlanSlot = "hero" | "proof" | "cta" | "feature" | "conversion" | "notification";

const BADGE_COLORS: Record<PlanSlot, string> = {
  hero:         "bg-violet-50 text-violet-700 border-violet-200",
  proof:        "bg-sky-50    text-sky-700    border-sky-200",
  cta:          "bg-amber-50  text-amber-700  border-amber-200",
  feature:      "bg-emerald-50 text-emerald-700 border-emerald-200",
  conversion:   "bg-rose-50   text-rose-700   border-rose-200",
  notification: "bg-indigo-50 text-indigo-700 border-indigo-200",
};

function PlanBadge({ block, value }: { block: PlanSlot; value: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-xs ${BADGE_COLORS[block]}`}
      title={`${block}: ${value}`}
    >
      {value}
    </span>
  );
}

// ── Primitives ─────────────────────────────────────────────────────────────────

function Field({
  label,
  hint,
  children,
}: {
  label:    string;
  hint?:    string;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-neutral-700">
        {label}
      </label>
      <div id={id}>{children}</div>
      {hint && <p className="text-xs text-neutral-400">{hint}</p>}
    </div>
  );
}

/** Small uppercase heading for the When / Then show / Priority sections. */
function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h4 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
      {children}
    </h4>
  );
}

function IconButton({
  label,
  icon,
  onClick,
  disabled,
}: {
  label:    string;
  icon:     React.ReactNode;
  onClick:  () => void;
  disabled: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
    >
      {icon}
    </button>
  );
}

// inputCls and selectCls moved to ./field-controls (shared); imported above.

// ── SVG icons ──────────────────────────────────────────────────────────────────

function ArrowUpIcon() {
  return (
    <svg className="size-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <path d="M8 12V4M4 7l4-4 4 4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ArrowDownIcon() {
  return (
    <svg className="size-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <path d="M8 4v8m4-3-4 4-4-4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
