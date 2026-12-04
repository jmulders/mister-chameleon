/**
 * The admin assistant's tools: the definitions sent to the model and the code
 * that runs them.
 *
 * Read tools answer straight away. Write tools (propose_*) never write: they
 * validate, then store a PROPOSAL (assistant_actions) and tell the model to
 * wait for the user's click. Nothing here can save a rules config.
 *
 * Every input is checked here before anything runs: the model's tool input is
 * untrusted (eager_input_streaming leaves validation to us).
 *
 * Pure over its dependencies (ToolContext); the route wires the real loaders.
 */

import type Anthropic from "@anthropic-ai/sdk";
import {
  evaluateCondition,
  formatCondition,
  type ExtraAllowedKeys,
  type RuleCondition,
  type StoredRule,
  type StoredRulesConfig,
} from "@/decision/rules/stored-rule";
import { FIELD_REGISTRY, type RuleEvaluationContext } from "@/decision/rules/field-registry";
import { analyzeRulesConfig, type RuleFireStat } from "@/decision/rules/config-health";
import { coerceAndValidateRule } from "@/ai/rule-suggester";
import { emptyHistory } from "@/context/visitor-history";
import type { VariantCatalogue } from "@/decision/rules/variant-catalogue";
import { ASSISTANT_MAX_PROPOSALS_PER_TURN } from "./limits";
import {
  configFromSnapshot,
  proposeRuleAdd,
  proposeRuleChange,
  type ProposalResult,
  type RulesSnapshot,
} from "./proposals";

// ── Context ───────────────────────────────────────────────────────────────────

export interface ProposalRecord {
  kind:    "rule_add" | "rule_change";
  summary: string;
  detail:  Record<string, unknown>;
  before:  RulesSnapshot;
  after:   RulesSnapshot;
}

export interface ToolContext {
  tenantId:   string;
  /**
   * The tenant's rules as saved, or the editor's seed when nothing is saved.
   * `unreadable`: rules ARE saved but could not be loaded, so the snapshot is
   * the seed and NOT what is in effect. No proposal may be made on it.
   */
  loadRules:  () => Promise<{ snapshot: RulesSnapshot; saved: boolean; unreadable?: boolean }>;
  catalogue:  () => Promise<VariantCatalogue>;
  fireStats:  () => Promise<Record<string, RuleFireStat>>;
  /** Store a proposal; returns its id. */
  saveProposal: (p: ProposalRecord) => Promise<{ id: string }>;
  /** Proposals made so far in this question (mutated). */
  proposalCount: { n: number };
}

// ── Definitions ───────────────────────────────────────────────────────────────

const conditionSchema = {
  type:        "object",
  description: 'A rule condition, the same JSON the rules editor stores. Examples: {"type":"field","field":"source","operator":"equals","value":"linkedin"}, {"type":"context","contextId":"ctx_linkedin_traffic"}, {"type":"group","logic":"and","conditions":[...]}. Use list_fields for the valid fields and operators.',
} as const;

