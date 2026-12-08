/**
 * Guards against admin UI texts that point at tabs or settings that no longer
 * exist, and against controls shown to accounts that cannot use them.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const read = (p: string) => readFileSync(p, "utf8");
const T = "app/admin/tenants/[tenantId]/";

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules") continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx|ts)$/.test(name)) out.push(p);
  }
  return out;
}

test("no UI text refers to the old Design tab names", () => {
  const stale = /\b(Builder|Advanced|Blocks) tab\b|Design &rsaquo; Builder/;
  const hits = [...walk("app/admin"), ...walk("components/admin")]
    .filter((f) => stale.test(read(f)))
    .map((f) => `${f}: ${read(f).match(stale)?.[0]}`);
  assert.deepEqual(hits, []);
});

test("CMS page points to Initialize site on the Setup tab", () => {
  const src = read(T + "content/page.tsx");
  assert.ok(!/Initialize site[^.]{0,80}Overview/.test(src));
  assert.ok(!src.includes('href="../"'));
  // The sync section and the Statamic note both point to Setup too.
  assert.ok((src.match(/href=\{`\$\{base\}\/setup`\}/g) ?? []).length >= 3);
});

test("texts match what the pages actually do", () => {
  assert.ok(!read(T + "content/email/page.tsx").includes("sending comes later"));
  assert.ok(!read(T + "personalization/ai/page.tsx").includes("Overview settings"));
  assert.ok(!read(T + "integrations/webhooks/page.tsx").includes("read-only overview"));
  assert.ok(!read(T + "snippet/_components/SnippetConsentEditor.tsx").includes("Settings -&gt; Privacy"));
  // The CRM test message names the company the action really creates.
  const created = read(T + "audience/accounts/actions.ts").match(/name: "(Mister Chameleon[^"]*)"/)?.[1];
  assert.ok(created);
  assert.ok(read(T + "audience/leads/_components/LeadCrmSettings.tsx").includes(`"${created}"`));
});

test("Users tab is only shown to super-admins", () => {
  const nav = read("components/admin/TenantSubNav.tsx");
  assert.match(nav, /isSuperAdmin\s*\?\s*roleGroups/);
  assert.match(nav, /it\.label !== "Users"/);
  assert.match(read(T + "layout.tsx"), /isSuperAdmin=\{isSuperAdmin\(session\)\}/);
});

test("Reconcile ledger button is only rendered for super-admins", () => {
  const src = read(T + "billing/_components/BillingDashboard.tsx");
  assert.match(src, /discrepancy > 5 && isSuperAdmin && \(/);
  assert.match(src, /<DebugPanel[\s\S]*?isSuperAdmin=\{isSuperAdmin\}[\s\S]*?\/>/);
});
