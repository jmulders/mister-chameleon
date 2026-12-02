/**
 * Platform — Publishers (ad-network revenue share).
 *
 * Revenue generated per publisher domain and the share they earn. Set the
 * default share on Ad pricing; override per publisher here (super-admin).
 */

import { fetchPublishersOverviewAction } from "./actions";
import { PublishersClient } from "./_components/PublishersClient";
import { PlatformFact } from "@/components/admin/PlatformFact";

export const dynamic = "force-dynamic";

export default async function PublishersPage() {
  const overview = await fetchPublishersOverviewAction();

  return (
    <div className="p-4 sm:p-8">
      <div className="text-xs font-semibold uppercase tracking-wide text-indigo-600">Platform</div>
      <h1 className="mt-1 text-xl font-semibold text-neutral-900">Publishers</h1>
      <p className="mt-1 text-sm text-neutral-600">
        Sites that serve your advertisers&apos; ads and the revenue share they earn.
      </p>
      <dl className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <PlatformFact title="Revenue">
          The ad spend generated on each publisher over the last {overview.windowDays} days, settled and pending.
        </PlatformFact>
        <PlatformFact title="Earnings">
          Revenue × the publisher&apos;s revenue share.
        </PlatformFact>
        <PlatformFact title="Revenue share">
          The default is set on Ad pricing. Override it per publisher here.
        </PlatformFact>
        <PlatformFact title="Legacy roll-up" tone="warn">
          Revenue share is now managed <strong>per advertiser</strong> under each advertiser tenant (Ads →
          Publishers &amp; revenue share). This view combines all advertisers.
        </PlatformFact>
      </dl>
      <div className="mt-6">
        <PublishersClient initial={overview} />
      </div>
    </div>
  );
}
