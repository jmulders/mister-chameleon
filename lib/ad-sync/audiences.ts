/**
 * Ad-platform audience sync — extra audiences (pure).
 *
 * Next to the main audience (one segment, one list per platform) a tenant can
 * add extra audiences, each with its own filter and its own list on Google,
 * Meta and LinkedIn, on the same platform connection. The sync engine turns
 * the settings plus the extra audiences into "targets" and reconciles each one
 * on its own (ad_sync_audience_members.audience_id).
 *
 * The filter that made this worth having: printed letters. "Got letter
 * campaign X and scanned it" or "got it and never scanned" become a list you
 * can advertise to. See docs/abm-letters.md.
 */

import type { AdSyncSegment, AdSyncSettings, GoogleAdsConfig, LinkedInConfig, MetaConfig } from "./types";

/** The audience_id of the main audience. */
export const MAIN_AUDIENCE = "main";

/** Any letter campaign, for AdSyncSegment.letterCampaign. */
export const ANY_LETTER_CAMPAIGN = "*";

export interface ExtraAudience {
  id:                    string;
  tenantId:              string;
  name:                  string;
  segment:               AdSyncSegment;
  googleUserListId:      string | null;
  metaAudienceId:        string | null;
  linkedinDmpSegmentId:  string | null;
  enabled:               boolean;
  createdAt:             string;
}

export function extraAudienceFromRow(r: Record<string, unknown>): ExtraAudience {
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  return {
    id:                   String(r.id),
    tenantId:             String(r.tenant_id),
    name:                 String(r.name ?? ""),
    segment:              (r.segment && typeof r.segment === "object" ? r.segment : {}) as AdSyncSegment,
    googleUserListId:     str(r.google_user_list_id),
    metaAudienceId:       str(r.meta_audience_id),
    linkedinDmpSegmentId: str(r.linkedin_dmp_segment_id),
    enabled:              r.enabled !== false,
    createdAt:            String(r.created_at ?? ""),
  };
}

/** One audience to reconcile: its filter and, per platform, the config with its own list. */
export interface AudienceTarget {
  audienceId: string;
  name:       string;
  segment:    AdSyncSegment;
  google:     GoogleAdsConfig | null;
  meta:       MetaConfig | null;
  linkedin:   LinkedInConfig | null;
}

/**
 * The main audience plus every enabled extra audience. An extra audience uses
 * the tenant's platform connection with its own list id, and only on the
 * platforms where both the connection and its list id are set.
 */
export function audienceTargets(cfg: AdSyncSettings, extras: readonly ExtraAudience[]): AudienceTarget[] {
  const out: AudienceTarget[] = [{
    audienceId: MAIN_AUDIENCE, name: "Main audience", segment: cfg.segment,
    google: cfg.google, meta: cfg.meta, linkedin: cfg.linkedin,
  }];
  for (const a of extras) {
    if (!a.enabled) continue;
    const google   = cfg.google   && a.googleUserListId     ? { ...cfg.google,   userListId:   a.googleUserListId }     : null;
    const meta     = cfg.meta     && a.metaAudienceId       ? { ...cfg.meta,     audienceId:   a.metaAudienceId }       : null;
    const linkedin = cfg.linkedin && a.linkedinDmpSegmentId ? { ...cfg.linkedin, dmpSegmentId: a.linkedinDmpSegmentId } : null;
    if (!google && !meta && !linkedin) continue;
    out.push({ audienceId: a.id, name: a.name, segment: a.segment, google, meta, linkedin });
  }
  return out;
}

/** True when the segment filters on printed letters. */
export function hasLetterFilter(segment: AdSyncSegment): boolean {
  return !!segment.letterCampaign;
}

export interface LetterRecipientRow {
  leadId:      string;
  campaignId:  string;
  status:      string;
  firstScanAt: string | null;
}

/** A letter that reached the lead (printed or posted; not to print, failed, cancelled or returned). */
const REACHED = new Set(["exported", "queued", "printing", "dispatched", "delivered"]);

/**
 * The leads that pass the letter filter: they got a letter of the campaign
 * (`campaignId` null = any campaign) and, when `scanned` is set, scanned it
 * (true) or never scanned any letter of it (false).
 */
export function letterAudienceLeadIds(
  rows: readonly LetterRecipientRow[], campaignId: string | null, scanned: boolean | undefined,
): Set<string> {
  const got = new Map<string, boolean>();   // leadId → scanned any matching letter
  for (const r of rows) {
    if (!REACHED.has(r.status)) continue;
    if (campaignId && r.campaignId !== campaignId) continue;
    got.set(r.leadId, (got.get(r.leadId) ?? false) || !!r.firstScanAt);
  }
  const out = new Set<string>();
  for (const [leadId, didScan] of got) {
    if (scanned === undefined || didScan === scanned) out.add(leadId);
  }
  return out;
}
