/**
 * Pipeline and Integrations must not overrule each other (admin walkthrough of
 * 8-12-2026):
 *   - a Pipeline save upserted a row for every stage and Reset re-inserted the
 *     registry defaults, so OpenKvK flipped on and Leadinfo/HubSpot/GA4 off, and
 *     the Integrations switches went dead;
 *   - an Integrations save replaced the whole enrichment object and wiped the
 *     licence gate epLabelDisplayAllowed;
 *   - blank fields were sent as undefined, so emptying a field never cleared it;
 *   - four switches were read by nothing; the seasonal default disagreed;
 *   - editing a webhook rule dropped its secret and re-enabled it.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  stageFallback,
  tenantStageFlag,
  changedTenantStages,
  pipelineRowsToKeep,
  setOrClear,
} from "../../lib/enrichment/stage-fallbacks.ts";
import type { TenantSettings } from "../../tenant/types.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const T = (t: unknown) => t as TenantSettings;
const platform = { reverseGeo: false, weather: true, cbsLocation: false };

describe("stage fallbacks", () => {
  it("tenant stages follow their Integrations switch", () => {
    const t = T({ enrichment: { useOpenKvK: false, useLeadinfo: true }, crm: { useCrmEnrichment: true }, ga4: { history: { enabled: false } } });
    assert.equal(stageFallback("openkvk", t, platform), false);
    assert.equal(stageFallback("leadinfo", t, platform), true);
    assert.equal(stageFallback("hubspot", t, platform), true);
    assert.equal(stageFallback("ga4", t, platform), false);
  });

  it("seasonal runs unless switched off, as the runtime does", () => {
    assert.equal(tenantStageFlag("seasonal", T({})), true);
    assert.equal(tenantStageFlag("seasonal", T({ enrichment: { useSeasonalEvents: false } })), false);
  });

  it("platform stages follow the platform, geo stages always run", () => {
    assert.equal(stageFallback("weather", T({}), platform), true);
    assert.equal(stageFallback("reverse-geo", T({}), platform), false);
    assert.equal(stageFallback("maxmind", T({}), platform), true);
  });

  it("a Pipeline save keeps only rows that differ", () => {
    const defaults = new Map([["openkvk", 3], ["leadinfo", 4], ["weather", 2]]);
    const fb = (k: string) => ({ openkvk: false, leadinfo: true, weather: true } as Record<string, boolean>)[k];
    const keep = pipelineRowsToKeep([
      { stageKey: "openkvk",  position: 3, enabled: false }, // same as switch and order: no row
      { stageKey: "leadinfo", position: 4, enabled: false }, // switched off here: row
      { stageKey: "weather",  position: 1, enabled: true  }, // moved: row
    ], defaults, fb);
    assert.deepEqual(keep.map((r) => r.stageKey), ["leadinfo", "weather"]);
  });

  it("finds the switches an Integrations save changed", () => {
    const before = T({ enrichment: { useOpenKvK: false, useLeadinfo: true } });
    const after  = T({ enrichment: { useOpenKvK: true, useLeadinfo: true } });
    assert.deepEqual(changedTenantStages(before, after), [{ stageKey: "openkvk", enabled: true }]);
  });

  it("setOrClear keeps, clears and replaces", () => {
    const o = { a: "x", b: "y" };
    assert.deepEqual(setOrClear(o, "a", undefined), { a: "x", b: "y" });
    assert.deepEqual(setOrClear(o, "a", ""), { b: "y" });
    assert.deepEqual(setOrClear(o, "a", null), { b: "y" });
    assert.deepEqual(setOrClear(o, "a", "z"), { a: "z", b: "y" });
  });
});

describe("runtime and pages use the same rule", () => {
  it("the runtime chain uses tenantStageFlag", () => {
    const src = read("lib/enrichment/tenant-staged-enrichers.ts");
    for (const k of ["openkvk", "leadinfo", "hubspot", "ga4", "seasonal"]) {
      assert.ok(src.includes(`pipelineEnabled("${k}", tenantStageFlag("${k}", tenant))`), k);
    }
  });

  it("Pipeline shows the effective state, saves only overrides and Reset only deletes", () => {
    const src = read("app/admin/tenants/[tenantId]/integrations/pipeline/actions.ts");
    assert.match(src, /enabled:  dbRow\?\.enabled  \?\? fallback\(def\.key\)/);
    assert.match(src, /pipelineRowsToKeep\(cleaned, defaults, fallback\)/);
    const reset = src.slice(src.indexOf("export async function resetPipelineConfigAction"));
    assert.doesNotMatch(reset, /\.insert\(/);
  });
});

describe("Integrations save", () => {
  const src = read("app/admin/tenants/[tenantId]/integrations/actions.ts");

  it("merges enrichment, so the licence gate survives", () => {
    assert.match(src, /\.\.\.stored\.enrichment, \.\.\.payload\.enrichment/);
    assert.doesNotMatch(src, /enrichment: payload\.enrichment,/);
  });

  it("clears blank fields", () => {
    assert.match(src, /setOrClear\(cms, "statamicBaseUrl",\s+payload\.cms\.statamicBaseUrl\)/);
    assert.match(src, /"confidenceThreshold",\s+payload\.ai\.confidenceThreshold/);
    const client = read("app/admin/tenants/[tenantId]/integrations/_components/TenantIntegrationsClient.tsx");
    assert.match(client, /projectId:\s+cmsProjectId\.trim\(\)/);
    assert.doesNotMatch(client, /cmsProjectId\s+\|\| undefined/);
  });

  it("carries a changed switch into an existing Pipeline row", () => {
    assert.match(src, /changedTenantStages\(stored, updated\)/);
    assert.match(src, /\.update\(\{ enabled: c\.enabled/);
  });
});

describe("Integrations page", () => {
  const client = read("app/admin/tenants/[tenantId]/integrations/_components/TenantIntegrationsClient.tsx");

  it("drops the switches nothing reads", () => {
    assert.doesNotMatch(client, /Enable enrichment"|Use geo \(MaxMind\) enrichment|Enable CRM integration|Vercel project ID/);
    assert.doesNotMatch(client, /enrichmentEnabled/);
  });

  it("shows seasonal as on by default, like the runtime", () => {
    assert.match(client, /useSeasonalEvents\s+\?\? true\)/);
    assert.match(read("app/admin/tenants/[tenantId]/integrations/page.tsx"), /useSeasonalEvents\s+\?\? true/);
  });

  it("does not run the Leadinfo test or simulation against the platform's own site", () => {
    assert.match(client, /siteOrigin !== window\.location\.origin/);
    assert.match(client, /`\$\{siteOrigin \?\? ""\}\/\?_ip=/);
  });
});

describe("webhook rule edit", () => {
  it("keeps the secret and the on/off state", () => {
    const src = read("app/admin/tenants/[tenantId]/integrations/webhooks/actions.ts");
    assert.match(src, /input\.secret\?\.trim\(\) \|\| storedSecret \|\| undefined/);
    assert.match(src, /input\.enabled \?\? existing\?\.enabled \?\? true/);
  });
});

describe("address stages on the Pipeline page", () => {
  it("are in the registry, sequential, after CBS", async () => {
    const { PIPELINE_STAGE_REGISTRY } = await import("../../lib/enrichment/pipeline-stage-registry.ts");
    const byKey = new Map(PIPELINE_STAGE_REGISTRY.map((s) => [s.key, s]));
    for (const [key, pos] of [["bag-location", 4], ["netbeheer-energy", 5], ["eponline-label", 6]] as const) {
      assert.equal(byKey.get(key)?.wave, "sequential", key);
      assert.equal(byKey.get(key)?.defaultPosition, pos, key);
    }
    assert.equal(byKey.get("cbs-location")?.defaultPosition, 3);
  });

  it("follow the platform key or data without a row, as the runtime does", async () => {
    const { addressStageFlags } = await import("../../lib/enrichment/stage-fallbacks.ts");
    const flags = addressStageFlags({ BAG_API_KEY: "x", NETBEHEER_ENERGY_ENABLED: "", EPONLINE_API_KEY: " " });
    const p = { ...platform, ...flags };
    assert.equal(stageFallback("bag-location", T({}), p), true);
    assert.equal(stageFallback("netbeheer-energy", T({}), p), false);
    assert.equal(stageFallback("eponline-label", T({}), p), false);
    const rt = read("lib/enrichment/tenant-staged-enrichers.ts");
    assert.match(rt, /pipelineEnabled\("bag-location", addressFlags\.bagLocation \?\? false\)/);
    assert.match(rt, /pipelineEnabled\("eponline-label", addressFlags\.epOnlineLabel \?\? false\)/);
    assert.match(read("app/admin/tenants/[tenantId]/integrations/pipeline/actions.ts"), /\.\.\.addressStageFlags\(process\.env\)/);
  });
});
