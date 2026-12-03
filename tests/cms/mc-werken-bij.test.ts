/**
 * Werken bij Mister Chameleon: a page per candidate motivation, published on
 * misterchameleon.nl, every page leading to the application form (owner,
 * 3 Dec 2026).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WERKEN_BIJ_PAGES, buildWerkenBijPageBlocks, motivationOverrides, APPLY_PATH, WERKEN_BIJ_HERO_CTAS } from "../../cms/seed/mc-werken-bij.ts";
import { MOTIVATION_KEYS } from "../../interest-profiles/motivation.ts";
import { MOTIVATION_CATALOG } from "../../interest-profiles/motivation-catalog.ts";
import { MOTIVATION_VARIANTS } from "../../blueprints/definitions/careers-motivation.ts";

const visibleCopy = (o: unknown): string[] => {
  const out: string[] = [];
  const walk = (v: unknown, key = "") => {
    if (typeof v === "string") { if (!["url", "href", "kind", "layoutVariant", "contentAlign", "variant", "alt"].includes(key)) out.push(v); return; }
    if (Array.isArray(v)) { v.forEach((x) => walk(x, key)); return; }
    if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  walk(o);
  return out;
};

describe("pages", () => {
  it("one page per motivation, plus the overview and the application page", () => {
    const motivations = WERKEN_BIJ_PAGES.map((p) => p.motivation).filter(Boolean);
    assert.deepEqual([...motivations].sort(), [...MOTIVATION_KEYS].sort());
    assert.ok(WERKEN_BIJ_PAGES.some((p) => `/${p.slug}` === APPLY_PATH && p.form));
    assert.equal(new Set(WERKEN_BIJ_PAGES.map((p) => p.slug)).size, WERKEN_BIJ_PAGES.length);
    for (const p of WERKEN_BIJ_PAGES) assert.match(p.slug, /^[a-z0-9-]+$/, "one-level slug, the site has no nested pages");
  });

  it("each motivation page carries its profile's keywords, so reading it builds the profile", () => {
    for (const p of WERKEN_BIJ_PAGES.filter((x) => x.motivation)) {
      const tags = MOTIVATION_CATALOG.find((c) => c.key === p.motivation)!.tags.map((t) => t.keyword);
      for (const t of tags) assert.ok(p.metaKeywords.includes(t), `${p.slug}: ${t}`);
    }
  });

  it("every page has its own hero with an illustration from the site's own library", () => {
    for (const p of WERKEN_BIJ_PAGES) {
      assert.match(p.hero.key, /^hero_page_/);
      const media = (p.hero.content as { media?: { url?: string } }).media;
      assert.match(media?.url ?? "", /^https:\/\/cms\.misterchameleon\.nl\/assets\/mc-[a-z0-9-]+\.svg$/, p.slug);
      if (p.proof) {
        assert.match(p.proof.key, /^proof_page_/);
        for (const it of (p.proof.content as { items: { media: { url: string } }[] }).items) {
          assert.match(it.media.url, /^https:\/\/cms\.misterchameleon\.nl\/assets\/mc-open-[a-z0-9-]+\.svg$/);
        }
      }
    }
  });

  it("every page leads to the application form", () => {
    for (const p of WERKEN_BIJ_PAGES) {
      const blocks = buildWerkenBijPageBlocks(p);
      const json = JSON.stringify(blocks);
      if (p.form) {
        const form = blocks.find((b) => b.type === "form_section")!;
        assert.equal(form.form_key, "application");
      } else {
        assert.ok(json.includes(`"href":"${APPLY_PATH}"`), p.slug);
      }
      assert.equal(blocks[0].type, "context_slot");
      assert.equal(blocks[0].variant_key, p.hero.key);
    }
    assert.ok(WERKEN_BIJ_HERO_CTAS.some((c) => c.href === APPLY_PATH));
  });

  it("copy: je-form, no dashes, no numbers or promises we cannot back, no supplier names", () => {
    const texts = WERKEN_BIJ_PAGES.flatMap((p) => [p.title, p.seoDescription, ...visibleCopy(p.hero.content), ...visibleCopy(p.proof?.content),
      ...p.texts.flatMap((t) => [t.heading, t.html.replace(/<[^>]+>/g, " ")]), ...visibleCopy(p.links), ...visibleCopy(p.cta), ...visibleCopy(p.form)]);
    const joined = texts.join("\n");
    assert.doesNotMatch(joined, /[—–]| - /);
    assert.doesNotMatch(joined, /\b(u|uw)\b/i);
    assert.doesNotMatch(joined, /\d/);
    assert.doesNotMatch(joined, /\b(Vercel|Supabase|Ploi|Cloudflare|Anthropic|OpenAI|Statamic|Stripe|Mollie|Leadinfo)\b/);
  });
});

describe("rules on the rest of the site", () => {
  it("this site gets its own version of every motivation variant the rules use", () => {
    const keys = motivationOverrides().map((o) => o.key).sort();
    const used = MOTIVATION_VARIANTS.flatMap((v) => [v.hero.key, v.proof.key]).sort();
    assert.deepEqual(keys, used);
  });
});

describe("publish action", () => {
  const src = readFileSync("app/admin/tenants/[tenantId]/content/blueprints/werken-bij-actions.ts", "utf8");

  it("is for platform admins and the Mister Chameleon site only", () => {
    assert.match(src, /if \(!isSuperAdmin\(session\)\) return/);
    assert.match(src, /const WERKEN_BIJ_TENANT = "statamic"/);
    assert.match(src, /if \(tenantId !== WERKEN_BIJ_TENANT\) return/);
  });

  it("keeps the site's rules and does not rewrite the /werken-bij page", () => {
    assert.match(src, /buildBlueprintRulesConfig\(existing, \{ key: "careers_motivation", rules: MOTIVATION_RULES \}, false, now\)/);
    assert.doesNotMatch(src, /upsertEntry\("pages", "werken-bij"/);
    assert.match(src, /onConflict: "key,tenant_id"/);
  });

  it("the publish button only shows for platform admins on that tenant", () => {
    const page = readFileSync("app/admin/tenants/[tenantId]/content/blueprints/page.tsx", "utf8");
    assert.match(page, /const showWerkenBij = isSuperAdmin\(session\) && tenantId === "statamic"/);
  });
});
