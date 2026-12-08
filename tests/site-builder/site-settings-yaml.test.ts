import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { setTopLevelKeys } from "@/lib/site-builder/site-settings-yaml";

describe("setTopLevelKeys", () => {
  it("replaces a key, with any list under it, and leaves the rest alone", () => {
    const yaml = "site_name: 'Acme'\nlogo:\n  - demo-logo.svg\nlogo_alt: Acme\n";
    assert.equal(setTopLevelKeys(yaml, { logo: "brand-logo-1.svg" }), "site_name: 'Acme'\nlogo: brand-logo-1.svg\nlogo_alt: Acme\n");
  });
  it("adds a key that is missing and quotes values that need it", () => {
    assert.equal(setTopLevelKeys("site_name: X", { favicon: "fav.svg", site_tagline: "Koel & klimaat" }),
      "site_name: X\nfavicon: fav.svg\nsite_tagline: 'Koel & klimaat'\n");
  });
});
