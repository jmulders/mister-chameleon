/**
 * The built-in block token sets (dark-section, soft-cards, brand-cta) can be
 * picked on every tenant: in the CMS block design field and in the admin.
 * Before, a tenant without sets of its own got a free text field in the CMS.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pickableTokenSets } from "@/design-system/theme/block-token-set";
import { buildBlockDesignFieldset } from "@/provisioning/generators/statamic";

describe("pickable token sets", () => {
  it("offers the built-in sets after the tenant's own, without doubles", () => {
    const keys = pickableTokenSets([{ key: "soft-cards", name: "Our cards" }, { key: "gold" }]).map((s) => s.key);
    assert.deepEqual(keys, ["soft-cards", "gold", "dark-section", "brand-cta"]);
  });
  it("gives a select with the built-in sets to a tenant without sets", () => {
    const yaml = buildBlockDesignFieldset([]);
    assert.match(yaml, /type: select/);
    for (const k of ["dark-section", "soft-cards", "brand-cta"]) assert.match(yaml, new RegExp(`^        ${k}: `, "m"));
  });
  it("is used in the admin picker", () => {
    assert.match(readFileSync("app/admin/pages/[pageId]/ContentFlowEditor.tsx", "utf8"), /pickableTokenSets\(blockTokenSets \?\? \[\]\)/);
  });
});
