/**
 * ABM letters — load a campaign's letters (recipient + lead + address + links)
 * and decide per recipient whether a letter may go out. Shared by the print
 * file (fase 1), the letter texts and preview (fase 2) and sending (fase 3).
 */

import "server-only";

import { getAbmLeadById } from "../abm-store";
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

export async function loadCampaignLetters(tenantId: string, campaignId: string): Promise<CampaignLetters | null> {
  const campaign = await getCampaign(tenantId, campaignId);
  if (!campaign) return null;
  const [recipients, baseUrl] = await Promise.all([
    listRecipients(tenantId, campaignId),
    tenantSiteBase(tenantId),
  ]);
  const letters: CampaignLetter[] = [];
  for (const recipient of recipients) {
    const found = await getAbmLeadById(recipient.leadId);
    const lead  = found && found.tenantId === tenantId ? found : null;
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
