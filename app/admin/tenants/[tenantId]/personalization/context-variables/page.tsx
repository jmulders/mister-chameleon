/**
 * The tenant copy of the context variable manager was removed on 8-12-2026.
 * It edited platform-wide metadata that no rule or AI path reads, and its
 * actions are superadmin-only, so a tenant admin could open it but every
 * click failed. The fields a rule can use are listed in the rules editor.
 */

import { redirect } from "next/navigation";

export default async function ContextVariablesRedirect({ params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = await params;
  redirect(`/admin/tenants/${tenantId}/rules`);
}
