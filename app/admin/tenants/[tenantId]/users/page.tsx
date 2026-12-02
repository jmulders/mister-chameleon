/**
 * /admin/tenants/[tenantId]/users
 *
 * Per-tenant user management — superadmin only.
 *
 * Shows:
 *   • Assigned users  — tenant_admin users explicitly assigned to this tenant
 *   • Platform admins — superadmin users who have implicit access to all tenants
 *
 * Actions:
 *   • Remove an assigned user from this tenant
 *   • Assign an existing tenant_admin user to this tenant (dropdown + submit)
 *   • Link to create a new user (prefilled with this tenant) via /admin/users/new
 */

import Link                    from "next/link";
import { notFound }            from "next/navigation";
import { requireSuperAdmin }   from "@/lib/admin-auth/authorization";
import { getTenantById }       from "@/tenant/server";
import {
  listUsersForTenant,
  listSuperAdmins,
  listAdminUsers,
  getUserIdsForTenant,
}                              from "@/data/admin-auth";
import { Card, CardContent }   from "@/components/ui/Card";
import { Text }                from "@/components/primitives/Text";
import { addUserToTenantAction }    from "./actions";
import { TenantUsersTables }        from "./_components/TenantUsersTables";

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function TenantUsersPage({
  params,
  searchParams,
}: {
  params:       Promise<{ tenantId: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  await requireSuperAdmin();

  const { tenantId } = await params;
  const { error }    = await searchParams;

  const tenant = await getTenantById(tenantId);
  if (!tenant) notFound();

  // Fetch assigned users + superadmins in parallel
  const [assignedUsers, superAdmins, allUsers, assignedIds] = await Promise.all([
    listUsersForTenant(tenantId),
    listSuperAdmins(),
    listAdminUsers(),
    getUserIdsForTenant(tenantId),
  ]);

  // Build the "add user" dropdown: tenant_admin users NOT already assigned here
  const assignedIdSet = new Set(assignedIds);
  const unassignedTenantAdmins = allUsers.filter(
    (u) => !["superadmin", "admin"].includes(u.role) && !assignedIdSet.has(u.id),
  );

  return (
    <div className="p-4 sm:p-8">
      {/* Header */}
      <div className="mb-6 flex items-start justify-between">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900">Users</h1>
          <Text variant="body-sm" color="muted" className="mt-1">
            Manage who has access to the <strong>{tenant.name ?? tenantId}</strong> workspace.
          </Text>
        </div>
        <Link
          href={`/admin/users/new`}
          data-tour="users-new"
          className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-700 transition-colors"
        >
          + New user
        </Link>
      </div>

      {/* Error banner */}
      {error && (
        <div className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {decodeURIComponent(error)}
        </div>
      )}

      {/* Assign existing user */}
      {unassignedTenantAdmins.length > 0 && (
        <div data-tour="users-assign">
        <Card className="mb-6">
          <CardContent>
            <p className="mb-3 text-sm font-medium text-neutral-700">Assign an existing user to this tenant</p>
            <form action={addUserToTenantAction} className="flex flex-wrap items-center gap-3">
              <input type="hidden" name="tenantId" value={tenantId} />
              <select
                name="userId"
                required
                className="min-w-0 flex-1 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-800 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
              >
                <option value="">Select a user…</option>
                {unassignedTenantAdmins.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.email})
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="rounded-lg border border-brand-300 bg-brand-50 px-4 py-2 text-sm font-medium text-brand-700 hover:bg-brand-100 transition-colors"
              >
                Assign
              </button>
            </form>
          </CardContent>
        </Card>
        </div>
      )}

      <TenantUsersTables
        assignedUsers={assignedUsers}
        superAdmins={superAdmins}
        tenantId={tenantId}
      />
    </div>
  );
}
