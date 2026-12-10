/**
 * Old address of Letters (Audience › Target accounts › Letters, Dec 2026).
 * Letters moved to Content, next to Email and Forms; this keeps bookmarks and
 * links working.
 */

import { redirect } from "next/navigation";

export default async function OldLettersPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = await params;
  redirect(`/admin/tenants/${encodeURIComponent(tenantId)}/content/letters`);
}
