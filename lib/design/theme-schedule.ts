/**
 * Theme switching: when which style shows (owner, 12 Dec 2026: "een overzicht
 * van wanneer welke stijl actief is").
 *
 * Runs the real theme resolver (decision/theme-decision.ts) for every hour of
 * an ordinary week, for an ordinary visitor: desktop, no campaign, no audience
 * profile, no seasonal event. Rules that depend on something else (a season,
 * a campaign, a device, an audience) cannot be drawn on a clock, so they are
 * listed beside the week with when they take over.
 *
 * Pure: no database, no clock except the `now` passed in.
 */

import type { StoredRule, StoredRulesConfig, RuleCondition } from "@/decision/rules/stored-rule";
import type { RuleEvaluationContext } from "@/decision/rules/field-registry";
import type { ThemePresetKey } from "@/design-system/theme/presets";
import { resolveThemeDecision } from "@/decision/theme-decision";
import { evaluateCondition } from "@/decision/rules/stored-rule";
import { THEME_CATALOG, isThemePresetKey } from "@/design-system/theme/presets";
import { getDesignPreset } from "@/tenant/design-presets-gallery";
import { buildTimeContext, type SeasonalEvent } from "@/context/time";

export const WEEK_DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
export type WeekDay = typeof WEEK_DAYS[number];

/** The style one cell (or legend entry) shows. key "own" = no rule fired. */
export interface ScheduleStyle {
  key:      string;
  label:    string;
  swatch:   string;
  /** The rule that switched to it, or null for the tenant's own style. */
  ruleId:   string | null;
  rule:     string | null;
}

export interface ScheduleEntry extends ScheduleStyle {
  /** Hours of the ordinary week this style shows (of 168). */
  hours: number;
}

/** A theme rule that is not about the clock: when it takes over. */
export interface OtherThemeRule {
  ruleId:   string;
  rule:     string;
  style:    ScheduleStyle;
  /** "season" | "campaign" | "device" | "audience" | "other" */
  kind:     "season" | "campaign" | "device" | "audience" | "other";
  /** Plain English: when it applies. */
  when:     string;
  /**
   * In how many hours of the ordinary week it would win when it applies: the
   * hours where the style shown comes from a rule with a higher priority
   * number, or from no rule. 168 = always, 0 = never.
   */
  winsHours: number;
  /** For a season: whether it is on today. */
  activeNow?: boolean;
}

export interface ThemeWeekSchedule {
  /** cells[day][hour], Monday first, hours 0..23 in the tenant's time zone. */
  cells:   ScheduleStyle[][];
  legend:  ScheduleEntry[];
  /** Hours of the week the tenant's own style shows. */
  ownHours: number;
  others:  OtherThemeRule[];
  /** False when rules are switched off for the tenant: the own style always shows. */
  rulesOn: boolean;
  /** Today in the tenant's time zone, for marking "now". */
  now:     { day: WeekDay; hour: number; seasonalEvent: SeasonalEvent };
}

const TIME_FIELDS = new Set(["currentHour", "dayOfWeek", "isWeekend", "timeOfDay"]);
const SEASON_FIELDS = new Set(["seasonalEvent", "month", "dateKey", "holidayName"]);

/** Every field a condition reads, and whether it uses anything that is not a plain field. */
export function conditionFields(c: RuleCondition | undefined): { fields: Set<string>; nonField: Set<string> } {
  const fields = new Set<string>();
  const nonField = new Set<string>();
  const walk = (n: RuleCondition | undefined) => {
    if (!n || typeof n !== "object") return;
    if (n.type === "field") { fields.add(String(n.field)); return; }
    if (n.type === "group") { for (const k of n.conditions ?? []) walk(k); return; }
    nonField.add(n.type);
  };
  walk(c);
  return { fields, nonField };
}

/** Clock-only: every field is a time field and nothing else is read. */
export function isClockRule(c: RuleCondition | undefined): boolean {
  const { fields, nonField } = conditionFields(c);
  return nonField.size === 0 && fields.size > 0 && [...fields].every((f) => TIME_FIELDS.has(f));
}

