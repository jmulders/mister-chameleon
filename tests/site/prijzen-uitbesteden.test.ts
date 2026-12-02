/**
 * The price page points at outsourcing: who would rather not do the work can
 * hand it over. The price of that is on request, so the page names no amount.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync("app/(site)/prijzen/page.tsx", "utf8");
const start = page.indexOf("<section id=\"uitbesteden\"");
const part  = page.slice(start, page.indexOf("</section>", start));

describe("outsourcing on the price page", () => {
  it("sits under the plans and links to /uitbesteden", () => {
    assert.ok(page.indexOf('<section id="uitbesteden"') > page.indexOf('id="pakketten"'));
    assert.match(part, /href="\/uitbesteden"/);
    assert.match(part, /Liever niet zelf doen\?/);
  });

  it("names no price for it", () => {
    assert.doesNotMatch(part, /€|euro|per maand/i);
    assert.match(part, /voorstel op maat/);
  });

  it("uses the theme colours, so it reads in the dark themes", () => {
    assert.match(part, /var\(--card-bg\)/);
    assert.match(part, /var\(--text\)/);
    assert.doesNotMatch(part, /#[0-9a-f]{3,8}\b/i);
  });
});