export const ASSISTANT_TOOLS: Anthropic.Tool[] = [
  {
    name:         "get_rules",
    description:  "Read this tenant's decision rules: id, label, priority (lower wins), enabled, the condition in words and as JSON, and the plan (hero/proof/cta variant keys). Also says whether the rules are saved or only the editor's starting set.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name:         "check_config",
    description:  "Run the config health check on this tenant's rules and return the findings (duplicate priorities, unknown fields, shadowed rules, unknown variants, rules that never fired in 30 days).",
    input_schema: { type: "object", properties: {} },
  },
  {
    name:         "list_fields",
    description:  "List the fields a rule condition can use, with label, description, operators and allowed values. Pass a search word to narrow the list.",
    input_schema: {
      type:       "object",
      properties: { search: { type: "string", description: "Optional word to match in key, label or description." } },
    },
  },
  {
    name:         "list_variants",
    description:  "List the variant keys a rule plan can point at, per slot (hero, proof, cta), with their label and source (platform or the tenant's own).",
    input_schema: {
      type:       "object",
      properties: { slot: { type: "string", enum: ["hero", "proof", "cta"] } },
    },
  },
  {
    name:         "rule_stats",
    description:  "How each rule fired in the last 30 days: fired or not, and days since it last fired.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name:         "simulate_visit",
    description:  "Replay a visit against this tenant's enabled rules. Give the visitor's field values (keys from list_fields), e.g. {\"source\":\"linkedin\",\"device\":\"mobile\"}. Returns the winning rule and its plan, or the default plan, plus the other rules that would also match. Behavioural history and the confidence threshold are not simulated.",
    input_schema: {
      type:       "object",
      properties: {
        fields: { type: "object", description: "Field key to value (string, number or boolean)." },
      },
      required:   ["fields"],
    },
  },
  {
    name:         "propose_rule",
    description:  "Propose ONE new rule. It is validated and shown to the user as a card with Uitvoeren / Annuleren; it is NOT saved until the user clicks. Priority is assigned at the end of the list (lowest precedence); propose a change afterwards to move it.",
    input_schema: {
      type:       "object",
      properties: {
        label:     { type: "string", description: "Short name, in Dutch." },
        reason:    { type: "string", description: "One sentence why, in Dutch." },
        condition: conditionSchema,
        plan:      {
          type:       "object",
          properties: { heroKey: { type: "string" }, proofKey: { type: "string" }, ctaKey: { type: "string" } },
          required:   ["heroKey", "proofKey", "ctaKey"],
        },
      },
      required:   ["label", "reason", "condition", "plan"],
    },
  },
  {
    name:         "propose_rule_change",
    description:  "Propose a change to ONE existing rule: switch it on or off, give it another priority, a new label, another condition or other variant keys. Shown to the user as a card; NOT saved until the user clicks.",
    input_schema: {
      type:       "object",
      properties: {
        ruleId:    { type: "string" },
        enabled:   { type: "boolean" },
        priority:  { type: "integer" },
        label:     { type: "string" },
        condition: conditionSchema,
        plan:      {
          type:       "object",
          properties: { heroKey: { type: "string" }, proofKey: { type: "string" }, ctaKey: { type: "string" } },
        },
      },
      required:   ["ruleId"],
    },
  },
].map((t) => ({ ...t, eager_input_streaming: true })) as Anthropic.Tool[];

export const ASSISTANT_TOOL_NAMES = new Set(ASSISTANT_TOOLS.map((t) => t.name));

// ── Helpers ───────────────────────────────────────────────────────────────────

type Json = Record<string, unknown>;

function isObject(v: unknown): v is Json {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() !== "" ? v.trim() : undefined;
}

function safeFormat(c: RuleCondition): string {
  try { return formatCondition(c); } catch { return "(voorwaarde)"; }
}

function extraKeysOf(cat: VariantCatalogue): ExtraAllowedKeys {
  return {
    heroKeys:  cat.hero.filter((e) => e.source !== "platform").map((e) => e.key),
    proofKeys: cat.proof.filter((e) => e.source !== "platform").map((e) => e.key),
    ctaKeys:   cat.cta.filter((e) => e.source !== "platform").map((e) => e.key),
  };
}

function describeRule(r: StoredRule): Json {
  return {
    id:        r.id,
    label:     r.label,
    priority:  r.priority,
    enabled:   r.enabled !== false,
    when:      safeFormat(r.condition),
    condition: r.condition,
    plan:      { heroKey: r.plan.heroKey, proofKey: r.plan.proofKey, ctaKey: r.plan.ctaKey },
  };
}

/** Field values for a simulated visit: only registry keys, only primitives. */
export function simulationFields(raw: unknown): { fields: Record<string, string | number | boolean>; ignored: string[] } {
  const fields: Record<string, string | number | boolean> = {};
  const ignored: string[] = [];
  if (!isObject(raw)) return { fields, ignored };
  for (const [k, v] of Object.entries(raw)) {
    const known = Object.prototype.hasOwnProperty.call(FIELD_REGISTRY, k);
    if (known && (typeof v === "string" || typeof v === "number" || typeof v === "boolean")) fields[k] = v;
    else ignored.push(k);
  }
  return { fields, ignored };
}

