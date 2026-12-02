/**
 * Agency view — /admin/partner
 *
 * For people at an agency (partner) who have been given an agency login on the
 * partner's platform page. Shows, read-only, what the agency earns per month
 * and per year, its clients and its payouts. Platform admins manage partners
 * under Platform › Partners and are sent there.
 */

import { redirect } from "next/navigation";
import { getRequiredAdminSession, isSuperAdmin } from "@/lib/admin-auth/authorization";
import { fetchMyPartnerEarningsAction } from "@/app/admin/platform/partners/actions";
import { PartnerDetailClient } from "@/app/admin/platform/partners/_components/PartnerDetailClient";

export const dynamic = "force-dynamic";

export default async function AgencyEarningsPage() {
  const session = await getRequiredAdminSession();
  if (isSuperAdmin(session)) redirect("/admin/platform/partners");

  const agencies = await fetchMyPartnerEarningsAction();

  return (
    <div className="p-4 sm:p-8">
      <div className="text-xs font-semibold uppercase tracking-wide text-indigo-600">Agency</div>
      <h1 className="mt-1 text-xl font-semibold text-neutral-900">
        {agencies.length === 1 ? agencies[0].partner!.name : "Your agency"}
      </h1>
      <p className="mt-1 text-sm text-neutral-600">
        What you earn on the clients you brought in: a percentage of every paid subscription invoice, excluding VAT.
      </p>

      {agencies.length === 0 ? (
        <div className="mt-6 rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-600">
          Your account is not linked to an agency. Ask the platform team to give you access.
        </div>
      ) : (
        <div className="mt-6 space-y-12">
          {agencies.map((detail) => (
            <section key={detail.partner!.id} aria-label={detail.partner!.name} className="space-y-4">
              {agencies.length > 1 && <h2 className="text-lg font-semibold text-neutral-900">{detail.partner!.name}</h2>}
              <PartnerDetailClient detail={detail} mode="agency" />
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
