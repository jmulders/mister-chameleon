/**
 * The feature grid knows the icons a climate or service business needs, so a
 * demo like frissel does not fall back to the generic dot.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync("components/blocks/sections/FeatureGridBlock.tsx", "utf8");
const map = src.slice(src.indexOf("const ICON_MAP"), src.indexOf("};", src.indexOf("const ICON_MAP")));

describe("feature icon registry", () => {
  for (const name of ["fan", "leaf", "phone", "snowflake", "thermometer", "wrench"]) {
    it(`has ${name}`, () => {
      assert.match(map, new RegExp(`"${name}":\\s+<`));
    });
  }
});
