/** Platform — one partner: what the agency earns, its tenants and payouts. */

import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSuperAdmin } from "@/lib/admin-auth/authorization";
import { fetchPartnerDetailAction } from "../actions";
import { PartnerDetailClient } from "../_components/PartnerDetailClient";

export const dynamic = "force-dynamic";

export default async function PartnerPage({ params }: { params: Promise<{ partnerId: string }> }) {
  await requireSuperAdmin();
  const { partnerId } = await params;
  const detail = await fetchPartnerDetailAction(partnerId);
  if (!detail.setupMissing && !detail.partner) notFound();

  return (
    <div className="p-4 sm:p-8">
      <Link href="/admin/platform/partners" className="text-xs text-neutral-500 hover:text-indigo-600">← All partners</Link>
      <div className="mt-2 text-xs font-semibold uppercase tracking-wide text-indigo-600">Partner</div>
      <h1 className="mt-1 text-xl font-semibold text-neutral-900">{detail.partner?.name ?? "Partner"}</h1>
      <p className="mt-1 text-sm text-neutral-600">
        What this agency earns on the tenants it brought in, which tenants count, and what has been paid out.
      </p>
      <div className="mt-6">
        <PartnerDetailClient detail={detail} />
      </div>
    </div>
  );
}
