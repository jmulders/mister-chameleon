/**
 * Quote cards (proof_quotes) show a round portrait beside who said it.
 *
 * Feedback on the Frissel demo (7 Dec 2026): the customer quotes had no
 * avatars. The three-column layout put the portrait above a large title,
 * which read as a stat, not a quote. The quote layout now takes the picture
 * too, as a small round portrait next to the attribution.
 *
 * The component is a .tsx file, which this test runner cannot import, so the
 * checks read the source.
 */
import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync("components/blocks/ProofBlock.tsx", "utf8");
const quotes = source.slice(source.indexOf('if (layout === "proof_quotes")'), source.indexOf("// ── proof_spotlight"));
const attribution = source.slice(source.indexOf("function QuoteAttribution"));

describe("quote cards", () => {
  it("put the attribution, with its portrait, under every quote", () => {
    assert.match(quotes, /<QuoteAttribution item=\{item\} \/>/);
  });

  it("show the portrait round, small and cropped to fill", () => {
    assert.match(attribution, /const picture = stillPicture\(item\.media\);/);
    const classes = /data-part="proof-quote-avatar"[\s\S]*?className="([^"]+)"/.exec(attribution)![1].split(" ");
    for (const c of ["size-12", "rounded-full", "object-cover", "shrink-0"]) assert.ok(classes.includes(c), c);
    assert.match(attribution, /loading="lazy"/);
    assert.match(attribution, /alt=\{picture\.alt\}/);
  });

  it("show only the name when there is no picture", () => {
    assert.match(attribution, /if \(!picture\) return name;/);
  });
});
