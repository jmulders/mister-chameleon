/**
 * Platform — Ad pricing (advertiser rate-card).
 *
 * Platform-wide default CPM / CPC that advertiser tenants are offered when
 * creating an ad. Advertisers can still override per ad.
 */

import { getAdPricingAction } from "./actions";
import { AdPricingForm } from "./_components/AdPricingForm";
import { PlatformFact } from "@/components/admin/PlatformFact";

export const dynamic = "force-dynamic";

export default async function AdPricingPage() {
  const res = await getAdPricingAction();
  const initial = res.ok ? res.data : { cpmCents: 500, cpcCents: 20, revsharePct: 0, updatedAt: null };

  return (
    <div className="p-4 sm:p-8">
      <div className="text-xs font-semibold uppercase tracking-wide text-indigo-600">Platform</div>
      <h1 className="mt-1 text-xl font-semibold text-neutral-900">Ad pricing</h1>
      <p className="mt-1 text-sm text-neutral-600">
        The platform rate card: what advertiser tenants pay for their ads and what publishers earn from them.
      </p>
      {!res.ok && <p className="mt-3 text-sm text-red-600">{res.error}</p>}
      <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,42rem)_minmax(0,1fr)]">
        <AdPricingForm initial={initial} />
        <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
          <PlatformFact title="Default for new ads">
            Every new ad an advertiser creates starts at these CPM and CPC rates.
          </PlatformFact>
          <PlatformFact title="Advertisers can override">
            An advertiser can still set its own rate on an individual ad. Changing the rate card does not
            change existing ads.
          </PlatformFact>
          <PlatformFact title="Targeting fees on top">
            Behavioural and geo targeting fees are separate from these rates and fixed in code.
          </PlatformFact>
          <PlatformFact title="Publisher share">
            The revenue share is the default for every publisher. Override it per publisher on the
            Publishers page.
          </PlatformFact>
        </dl>
      </div>
    </div>
  );
}
