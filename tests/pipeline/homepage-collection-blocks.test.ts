/**
 * A listing on the home page gets its items, like on an inner page.
 *
 * The mapper hands listing, news-list and related-content blocks over with an
 * empty items array; the collection resolver fills them. Inner pages always ran
 * it, the home page did not, so a "recent projects" listing on a tenant's home
 * rendered nothing (Frissel demo, 6 Dec 2026). Reads the source, because the
 * page needs a request, a tenant and a CMS to run.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync("app/(site)/page.tsx", "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/^\s*\/\/.*$/gm, "");

describe("homepage: collection blocks", () => {
  it("fills collection blocks before rendering", () => {
    assert.match(page, /const finalPageConfig = await resolvePageConfigItems\(/);
    assert.match(page, /<TemplateRenderer pageConfig=\{finalPageConfig\}/);
    assert.doesNotMatch(page, /<TemplateRenderer pageConfig=\{pageConfig\}/);
  });
});
