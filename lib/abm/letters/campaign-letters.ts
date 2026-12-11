/**
 * ABM letters — load a campaign's letters (recipient + lead + address + links)
 * and decide per recipient whether a letter may go out. Shared by the print
 * file (fase 1), the letter texts and preview (fase 2) and sending (fase 3).
 */

import "server-only";

import { getAbmLeadById, type AbmLead } from "../abm-store";
import { getDb }                         from "@/data/db";
import { logger }                        from "@/lib/logger";
import { pickShortLink }                 from "./short-link";
import { getTenantById }                from "@/tenant/server";
import { isEmailSuppressed }            from "@/lib/lead-base/suppression-store";
import {
  buildLeadLinks, postalAddressOf, normaliseBaseUrl, skipReasonFor, leadEmail,
  type CampaignLetter, type CampaignLetters,
} from "./letter-core";
import { getCampaign, listRecipients } from "./campaign-store";

export { SKIP_LABELS, skipReasonFor, type SkipReason, type CampaignLetter, type CampaignLetters } from "./letter-core";

/** The site base for links: the tenant's primary domain, else the platform URL. */
export async function tenantSiteBase(tenantId: string): Promise<string> {
  const tenant = await getTenantById(tenantId).catch(() => null);
  return normaliseBaseUrl(tenant?.primaryDomain || process.env.NEXT_PUBLIC_SITE_URL || "");
}

/**
 * Give leads without a vanity path a short link from their company name, so the
 * letter can print "acme.nl/steets" instead of /go/<identifier>. Only fills an
 * empty vanity_path; never changes one. Returns the leads as they are now.
 */
export async function ensureShortLinks(tenantId: string, leads: AbmLead[]): Promise<AbmLead[]> {
  const missing = leads.filter((l) => !l.vanityPath);
  if (missing.length === 0) return leads;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = getDb() as any;
    const { data } = await db.from("abm_leads").select("vanity_path").eq("tenant_id", tenantId).not("vanity_path", "is", null);
    const taken = new Set<string>(((data ?? []) as { vanity_path: string }[]).map((r) => r.vanity_path));
    const out = new Map<string, AbmLead>();
    for (const lead of missing) {
      const path = pickShortLink(lead.profile, taken);
      if (!path) continue;
      const { data: row } = await db.from("abm_leads")
        .update({ vanity_path: path, updated_at: new Date().toISOString() })
        .eq("tenant_id", tenantId).eq("id", lead.id).is("vanity_path", null)
        .select("id").maybeSingle();
      if (row) { taken.add(path); out.set(lead.id, { ...lead, vanityPath: path }); }
    }
    return leads.map((l) => out.get(l.id) ?? l);
  } catch (err) {
    logger.warn("[abm-letters] ensureShortLinks failed", { err: err instanceof Error ? err.message : String(err) });
    return leads;
  }
}

export async function loadCampaignLetters(tenantId: string, campaignId: string): Promise<CampaignLetters | null> {
  const campaign = await getCampaign(tenantId, campaignId);
  if (!campaign) return null;
  const [recipients, baseUrl] = await Promise.all([
    listRecipients(tenantId, campaignId),
    tenantSiteBase(tenantId),
  ]);
  const found = new Map<string, AbmLead>();
  for (const r of recipients) {
    const l = await getAbmLeadById(r.leadId);
    if (l && l.tenantId === tenantId) found.set(l.id, l);
  }
  for (const l of await ensureShortLinks(tenantId, [...found.values()])) found.set(l.id, l);

  const letters: CampaignLetter[] = [];
  for (const recipient of recipients) {
    const lead = found.get(recipient.leadId) ?? null;
    // Per lead, because isEmailSuppressed fails closed: when the list cannot be
    // read, no letter goes out to someone who may have unsubscribed.
    const suppressed = lead ? await isEmailSuppressed(tenantId, leadEmail(lead)) : false;
    letters.push({
      recipient,
      lead,
      address: lead ? postalAddressOf(lead.profile) : null,
      links:   lead ? buildLeadLinks({ baseUrl, identifier: lead.identifier, vanityPath: lead.vanityPath, campaignCode: campaign.code }) : null,
      skip:    skipReasonFor(lead, suppressed),
    });
  }
  return { campaign, baseUrl, letters };
}
