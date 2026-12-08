/**
 * Count-up effect (8-12-2026): numbers in a stats block count up from zero when
 * the block scrolls into view. The written value stays the source of truth:
 * prefix, suffix, thousands separator and decimals come back exactly.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { parseCountValue, formatCountValue, countEase, COUNT_VALUE_PATTERN } from "../../design-system/effects/count-up.ts";
import { effectDefinition } from "../../design-system/effects/effect-defs.ts";
import { effectRuntimeJs } from "../../design-system/effects/effect-runtime.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("count values", () => {
  for (const text of ["1.200+", "30 jaar", "48", "4 uur", "€ 2,5 mln", "98%", "1,250,000", "12 500 m²", "< 1 dag"]) {
    it(`"${text}" comes back exactly at the end`, () => {
      const v = parseCountValue(text);
      assert.ok(v, text);
      assert.equal(formatCountValue(v, v.target), text);
    });
  }

  it("starts at zero in the same shape", () => {
    assert.equal(formatCountValue(parseCountValue("1.200+")!, 0), "0+");
    assert.equal(formatCountValue(parseCountValue("€ 2,5 mln")!, 0), "€ 0,0 mln");
    assert.equal(formatCountValue(parseCountValue("30 jaar")!, 15), "15 jaar");
    assert.equal(formatCountValue(parseCountValue("1.200+")!, 1050), "1.050+");
  });

  it("leaves text without a number alone", () => {
    assert.equal(parseCountValue("24/7 bereikbaar")?.target, 24);
    assert.equal(parseCountValue("Altijd"), null);
  });

  it("eases out and stays within 0..1", () => {
    assert.equal(countEase(0), 0);
    assert.equal(countEase(1), 1);
    assert.ok(countEase(0.5) > 0.5);
  });
});

describe("wiring", () => {
  it("is a registered entrance effect", () => {
    assert.equal(effectDefinition("count-up")?.group, "entrance");
  });

  it("the stats block marks its numbers", () => {
    assert.equal(read("components/blocks/sections/StatsBlock.tsx").match(/data-mc-count=""/g)?.length, 3);
  });

  it("platform and snippet runtimes count, and skip it under reduced motion", () => {
    const rt = read("components/platform/BlockEffectRuntime.tsx");
    assert.match(rt, /if \(!reduced && hasCountUp\(el\)\) runCount\(el\);/);
    assert.match(rt, /if \(!reduced && ids\.includes\("count-up"\)\) prepareCount\(el\);/);
    const js = effectRuntimeJs();
    assert.ok(js.includes(JSON.stringify(COUNT_VALUE_PATTERN)));
    assert.match(js, /if \(!reduced && hasCount\(el\)\) runCount\(el\);/);
    // The snippet player must stay valid ES5-ish JavaScript.
    assert.doesNotThrow(() => new Function(js));
  });
});
