/**
 * Theme switching week overview (owner, 12 Dec 2026: "een overzicht van
 * wanneer welke stijl actief is"). Uses the real resolver, so the overview
 * shows what visitors get.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildThemeWeekSchedule, isClockRule, dateKeyText } from "../../lib/design/theme-schedule.ts";
import type { StoredRulesConfig, StoredRule } from "../../decision/rules/stored-rule.ts";

const rule = (id: string, priority: number, preset: string, condition: StoredRule["condition"], enabled = true): StoredRule =>
  ({ id, label: id, priority, enabled, condition, plan: { themePresetId: preset }, reason: "" } as unknown as StoredRule);
const tod = (v: string | string[]) => ({ type: "field", field: "timeOfDay", operator: Array.isArray(v) ? "in" : "equals", value: v }) as StoredRule["condition"];

// The statamic rules as they were on 12 Dec 2026 (theme rules only).
const statamic: StoredRulesConfig = {
  rulesEnabled: true,
  rules: [
    rule("Oranje speelt", 71, "teamnl-oranje", { type: "field", field: "dateKey", operator: "in", value: ["2024-07-10"] } as StoredRule["condition"]),
    rule("Valentijn", 72, "valentine-romance", { type: "field", field: "seasonalEvent", operator: "equals", value: "valentines" } as StoredRule["condition"]),
    rule("Kerst", 75, "christmas", { type: "group", logic: "or", conditions: ["-12-24", "-12-25", "-12-26"].map((d) => ({ type: "field", field: "dateKey", operator: "contains", value: d })) } as StoredRule["condition"]),
    rule("Zwart-wit", 76, "zwart-wit", tod("night"), false),
    rule("Evening", 78, "midnight-blue-sand", tod("evening")),
    rule("Night", 79, "midnight-indigo", tod("night")),
    rule("Morning", 84, "brand-playful-pop", tod("morning")),
    rule("Weekend", 87, "aubergine-camel", { type: "field", field: "isWeekend", operator: "equals", value: true } as StoredRule["condition"]),
    rule("Daytime", 89, "ibiza-rush-bone", tod(["morning", "afternoon"])),
  ],
} as unknown as StoredRulesConfig;

const own = { label: "Your own style", swatch: "#8b2def" };
const build = (config: StoredRulesConfig | null, now = new Date("2026-12-12T10:00:00Z")) =>
  buildThemeWeekSchedule({ config, tenantDefault: "modern-saas", own, timezone: "Europe/Amsterdam", now });

describe("theme week schedule", () => {
  it("shows which rule wins each hour, by priority", () => {
    const s = build(statamic);
    const at = (day: number, hour: number) => s.cells[day][hour].rule;
    assert.equal(at(0, 3), "Night");      // Monday 03:00
    assert.equal(at(0, 9), "Morning");
    assert.equal(at(0, 14), "Daytime");
    assert.equal(at(0, 19), "Evening");
    assert.equal(at(5, 14), "Weekend");   // Saturday afternoon: Weekend (87) beats Daytime (89)
    assert.equal(at(5, 9), "Morning");    // Saturday morning: Morning (84) beats Weekend
    assert.equal(s.ownHours, 0);          // the own style never shows
    assert.equal(s.legend.reduce((n, e) => n + e.hours, 0), 168);
  });

  it("matches the time-of-day buckets of the platform", () => {
    const s = build(statamic);
    assert.equal(s.cells[1][11].rule, "Morning");  // 11:00 is still morning
    assert.equal(s.cells[1][12].rule, "Daytime");
    assert.equal(s.cells[1][22].rule, "Night");
    assert.equal(s.cells[1][5].rule, "Night");
    assert.equal(s.cells[1][6].rule, "Morning");
  });

  it("lists rules the clock cannot show, with when, and marks today", () => {
    const s = build(statamic, new Date("2026-12-24T10:00:00Z"));
    const kerst = s.others.find((o) => o.rule === "Kerst")!;
    assert.equal(kerst.kind, "season");
    assert.match(kerst.when, /24 December every year/);
    assert.equal(kerst.activeNow, true);
    assert.equal(kerst.winsHours, 168);
    assert.match(s.others.find((o) => o.rule === "Oranje speelt")!.when, /10 July 2024/);
    assert.match(s.others.find((o) => o.rule === "Valentijn")!.when, /12 to 14 February/);
    assert.equal(build(statamic, new Date("2026-12-12T10:00:00Z")).others.find((o) => o.rule === "Kerst")!.activeNow, false);
    assert.ok(!s.others.some((o) => o.rule === "Zwart-wit"), "disabled rules are left out");
  });

  it("counts the hours a lower-ranked rule could still win", () => {
    const cfg = { rulesEnabled: true, rules: [
      rule("Evening", 78, "midnight-blue-sand", tod("evening")),
      rule("Mobile", 80, "christmas", { type: "field", field: "device", operator: "equals", value: "mobile" } as StoredRule["condition"]),
      rule("Morning", 84, "brand-playful-pop", tod("morning")),
    ] } as unknown as StoredRulesConfig;
    const s = build(cfg);
    // Mobile (80) loses to Evening (78) only: 7 days x 4 evening hours.
    assert.equal(s.others.find((o) => o.rule === "Mobile")!.winsHours, 168 - 28);
    assert.equal(s.others.find((o) => o.rule === "Mobile")!.kind, "device");
    assert.equal(s.ownHours, 168 - 28 - 42);
  });

  it("without rules, or with rules off, the own style shows all week", () => {
    assert.equal(build(null).ownHours, 168);
    assert.equal(build({ ...statamic, rulesEnabled: false } as StoredRulesConfig).ownHours, 168);
    assert.equal(build({ ...statamic, rulesEnabled: false } as StoredRulesConfig).others.length, 0);
  });

  it("knows a clock rule from the rest, and reads date keys", () => {
    assert.ok(isClockRule(tod("night")));
    assert.ok(!isClockRule({ type: "field", field: "device", operator: "equals", value: "mobile" } as StoredRule["condition"]));
    assert.ok(!isClockRule({ type: "group", logic: "and", conditions: [tod("night"), { type: "field", field: "seasonalEvent", operator: "equals", value: "christmas" }] } as StoredRule["condition"]));
    assert.equal(dateKeyText("2024-07-10"), "10 July 2024");
    assert.equal(dateKeyText("-12-24"), "24 December every year");
  });

  it("the built-in trigger descriptions match the platform's windows", () => {
    const src = readFileSync("app/admin/tenants/[tenantId]/design/_components/ThemeRulesEditor.tsx", "utf8");
    assert.match(src, /id: "morning",[^\n]*"06:00-12:00/);
    assert.match(src, /id: "christmas",[^\n]*"1 to 30 December"/);
    assert.match(src, /id: "halloween",[^\n]*"25 to 31 October"/);
    assert.match(src, /id: "valentines",[^\n]*"12 to 14 February"/);
    assert.match(src, /id: "new-year",[^\n]*"31 December to 3 January"/);
  });
});
