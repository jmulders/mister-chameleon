/**
 * Notifications in the admin: what happened that a tenant's admins should
 * see, under the bell next to the "?" (components/admin/NotificationBell).
 * First kind: a printed letter was scanned for the first time. Migration 215.
 * Every call is fail-open: a notification never breaks what caused it.
 */

import "server-only";

import { getDb }  from "@/data/db";
import { logger } from "@/lib/logger";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function db(): any { return getDb() as any; }

export interface AdminNotification {
  id:        string;
  kind:      string;
  title:     string;
  body:      string;
  href:      string | null;
  createdAt: string;
  read:      boolean;
}

function fromRow(r: Record<string, unknown>): AdminNotification {
  return {
    id: String(r.id), kind: String(r.kind ?? ""), title: String(r.title ?? ""), body: String(r.body ?? ""),
    href: (r.href as string | null) ?? null, createdAt: String(r.created_at ?? ""), read: !!r.read_at,
  };
}

export async function createAdminNotification(
  tenantId: string, n: { kind: string; title: string; body?: string; href?: string | null },
): Promise<void> {
  try {
    const { error } = await db().from("admin_notifications").insert({
      tenant_id: tenantId, kind: n.kind.slice(0, 40), title: n.title.slice(0, 200), body: (n.body ?? "").slice(0, 1000), href: n.href ?? null,
    });
    if (error) logger.warn("[admin-notifications] insert failed", { tenantId, error: String(error.message ?? error) });
  } catch (err) {
    logger.warn("[admin-notifications] insert failed", { tenantId, err: err instanceof Error ? err.message : String(err) });
  }
}

/** The newest notifications and how many are unread. Empty before migration 215. */
export async function listAdminNotifications(tenantId: string, limit = 15): Promise<{ items: AdminNotification[]; unread: number }> {
  try {
    const [{ data }, { count }] = await Promise.all([
      db().from("admin_notifications").select("*").eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(limit),
      db().from("admin_notifications").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).is("read_at", null),
    ]);
    return { items: ((data ?? []) as Record<string, unknown>[]).map(fromRow), unread: typeof count === "number" ? count : 0 };
  } catch { return { items: [], unread: 0 }; }
}

export async function markAdminNotificationsRead(tenantId: string): Promise<void> {
  try {
    await db().from("admin_notifications").update({ read_at: new Date().toISOString() }).eq("tenant_id", tenantId).is("read_at", null);
  } catch { /* fail-open */ }
}
