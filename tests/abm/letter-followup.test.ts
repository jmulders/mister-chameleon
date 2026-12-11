/**
 * ABM letters — follow-up letters: a second letter after a scan without
 * conversion, or when nobody scanned the first one.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";

import { dueForNoScanFollowUp } from "../../lib/abm/letters/letter-funnel.ts";
import { autoSendCampaigns } from "../../lib/abm/letters/letter-funnel.ts";
import { followUpFromRow } from "../../lib/abm/letters/letter-funnel.ts";

describe("follow-up letters", () => {
  const now = Date.parse("2026-12-11T12:00:00Z");
  const row = (o: Record<string, unknown>) => ({
    id: "r", leadId: "l1", campaignId: "c1", status: "delivered", exportedAt: null as string | null,
    sentAt: "2026-11-01T09:00:00Z" as string | null, firstScanAt: null as string | null, followedUpAt: null as string | null, ...o,
  });

  it("a letter nobody scanned within N days gets a second letter", () => {
    const due = dueForNoScanFollowUp([
      row({ id: "old" }),
      row({ id: "recent", sentAt: "2026-12-05T09:00:00Z" }),
      row({ id: "scanned", firstScanAt: "2026-11-03T09:00:00Z" }),
      row({ id: "done", followedUpAt: "2026-11-30T09:00:00Z" }),
      row({ id: "returned", status: "returned" }),
      row({ id: "converted", leadId: "lc" }),
      row({ id: "itself", campaignId: "follow" }),
      row({ id: "printed", sentAt: null, exportedAt: "2026-11-10T09:00:00Z", status: "exported" }),
    ], new Set(["lc"]), 21, "follow", now);
    assert.deepEqual(due.map((r) => r.id), ["old", "printed"]);
  });

  it("the nightly send covers the automatic campaign and both follow-up campaigns, once each", () => {
    assert.deepEqual(autoSendCampaigns({
      letter_auto_enabled: true, letter_auto_campaign_id: "a",
      letter_followup_mode: "letter", letter_followup_campaign_id: "f",
      letter_noscan_enabled: true, letter_noscan_campaign_id: "f",
    }), ["a", "f"]);
    assert.deepEqual(autoSendCampaigns({ letter_auto_enabled: false, letter_auto_campaign_id: "a", letter_followup_mode: "email", letter_followup_campaign_id: "f" }), []);
  });

  it("reads the settings, also from a row of before migration 209", () => {
    assert.deepEqual(followUpFromRow({ letter_followup_mode: "slack", letter_followup_days: 5 }),
      { mode: "slack", days: 5, letterCampaignId: null, noScanEnabled: false, noScanDays: 21, noScanCampaignId: null });
    assert.equal(followUpFromRow({ letter_followup_mode: "letter", letter_followup_campaign_id: "c" }).letterCampaignId, "c");
    assert.equal(followUpFromRow({ letter_followup_mode: "weird" }).mode, "off");
  });

  it("the migration allows mode letter and adds the no-scan settings", () => {
    const sql = readFileSync(new URL("../../supabase/migrations/20240101000209_abm_letter_followup_letters.sql", import.meta.url), "utf8");
    assert.match(sql, /CHECK \(letter_followup_mode IN \('off', 'slack', 'email', 'letter'\)\)/);
    for (const c of ["letter_followup_campaign_id", "letter_noscan_enabled", "letter_noscan_days", "letter_noscan_campaign_id"]) assert.match(sql, new RegExp(`ADD COLUMN IF NOT EXISTS ${c}`));
  });
});
