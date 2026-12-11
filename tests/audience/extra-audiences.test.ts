/**
 * Extra retargeting audiences (lib/ad-sync/audiences.ts): more lists next to
 * the main audience, each with its own filter, on the same platform
 * connection. Built for printed letters: who got (and scanned) a campaign.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  audienceTargets, letterAudienceLeadIds, extraAudienceFromRow, hasLetterFilter, MAIN_AUDIENCE, ANY_LETTER_CAMPAIGN,
  type ExtraAudience,
} from "../../lib/ad-sync/audiences.ts";
import type { AdSyncSettings } from "../../lib/ad-sync/types.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

const cfg: AdSyncSettings = {
  tenantId: "t", enabled: true, segment: { requireConsent: true }, lastRunAt: null,
  google:   { customerId: "1", refreshToken: "x", userListId: "main-g" },
  meta:     { accessToken: "x", adAccountId: "2", audienceId: "main-m" },
  linkedin: null,
};
const extra = (o: Partial<ExtraAudience>): ExtraAudience => ({
  id: "a1", tenantId: "t", name: "Scanned Q1", segment: { letterCampaign: "brief-q1", letterScanned: true },
  googleUserListId: "g1", metaAudienceId: null, linkedinDmpSegmentId: "l1", enabled: true, createdAt: "", ...o,
});

describe("audience targets", () => {
  it("the main audience comes first, unchanged", () => {
    const [main] = audienceTargets(cfg, []);
    assert.equal(main.audienceId, MAIN_AUDIENCE);
    assert.equal(main.google?.userListId, "main-g");
    assert.equal(main.meta?.audienceId, "main-m");
  });

  it("an extra audience uses the connection with its own list, only where both are set", () => {
    const t = audienceTargets(cfg, [extra({})])[1];
    assert.equal(t.audienceId, "a1");
    assert.equal(t.google?.userListId, "g1");
    assert.equal(t.google?.refreshToken, "x");
    assert.equal(t.meta, null, "no Meta list id");
    assert.equal(t.linkedin, null, "LinkedIn not connected");
  });

  it("skips paused audiences and audiences without any usable list", () => {
    assert.equal(audienceTargets(cfg, [extra({ enabled: false })]).length, 1);
    assert.equal(audienceTargets(cfg, [extra({ googleUserListId: null })]).length, 1);
  });
});

describe("the letter filter", () => {
  const rows = [
    { leadId: "scanned",  campaignId: "c1", status: "delivered", firstScanAt: "2026-12-01T00:00:00Z" },
    { leadId: "quiet",    campaignId: "c1", status: "exported",  firstScanAt: null },
    { leadId: "toprint",  campaignId: "c1", status: "selected",  firstScanAt: null },
    { leadId: "returned", campaignId: "c1", status: "returned",  firstScanAt: null },
    { leadId: "other",    campaignId: "c2", status: "delivered", firstScanAt: null },
  ];
  it("keeps who got a letter of the campaign, by scan", () => {
    assert.deepEqual([...letterAudienceLeadIds(rows, "c1", true)], ["scanned"]);
    assert.deepEqual([...letterAudienceLeadIds(rows, "c1", false)], ["quiet"]);
    assert.deepEqual([...letterAudienceLeadIds(rows, "c1", undefined)].sort(), ["quiet", "scanned"]);
  });
  it("any campaign, and letters that never reached them do not count", () => {
    assert.deepEqual([...letterAudienceLeadIds(rows, null, false)].sort(), ["other", "quiet"]);
  });
  it("knows when a segment filters on letters", () => {
    assert.ok(hasLetterFilter({ letterCampaign: ANY_LETTER_CAMPAIGN }));
    assert.ok(!hasLetterFilter({ requireConsent: true }));
  });
});

describe("storage and wiring", () => {
  it("reads a row", () => {
    const a = extraAudienceFromRow({ id: "x", tenant_id: "t", name: "N", segment: { letterCampaign: "*" }, google_user_list_id: " 12 ", meta_audience_id: "", enabled: false });
    assert.equal(a.googleUserListId, "12");
    assert.equal(a.metaAudienceId, null);
    assert.equal(a.enabled, false);
  });

  it("the migration adds the table and makes the member snapshot per audience", () => {
    const sql = read("supabase/migrations/20240101000210_ad_sync_extra_audiences.sql");
    assert.match(sql, /CREATE TABLE IF NOT EXISTS ad_sync_audiences/);
    assert.match(sql, /PRIMARY KEY \(tenant_id, platform, audience_id, email_hash\)/);
    assert.match(sql, /ALTER TABLE ad_sync_audiences ENABLE ROW LEVEL SECURITY/);
  });

  it("the new table is removed with its tenant", () => {
    assert.match(read("lib/provisioning/tenant-teardown.ts"), /"ad_sync_audiences",/);
  });

  it("the sync and the erasure go over every audience; the main one works before migration 210", () => {
    const engine = read("lib/ad-sync/sync-engine.ts");
    assert.match(engine, /for \(const t of audienceTargets\(cfg, await listExtraAudiences\(tenantId\)\)\)/);
    assert.match(engine, /for \(const t of audienceTargets\(cfg, extras\)\)/);
    const store = read("lib/ad-sync/ad-sync-store.ts");
    assert.match(store, /return audienceId === MAIN_AUDIENCE \? \{\} : null;/);
  });

  it("the segment resolver applies the letter filter to both ways in", () => {
    const seg = read("lib/ad-sync/segment.ts");
    assert.match(seg, /if \(letterLeads && !letterLeads\.has\(String\(row\.abm_lead_id\)\)\) continue;/);
    assert.match(seg, /if \(letterLeads && !letterLeads\.has\(String\(l\.id\)\)\) continue;/);
  });
});
