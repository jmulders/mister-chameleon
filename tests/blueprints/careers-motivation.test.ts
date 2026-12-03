/**
 * Candidate motivation on werken-bij sites (owner, 3 Dec 2026): profiles for
 * the vakidioot, zekerheidszoeker, parttimer, materialist and carrièretijger,
 * built from the pages a candidate read, each with its own message.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildMotivationContext, isMotivationProfile, MOTIVATION_KEYS } from "../../interest-profiles/motivation.ts";
import { MOTIVATION_CATALOG } from "../../interest-profiles/motivation-catalog.ts";
import { INTEREST_PROFILE_CATALOG } from "../../interest-profiles/catalog.ts";
import { scoreInterests } from "../../interest-profiles/scoring.ts";
import { FIELD_REGISTRY } from "../../decision/rules/field-registry.ts";
import { careersPlatformBlueprint } from "../../blueprints/definitions/careers-platform.ts";
import { buildBlueprintRulesConfig } from "../../blueprints/build-rules-config.ts";
import { MOTIVATION_VARIANTS, MOTIVATION_MIN_SHARE } from "../../blueprints/definitions/careers-motivation.ts";

const score = (cloud: Record<string, number>) => scoreInterests(cloud, MOTIVATION_CATALOG.map((p) => ({
  id: p.key, key: p.key, name: p.name, description: p.description, tags: [...p.tags], isActive: true, tenantId: null,
  family: p.family, recommendedSiteModels: [...p.recommendedSiteModels], defaultStatus: p.defaultStatus, priority: 0, avatar: null,
})) as never);

describe("motivation context", () => {
  it("picks the motivation the candidate read most about, with its share", () => {
    const ctx = buildMotivationContext(score({ parttime: 1, kinderopvang: 1, "flexibele uren": 1, salaris: 1 }))!;
    assert.equal(ctx.motivation, "motivation_parttime");
    assert.ok(ctx.share > 0.5 && ctx.share < 1, String(ctx.share));
  });

  it("is null without any motivation signal, and ignores other profiles", () => {
    assert.equal(buildMotivationContext(score({ pricing: 1 })), null);
    assert.equal(buildMotivationContext([{ profileKey: "candidate_explorer", rawScore: 9, normalizedScore: 1 }]), null);
  });

  it("only the six motivation keys count as motivation profiles", () => {
    assert.deepEqual(MOTIVATION_CATALOG.map((p) => p.key), [...MOTIVATION_KEYS]);
    for (const k of MOTIVATION_KEYS) assert.ok(isMotivationProfile(k));
    assert.ok(!isMotivationProfile("candidate_explorer"));
  });
});

describe("catalog and pipeline", () => {
  it("the platform catalog includes the six profiles, active, family careers, lowercase keywords", () => {
    for (const k of MOTIVATION_KEYS) {
      const p = INTEREST_PROFILE_CATALOG.find((x) => x.key === k);
      assert.ok(p, k);
      assert.equal(p!.isActive, true);
      assert.equal(p!.family, "careers");
      for (const t of p!.tags) assert.equal(t.keyword, t.keyword.toLowerCase(), t.keyword);
    }
  });

  it("motivation profiles are scored apart, so the primary interest of others never changes", () => {
    const src = readFileSync("decision/context/build-decision-context.ts", "utf8");
    assert.match(src, /const profiles = allProfiles\.filter\(\(p\) => !isMotivationProfile\(p\.key\)\)/);
    assert.match(src, /motivationContext = buildMotivationContext\(scoreInterests\(cloud, motivationProfiles\)\)/);
  });

  it("rules can read the motivation and its share", () => {
    const ctx = { motivationContext: { motivation: "motivation_carriere", share: 0.7, perMotivation: {} } } as never;
    assert.equal(FIELD_REGISTRY.interestMotivation.resolve(ctx), "motivation_carriere");
    assert.equal(FIELD_REGISTRY.interestMotivationShare.resolve(ctx), 0.7);
    assert.equal(FIELD_REGISTRY.interestMotivation.resolve({} as never), null);
  });
});

describe("werken-bij blueprint", () => {
  const rules = careersPlatformBlueprint.rules.filter((r) => r.priority >= 24 && r.priority <= 29);

  it("has one rule per motivation at priorities 24 to 29, guarded by the share", () => {
    assert.equal(rules.length, 6);
    for (const v of MOTIVATION_VARIANTS) {
      const r = rules.find((x) => JSON.stringify(x.condition).includes(`"${v.motivation}"`));
      assert.ok(r, v.motivation);
      assert.equal(r!.plan.heroKey, v.hero.key);
      assert.equal(r!.plan.proofKey, v.proof.key);
      assert.match(JSON.stringify(r!.condition), new RegExp(`"interestMotivationShare".*${MOTIVATION_MIN_SHARE}`));
    }
  });

  it("the blueprint's rules validate", () => {
    const res = buildBlueprintRulesConfig(null, careersPlatformBlueprint, false, "2026-12-03T00:00:00Z");
    assert.deepEqual(res.errors, []);
  });

  it("adds a page per motivation that tells which keywords to set", () => {
    for (const v of MOTIVATION_VARIANTS) {
      const page = careersPlatformBlueprint.pages.find((p) => p.slug === v.slug);
      assert.ok(page, v.slug);
      const kw = MOTIVATION_CATALOG.find((p) => p.key === v.motivation)!.tags[0].keyword;
      assert.ok(page!.blocks.some((b) => (b.note ?? "").includes(kw)), v.slug);
    }
  });

  it("the default copy makes no claims: no numbers, no dashes, je-form", () => {
    for (const v of MOTIVATION_VARIANTS) {
      for (const b of [v.hero, v.proof]) {
        const { decisionMeta: _m, ctas: _c, ...copy } = b.content as Record<string, unknown>;
        void _m; void _c;
        const text = JSON.stringify(copy);
        assert.doesNotMatch(text, /\d/, b.key);
        assert.doesNotMatch(text, /[—–]| - /, b.key);
        assert.doesNotMatch(text, /\b(u|uw)\b/i, b.key);
      }
    }
  });
});

describe("migration 203 (the latest for the motivations)", () => {
  const sql = readFileSync("supabase/migrations/20240101000203_careers_motivation_starter.sql", "utf8");
  it("upserts the six profiles and inserts the twelve variants exactly as in code", () => {
    for (const p of MOTIVATION_CATALOG) assert.ok(sql.includes(JSON.stringify(p.tags)), p.key);
    for (const v of MOTIVATION_VARIANTS) {
      for (const b of [v.hero, v.proof]) assert.ok(sql.includes(JSON.stringify(b.content)), b.key);
    }
    // recommended_site_models is text[] (migration 074), not jsonb: a jsonb
    // value makes the whole transaction fail on production.
    for (const p of MOTIVATION_CATALOG) {
      const models = `ARRAY[${p.recommendedSiteModels.map((m) => `'${m}'`).join(",")}]::text[]`;
      assert.ok(sql.includes(models), `${p.key}: ${models}`);
    }
    assert.doesNotMatch(sql, /\]\$mc\$::jsonb, '[a-z]+'\)/);
    assert.match(sql, /ON CONFLICT \(key\) WHERE tenant_id IS NULL/);
    assert.match(sql, /^BEGIN;/m);
    assert.match(sql, /^COMMIT;/m);
  });
});

describe("what opening counts for", () => {
  const kw = (key: string) => MOTIVATION_CATALOG.find((p) => p.key === key)!.tags.map((t) => t.keyword);
  it("the topics on a terms-of-employment page each point to one motivation", () => {
    assert.ok(kw("motivation_parttime").includes("ouderschapsverlof"));
    assert.ok(kw("motivation_parttime").includes("geboorteverlof"));
    assert.ok(kw("motivation_voorwaarden").includes("vakantiedagen"));
    assert.ok(kw("motivation_carriere").includes("groeipaden"));
    assert.ok(kw("motivation_starter").includes("stage"));
  });
  it("no keyword counts for two motivations", () => {
    const all = MOTIVATION_CATALOG.flatMap((p) => p.tags.map((t) => t.keyword));
    assert.equal(new Set(all).size, all.length, all.filter((k, i) => all.indexOf(k) !== i).join(", "));
  });
});
