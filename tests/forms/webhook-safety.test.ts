/**
 * The form webhook is tenant input that the server calls: only an https
 * address on a public host, checked on save and again when it fires, and it
 * fires after the response so a slow endpoint never keeps the visitor waiting.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const route = readFileSync("app/api/forms/[formKey]/route.ts", "utf8");
const actions = readFileSync("app/admin/tenants/[tenantId]/content/forms/actions.ts", "utf8");

describe("form webhook", () => {
  it("is checked when it fires and runs after the response with a time limit", () => {
    assert.match(route, /if \(!isSafeWebhookUrl\(webhookUrl\)\)/);
    assert.match(route, /after\(\(\) =>\s*\n\s*fetch\(webhookUrl/);
    assert.match(route, /AbortSignal\.timeout\(10_000\)/);
    const settled = route.slice(route.indexOf("await Promise.allSettled(["));
    assert.doesNotMatch(settled.slice(0, settled.indexOf("]);")), /fetch\(webhookUrl/);
  });
  it("is refused on save when it is not https to a public host, and recipients must be addresses", () => {
    assert.match(actions, /webhookUrl && !isSafeWebhookUrl\(webhookUrl\)/);
    assert.match(actions, /is not an email address/);
  });
});

describe("form settings that were saved but never used", () => {
  it("reply-to reaches the confirmation mail", () => {
    assert.match(readFileSync("forms/load-tenant-form-settings.ts", "utf8"), /replyTo:\s*\n\s*typeof raw\.replyTo === "string"/);
    assert.match(route, /replyTo: tenantFormSettings\.replyTo/);
    assert.match(readFileSync("forms/email.ts", "utf8"), /config\.replyTo \? \{ replyTo: config\.replyTo \}/);
  });
  it("the tenant's success redirect goes back in the response and the form follows it", () => {
    assert.match(route, /redirect \? \{ redirect \} : \{\}/);
    assert.match(readFileSync("components/blocks/forms/useTenantForm.ts", "utf8"), /redirectPath \?\? \(typeof tenantRedirect === "string"/);
  });
  it("shows no HubSpot switch that does nothing", () => {
    assert.doesNotMatch(readFileSync("app/admin/tenants/[tenantId]/content/forms/_components/DefaultFormBehaviorClient.tsx", "utf8"), /HubSpot integration \(coming soon\)/);
  });
});
