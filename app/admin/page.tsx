import { redirect } from "next/navigation";
import { getRequiredAdminSession, isSuperAdmin } from "@/lib/admin-auth/authorization";
import { getTenantIdsForUser } from "@/data/admin-auth";
import { getPartnerIdsForUser } from "@/lib/partners/partner-membership";

/**
 * Admin root page — /admin
 *
 * The middleware already guards this route: unauthenticated requests are
 * redirected to /admin/login before this page renders.
 *
 * Authenticated users go to the tenants list, except someone who only has an
 * agency login (no tenants of their own): they land on their earnings page.
 */
export default async function AdminRootPage() {
  const session = await getRequiredAdminSession();
  if (!isSuperAdmin(session)) {
    const [tenants, partners] = await Promise.all([getTenantIdsForUser(session.sub), getPartnerIdsForUser(session.sub)]);
    if (tenants.length === 0 && partners.length > 0) redirect("/admin/partner");
  }
  redirect("/admin/tenants");
}
