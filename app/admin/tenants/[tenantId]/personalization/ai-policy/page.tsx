/**
 * The AI policy screen was removed on 8-12-2026: the policy it saved
 * (TenantSettings.aiPolicies) was read by no page render, so changes did
 * nothing. AI mode and threshold live in Settings → AI Settings; the decision
 * log is on Personalization → AI. Old links land there.
 */

import { redirect } from "next/navigation";

export default async function AiPolicyRedirect({ params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = await params;
  redirect(`/admin/tenants/${tenantId}/personalization/ai`);
}
