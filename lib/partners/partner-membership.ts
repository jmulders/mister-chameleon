/**
 * Which agencies (partners) an admin user belongs to (migration 201).
 *
 * Never throws: a missing table (migration not run yet) or a failed read
 * means "no agency", so the admin keeps working as before.
 */

import "server-only";

import { getDb } from "@/data/db";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function db(): any { return getDb() as any; }

export async function getPartnerIdsForUser(userId: string): Promise<string[]> {
  if (!userId) return [];
  try {
    const { data, error } = await db().from("partner_users").select("partner_id").eq("admin_user_id", userId);
    if (error) return [];
    return ((data ?? []) as { partner_id: string }[]).map((r) => r.partner_id);
  } catch {
    return [];
  }
}
