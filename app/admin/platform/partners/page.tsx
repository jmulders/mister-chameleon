/**
 * Platform — Partners: agencies that bring in tenants and earn a commission on
 * their paid subscription invoices. Super-admin only.
 */

import { requireSuperAdmin } from "@/lib/admin-auth/authorization";
import { PlatformFact } from "@/components/admin/PlatformFact";
import { fetchPartnersOverviewAction } from "./actions";
import { PartnersClient } from "./_components/PartnersClient";

export const dynamic = "force-dynamic";

export default async function PartnersPage() {
  await requireSuperAdmin();
  const overview = await fetchPartnersOverviewAction();

  return (
    <div className="p-4 sm:p-8">
      <div className="text-xs font-semibold uppercase tracking-wide text-indigo-600">Platform</div>
      <h1 className="mt-1 text-xl font-semibold text-neutral-900">Partners</h1>
      <p className="mt-1 text-sm text-neutral-600">
        Agencies that bring in and support tenants, and what they earn on them.
      </p>
      <dl className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <PlatformFact title="How partners earn">
          A percentage of every paid subscription invoice of the tenants they bring in, excluding VAT. Credits,
          session bundles and top-ups do not count.
        </PlatformFact>
        <PlatformFact title="Rate">
          Each partner has a default rate. A single tenant can get its own rate. Only invoices from the start date
          of the link count.
        </PlatformFact>
        <PlatformFact title="Payouts">
          Record a payout when you have paid the partner. Nothing is transferred automatically. Outstanding is
          earned minus paid out.
        </PlatformFact>
        <PlatformFact title="Customers keep paying you">
          Tenants pay the platform as usual. The partner gets its share from you, so checkout and invoices do
          not change.
        </PlatformFact>
      </dl>
      <div className="mt-6">
        <PartnersClient overview={overview} />
      </div>
    </div>
  );
}
