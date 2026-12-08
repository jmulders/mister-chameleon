/**
 * The contact block showed English labels on a Dutch site (ADDRESS, PHONE,
 * EMAIL, HOURS) and the label ran into the value ("PHONE0318…") because the
 * caption is an inline span (owner, 8 Dec 2026).
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BLOCK_TEXTS } from "@/lib/site-texts/blocks";

const block = readFileSync("components/blocks/sections/ContactSectionBlock.tsx", "utf8");

describe("contact block labels", () => {
  it("come from the site texts, in Dutch on a Dutch site", () => {
    assert.equal(BLOCK_TEXTS.nl.address, "Adres");
    assert.equal(BLOCK_TEXTS.nl.phone, "Telefoon");
    assert.equal(BLOCK_TEXTS.nl.email, "E-mail");
    assert.equal(BLOCK_TEXTS.nl.openingHours, "Openingstijden");
    assert.equal(BLOCK_TEXTS.en.openingHours, "Hours");
    assert.doesNotMatch(block, /label="(Address|Phone|Email|Hours)"/);
    for (const f of ["address", "phone", "email", "openingHours"]) {
      assert.match(block, new RegExp(`<ContactDetailLabel field="${f}" />`));
    }
  });

  it("sit on their own line above the value", () => {
    assert.match(block, /<Text variant="caption" color="muted" className="block uppercase/);
  });
});
