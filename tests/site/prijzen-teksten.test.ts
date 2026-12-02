/**
 * Wording on the price page the owner asked for on 29 Nov 2026: the number of
 * visits is a ceiling ("tot 1.500"), and what credits pay for is called
 * enriching the context, with a price per source.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync("app/(site)/prijzen/page.tsx", "utf8");
const calc = readFileSync("app/(site)/prijzen/_components/CreditCalculator.tsx", "utf8");

describe("the price page", () => {
  it("says 'tot' before the number of visits of every plan", () => {
    assert.match(page, /<span style=\{\{ color: muted \}\}>tot <\/span>\s*<span className="font-semibold" style=\{\{ color: strong \}\}>\s*\{count\(plan\.limits\.personalizedSessionsPerMonth\)\}/);
  });

  it("calls it a contextverrijking, priced per source", () => {
    assert.match(page, />Wat een contextverrijking kost</);
    assert.match(page, /Elke bron heeft een eigen prijs per verrijking\. Je betaalt alleen voor de bronnen die je aansluit\./);
  });

  it("no longer speaks of looking things up", () => {
    const visible = (src: string) => src.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");
    for (const src of [page, calc]) {
      assert.doesNotMatch(visible(src), /opzoek|zoekt (je site|hij)/i);
    }
  });
});
