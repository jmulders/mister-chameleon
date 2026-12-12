/**
 * Phone view (owner, 12 Dec 2026: "telefoonweergave afmaken"): list tables
 * become cards below 640px, and the AI launcher steps aside while scrolling.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { createRequire } from "node:module";
import { columnLabels, labelTable } from "../../lib/admin/stack-table.ts";
import { nextLauncherHidden } from "../../lib/admin/launcher-scroll.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { JSDOM } = createRequire(import.meta.url)("jsdom") as { JSDOM: new (html: string) => { window: any } };

describe("tables as cards", () => {
  it("copies the visible column names onto the cells, colSpan included", () => {
    const { window } = new JSDOM(`<table class="mc-stack">
      <thead><tr><th>Name</th><th colspan="2">Amount <svg></svg></th><th><span class="sr-only">Actions</span></th></tr></thead>
      <tbody><tr><td>A</td><td>1</td><td>2</td><td><button>Edit</button></td></tr>
             <tr><td colspan="4">Nothing yet</td></tr></tbody></table>`);
    const table = window.document.querySelector("table");
    assert.deepEqual(columnLabels(table.tHead.rows[0]), ["Name", "Amount", "", ""]);
    labelTable(table);
    const cells = [...table.tBodies[0].rows[0].cells].map((c: Element) => c.getAttribute("data-label"));
    assert.deepEqual(cells, ["Name", "Amount", "", ""]);
    assert.equal(table.tBodies[0].rows[1].cells[0].getAttribute("data-label"), "Name");
  });

  it("the CSS stacks only on a phone and keeps the head for screen readers", () => {
    const css = readFileSync("app/globals.css", "utf8");
    const block = css.slice(css.indexOf("Tables as cards on a phone"));
    assert.match(block, /@media \(max-width: 639px\)/);
    assert.match(block, /table\.mc-stack thead \{\s*position: absolute/);
    assert.match(block, /content: attr\(data-label\)/);
    assert.doesNotMatch(block.slice(0, block.indexOf("}\n}") + 3), /thead[^{]*\{[^}]*display: none/);
  });

  it("the label helper is mounted in the admin layout", () => {
    assert.match(readFileSync("app/admin/layout.tsx", "utf8"), /<StackTableLabels \/>/);
  });

  it("the list tables carry the class, editors and matrices do not", () => {
    const tagged = execSync("grep -rl 'mc-stack' app/admin components/admin", { encoding: "utf8" }).split("\n").filter(Boolean);
    for (const f of [
      "app/admin/platform/signups/_components/SignupsClient.tsx",
      "app/admin/platform/partners/_components/PartnersClient.tsx",
      "app/admin/tenants/[tenantId]/audience/leads/_components/LeadBaseClient.tsx",
      "app/admin/tenants/[tenantId]/content/forms/submissions/_components/SubmissionsClient.tsx",
      "app/admin/tenants/[tenantId]/content/email/_components/EmailLogClient.tsx",
      "app/admin/tenants/[tenantId]/billing/_components/BillingDashboard.tsx",
    ]) assert.ok(tagged.includes(f), f);
    for (const f of [
      "app/admin/tenants/[tenantId]/rules/_components/RulesMatrix.tsx",
      "app/admin/tenants/[tenantId]/personalization/blocks/_components/PageAudienceMatrix.tsx",
      "components/admin/PlansEditor.tsx",
      "components/admin/PricingEditor.tsx",
    ]) assert.ok(!tagged.includes(f), f);
  });
});

describe("AI launcher on a phone", () => {
  it("hides on scroll down, returns on scroll up, stays near the top and on larger screens", () => {
    assert.equal(nextLauncherHidden(200, 260, false, true), true);
    assert.equal(nextLauncherHidden(260, 200, true, true), false);
    assert.equal(nextLauncherHidden(200, 204, true, true), true);
    assert.equal(nextLauncherHidden(10, 60, false, true), false);
    assert.equal(nextLauncherHidden(200, 400, false, false), false);
  });

  it("is smaller on a phone", () => {
    const src = readFileSync("components/admin/AssistantPanel.tsx", "utf8");
    assert.match(src, /bottom-20 right-4 z-40 flex h-12/);
    assert.match(src, /sm:bottom-24 sm:right-6 sm:h-14/);
  });
});
