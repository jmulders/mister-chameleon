/**
 * The Adaptive blocks page lists a tenant's own blocks too (owner, 2 Dec 2026:
 * statamic's hero_page_*, hero_plaats_veenendaal and the highlight blocks were
 * missing, so they could not be seen or edited there).
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { resolveSlotBlocks, tenantHasBlocksWithPrefix } from "../../lib/adaptive-blocks/resolve-slot-blocks.ts";

const blocks = [
  { key: "hero_default",           tenantId: null },
  { key: "hero_default",           tenantId: "t1" },
  { key: "hero_returning",         tenantId: null },
  { key: "hero_page_contact",      tenantId: "t1" },
  { key: "hero_plaats_veenendaal", tenantId: "t1" },
  { key: "hero_other_tenant",      tenantId: "t2" },
  { key: "proof_page_x",           tenantId: "t1" },
  { key: "highlight_ict",          tenantId: "t1" },
];

describe("resolveSlotBlocks", () => {
  const rows = resolveSlotBlocks(["hero_default", "hero_returning", "hero_enterprise"], "hero_", "t1", blocks);
  const view = rows.map((r) => `${r.blockKey}:${r.status}`);

  it("keeps the known keys first, with their status", () => {
    assert.deepEqual(view.slice(0, 3), ["hero_default:customized", "hero_returning:platform", "hero_enterprise:missing"]);
  });

  it("adds the tenant's own keys after them, sorted, as 'own'", () => {
    assert.deepEqual(view.slice(3), ["hero_page_contact:own", "hero_plaats_veenendaal:own"]);
    assert.equal(rows[3]!.tenantBlock?.key, "hero_page_contact");
    assert.equal(rows[3]!.platformBlock, undefined);
  });

  it("never lists another tenant's block or another slot's", () => {
    assert.ok(!view.some((v) => v.startsWith("hero_other_tenant") || v.startsWith("proof_")));
  });

  it("a slot without a catalogue lists only the tenant's own blocks", () => {
    assert.deepEqual(resolveSlotBlocks([], "highlight_", "t1", blocks).map((r) => r.blockKey), ["highlight_ict"]);
    assert.equal(tenantHasBlocksWithPrefix("highlight_", "t1", blocks), true);
    assert.equal(tenantHasBlocksWithPrefix("highlight_", "t2", blocks), false);
  });
});

describe("blocks page wiring", () => {
  const client = readFileSync("app/admin/tenants/[tenantId]/personalization/blocks/_components/TenantBlocksClient.tsx", "utf8");
  const page   = readFileSync("app/admin/tenants/[tenantId]/personalization/blocks/page.tsx", "utf8");

  it("the list and the tab counts both use resolveSlotBlocks", () => {
    assert.equal(client.match(/resolveSlotBlocks\(/g)?.length, 2);
  });

  it("an own block can be edited but has no 'Reset to default' (there is no platform block)", () => {
    assert.match(client, /\(resolved\.status === "customized" \|\| resolved\.status === "own"\) && resolved\.tenantBlock/);
    assert.match(client, /\{resolved\.platformBlock && \(\s*<button[\s\S]{0,200}handleReset\(\)/);
  });

  it("shows a Highlight tab only when the tenant has highlight blocks", () => {
    assert.match(page, /tenantHasBlocksWithPrefix\(HIGHLIGHT_SLOT\.keyPrefix, tenantId, allBlocks\) \? \[HIGHLIGHT_SLOT\] : \[\]/);
  });
});
