import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  normaliseField, vacancyFromEntry, isVacancyOpen, matchesField, buildJobAlertEmail,
} from "@/lib/job-alerts/core";
import { DAILY_JOB_PATHS } from "@/lib/cron/daily-run";
import { getFormDefinition } from "@/forms";

const now = new Date("2026-12-04T03:00:00Z");

describe("job alert rules", () => {
  it("knows the fields of work and treats anything else as every field", () => {
    assert.equal(normaliseField("Customer-Success"), "customer-success");
    assert.equal(normaliseField("sales"), "all");
    assert.equal(normaliseField(undefined), "all");
  });

  it("reads a vacancy from the CMS, also with a select as an object", () => {
    const v = vacancyFromEntry({ id: "v1", slug: "dev", title: "Developer", field_of_work: { value: "product-development" }, closing_date: "2026-12-31" });
    assert.equal(v?.field, "product-development");
    assert.equal(v?.closingDate, "2026-12-31");
    assert.equal(vacancyFromEntry({ id: "v2", slug: "x", field_of_work: "all" })?.field, null);
    assert.equal(vacancyFromEntry({ slug: "no-id" }), null);
    assert.equal(vacancyFromEntry({ id: "v3", slug: "y", location: [{ title: "Veenendaal", slug: "veenendaal" }] })?.location, "Veenendaal");
    assert.equal(v?.path, "/vacancies/dev", "the platform route when the CMS gives no deeper address");
    assert.equal(vacancyFromEntry({ id: "v4", slug: "marketingstrateeg", uri: "/werken-bij/vacatures/marketingstrateeg" })?.path,
      "/werken-bij/vacatures/marketingstrateeg", "under the werken-bij section");
  });

  it("only an open vacancy counts: published, started, not closed", () => {
    const base = { id: "v", slug: "v", path: "/vacancies/v", title: "V", field: null, published: true };
    assert.equal(isVacancyOpen(base, now), true);
    assert.equal(isVacancyOpen({ ...base, published: false }, now), false);
    assert.equal(isVacancyOpen({ ...base, closingDate: "2026-06-11 22:00" }, now), false, "the old example vacancy");
    assert.equal(isVacancyOpen({ ...base, closingDate: "2026-12-04" }, now), true, "open on its closing day");
    assert.equal(isVacancyOpen({ ...base, date: "2026-12-10" }, now), false, "not yet published");
  });

  it("sends a vacancy to its field and to everyone who chose every field", () => {
    assert.equal(matchesField("all", "marketing-strategy"), true);
    assert.equal(matchesField("marketing-strategy", "marketing-strategy"), true);
    assert.equal(matchesField("customer-success", "marketing-strategy"), false);
    assert.equal(matchesField("customer-success", null), true, "a vacancy without a field goes to all");
  });

  it("the mail names the vacancy, links it and has an unsubscribe link without personal data", () => {
    const m = buildJobAlertEmail({
      siteName: "Mister Chameleon",
      vacancy: { id: "v", slug: "dev", path: "/werken-bij/vacatures/dev", title: "Developer", location: "Veenendaal", field: null, published: true },
      vacancyUrl: "https://www.misterchameleon.nl/werken-bij/vacatures/dev",
      unsubscribeUrl: "https://www.misterchameleon.nl/api/job-alert/unsubscribe?token=abc",
    });
    assert.equal(m.subject, "Nieuwe vacature: Developer");
    assert.match(m.text, /Developer in Veenendaal/);
    assert.match(m.text, /werken-bij\/vacatures\/dev/);
    assert.match(m.text, /unsubscribe\?token=abc/);
    assert.doesNotMatch(m.text, /@/);
  });
});

describe("job alert wiring", () => {
  it("runs every day with the other jobs", () => {
    assert.ok((DAILY_JOB_PATHS as readonly string[]).includes("/api/cron/job-alerts"));
  });

  it("a job alert sign-up becomes a subscription, not a second stored copy", () => {
    assert.match(readFileSync("app/api/forms/[formKey]/route.ts", "utf8"), /resolvedKey === "job-alert"[\s\S]{0,80}subscribeJobAlert\(/);
    assert.equal(getFormDefinition("job-alert")?.action.storeSubmissions, false);
  });

  it("unsubscribing takes a click: GET only shows the button", () => {
    const src = readFileSync("app/api/job-alert/unsubscribe/route.ts", "utf8");
    const get = src.slice(src.indexOf("export async function GET"), src.indexOf("export async function POST"));
    assert.doesNotMatch(get, /unsubscribeJobAlert\(/);
    assert.match(src.slice(src.indexOf("export async function POST")), /unsubscribeJobAlert\(/);
  });

  it("the migration keeps addresses encrypted and lets an unsubscribe delete the sends", () => {
    const sql = readFileSync("supabase/migrations/20240101000204_job_alerts.sql", "utf8");
    assert.match(sql, /email_encrypted\s+text\s+NOT NULL/);
    assert.match(sql, /REFERENCES public\.job_alert_subscriptions\(id\) ON DELETE CASCADE/);
    assert.equal((sql.match(/ENABLE ROW LEVEL SECURITY/g) ?? []).length, 3);
  });
});