// When each seasonal event is on (context/time.ts, resolveSeasonalEvent).
export const SEASON_WINDOWS: Record<string, string> = {
  "new-year":     "31 December to 3 January",
  "christmas":    "1 to 30 December",
  "black-friday": "Black Friday weekend (Friday to Sunday after US Thanksgiving)",
  "halloween":    "25 to 31 October",
  "valentines":   "12 to 14 February",
  "easter":       "Good Friday to Easter Monday",
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2024-07-10" → "10 July 2024"; "-12-24" (a date part, any year) → "24 December every year". */
export function dateKeyText(v: string): string {
  const full = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (full) return `${Number(full[3])} ${MONTHS[Number(full[2]) - 1] ?? full[2]} ${full[1]}`;
  const part = /^-?(\d{2})-(\d{2})$/.exec(v);
  if (part) return `${Number(part[2])} ${MONTHS[Number(part[1]) - 1] ?? part[1]} every year`;
  return v;
}

function datesIn(c: RuleCondition | undefined): string[] {
  const out: string[] = [];
  const walk = (n: RuleCondition | undefined) => {
    if (!n || typeof n !== "object") return;
    if (n.type === "group") { for (const k of n.conditions ?? []) walk(k); return; }
    if (n.type === "field" && n.field === "dateKey") {
      const v = (n as { value?: unknown }).value;
      for (const d of Array.isArray(v) ? v : [v]) if (typeof d === "string") out.push(dateKeyText(d));
    }
  };
  walk(c);
  return out;
}

function seasonsIn(c: RuleCondition | undefined): string[] {
  const out: string[] = [];
  const walk = (n: RuleCondition | undefined) => {
    if (!n || typeof n !== "object") return;
    if (n.type === "group") { for (const k of n.conditions ?? []) walk(k); return; }
    if (n.type === "field" && n.field === "seasonalEvent") {
      const v = (n as { value?: unknown }).value;
      for (const s of Array.isArray(v) ? v : [v]) if (typeof s === "string") out.push(s);
    }
  };
  walk(c);
  return out;
}

export function ruleStyle(rule: Pick<StoredRule, "id" | "label" | "plan"> | null, own: { label: string; swatch: string }): ScheduleStyle {
  if (!rule) return { key: "own", label: own.label, swatch: own.swatch, ruleId: null, rule: null };
  const card = rule.plan.themePresetId ? getDesignPreset(rule.plan.themePresetId) : undefined;
  if (card) return { key: `preset:${card.id}`, label: card.name, swatch: card.swatch.primary, ruleId: rule.id, rule: rule.label };
  const key = rule.plan.themeKey as ThemePresetKey | undefined;
  const entry = key ? THEME_CATALOG.find((e) => e.presetKey === key) : undefined;
  return { key: `theme:${key ?? "?"}`, label: entry?.label ?? String(key ?? "Theme"), swatch: entry?.swatchColor ?? "#a3a3a3", ruleId: rule.id, rule: rule.label };
}

function kindOf(rule: StoredRule): OtherThemeRule["kind"] {
  const { fields, nonField } = conditionFields(rule.condition);
  if ([...fields].some((f) => SEASON_FIELDS.has(f))) return "season";
  if ([...fields].some((f) => f.startsWith("utm"))) return "campaign";
  if (fields.has("device")) return "device";
  if (nonField.has("context_library") || nonField.has("context") || nonField.has("named")) return "audience";
  return "other";
}

function whenText(rule: StoredRule, kind: OtherThemeRule["kind"]): string {
  if (kind === "season") {
    const s = [...seasonsIn(rule.condition).map((x) => SEASON_WINDOWS[x] ?? x), ...datesIn(rule.condition)];
    return s.length ? s.join(", ") : "On certain dates";
  }
  if (kind === "campaign") return "When a visitor arrives from a campaign link (UTM)";
  if (kind === "device") return "On a phone or tablet";
  if (kind === "audience") return "When the visitor matches an audience profile";
  return "When its condition is met";
}

/**
 * The week. `own` is how the tenant's style is shown when no rule fires;
 * `tenantDefault` is the curated key the resolver falls back to.
 */
export function buildThemeWeekSchedule(input: {
  config:        StoredRulesConfig | null | undefined;
  tenantDefault: ThemePresetKey;
  own:           { label: string; swatch: string };
  timezone:      string;
  now?:          Date;
}): ThemeWeekSchedule {
  const { config, tenantDefault, own } = input;
  const rulesOn = !!config && config.rulesEnabled !== false;
  const byId = new Map((config?.rules ?? []).map((r) => [r.id, r] as const));

  const cellPriority: number[] = [];
  const cells: ScheduleStyle[][] = WEEK_DAYS.map((day) =>
    Array.from({ length: 24 }, (_, hour) => {
      const t = buildTimeContext(new Date(Date.UTC(2026, 0, 5 + WEEK_DAYS.indexOf(day), hour)), "UTC");
      const ctx = {
        currentHour: hour, dayOfWeek: day, isWeekend: day === "saturday" || day === "sunday",
        timeOfDay: t.timeOfDay, seasonalEvent: "none", device: "desktop",
      } as unknown as RuleEvaluationContext;
      const trace = rulesOn ? resolveThemeDecision(config, ctx, tenantDefault) : null;
      const rule = trace?.matchedRuleId ? byId.get(trace.matchedRuleId) ?? null : null;
      cellPriority.push(rule ? rule.priority : Infinity);
      return ruleStyle(rule, own);
    }),
  );

  const counts = new Map<string, ScheduleEntry>();
  for (const row of cells) for (const c of row) {
    const e = counts.get(c.key) ?? { ...c, hours: 0 };
    e.hours++;
    counts.set(c.key, e);
  }
  const legend = [...counts.values()].sort((a, b) => b.hours - a.hours);

  // Theme rules the clock cannot show.
  const themeRules = (config?.rules ?? [])
    .filter((r) => r.enabled !== false && r.tagOnly !== true && (
      (r.plan.themeKey && isThemePresetKey(r.plan.themeKey)) ||
      (r.plan.themePresetId && !!getDesignPreset(r.plan.themePresetId))))
    .sort((a, b) => a.priority - b.priority);

  const nowCtx = buildTimeContext(input.now ?? new Date(), input.timezone);
  const todayCtx = { ...nowCtx, device: "desktop" } as unknown as RuleEvaluationContext;
  const onToday = (c: RuleCondition) => { try { return evaluateCondition(c, todayCtx); } catch { return false; } };
  const others: OtherThemeRule[] = rulesOn ? themeRules
    .filter((r) => !isClockRule(r.condition))
    .map((r) => {
      const kind = kindOf(r);
      return {
        ruleId: r.id, rule: r.label, style: ruleStyle(r, own), kind, when: whenText(r, kind),
        winsHours: cellPriority.filter((p) => r.priority < p).length,
        ...(kind === "season" ? { activeNow: onToday(r.condition) } : {}),
      };
    }) : [];

  return {
    cells, legend, ownHours: counts.get("own")?.hours ?? 0, others, rulesOn,
    now: { day: nowCtx.dayOfWeek as WeekDay, hour: nowCtx.currentHour, seasonalEvent: nowCtx.seasonalEvent },
  };
}
