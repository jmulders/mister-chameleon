/**
 * Admin — Tenant Workspace › Ad Sync (retargeting)
 *
 * Configure the ad-platform audience sync: define the Lead Base segment, connect
 * Google Ads / Meta / LinkedIn, and push audiences (daily + on demand). Reachable
 * at /admin/tenants/[tenantId]/audience/retargeting. See docs/lead-base-design.md.
 */

import {
  getAdSyncSettingsAction, listAdSyncRunsAction, getConversionConfigAction,
  listExtraAudiencesAction, listLetterCampaignOptionsAction,
} from "./actions";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdSyncClient } from "./_components/AdSyncClient";
import { ExtraAudiences } from "./_components/ExtraAudiences";

export default async function AdSyncPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  const [settings, runs, conversions, audiences, letterCampaigns] = await Promise.all([
    getAdSyncSettingsAction(tenantId),
    listAdSyncRunsAction(tenantId),
    getConversionConfigAction(tenantId),
    listExtraAudiencesAction(tenantId),
    listLetterCampaignOptionsAction(tenantId),
  ]);

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <AdminPageHeader
        eyebrow="Audience"
        title="Retargeting"
        description="Push your leads (by lead level) into retargeting audiences on Google Ads, Meta and LinkedIn. Emails and phone numbers are SHA-256 hashed on our server before sending, so only hashes ever leave the platform. A daily job reconciles each audience, and you can also sync on demand."
      />

      <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-800">
        <strong>AVG/GDPR:</strong> sharing lead identifiers with ad platforms is a
        separate processing activity that needs a lawful basis (consent or
        legitimate interest) and a processor agreement with each platform. Keep
        &ldquo;Only leads with consent or first-party&rdquo; on unless your DPO has confirmed
        another basis.
      </p>

      <AdSyncClient
        tenantId={tenantId}
        initialSettings={settings}
        initialRuns={runs}
        initialConversions={conversions}
        audienceNames={Object.fromEntries(audiences.map((a) => [a.id, a.name]))}
      />

      <ExtraAudiences
        tenantId={tenantId}
        initialAudiences={audiences}
        letterCampaigns={letterCampaigns}
        connected={{ google: !!settings.google, meta: !!settings.meta, linkedin: !!settings.linkedin }}
        syncEnabled={settings.enabled}
      />
    </div>
  );
}