/** First enabled rule by priority whose condition matches, plus the others. */
export function simulate(snapshot: RulesSnapshot, fields: Record<string, string | number | boolean>): Json {
  // The fields go in as the rule-context overlay, which every field resolver
  // (and every context-library condition) reads before its own derivation.
  const ctx = {
    history:     emptyHistory(),
    isBot:       false,
    ...fields,
    ruleContext: fields,
  } as unknown as RuleEvaluationContext;

  const ordered = [...snapshot.rules]
    .filter((r) => r.enabled !== false)
    .sort((a, b) => a.priority - b.priority);
  const matched = ordered.filter((r) => evaluateCondition(r.condition, ctx));
  const winner  = matched[0];
  return winner
    ? { winner: describeRule(winner), alsoMatching: matched.slice(1, 6).map((r) => ({ id: r.id, label: r.label, priority: r.priority })) }
    : { winner: null, defaultPlan: snapshot.defaultPlan };
}

// ── Runner ────────────────────────────────────────────────────────────────────

export interface ToolOutcome {
  content: string;
  isError: boolean;
  /** Set when a proposal was stored. */
  proposalId?: string;
}

/** The tenant's saved rules failed to load: say so instead of reading the seed. */
export const UNREADABLE = "This tenant has saved rules, but they could not be loaded (they fail validation in the rules editor). Do not describe or change any rules. Tell the user that the saved rules cannot be read right now, that the rules page shows a warning about it, and that a platform admin has to look at it.";

const ok  = (v: unknown): ToolOutcome => ({ content: JSON.stringify(v), isError: false });
const err = (message: string): ToolOutcome => ({ content: JSON.stringify({ error: message }), isError: true });

