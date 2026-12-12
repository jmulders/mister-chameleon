/**
 * Ad viewability (owner, 12 Dec 2026: "zichtbaarheid van advertenties
 * meten"): half the ad in view for one second, reported once per impression,
 * never billed.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { aggregateAdBilling } from "../../lib/ads/aggregate-billing.ts";
import { eventCostCents } from "../../lib/ads/pricing.ts";
import { impressionKey, viewKey, viewBeaconUrl, parseViewBeacon, VIEW_WINDOW_MINUTES } from "../../lib/ads/viewability.ts";
import { buildSnippetSource } from "../../lib/snippet/snippet-source.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { JSDOM } = createRequire(import.meta.url)("jsdom") as { JSDOM: new (html: string, opts?: object) => { window: any } };

const AD = "11111111-2222-4333-8444-555555555555";

describe("billing never charges a view", () => {
  const cpm = { id: AD, pricing_model: "cpm", rate_cents: 500 } as const;
  const cpc = { id: "b", pricing_model: "cpc", rate_cents: 40 } as const;
  const ev = (ad_id: string, event_type: "impression" | "click" | "viewable") =>
    ({ ad_id, ad_tenant_id: "t", publisher_domain: "pub.nl", event_type, occurred_at: "2026-12-12T10:00:00Z" });

  it("costs nothing under CPM or CPC", () => {
    assert.equal(eventCostCents(cpm, "viewable"), 0);
    assert.equal(eventCostCents(cpc, "viewable"), 0);
  });

  it("counts in its own column, not as a click", () => {
    const agg = aggregateAdBilling(
      [ev(AD, "impression"), ev(AD, "viewable"), ev("b", "impression"), ev("b", "viewable"), ev("b", "click")],
      new Map<string, { id: string; pricing_model: "cpm" | "cpc"; rate_cents: number }>([[AD, cpm], ["b", cpc]]),
    );
    const a = agg.daily.find((d) => d.ad_id === AD)!;
    const b = agg.daily.find((d) => d.ad_id === "b")!;
    assert.deepEqual([a.impressions, a.clicks, a.viewables], [1, 0, 1]);
    assert.deepEqual([b.impressions, b.clicks, b.viewables], [1, 1, 1]);
    assert.equal(a.spend_cents, 0.5);   // one CPM impression
    assert.equal(b.spend_cents, 40);    // one CPC click, nothing for the view
  });
});

describe("the beacon", () => {
  const now = Date.UTC(2026, 11, 12, 10, 0);
  const minute = Math.floor(now / 60_000);

  it("is tied one-to-one to its impression", () => {
    assert.equal(impressionKey(AD, "v1", minute), `imp:${AD}:v1:${minute}`);
    assert.equal(viewKey(AD, "v1", minute), `view:${AD}:v1:${minute}`);
    const url = new URL(viewBeaconUrl("https://app.example", AD, "pub.nl", "v1", minute));
    assert.equal(url.pathname, "/api/ad/view");
    assert.deepEqual(parseViewBeacon(url.searchParams, now), { adId: AD, sessionId: "v1", publisher: "pub.nl", minuteBucket: minute });
  });

  it("refuses a bad ad id, a minute in the future or too long ago", () => {
    const p = (q: string) => parseViewBeacon(new URLSearchParams(q), now);
    assert.equal(p(`ad=nope&m=${minute}`), null);
    assert.equal(p(`ad=${AD}&m=${minute + 5}`), null);
    assert.equal(p(`ad=${AD}&m=${minute - VIEW_WINDOW_MINUTES - 1}`), null);
    assert.equal(p(`ad=${AD}`), null);
    assert.ok(p(`ad=${AD}&m=${minute - 30}`));
  });

  it("the endpoint stores a view only for a stored impression, and always answers 204", () => {
    const src = readFileSync("app/api/ad/view/route.ts", "utf8");
    assert.match(src, /impressionRecorded\(impressionKey\(/);
    assert.match(src, /eventType:\s+"viewable"/);
    assert.match(src, /status: 204/);
    assert.doesNotMatch(src, /status: (4|5)\d\d/);
  });

  it("serveAds gives each ad slot its beacon", () => {
    assert.match(readFileSync("lib/ads/serve-ads.ts", "utf8"), /slot\.viewUrl = viewBeaconUrl\(args\.platformBase, ad\.id, host, args\.sessionId, minuteBucket\)/);
  });

  it("the migration allows the new type and adds the column", () => {
    const sql = readFileSync("supabase/migrations/20240101000218_ad_viewability.sql", "utf8");
    assert.match(sql, /drop constraint if exists ad_events_event_type_check/);
    assert.match(sql, /check \(event_type in \('impression', 'click', 'viewable'\)\)/);
    assert.match(sql, /add column if not exists viewables bigint not null default 0/);
  });
});

describe("the snippet measures", () => {
  async function run(opts: { ratio: number; hidden?: boolean; holdMs: number; noObserver?: boolean }) {
    const dom = new JSDOM(`<!doctype html><html><head>
      <script src="https://app.example/api/snippet.js" data-site-key="sk_test_1"></script></head>
      <body><div data-mc-block="hero"></div></body></html>`, { url: "https://pub.example/a" });
    const w = dom.window;
    Object.defineProperty(w.document, "visibilityState", { get: () => (opts.hidden ? "hidden" : "visible"), configurable: true });
    let observed: (entries: object[]) => void = () => {};
    if (!opts.noObserver) {
      w.IntersectionObserver = class { constructor(cb: (e: object[]) => void) { observed = cb; } observe() {} disconnect() {} };
    }
    const calls: string[] = [];
    const timers: { fn: () => void; ms: number; id: number }[] = [];
    let nextId = 1;
    const fetchMock = (url: string) => {
      calls.push(url);
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ _ad: true, slots: {
        hero: { mode: "block", html: "<p>Ad</p>", viewUrl: `https://app.example/api/ad/view?ad=${AD}&m=1` },
      } }) });
    };
    const setT = (fn: () => void, ms: number) => { const id = nextId++; timers.push({ fn, ms, id }); if (!ms) fn(); return id; };
    const clearT = (id: number) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); };
    new Function("window", "document", "fetch", "setTimeout", "clearTimeout", buildSnippetSource("https://app.example/api/snippet/decide"))(
      w, w.document, fetchMock, setT, clearT,
    );
    for (let i = 0; i < 20 && !w.document.querySelector("[data-mc-block] p"); i++) await new Promise((r) => setTimeout(r, 5));
    assert.ok(w.document.querySelector("[data-mc-block] p"), "the ad was placed");
    observed([{ isIntersecting: opts.ratio > 0, intersectionRatio: opts.ratio }]);
    const pending = timers.filter((t) => t.ms === 1000);
    if (opts.holdMs >= 1000) for (const t of pending) t.fn();
    return calls.filter((u) => u.includes("/api/ad/view"));
  }

  it("reports once when half the ad has been in view for a second", async () => {
    assert.deepEqual(await run({ ratio: 0.6, holdMs: 1000 }), [`https://app.example/api/ad/view?ad=${AD}&m=1`]);
  });

  it("not when less than half is in view, the tab is hidden, or it scrolled away too soon", async () => {
    assert.deepEqual(await run({ ratio: 0.4, holdMs: 1000 }), []);
    assert.deepEqual(await run({ ratio: 0.9, hidden: true, holdMs: 1000 }), []);
    assert.deepEqual(await run({ ratio: 0.9, holdMs: 500 }), []);
  });

  it("not at all without IntersectionObserver: unknown is not seen", async () => {
    assert.deepEqual(await run({ ratio: 1, holdMs: 1000, noObserver: true }), []);
  });
});
