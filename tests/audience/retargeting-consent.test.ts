/**
 * Retargeting and erasure must respect consent and the suppression list.
 * Found in the admin walkthrough of 8-12-2026:
 *   - every active abm_leads row (also every form submitter) joined every ad
 *     audience, past the consent option and the segment filters;
 *   - the consent check in the profile step could never exclude anyone;
 *   - erasure left page visits, webhook payloads and the named lead, and did
 *     not suppress the email, so the next sync uploaded the person again;
 *   - suppression was ignored by the lead webhook, HubSpot, Slack and
 *     conversion feedback.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { isInboundLeadIdentifier, passesAudienceConsent, targetAccountJoins } from "../../lib/ad-sync/audience-filters.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("audience consent", () => {
  it("recognises inbound form leads by their identifier", () => {
    assert.equal(isInboundLeadIdentifier("form_0123abcd"), true);
    assert.equal(isInboundLeadIdentifier("jan-de-vries"), false);
    assert.equal(isInboundLeadIdentifier(null), false);
  });

  it("a form submitter needs consent, a target account does not", () => {
    const seg = {};
    assert.equal(passesAudienceConsent(seg, null, "form_abc"), false);
    assert.equal(passesAudienceConsent(seg, "denied", "form_abc"), false);
    assert.equal(passesAudienceConsent(seg, "granted", "form_abc"), true);
    assert.equal(passesAudienceConsent(seg, null, "acme-ceo"), true);
    assert.equal(passesAudienceConsent({ requireConsent: false }, null, "form_abc"), true);
  });
});

describe("target accounts without a visit", () => {
  const acct = { identifier: "acme-ceo", segment_hint: "enterprise" };

  it("join a plain segment", () => {
    assert.equal(targetAccountJoins({}, acct), true);
  });

  it("never include inbound form leads", () => {
    assert.equal(targetAccountJoins({}, { identifier: "form_abc", segment_hint: null }), false);
  });

  it("stay out when the segment filters on behaviour or customers", () => {
    assert.equal(targetAccountJoins({ status: "hot" } as never, acct), false);
    assert.equal(targetAccountJoins({ minIntent: 40 }, acct), false);
    assert.equal(targetAccountJoins({ minScore: 60 }, acct), false);
    assert.equal(targetAccountJoins({ minIdentityLevel: "customer" }, acct), false);
  });

  it("follow the segment key", () => {
    assert.equal(targetAccountJoins({ segmentKey: "enterprise" }, acct), true);
    assert.equal(targetAccountJoins({ segmentKey: "smb" }, acct), false);
  });
});

describe("segment resolver", () => {
  const src = read("lib/ad-sync/segment.ts");
  it("uses the helpers and the tenant's own score weights", () => {
    assert.match(src, /passesAudienceConsent\(segment, row\.consent_state, lead\.identifier\)/);
    assert.match(src, /targetAccountJoins\(segment, l\)/);
    assert.match(src, /enrichment\?\.leadScoring/);
    assert.doesNotMatch(src, /row\.consent_state !== "granted" && !row\.abm_lead_id/);
  });
});

describe("suppression is honoured where personal data leaves", () => {
  it("conversion feedback skips a suppressed email", () => {
    const src = read("lib/lead-base/report-inbound-conversion.ts");
    assert.match(src, /if \(email && !\(await isEmailSuppressed\(args\.tenantId, email\)\)\)/);
  });

  it("webhook, Slack and HubSpot get no named person when suppressed", () => {
    const src = read("lib/lead-base/record-visitor-profile.ts");
    assert.match(src, /isEmailSuppressed\(args\.tenantId, args\.person\.email\)/);
    assert.match(src, /fireProfileWebhook\(patch, result, person\)/);
    assert.doesNotMatch(src, /person:\s+args\.person \?\? null/);
  });

  it("the check fails closed", () => {
    const src = read("lib/lead-base/suppression-store.ts");
    const fn = src.slice(src.indexOf("export async function isEmailSuppressed"));
    assert.match(fn.slice(0, 900), /if \(error\) return true;/);
    assert.match(fn.slice(0, 900), /catch \{\n\s+return true;/);
  });
});

describe("erasure", () => {
  it("removes visits, webhook payloads and the named lead, and suppresses the email", () => {
    const src = read("lib/lead-base/erase-leads.ts");
    assert.match(src, /from\("visitor_events"\)\.delete\(\)/);
    assert.match(src, /from\("webhook_deliveries"\)\.delete\(\)/);
    assert.match(src, /from\("abm_leads"\)\.delete\(\)/);
    assert.match(src, /addSuppression\(tenantId, email, "erased", "admin"\)/);
  });

  it("the Leads action collects before deleting and reports failures", () => {
    const src = read("app/admin/tenants/[tenantId]/audience/leads/actions.ts");
    const fn = src.slice(src.indexOf("export async function deleteLeadProfilesAction"));
    assert.ok(fn.indexOf("collectEraseTargets") < fn.indexOf("deleteVisitorProfiles"));
    assert.match(fn, /eraseLeadTraces\(tenantId, targets\)/);
    const ui = read("app/admin/tenants/[tenantId]/audience/leads/_components/LeadBaseClient.tsx");
    assert.match(ui, /if \(!res\.ok\) \{/);
  });

  it("the CSV export neutralises formulas", () => {
    const ui = read("app/admin/tenants/[tenantId]/audience/leads/_components/LeadBaseClient.tsx");
    assert.match(ui, /\/\^\[=\+\\-@\\t\\r\]\/\.test\(s\)/);
  });
});

describe("suppression page", () => {
  it("lifting asks first and the server checks the email", () => {
    const page = read("app/admin/tenants/[tenantId]/audience/leads/suppression/page.tsx");
    assert.match(page, /<RemoveSuppressionButton/);
    const btn = read("app/admin/tenants/[tenantId]/audience/leads/suppression/RemoveSuppressionButton.tsx");
    assert.match(btn, /await confirmDialog\(/);
    const actions = read("app/admin/tenants/[tenantId]/audience/leads/actions.ts");
    assert.match(actions, /email\.length > 320\) return;/);
  });
});
