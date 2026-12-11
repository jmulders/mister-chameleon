/**
 * Ad-platform audience sync — segment resolver.
 *
 * Turns a tenant's segment definition into a list of matchable AudienceMembers.
 * Lead *level* comes from `visitor_profiles` (identity level, status, intent,
 * computed hot score); the matchable *identifier* (email, name, phone) comes
 * from the linked first-party ABM lead (`abm_leads.profile`) — the only place
 * the Lead Base holds PII (the GDPR gate deliberately keeps PII out of
 * visitor_profiles).
 *
 * Consent: with `requireConsent` (default), a profile is only included when its
 * consent_state is "granted" OR it is linked to a target account (the person
 * self-identified via their PURL — legitimate interest). A form submitter
 * (inbound lead, identifier `form_…`) is not a target account: they gave an
 * email to be contacted, not to be advertised to, so they need consent.
 * Suppressed emails and members without a usable identifier are dropped.
 * See docs/lead-base-design.md.
 */

import "server-only";

import { getDb }  from "@/data/db";
import { logger } from "@/lib/logger";
import { leadScore } from "@/lib/lead-base/lead-scoring";
import { listSuppressedEmails } from "@/lib/lead-base/suppression-store";
import { getTenantById } from "@/tenant/server";
import type { IdentityLevel } from "@/lib/lead-base/profile-gate";
import type { AbmLeadProfile } from "@/lib/abm/abm-store";
import type { AdSyncSegment, AudienceMember } from "./types";
import { passesAudienceConsent, targetAccountJoins } from "./audience-filters";
import { ANY_LETTER_CAMPAIGN, hasLetterFilter, letterAudienceLeadIds, type LetterRecipientRow } from "./audiences";

/** Identity levels in ascending "known-ness" order. */
const LEVEL_ORDER: readonly IdentityLevel[] = ["anonymous", "recognised", "known", "customer"];

function levelAtLeast(level: IdentityLevel, min: IdentityLevel): boolean {
  return LEVEL_ORDER.indexOf(level) >= LEVEL_ORDER.indexOf(min);
}

/** Split a full name into first / last when only `name` is present. */
function splitName(profile: AbmLeadProfile): { firstName?: string; lastName?: string } {
  if (profile.firstName) {
    const rest = (profile.name ?? "").replace(profile.firstName, "").trim();
    return { firstName: profile.firstName, ...(rest ? { lastName: rest } : {}) };
  }
  if (profile.name) {
    const parts = profile.name.trim().split(/\s+/);
    if (parts.length === 1) return { firstName: parts[0] };
    return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
  }
  return {};
}

interface ProfileRow {
  identity_level: IdentityLevel;
  status:         string;
  intent_score:   number | null;
  last_seen_at:   string;
  visit_count:    number;
  consent_state:  string | null;
  abm_lead_id:    string | null;
}

/**
 * The ABM leads that pass the segment's letter filter (letterCampaign,
 * letterScanned), or null when the segment has none. An unknown campaign
 * code gives an empty set: nobody, rather than everybody.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function letterFilterLeadIds(db: any, tenantId: string, segment: AdSyncSegment): Promise<Set<string> | null> {
  if (!hasLetterFilter(segment)) return null;
  let campaignId: string | null = null;
  if (segment.letterCampaign !== ANY_LETTER_CAMPAIGN) {
    const { data } = await db.from("abm_campaigns").select("id").eq("tenant_id", tenantId).eq("code", segment.letterCampaign).maybeSingle();
    if (!data) return new Set();
    campaignId = String(data.id);
  }
  const rows: LetterRecipientRow[] = [];
  for (let from = 0; from < 100_000; from += 1000) {
    let q = db.from("abm_campaign_recipients").select("lead_id, campaign_id, status, first_scan_at").eq("tenant_id", tenantId);
    if (campaignId) q = q.eq("campaign_id", campaignId);
    const { data, error } = await q.order("id").range(from, from + 999);
    if (error || !data) break;
    for (const r of data as Record<string, unknown>[]) {
      rows.push({ leadId: String(r.lead_id), campaignId: String(r.campaign_id), status: String(r.status), firstScanAt: (r.first_scan_at as string | null) ?? null });
    }
    if (data.length < 1000) break;
  }
  return letterAudienceLeadIds(rows, campaignId, segment.letterScanned);
}

/**
 * Resolve the tenant's segment to a de-duplicated list of AudienceMembers.
 * Returns at most `hardCap` members (safety bound; ad platforms cap uploads).
 */