export async function runAssistantTool(name: string, input: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  if (!ASSISTANT_TOOL_NAMES.has(name)) return err(`Unknown tool "${name}".`);
  if (!isObject(input)) return err("The tool input must be a JSON object.");

  try {
    switch (name) {
      case "get_rules": {
        const { snapshot, saved, unreadable } = await ctx.loadRules();
        if (unreadable) return err(UNREADABLE);
        return ok({
          saved,
          note:        saved ? undefined : "Nothing is saved for this tenant yet: these are the editor's starting rules and NOT in effect. Executing any proposal saves them too.",
          rules:       [...snapshot.rules].sort((a, b) => a.priority - b.priority).map(describeRule),
          defaultPlan: snapshot.defaultPlan,
        });
      }

      case "check_config": {
        const [{ snapshot, unreadable }, cat, stats] = await Promise.all([ctx.loadRules(), ctx.catalogue(), ctx.fireStats()]);
        if (unreadable) return err(UNREADABLE);
        const findings = analyzeRulesConfig(configFromSnapshot(snapshot) as StoredRulesConfig, {
          variantKeys: { hero: cat.hero.map((e) => e.key), proof: cat.proof.map((e) => e.key), cta: cat.cta.map((e) => e.key) },
          deadVariantKeys: {
            hero:  cat.hero.filter((e) => e.source === "cms-tenant").map((e) => e.key),
            proof: cat.proof.filter((e) => e.source === "cms-tenant").map((e) => e.key),
            cta:   cat.cta.filter((e) => e.source === "cms-tenant").map((e) => e.key),
          },
          fireStats:   stats,
        });
        return ok({ findings });
      }

      case "list_fields": {
        const q = str(input.search)?.toLowerCase();
        const fields = Object.entries(FIELD_REGISTRY)
          .filter(([k, d]) => !q || k.toLowerCase().includes(q) || d.label.toLowerCase().includes(q) || d.description.toLowerCase().includes(q))
          .slice(0, 60)
          .map(([k, d]) => ({
            key: k, label: d.label, description: d.description, kind: d.kind, operators: d.operators,
            ...(d.allowedValues ? { allowedValues: d.allowedValues.slice(0, 40) } : {}),
          }));
        return ok({ fields });
      }

      case "list_variants": {
        const cat  = await ctx.catalogue();
        const slot = str(input.slot);
        const pick = (k: "hero" | "proof" | "cta") => cat[k].map((e) => ({ key: e.key, label: e.label, source: e.source }));
        if (slot === "hero" || slot === "proof" || slot === "cta") return ok({ [slot]: pick(slot) });
        return ok({ hero: pick("hero"), proof: pick("proof"), cta: pick("cta") });
      }

      case "rule_stats": {
        const [{ snapshot, unreadable }, stats] = await Promise.all([ctx.loadRules(), ctx.fireStats()]);
        if (unreadable) return err(UNREADABLE);
        return ok({
          windowDays: 30,
          rules: snapshot.rules.map((r) => ({
            id: r.id, label: r.label,
            fired: stats[r.id]?.fired ?? false,
            daysSinceLastFire: stats[r.id]?.daysSinceLastFire ?? null,
          })),
        });
      }

      case "simulate_visit": {
        const { fields, ignored } = simulationFields(input.fields);
        if (Object.keys(fields).length === 0) return err("Give at least one known field (see list_fields) with a string, number or boolean value.");
        const { snapshot, unreadable } = await ctx.loadRules();
        if (unreadable) return err(UNREADABLE);
        return ok({ ...simulate(snapshot, fields), ...(ignored.length ? { ignoredFields: ignored } : {}) });
      }

      case "propose_rule":
      case "propose_rule_change": {
        if (ctx.proposalCount.n >= ASSISTANT_MAX_PROPOSALS_PER_TURN) {
          return err(`At most ${ASSISTANT_MAX_PROPOSALS_PER_TURN} proposals per question. Ask the user to execute or cancel these first.`);
        }
        const [{ snapshot, saved, unreadable }, cat] = await Promise.all([ctx.loadRules(), ctx.catalogue()]);
        // Never propose on the seed while real rules are saved: executing it
        // would overwrite them.
        if (unreadable) return err(UNREADABLE);
        const extraKeys = extraKeysOf(cat);

        let result: ProposalResult;
        let kind: ProposalRecord["kind"];
        if (name === "propose_rule") {
          kind = "rule_add";
          const built = coerceAndValidateRule(input, {
            catalogue: {
              heroKeys:  cat.hero.map((e) => e.key),
              proofKeys: cat.proof.map((e) => e.key),
              ctaKeys:   cat.cta.map((e) => e.key),
            },
            extraKeys,
            baseConfig: configFromSnapshot(snapshot) as StoredRulesConfig,
          });
          result = built.ok ? proposeRuleAdd(snapshot, built.rule) : { ok: false, error: built.error };
        } else {
          kind = "rule_change";
          const ruleId = str(input.ruleId);
          if (!ruleId) return err("ruleId is required.");
          result = proposeRuleChange(snapshot, {
            ruleId,
            ...(typeof input.enabled === "boolean" ? { enabled: input.enabled } : {}),
            ...(typeof input.priority === "number" ? { priority: input.priority } : {}),
            ...(str(input.label) ? { label: str(input.label)! } : {}),
            ...(isObject(input.condition) ? { condition: input.condition as unknown as RuleCondition } : {}),
            ...(isObject(input.plan) ? { plan: input.plan as Record<string, string> } : {}),
          }, extraKeys);
        }

        if (!result.ok) return err(result.error);
        const detail = saved ? result.detail : { ...result.detail, savesSeed: true };
        const { id } = await ctx.saveProposal({ kind, summary: result.summary, detail, before: snapshot, after: result.after });
        ctx.proposalCount.n += 1;
        return {
          ...ok({ proposalId: id, status: "proposed", summary: result.summary, note: "Shown to the user as a card. Nothing is saved until the user clicks Uitvoeren. Do not say it is done." }),
          proposalId: id,
        };
      }
    }
    return err(`Unknown tool "${name}".`);
  } catch (e) {
    return err(`The tool failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}
