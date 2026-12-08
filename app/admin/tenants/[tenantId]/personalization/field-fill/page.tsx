/**
 * The field fill screen was removed on 8-12-2026: the settings it saved
 * (TenantSettings.fieldFill) were passed to no page render, so AI field fill
 * never ran. Old links land on Personalization → AI.
 */

import { redirect } from "next/navigation";

export default async function FieldFillRedirect({ params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = await params;
  redirect(`/admin/tenants/${tenantId}/personalization/ai`);
}