export async function resolveAudienceMembers(
  tenantId: string,
  segment:  AdSyncSegment,
  hardCap = 50_000,
): Promise<AudienceMember[]> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = getDb() as any;

    let q = db
      .from("visitor_profiles")
      .select("identity_level, status, intent_score, last_seen_at, visit_count, consent_state, abm_lead_id")
      .eq("tenant_id", tenantId)
      .not("abm_lead_id", "is", null);

    if (segment.status)                        q = q.eq("status", segment.status);
    if (typeof segment.minIntent === "number") q = q.gte("intent_score", segment.minIntent);
    if (segment.segmentKey)                    q = q.contains("segment_ids", [segment.segmentKey]);

    q = q.order("last_seen_at", { ascending: false }).limit(Math.min(hardCap * 2, 100_000));

    const { data, error } = await q;
    if (error || !data) {
      if (error) logger.warn("[ad-sync] segment query failed", { tenantId, error: String(error.message ?? error) });
      return [];
    }

    const rows = data as ProfileRow[];
    const now = Date.now();
    // Printed letters: only the leads that got (and did or did not scan) the letter.
    const letterLeads = await letterFilterLeadIds(db, tenantId, segment);
    // Score with the tenant's own weights, as the Leads page and dashboard do.
    const scoreConfig = typeof segment.minScore === "number"
      ? (await getTenantById(tenantId).catch(() => null))?.enrichment?.leadScoring
      : undefined;

    // Filter by level + score, and collect the ABM lead ids we need PII for.
    const wantedLeadIds: string[] = [];
    const keptRows: ProfileRow[] = [];
    for (const row of rows) {
      if (!row.abm_lead_id) continue;
      if (letterLeads && !letterLeads.has(String(row.abm_lead_id))) continue;
      if (segment.minIdentityLevel && !levelAtLeast(row.identity_level, segment.minIdentityLevel)) continue;
      if (typeof segment.minScore === "number") {
        const score = leadScore(
          {
            identityLevel: row.identity_level,
            intentScore:   row.intent_score,
            lastSeenAt:    row.last_seen_at,
            visitCount:    row.visit_count,
          },
          now,
          scoreConfig,
        );
        if (score < segment.minScore) continue;
      }
      keptRows.push(row);
      wantedLeadIds.push(row.abm_lead_id);
    }

    const seen = new Set<string>();
    const members: AudienceMember[] = [];
    // Suppressed emails (unsubscribes / opt-outs) are excluded from the audience.
    const suppressed = await listSuppressedEmails(tenantId);

    // Helper: push one ABM profile as an audience member (deduped by identifier).
    const pushProfile = (profile: AbmLeadProfile): boolean => {
      const email = profile.email?.trim().toLowerCase();
      const phone = (profile.phone ?? profile["phoneNumber"])?.toString().trim();
      if (email && suppressed.has(email)) return false;   // opted out
      if (!email && !phone) return false;           // no matchable identifier
      const dedupeKey = email ?? phone!;
      if (seen.has(dedupeKey)) return false;
      seen.add(dedupeKey);
      const { firstName, lastName } = splitName(profile);
      members.push({
        ...(email ? { email } : {}),
        ...(phone ? { phone } : {}),
        ...(firstName ? { firstName } : {}),
        ...(lastName ? { lastName } : {}),
        ...(profile["country"] ? { country: profile["country"] } : {}),
      });
      return true;
    };

    // 1) Behaviourally-qualified visitors: profiles linked to an ABM lead's PII.
    if (wantedLeadIds.length > 0) {
      const uniqueIds = Array.from(new Set(wantedLeadIds));
      const { data: leadData } = await db
        .from("abm_leads")
        .select("id, identifier, profile")
        .eq("tenant_id", tenantId)
        .in("id", uniqueIds);
      const leadById = new Map<string, { identifier: string | null; profile: AbmLeadProfile }>();
      for (const l of (leadData ?? []) as Array<{ id: string; identifier: string | null; profile: AbmLeadProfile }>) {
        leadById.set(String(l.id), { identifier: l.identifier, profile: l.profile ?? {} });
      }
      for (const row of keptRows) {
        const lead = leadById.get(String(row.abm_lead_id));
        if (!lead) continue;
        if (!passesAudienceConsent(segment, row.consent_state, lead.identifier)) continue;
        pushProfile(lead.profile);
        if (members.length >= hardCap) break;
      }
    }

    // 2) Target accounts you explicitly target, even if they haven't visited
    //    yet: first-party (legitimate interest). Inbound form leads are not
    //    added here (they joined every audience without consent before), and a
    //    segment that filters on behaviour skips accounts without a visit.
    if (members.length < hardCap) {
      const { data: abmData } = await db
        .from("abm_leads")
        .select("id, identifier, profile, segment_hint")
        .eq("tenant_id", tenantId)
        .eq("status", "active");
      for (const l of (abmData ?? []) as Array<{ id: string; identifier: string | null; profile: AbmLeadProfile; segment_hint: string | null }>) {
        if (letterLeads && !letterLeads.has(String(l.id))) continue;
        if (!targetAccountJoins(segment, l)) continue;
        pushProfile(l.profile ?? {});
        if (members.length >= hardCap) break;
      }
    }

    return members;
  } catch (err) {
    logger.warn("[ad-sync] resolveAudienceMembers failed", {
      tenantId, err: err instanceof Error ? err.message : String(err),
    });
    return [];
  }
}
