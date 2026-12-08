/**
 * Audience writes stay inside the tenant the admin was checked for, secrets
 * stay on the server, and the lead webhook only goes to a public https host.
 * Found in the admin walkthrough (8 Dec 2026).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");

describe("audience tenant scoping", () => {
  it("scoring rules and sequences are written to the checked tenant, never one from the client", () => {
    const src = read("app/admin/tenants/[tenantId]/audience/scoring/actions.ts");
    assert.doesNotMatch(src, /data\.tenantId/);
  });
  it("an ABM lead edit is an update within the tenant, and a delete filters on the tenant", () => {
    const store = read("lib/abm/abm-store.ts");
    assert.match(store, /\.update\(fields\)\.eq\("id", input\.id\)\.eq\("tenant_id", input\.tenantId\)/);
    assert.match(store, /\.delete\(\)\.eq\("id", id\)\.eq\("tenant_id", tenantId\)/);
    assert.match(read("app/admin/tenants/[tenantId]/audience/accounts/actions.ts"), /deleteAbmLead\(id, tenantId\)/);
  });
  it("the webhook secret and HubSpot token do not reach the browser", () => {
    const page = read("app/admin/tenants/[tenantId]/audience/leads/page.tsx");
    assert.match(page, /initialWebhookSecretSet=\{Boolean\(webhookSecret\)\}/);
    assert.match(page, /initialHubspotTokenSet=\{Boolean\(hubspotToken\)\}/);
    assert.doesNotMatch(page, /initialWebhookSecret=|initialHubspotToken=/);
  });
  it("the lead webhook is checked on save and at delivery", () => {
    assert.match(read("app/admin/tenants/[tenantId]/audience/accounts/actions.ts"), /!isSafeWebhookUrl\(trimmed\)/);
    assert.match(read("lib/lead-base/profile-webhook.ts"), /if \(!isSafeWebhookUrl\(url\)\)/);
  });
  it("the interest profile toggle posts to the route that exists", () => {
    assert.match(read("app/admin/tenants/[tenantId]/audience/interests/_components/ProfilesClient.tsx"), /\/interest-profiles\/toggle`/);
  });
});
