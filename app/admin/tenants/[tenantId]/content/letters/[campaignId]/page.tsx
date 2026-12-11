/**
 * Admin — Tenant Workspace › Content › Letters › one campaign
 *
 * The letters of one campaign (search, filter, sort, pages), its letter text,
 * sending and results. The campaign list is ../page.tsx.
 */

import { notFound }            from "next/navigation";
import { AdminPageHeader }     from "@/components/admin/AdminPageHeader";
import { listAbmLeadsAction, getAbmNotifySettingsAction } from "@/app/admin/tenants/[tenantId]/audience/accounts/actions";
import {
  getCampaignDetailAction, listCampaignsAction, listLetterVariantsAction, getLetterSettingsAction, getSendingInfoAction, getFollowUpSettingsAction,
} from "../actions";
import { CampaignPanel }       from "../_components/CampaignPanel";
import { postalAddressOf }     from "@/lib/abm/letters/letter-core";

export default async function CampaignPage({ params }: { params: Promise<{ tenantId: string; campaignId: string }> }) {
  const { tenantId, campaignId } = await params;
  const [detail, leads, variants, settings, sendingInfo, followUp, notify, campaigns] = await Promise.all([
    getCampaignDetailAction(tenantId, campaignId), listAbmLeadsAction(tenantId),
    listLetterVariantsAction(tenantId), getLetterSettingsAction(tenantId), getSendingInfoAction(tenantId),
    getFollowUpSettingsAction(tenantId), getAbmNotifySettingsAction(tenantId), listCampaignsAction(tenantId),
  ]);
  if (!detail) notFound();

  const leadOptions = leads.map((l) => ({
    id:         l.id,
    label:      l.profile.name || l.profile.firstName || l.identifier,
    company:    l.profile.company ?? "",
    hasAddress: postalAddressOf(l.profile) !== null,
    active:     l.status === "active",
  }));

  return (
    // pb-24: room to scroll the last row out from under the floating assistant button.
    <div className="space-y-6 p-4 pb-24 sm:p-8 sm:pb-24">
      <AdminPageHeader eyebrow="Letters campaign" title={detail.campaign.name} />
      <CampaignPanel
        tenantId={tenantId}
        initialDetail={detail}
        leads={leadOptions}
        variants={variants}
        initialSettings={settings}
        sendingInfo={sendingInfo}
        followUp={followUp}
        slackConfigured={!!notify.slackUrl}
        campaigns={campaigns.map((c) => ({ id: c.id, name: c.name }))}
      />
    </div>
  );
}
