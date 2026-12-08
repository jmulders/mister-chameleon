/**
 * The rule set must not break or get replaced behind the tenant's back.
 * Found in the admin walkthrough of 8-12-2026:
 *   - "Seed preset rules" merged the presets onto the seed's system rules with
 *     colliding priorities (5, 10, 20), wrote that unchecked, and the editor
 *     then showed the seed instead of what ran; a Save replaced the live rules.
 *   - The merge dropped rules without a source (the editor's own new rules).
 *   - The master switch and Reset wrote the seed over an unreadable row, and
 *     Reset turned personalization back on.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { generatePresetRulesConfig, mergePresetRules } from "../../decision/rules/generate-preset-rules.ts";
import { SEED_RULES_CONFIG, validateStoredConfig, type StoredRule, type StoredRulesConfig } from "../../decision/rules/stored-rule.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const lenient = { allowUnknownVariantKeys: true } as const;

describe("mergePresetRules", () => {
  const generated = generatePresetRulesConfig("t");

  it("merges onto the seed with unique priorities and passes validation", () => {
    const merged = mergePresetRules({ ...SEED_RULES_CONFIG, rulesEnabled: false }, generated);
    const prios = merged.rules.map((r) => r.priority);
    assert.equal(new Set(prios).size, prios.length, "priorities are unique");
    assert.deepEqual(validateStoredConfig(merged, undefined, lenient), []);
    assert.equal(merged.rulesEnabled, false, "the master switch is kept");
    for (const sys of SEED_RULES_CONFIG.rules) {
      const kept = merged.rules.find((r) => r.id === sys.id);
      assert.ok(kept, `system rule ${sys.id} is kept`);
      assert.equal(kept.priority, sys.priority, "a preserved rule keeps its priority");
    }
  });

  it("keeps rules without a source and tenant rules, replaces blueprint rules", () => {
    const own: StoredRule = { ...generated.rules[0]!, id: "homepage.rule.mine", priority: 77, source: undefined };
    const edited: StoredRule = { ...generated.rules[1]!, source: "tenant", reason: "Mine now" };
    const stale: StoredRule = { ...generated.rules[2]!, source: "blueprint", reason: "Old preset text" };
    const existing: StoredRulesConfig = { schemaVersion: 1, updatedAt: "", defaultPlan: generated.defaultPlan, rules: [own, edited, stale] };
    const merged = mergePresetRules(existing, generated);
    assert.ok(merged.rules.some((r) => r.id === own.id), "a rule without a source survives");
    assert.equal(merged.rules.find((r) => r.id === edited.id)?.reason, "Mine now");
    assert.notEqual(merged.rules.find((r) => r.id === stale.id)?.reason, "Old preset text");
    assert.equal(merged.rules.filter((r) => r.id === edited.id).length, 1, "no duplicate ids");
  });
});

describe("rules admin actions", () => {
  const actions = read("app/admin/tenants/[tenantId]/rules/actions.ts");
  const body = (name: string) => {
    const start = actions.indexOf(`export async function ${name}`);
    const next = actions.indexOf("export async function", start + 10);
    return actions.slice(start, next === -1 ? undefined : next);
  };

  it("the master switch refuses an unreadable row instead of writing the seed over it", () => {
    const b = body("setTenantRulesEnabledAction");
    assert.match(b, /readRulesRowForWrite/);
    assert.match(b, /row\.kind === "broken"\) return \{ ok: false/);
  });

  it("Reset keeps rulesEnabled", () => {
    const b = body("resetTenantRulesAction");
    assert.match(b, /rulesEnabled/);
  });

  it("seeding validates, refuses an unreadable row and expires the cache", () => {
    const b = body("seedPresetRulesAction");
    assert.match(b, /validateStoredConfig\(configToWrite/);
    assert.match(b, /row\.kind === "broken"\) return \{ ok: false/);
    assert.match(b, /writeTenantRulesConfig\(tenantId, configToWrite\)/);
  });

  it("the editor loads the live rules when only variant keys are unknown", () => {
    const b = body("getTenantRulesAction");
    assert.match(b, /allowUnknownVariantKeys: true/);
    assert.match(b, /unknownKeys/);
  });
});

describe("rules UI", () => {
  it("the seed button asks first", () => {
    const src = read("app/admin/tenants/[tenantId]/rules/_components/SeedPresetRulesButton.tsx");
    assert.match(src, /await confirmDialog\(/);
  });

  it("the editor stamps new and changed preset rules as the tenant's", () => {
    const src = read("app/dashboard/rules/_components/RulesEditor.tsx");
    assert.match(src, /source:\s+"tenant",\n\s+_editOpen: true/);
    assert.match(src, /r\.source === "blueprint" && savedRulesRef\.current\.get\(r\.id\) !== JSON\.stringify\(r\)/);
  });
});
