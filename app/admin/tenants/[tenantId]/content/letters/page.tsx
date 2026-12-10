/**
 * Admin — Tenant Workspace › Content › Letters
 *
 * Printed letters with a personal QR code per lead. A campaign groups the
 * letters of one mailing; a scan of the QR code is recorded against it. See
 * docs/abm-letters.md.
 */

import Link                    from "next/link";
import { AdminPageHeader }     from "@/components/admin/AdminPageHeader";
import { listAbmLeadsAction }  from "@/app/admin/tenants/[tenantId]/audience/accounts/actions";
import { listCampaignsAction, listLetterVariantsAction, getLetterSettingsAction, getSendingInfoAction, getFollowUpSettingsAction } from "./actions";
import { getAbmNotifySettingsAction } from "@/app/admin/tenants/[tenantId]/audience/accounts/actions";
import { LettersClient }       from "./_components/LettersClient";
import { postalAddressOf }     from "@/lib/abm/letters/letter-core";

export default async function LettersPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = await params;
  const [campaigns, leads, variants, settings, sendingInfo, followUp, notify] = await Promise.all([
    listCampaignsAction(tenantId), listAbmLeadsAction(tenantId),
    listLetterVariantsAction(tenantId), getLetterSettingsAction(tenantId), getSendingInfoAction(tenantId),
    getFollowUpSettingsAction(tenantId), getAbmNotifySettingsAction(tenantId),
  ]);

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
      <AdminPageHeader
        eyebrow="Content"
        title="Letters"
        description="Printed letters with a personal QR code. Each QR code opens the lead's personal link, so the page personalizes for their account, and every scan is counted for the campaign. Download a print file for any print shop, or send the letters from here."
        actions={
          <Link
            href={`/admin/tenants/${tenantId}/audience/accounts`}
            className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
          >
            Target accounts
          </Link>
        }
      />
      <LettersClient
        tenantId={tenantId}
        initialCampaigns={campaigns}
        leads={leadOptions}
        initialVariants={variants}
        initialSettings={settings}
        sendingInfo={sendingInfo}
        followUp={followUp}
        slackConfigured={!!notify.slackUrl}
      />
    </div>
  );
}
