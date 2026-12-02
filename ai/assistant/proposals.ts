/**
 * Proposals of the admin assistant: what a write tool turns into, and how it
 * is checked again when someone clicks Uitvoeren or Terugdraaien.
 *
 * A proposal never writes. It stores the rules config as it was when the
 * proposal was made (`before`) and as it would be after (`after`). Executing
 * saves `after` only while the live config still equals `before`; undoing
 * saves `before` only while the live config still equals `after`. Anything
 * else means someone changed the rules in between, and the click is refused.
 *
 * Pure: no DB, no model. The server code loads and saves through the existing
 * rules actions (saveTenantRulesAction, with its own validation).
 */

import {
  validateStoredConfig,
  type ExtraAllowedKeys,
  type RuleCondition,
  type StoredPlan,
  type StoredRule,
  type StoredRulesConfig,
} from "@/decision/rules/stored-rule";

/** The part of a rules config a proposal compares and saves. */
export interface RulesSnapshot {
  rules:        StoredRule[];
  defaultPlan:  StoredRulesConfig["defaultPlan"];
  rulesEnabled?: boolean;
}

export function snapshotOf(config: StoredRulesConfig): RulesSnapshot {
  return {
    rules:       config.rules,
    defaultPlan: config.defaultPlan,
    ...(config.rulesEnabled !== undefined ? { rulesEnabled: config.rulesEnabled } : {}),
  };
}

/** JSON with object keys sorted, so two equal configs compare equal. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** Rules and default plan only: rulesEnabled is switched elsewhere and is not part of a proposal. */
export function sameRules(a: RulesSnapshot, b: RulesSnapshot): boolean {
  return stableStringify({ r: a.rules, d: a.defaultPlan }) === stableStringify({ r: b.rules, d: b.defaultPlan });
}

/** The full config to hand to saveTenantRulesAction. */
export function configFromSnapshot(s: RulesSnapshot): StoredRulesConfig {
  return {
    schemaVersion: 1,
    updatedAt:     new Date().toISOString(),
    rules:         s.rules,
    defaultPlan:   s.defaultPlan,
    ...(s.rulesEnabled !== undefined ? { rulesEnabled: s.rulesEnabled } : {}),
  } as StoredRulesConfig;
}

// ── Rule change ───────────────────────────────────────────────────────────────

export interface RuleChangeInput {
  ruleId:     string;
  enabled?:   boolean;
  priority?:  number;
  label?:     string;
  condition?: RuleCondition;
  plan?:      Partial<Pick<StoredPlan, "heroKey" | "proofKey" | "ctaKey">>;
}

export type ProposalResult =
  | { ok: true;  after: RulesSnapshot; summary: string; detail: Record<string, unknown> }
  | { ok: false; error: string };

/** Apply a change to one existing rule and validate the whole config. */
export function proposeRuleChange(
  base:      RulesSnapshot,
  change:    RuleChangeInput,
  extraKeys: ExtraAllowedKeys,
): ProposalResult {
  const idx = base.rules.findIndex((r) => r.id === change.ruleId);
  if (idx < 0) return { ok: false, error: `Er is geen regel met id "${change.ruleId}".` };
  const old = base.rules[idx]!;

  const parts: string[] = [];
  const next: StoredRule = { ...old };
  if (change.enabled !== undefined && change.enabled !== (old.enabled !== false)) {
    next.enabled = change.enabled;
    parts.push(change.enabled ? "aanzetten" : "uitzetten");
  }
  if (change.priority !== undefined && change.priority !== old.priority) {
    if (!Number.isInteger(change.priority) || change.priority < 0) {
      return { ok: false, error: "De volgorde (priority) moet een heel getal van 0 of hoger zijn." };
    }
    next.priority = change.priority;
    parts.push(`volgorde ${old.priority} → ${change.priority}`);
  }
  if (change.label !== undefined && change.label.trim() !== "" && change.label.trim() !== old.label) {
    next.label = change.label.trim();
    parts.push("nieuwe naam");
  }
  if (change.condition !== undefined) {
    next.condition = change.condition;
    parts.push("andere voorwaarde");
  }
  if (change.plan) {
    const plan = { ...old.plan } as StoredPlan;
    for (const k of ["heroKey", "proofKey", "ctaKey"] as const) {
      const v = change.plan[k];
      if (typeof v === "string" && v.trim() !== "" && v !== plan[k]) {
        (plan as unknown as Record<string, string>)[k] = v.trim();
        parts.push(`${k} → ${v.trim()}`);
      }
    }
    next.plan = plan;
  }
  if (parts.length === 0) return { ok: false, error: "Dit voorstel verandert niets aan de regel." };

  const rules = base.rules.map((r, i) => (i === idx ? next : r));
  const after: RulesSnapshot = { ...base, rules };
  const errors = validateStoredConfig(configFromSnapshot(after), extraKeys);
  if (errors.length > 0) {
    return { ok: false, error: `Dit voorstel is ongeldig: ${errors.map((e) => `${e.field}: ${e.message}`).join("; ")}` };
  }

  return {
    ok:      true,
    after,
    summary: `Regel "${old.label || old.id}": ${parts.join(", ")}`,
    detail:  { kind: "rule_change", ruleId: old.id, before: old, after: next },
  };
}

/** Add a rule that was already built and validated (coerceAndValidateRule). */
export function proposeRuleAdd(base: RulesSnapshot, rule: StoredRule): ProposalResult {
  if (base.rules.some((r) => r.id === rule.id)) return { ok: false, error: `Regel-id "${rule.id}" bestaat al.` };
  return {
    ok:      true,
    after:   { ...base, rules: [...base.rules, rule] },
    summary: `Nieuwe regel "${rule.label}" (volgorde ${rule.priority})`,
    detail:  { kind: "rule_add", rule },
  };
}

// ── Execute / undo checks ─────────────────────────────────────────────────────

export type GateResult = { ok: true; save: RulesSnapshot } | { ok: false; error: string };

export function gateExecute(live: RulesSnapshot, before: RulesSnapshot, after: RulesSnapshot): GateResult {
  if (!sameRules(live, before)) {
    return { ok: false, error: "De regels zijn intussen gewijzigd, dus dit voorstel klopt niet meer. Vraag de assistent om een nieuw voorstel." };
  }
  // Keep the live master switch: a proposal never flips rulesEnabled.
  return { ok: true, save: { ...after, ...(live.rulesEnabled !== undefined ? { rulesEnabled: live.rulesEnabled } : {}) } };
}

export function gateUndo(live: RulesSnapshot, before: RulesSnapshot, after: RulesSnapshot): GateResult {
  if (!sameRules(live, after)) {
    return { ok: false, error: "De regels zijn na het uitvoeren nog eens gewijzigd. Terugdraaien zou dat ongedaan maken, dus dat doe ik niet." };
  }
  return { ok: true, save: { ...before, ...(live.rulesEnabled !== undefined ? { rulesEnabled: live.rulesEnabled } : {}) } };
}
