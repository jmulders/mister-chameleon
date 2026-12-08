/**
 * Screens that promised behaviour nothing delivered were removed (admin
 * walkthrough of 8-12-2026):
 *   - the per-slot Mode control on Blocks saved adaptiveSlots, read by nothing;
 *   - AI policy saved aiPolicies, never passed to a page render;
 *   - Field fill saved fieldFill, never passed to a page render;
 *   - the tenant copy of context variables edited platform metadata that no
 *     rule or AI path reads, with superadmin-only actions.
 * The AI page now says where AI runs and where its settings live.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const root = new URL("../../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");
const exists = (p: string) => existsSync(new URL(p, root));
const P = "app/admin/tenants/[tenantId]/personalization";

describe("removed screens", () => {
  it("the slot Mode control and its action are gone", () => {
    assert.equal(exists(`${P}/blocks/slot-modes-actions.ts`), false);
    const client = read(`${P}/blocks/_components/TenantBlocksClient.tsx`);
    assert.doesNotMatch(client, /SlotModeControl|saveSlotModesAction|Save slot modes/);
    assert.doesNotMatch(read(`${P}/blocks/page.tsx`), /<em>Mode<\/em>|initialSlotModes/);
  });

  for (const [page, target] of [
    ["ai-policy", "/personalization/ai`"],
    ["field-fill", "/personalization/ai`"],
    ["context-variables", "/rules`"],
  ] as const) {
    it(`${page} only redirects`, () => {
      const src = read(`${P}/${page}/page.tsx`);
      assert.match(src, /redirect\(/);
      assert.ok(src.includes(target));
      assert.doesNotMatch(src, /ContextVariableManager|saveTenant|Client/);
      assert.equal(exists(`${P}/${page}/actions.ts`), false);
    });
  }

  it("the nav and help no longer point at them", () => {
    assert.doesNotMatch(read("components/admin/TenantSubNav.tsx"), /ai-policy|field-fill|context-variables/);
    assert.doesNotMatch(read("lib/help/help-sections.ts"), /ai-policy|field-fill|context-variables/);
  });
});

describe("AI pages tell the truth", () => {
  const ai = read(`${P}/ai/page.tsx`);
  const logs = read(`${P}/ai-logs/page.tsx`);

  it("say AI does not run for snippet or add-on sites", () => {
    assert.match(ai, /snippet or a CMS\s+add-on/);
    assert.match(logs, /snippet or a CMS add-on/);
  });

  it("point to the real settings and the real default threshold", () => {
    assert.match(ai, /settings#settings-ai-settings/);
    assert.doesNotMatch(ai, /75%|Admin → Settings/);
    assert.match(ai, /typeof ai\?\.confidenceThreshold === "number"/);
  });

  it("show superadmin links only to superadmins", () => {
    assert.match(ai, /isSuperadmin && \(\s*<Link\s+href="\/admin\/platform\/variants"/);
    assert.match(ai, /isSuperadmin && \(\s*<Link\s+href="\/admin\/ai-logs"/);
    assert.match(logs, /isSuperadmin && \(\s*<Link\s+href="\/admin\/ai-logs"/);
  });

  it("list the shadow provider once", () => {
    assert.equal(ai.match(/>Shadow provider</g)?.length, 1);
  });

  it("Settings points to its own AI section, not back to the read-only page", () => {
    const settings = read("app/admin/tenants/[tenantId]/TenantSettingsForm.tsx");
    assert.match(settings, /href="#settings-ai-settings"/);
    assert.doesNotMatch(settings, /are set in Personalization → AI/);
  });
});

describe("the platform context page", () => {
  it("says its edits do not reach visitors", () => {
    assert.match(read("app/admin/context/page.tsx"), /Reference only/);
  });
});
