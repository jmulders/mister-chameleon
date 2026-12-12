/**
 * Content › Email in four tabs (owner, 12 Dec 2026: "waar stel je in wanneer
 * welke email wordt verstuurd en waar zie je welke emails zijn verstuurd aan
 * wie, wanneer"). The source of a logged email, the numbers per route, and the
 * wiring: every sender says why it sends, and the plain form confirmation is
 * logged too.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { emailSourceOf, summarizeSends, pickStats, formConfirmationKey, statsKey } from "../../lib/email/email-sources.ts";

const read = (p: string) => readFileSync(p, "utf8");
const E = "app/admin/tenants/[tenantId]/content/email/";

describe("emailSourceOf", () => {
  it("prefers the stored source", () => {
    assert.equal(emailSourceOf({ template_key: "abm_intro", source: "test", dedupe_key: "batch:x" }), "test");
  });
  it("reads old rows from the dedupe key", () => {
    assert.equal(emailSourceOf({ template_key: "abm_intro", dedupe_key: "batch:c1" }), "campaign");
    assert.equal(emailSourceOf({ template_key: "letter_followup", dedupe_key: "letter-followup:r1" }), "letter_followup");
    assert.equal(emailSourceOf({ template_key: "contact_followup", dedupe_key: "confirm:abc" }), "form_confirmation");
    assert.equal(emailSourceOf({ template_key: "contact_followup", dedupe_key: "3f2b8c1e-1d2a-4b3c-9d4e-5f6a7b8c9d0e" }), "form_followup");
    assert.equal(emailSourceOf({ template_key: formConfirmationKey("contact") }), "form_confirmation");
  });
  it("ignores an unknown source and says null when nothing tells", () => {
    assert.equal(emailSourceOf({ template_key: "abm_intro", source: "bogus" }), null);
    assert.equal(emailSourceOf({ template_key: "abm_intro", dedupe_key: null }), null);
  });
});

describe("summarizeSends and pickStats", () => {
  const rows = [
    { template_key: "abm_intro", dedupe_key: "batch:a", status: "sent",    created_at: "2026-12-01T10:00:00Z" },
    { template_key: "abm_intro", dedupe_key: "batch:a", status: "sent",    created_at: "2026-12-03T10:00:00Z" },
    { template_key: "abm_intro", dedupe_key: "batch:b", status: "failed",  created_at: "2026-12-04T10:00:00Z" },
    { template_key: "abm_intro", source: "test",        status: "sent",    created_at: "2026-12-05T10:00:00Z" },
    { template_key: "contact_confirmation",             status: "skipped", created_at: "2026-12-02T10:00:00Z" },
    { template_key: "contact_followup", source: "form_confirmation", status: "sent", created_at: "2026-12-06T10:00:00Z" },
  ];
  const stats = summarizeSends(rows);

  it("groups by source and template, so a test does not count as the campaign", () => {
    assert.deepEqual(stats[statsKey("campaign", "abm_intro")], { sent: 2, failed: 1, skipped: 0, lastSent: "2026-12-03T10:00:00Z" });
    assert.equal(stats[statsKey("test", "abm_intro")].sent, 1);
  });
  it("adds up one route over its template keys", () => {
    const c = pickStats(stats, "form_confirmation", ["contact_confirmation", "contact_followup"]);
    assert.deepEqual(c, { sent: 1, failed: 0, skipped: 1, lastSent: "2026-12-06T10:00:00Z" });
    assert.equal(pickStats(stats, "form_confirmation", ["application_confirmation"]).sent, 0);
    assert.equal(pickStats(stats, "campaign").sent, 2);
  });
});

describe("wiring", () => {
  it("every sender says why it sends", () => {
    assert.match(read("lib/email/send-adaptive-batch.ts"), /source:\s+"campaign"/);
    assert.match(read("lib/lead-base/inbound-capture.ts"), /source:\s+"form_followup"/);
    assert.match(read("lib/abm/letters/letter-results.ts"), /source: "letter_followup"/);
    assert.match(read(E + "actions.ts"), /source:\s+"test"/);
    const route = read("app/api/forms/[formKey]/route.ts");
    assert.match(route, /source: "form_confirmation"/);
    assert.match(route, /dedupeKey: `confirm:\$\{randomUUID\(\)\}`/);
    // The plain confirmation is logged, under <form>_confirmation, and a skip is not.
    assert.match(route, /templateKey: formConfirmationKey\(formDef\.key\)/);
    assert.match(route, /!\(r\.ok && r\.skipped\)/);
    assert.ok(!route.includes("await staticSend();\n            }"), "every confirmation path goes through loggedStaticSend");
  });

  it("a suppressed address is logged as not sent", () => {
    const send = read("lib/email/send-adaptive-email.ts");
    assert.match(send, /status: "skipped", error: "On the suppression list"/);
    assert.ok(!send.includes('from("email_sends")'), "all writes go through email-log.ts");
  });

  it("the log works before migration 217", () => {
    const log = read("lib/email/email-log.ts");
    assert.match(log, /42703/);
    assert.match(log, /toDb\(r, false\)/);
    assert.match(read("supabase/migrations/20240101000217_email_sends_source.sql"), /ADD COLUMN IF NOT EXISTS source\s+text/);
  });

  it("the page has four tabs and is called Email under Content", () => {
    const page = read(E + "page.tsx");
    for (const t of ['"when"', '"templates"', '"send"', '"sent"']) assert.ok(page.includes(t), t);
    assert.match(page, /eyebrow="Content"/);
    assert.match(page, /title="Email"/);
    assert.ok(!page.includes("Adaptive email"));
    // One template at a time, with a fresh editor per template.
    assert.match(page, /only=\{selected\}/);
    assert.match(page, /key=\{`c-\$\{selected\}`\}/);
  });

  it("When warns about two emails after one form", () => {
    const when = read(E + "_components/EmailWhenTab.tsx");
    assert.match(when, /triggers\.formFollowUp\.on && anyConfirmation/);
    assert.match(when, /gets two emails/);
  });
});
