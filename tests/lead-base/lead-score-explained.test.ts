/**
 * "Why this score?" on the Leads page (owner, 2 Dec 2026: an explained score
 * with a next step per lead). The breakdown must add up to the score that is
 * shown and used everywhere else, and the advice follows from it.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  leadScore, leadScoreBreakdown, leadAdvice, scoreBand, scoreClass,
  type ScorableProfile, type LeadScoreConfig,
} from "../../lib/lead-base/lead-scoring.ts";

const NOW = Date.parse("2026-12-02T12:00:00Z");
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();
const LEVELS = ["anonymous", "recognised", "known", "customer"] as const;

function profile(over: Partial<ScorableProfile> = {}): ScorableProfile {
  return { identityLevel: "recognised", intentScore: 50, lastSeenAt: ago(2), visitCount: 3, ...over };
}

describe("breakdown", () => {
  it("total is exactly leadScore() for many profiles and configs", () => {
    const configs: (LeadScoreConfig | undefined)[] = [
      undefined,
      { weights: { level: 1.5, intent: 0.5, recency: 2, engagement: 0 } },
      { decayHalfLifeDays: 14 },
      { weights: { intent: 2 }, decayHalfLifeDays: 3 },
    ];
    for (const config of configs) {
      for (const level of LEVELS) {
        for (const intent of [null, 0, 37, 100, 140]) {
          for (const age of [0.2, 3, 12, 45]) {
            for (const visits of [0, 1, 4, 20]) {
              const p = profile({ identityLevel: level, intentScore: intent, lastSeenAt: ago(age), visitCount: visits });
              assert.equal(leadScoreBreakdown(p, NOW, config).total, leadScore(p, NOW, config));
            }
          }
        }
      }
    }
  });

  it("without decay the parts add up to the total", () => {
    const b = leadScoreBreakdown(profile({ identityLevel: "known", intentScore: 60, lastSeenAt: ago(0.5), visitCount: 3 }), NOW);
    assert.deepEqual(b.parts.map((x) => [x.key, x.points, x.max]), [
      ["identity", 30, 40], ["intent", 24, 40], ["recency", 15, 15], ["engagement", 2, 5],
    ]);
    assert.equal(b.parts.reduce((s, x) => s + x.points, 0), b.total);
    assert.equal(b.decayFactor, 1);
  });

  it("maxima follow the tenant weights", () => {
    const b = leadScoreBreakdown(profile(), NOW, { weights: { level: 0.5, recency: 2 } });
    assert.deepEqual(b.parts.map((x) => x.max), [20, 40, 30, 5]);
  });

  it("details explain each part in plain words", () => {
    const b = leadScoreBreakdown(profile({ identityLevel: "customer", intentScore: null, lastSeenAt: null, visitCount: 1 }), NOW);
    assert.deepEqual(b.parts.map((x) => x.detail), ["Existing customer", "No buying signal yet", "No visit recorded", "1 visit"]);
  });

  it("reports the decay so the UI can say why the score is lower", () => {
    const b = leadScoreBreakdown(profile({ lastSeenAt: ago(14) }), NOW, { decayHalfLifeDays: 14 });
    assert.ok(Math.abs(b.decayFactor - 0.5) < 1e-9);
    assert.equal(Math.floor(b.ageDays), 14);
  });
});

describe("band and advice", () => {
  it("band uses the same thresholds as the colour", () => {
    for (const s of [0, 34, 35, 59, 60, 100]) {
      const cls = scoreClass(s);
      const band = scoreBand(s);
      assert.equal(cls.includes("red"), band === "hot", String(s));
      assert.equal(cls.includes("amber"), band === "warm", String(s));
    }
  });

  const adviceFor = (p: ScorableProfile & { companyName?: string | null }, config?: LeadScoreConfig) =>
    leadAdvice(p, leadScoreBreakdown(p, NOW, config));

  it("hot leads: act this week, with a step that fits what we know", () => {
    const hot = { intentScore: 100, lastSeenAt: ago(0.1), visitCount: 6 };
    assert.equal(adviceFor(profile({ ...hot, identityLevel: "customer" })).timing, "this-week");
    assert.match(adviceFor({ ...profile({ ...hot, identityLevel: "recognised" }), companyName: "Steets B.V." }).action, /Steets B\.V\./);
    assert.match(adviceFor(profile({ ...hot, identityLevel: "anonymous" })).action, /anonymous/);
    assert.equal(adviceFor(profile({ ...hot, identityLevel: "known" })).label, "Act this week");
  });

  it("warm leads: follow up when recent, keep warm when older", () => {
    const warm = profile({ identityLevel: "recognised", intentScore: 30, lastSeenAt: ago(3), visitCount: 2 });
    assert.equal(scoreBand(leadScore(warm, NOW)), "warm");
    assert.equal(adviceFor(warm).timing, "follow-up");
    const older = profile({ identityLevel: "known", intentScore: 20, lastSeenAt: ago(20), visitCount: 2 });
    assert.equal(scoreBand(leadScore(older, NOW)), "warm");
    assert.equal(adviceFor(older).timing, "keep-warm");
  });

  it("cold leads: not yet", () => {
    assert.equal(adviceFor(profile({ identityLevel: "anonymous", intentScore: 10, lastSeenAt: ago(40), visitCount: 1 })).timing, "not-yet");
  });
});

describe("leads page wiring", () => {
  const src = readFileSync("app/admin/tenants/[tenantId]/audience/leads/_components/LeadBaseClient.tsx", "utf8");

  it("the score opens the explanation and the table has a Next step column", () => {
    assert.match(src, /<LeadScoreDetails breakdown=\{breakdown\(p\)\} advice=\{adviceFor\(p\)\} \/>/);
    assert.match(src, /aria-expanded=\{scoreOpen === p\.id\}/);
    assert.match(src, />Next step</);
  });

  it("the explanation stays in view when the table scrolls sideways", () => {
    const details = readFileSync("app/admin/tenants/[tenantId]/audience/leads/_components/LeadScoreDetails.tsx", "utf8");
    assert.match(details, /className="sticky left-6 grid w-\[min\(52rem,calc\(100vw-5rem\)\)\]/);
  });

  it("expanded rows span every column", () => {
    const thead = src.slice(src.indexOf("<thead"), src.indexOf("</thead>"));
    const columns = (thead.match(/<th\b/g) ?? []).length;
    for (const m of src.matchAll(/colSpan=\{(\d+)\}/g)) assert.equal(Number(m[1]), columns);
  });
});
