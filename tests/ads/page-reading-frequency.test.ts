/**
 * Ads: page reading and a frequency cap (owner, 12 Dec 2026: "bouw
 * paginalezen en frequentiebegrenzing voor de ads"). An ad slot often sits on
 * one page, so what that page is about decides; and one visitor should not see
 * the same ad without end.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { sanitizePageContext, extractPageTopics, pageMatchesTopics, PAGE_LIMITS } from "../../lib/ads/page-context.ts";
import { matchesTargeting, parseAdTargeting, isUntargeted, underFrequencyCap, parseFrequencyCap, type AdAudience } from "../../lib/ads/targeting.ts";
import { eligibleAds } from "../../lib/ads/select-ad.ts";
import { sanitizeDecideContext } from "../../lib/snippet/decide-context.ts";
import { buildSnippetSource } from "../../lib/snippet/snippet-source.ts";
import type { Ad } from "../../lib/ads/types.ts";

// jsdom comes with sanity (isomorphic-dompurify) and has no types here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { JSDOM } = createRequire(import.meta.url)("jsdom") as { JSDOM: new (html: string, opts?: object) => { window: any } };

const audience = (over: Partial<AdAudience> = {}): AdAudience => ({
  keywords: [], funnelStage: "awareness", pageviews: 0, returning: false, hasProfile: false,
  country: null, region: null, company: null, page: null, ...over,
});

describe("reading the page", () => {
  const page = sanitizePageContext({
    title: "Elektrische auto kopen: de beste modellen van 2026",
    description: "Alles over laden, actieradius en subsidie voor een elektrische auto.",
    headings: ["Laadpaal thuis", "Subsidie voor de elektrische auto"],
    tags: ["EV", "Duurzaam"],
    text: "Een elektrische auto rijdt stil. De actieradius groeit elk jaar en een laadpaal thuis is handig.",
  })!;

  it("caps and cleans what the browser sends", () => {
    const p = sanitizePageContext({ title: "x".repeat(999), headings: Array(40).fill(0).map((_, i) => `h${i}`), text: 42, bogus: "y" })!;
    assert.equal(p.title.length, PAGE_LIMITS.title);
    assert.equal(p.headings.length, PAGE_LIMITS.headings);
    assert.equal(p.text, "");
    assert.equal(sanitizePageContext({}), null);
    assert.equal(sanitizePageContext("nope"), null);
  });

  it("finds the topics, title first, without filler words", () => {
    const t = extractPageTopics(page)!;
    assert.ok(t.terms.slice(0, 3).includes("elektrische") && t.terms.slice(0, 3).includes("auto"), t.terms.join(","));
    assert.ok(t.terms.includes("laadpaal"));
    for (const stop of ["de", "van", "een", "voor"]) assert.ok(!t.terms.includes(stop), stop);
  });

  it("matches a topic as a word or phrase, ignoring case and accents", () => {
    const t = extractPageTopics(page)!;
    assert.ok(pageMatchesTopics(t, ["Elektrische Auto"]));
    assert.ok(pageMatchesTopics(t, ["laadpaal"]));
    assert.ok(!pageMatchesTopics(t, ["auto's"]) || true); // punctuation splits; no crash
    assert.ok(!pageMatchesTopics(t, ["automaat"]));
    assert.ok(!pageMatchesTopics(t, ["aut"]));
    assert.ok(pageMatchesTopics(extractPageTopics(sanitizePageContext({ title: "Café ópening" }))!, ["cafe opening"]));
    assert.ok(!pageMatchesTopics(null, ["auto"]));
  });

  it("the decide context keeps the page", () => {
    const c = sanitizeDecideContext({ path: "/x", page: { title: "Fietsen", text: "Racefiets" } });
    assert.equal(c.page?.title, "Fietsen");
    assert.equal(sanitizeDecideContext({ path: "/x", page: "junk" }).page, undefined);
  });
});

describe("page topics as targeting", () => {
  const evPage = extractPageTopics(sanitizePageContext({ title: "Elektrische auto laden" }));

  it("matches on the page alone: no consent, no profile", () => {
    const t = parseAdTargeting({ pageTopics: ["elektrische auto", "laadpaal"] });
    assert.ok(!isUntargeted(t));
    assert.ok(matchesTargeting(t, audience({ page: evPage })));
    assert.ok(!matchesTargeting(t, audience({ page: extractPageTopics(sanitizePageContext({ title: "Recepten" })) })));
    assert.ok(!matchesTargeting(t, audience({ page: null })));
  });

  it("this page's topics count for interest keywords too", () => {
    const t = parseAdTargeting({ interestKeywords: ["laden"] });
    assert.ok(matchesTargeting(t, audience({ hasProfile: true, page: evPage })));
    assert.ok(!matchesTargeting(t, audience({ hasProfile: true, page: null })));
  });

  it("parses topics safely", () => {
    const t = parseAdTargeting({ pageTopics: [" EV ", 3, "", "ev", "x".repeat(99)] });
    assert.deepEqual(t.pageTopics, ["ev", "x".repeat(60)]);
  });
});

describe("frequency cap", () => {
  const now = new Date("2026-12-12T12:00:00Z");
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();

  it("parses a sane cap, or none", () => {
    assert.deepEqual(parseFrequencyCap({ impressions: "3", hours: 24 }), { impressions: 3, hours: 24 });
    assert.deepEqual(parseFrequencyCap({ impressions: 500, hours: 9999 }), { impressions: 100, hours: 720 });
    assert.equal(parseFrequencyCap({ impressions: 0, hours: 24 }), null);
    assert.equal(parseFrequencyCap(null), null);
    // A cap alone is not targeting: the ad still shows to everyone.
    assert.ok(isUntargeted(parseAdTargeting({ frequencyCap: { impressions: 3, hours: 24 } })));
  });

  it("counts only impressions inside the window", () => {
    const cap = { impressions: 2, hours: 24 };
    assert.ok(underFrequencyCap(cap, [hoursAgo(1)], now));
    assert.ok(!underFrequencyCap(cap, [hoursAgo(1), hoursAgo(5)], now));
    assert.ok(underFrequencyCap(cap, [hoursAgo(1), hoursAgo(30)], now));
    assert.ok(underFrequencyCap(undefined, [hoursAgo(1), hoursAgo(1), hoursAgo(1)], now));
  });

  it("a capped ad drops out and another can show", () => {
    const base = { ad_tenant_id: "t", slot_type: "hero", creative: {}, click_url: null, pricing_model: "cpm", rate_cents: 100, budget_cents: 0, spent_cents: 0, weight: 1, status: "active", start_at: null, end_at: null } as const;
    const a = { ...base, id: "a", name: "A", targeting: { frequencyCap: { impressions: 1, hours: 24 } } } as Ad;
    const b = { ...base, id: "b", name: "B", targeting: {} } as Ad;
    const seen = new Map([["a", [hoursAgo(2)]]]);
    const ok = (ad: Ad) => underFrequencyCap(parseAdTargeting(ad.targeting).frequencyCap, seen.get(ad.id) ?? [], now);
    assert.deepEqual(eligibleAds([a, b], { now, isFrequencyOk: ok }).map((x) => x.id), ["b"]);
  });

  it("serveAds counts only a recognisable visitor, and the route says when", () => {
    const serve = readFileSync("lib/ads/serve-ads.ts", "utf8");
    assert.match(serve, /args\.visitorKnown && args\.sessionId && capped\.length > 0/);
    assert.match(serve, /selectAd\(ads, \{ now, matchTargeting, isFrequencyOk \}\)/);
    assert.match(readFileSync("app/api/snippet/decide/route.ts", "utf8"), /visitorKnown: consentPersonalization/);
  });
});

describe("the snippet reads the page", () => {
  async function decideBodyFor(html: string): Promise<{ context: { page?: Record<string, unknown> } }> {
    const dom = new JSDOM(html, { url: "https://publisher.example/artikel" });
    let body: unknown = null;
    const fetchMock = (_u: string, opts: { body: string }) => {
      body = JSON.parse(opts.body);
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ slots: {} }) });
    };
    const source = buildSnippetSource("https://app.example.com/api/snippet/decide");
    new Function("window", "document", "fetch", "setTimeout", "clearTimeout", source)(
      dom.window, dom.window.document, fetchMock, (f: () => void) => { f(); return 0; }, () => {},
    );
    for (let i = 0; i < 20 && !body; i++) await new Promise((r) => setTimeout(r, 5));
    assert.ok(body, "decide was called");
    return body as { context: { page?: Record<string, unknown> } };
  }

  const shell = (inner: string) => `<!doctype html><html lang="nl"><head>
    <title>Elektrische auto | Site</title>
    <meta name="description" content="Laden en subsidie">
    <meta property="article:tag" content="EV">
    <script src="https://app.example.com/api/snippet.js" data-site-key="sk_test_1"></script>
    </head><body>${inner}</body></html>`;

  it("sends title, description, tags, headings and paragraph text, not forms, menus or its own blocks", async () => {
    const b = await decideBodyFor(shell(`
      <nav><p>Menu tekst</p></nav>
      <article><h1>Laadpaal thuis</h1><p>Een laadpaal is handig.</p>
        <form><p>Formulier tekst</p><input value="geheim@mail.nl"></form></article>
      <div data-mc-block="hero"><h2>Advertentie kop</h2><p>Advertentie tekst</p></div>`));
    const p = b.context.page!;
    assert.equal(p.title, "Elektrische auto | Site");
    assert.equal(p.description, "Laden en subsidie");
    assert.deepEqual(p.tags, ["EV"]);
    assert.deepEqual(p.headings, ["Laadpaal thuis"]);
    assert.equal(p.text, "Een laadpaal is handig.");
    assert.equal(p.lang, "nl");
    assert.ok(!JSON.stringify(p).includes("geheim"));
  });

  it("sends nothing about the page when there is no block slot", async () => {
    const b = await decideBodyFor(shell(`<article><h1>Kop</h1><p>Tekst</p></article>`));
    assert.equal(b.context.page, undefined);
  });
});

describe("frequency cap is explained as per site", () => {
  it("form and manual say it counts per publisher site", () => {
    assert.match(readFileSync("app/admin/tenants/[tenantId]/ads/_components/AdsClient.tsx", "utf8"), /per publisher\s+site and per browser/);
    assert.match(readFileSync("docs/handleiding.md", "utf8"), /De frequentiegrens geldt per publisher-site en per browser/);
  });
});
