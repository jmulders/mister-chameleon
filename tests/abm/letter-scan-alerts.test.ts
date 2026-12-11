/**
 * ABM letters — alerts on a first scan: always under the bell in the admin,
 * an email when an address is set, Slack only when a webhook is set.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";

import { parseNotifyEmails, scanAlertText } from "../../lib/abm/letters/letter-funnel.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("the email addresses", () => {
  it("keeps valid, unique addresses, at most five", () => {
    assert.deepEqual(parseNotifyEmails("Sales@Acme.nl, jan@acme.nl; sales@acme.nl geen-adres"), ["sales@acme.nl", "jan@acme.nl"]);
    assert.deepEqual(parseNotifyEmails(""), []);
    assert.equal(parseNotifyEmails("a@x.nl b@x.nl c@x.nl d@x.nl e@x.nl f@x.nl").length, 5);
  });
});

describe("the words of an alert", () => {
  it("names the company, the person and the campaign", () => {
    assert.deepEqual(scanAlertText({ company: "Steets", name: "Jasper Mulders", role: "Directeur" }, "briwf Q4 2026"), {
      title: "Steets scande de brief",
      body:  'Jasper Mulders, Directeur van Steets scande de brief van campagne "briwf Q4 2026" en is nu op je site.',
    });
    assert.equal(scanAlertText({}, "Q1").title, "Een lead scande de brief");
  });
});

describe("wiring", () => {
  const results = read("lib/abm/letters/letter-results.ts");
  it("a first scan always makes an admin notification and an email, Slack only with a webhook", () => {
    const fn = results.slice(results.indexOf("export async function recordLetterScan"));
    assert.ok(fn.indexOf("createAdminNotification(") < fn.indexOf("if (slackUrl)"));
    assert.ok(fn.indexOf("await emailScanAlert(") < fn.indexOf("if (slackUrl)"));
    assert.match(fn, /kind: "letter_scanned"/);
  });
  it("the bell sits next to the help button, and its actions check the tenant", () => {
    assert.match(read("components/admin/TenantSubNav.tsx"), /<NotificationBell tenantId=\{tenantId\} \/>\s*<HelpLink/);
    const a = read("app/admin/tenants/[tenantId]/notifications/actions.ts");
    assert.match(a, /export async function listNotificationsAction[\s\S]{0,120}requireTenantAction\(tenantId\)/);
    assert.match(a, /export async function markNotificationsReadAction[\s\S]{0,120}requireTenantAction\(tenantId\)/);
  });
  it("the Results tab has the email setting; the migration and the tenant teardown know the new table", () => {
    assert.match(read("app/admin/tenants/[tenantId]/content/letters/_components/ResultsTab.tsx"), /<ScanAlerts tenantId=\{tenantId\}/);
    const sql = read("supabase/migrations/20240101000215_admin_notifications.sql");
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.admin_notifications/);
    assert.match(sql, /ADD COLUMN IF NOT EXISTS notify_email/);
    assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
    assert.match(read("lib/provisioning/tenant-teardown.ts"), /"admin_notifications",/);
  });
});
