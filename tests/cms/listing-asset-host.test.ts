/**
 * Listing cards (cases, vacancies, blog, team) take their image from the
 * tenant's own CMS. A root-relative "/assets/x" went through the platform's
 * single /assets rewrite to the default CMS and 404ed on another tenant
 * (frissel's case cards).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync("cms/providers/statamic-provider.ts", "utf8");
const fn = src.slice(src.indexOf("private resolveAssetUrl("), src.indexOf("private resolveAssetUrl(") + 1400);

describe("StatamicProvider.resolveAssetUrl", () => {
  it("prefixes a root-relative path with the tenant's CMS origin", () => {
    assert.match(fn, /assetBaseUrl/);
    assert.match(fn, /if \(raw\.startsWith\("\/"\)\) \{[\s\S]*if \(origin\) raw = `\$\{origin\}\$\{raw\}`;/);
  });

  it("still turns a bare filename into an /assets path first", () => {
    assert.match(fn, /raw = `\/assets\/\$\{raw\}`;/);
  });
});
