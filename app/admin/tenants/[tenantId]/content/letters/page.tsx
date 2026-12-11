/**
 * Admin — Tenant Workspace › Content › Letters
 *
 * Printed letters with a personal QR code per lead. A campaign groups the
 * letters of one mailing; a scan of the QR code is recorded against it. This
 * page lists the campaigns; [campaignId]/page.tsx shows one campaign's letters.
 * See docs/abm-letters.md.
 */

import Link                    from "next/link";
import { AdminPageHeader }     from "@/components/admin/AdminPageHeader";
import { listCampaignSummariesAction } from "./actions";
import { CampaignList }        from "./_components/CampaignList";

export default async function LettersPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = await params;
  const campaigns = await listCampaignSummariesAction(tenantId);

  return (
    // pb-24: room to scroll the last row out from under the floating assistant button.
    <div className="space-y-6 p-4 pb-24 sm:p-8 sm:pb-24">
      <AdminPageHeader
        eyebrow="Content"
        title="Letters"
        description="Printed letters with a personal QR code. Each QR code opens the lead's personal link, so the page personalizes for their account, and every scan is counted for the campaign. Open a campaign to add leads, set the text, download a print file or send the letters."
        actions={
          <Link
            href={`/admin/tenants/${tenantId}/audience/accounts`}
            className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
          >
            Target accounts
          </Link>
        }
      />
      <CampaignList tenantId={tenantId} campaigns={campaigns} />
    </div>
  );
}
