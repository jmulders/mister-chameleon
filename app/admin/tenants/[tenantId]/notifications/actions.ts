"use server";

/**
 * Notifications in the admin (the bell next to the "?"): the newest ones for
 * this tenant, and marking them read. Admins of this tenant only.
 */

import { requireTenantAction } from "@/lib/admin-auth/action-guard";
import {
  listAdminNotifications, markAdminNotificationsRead, type AdminNotification,
} from "@/lib/notifications/admin-notifications";

export async function listNotificationsAction(tenantId: string): Promise<{ items: AdminNotification[]; unread: number }> {
  await requireTenantAction(tenantId);
  return listAdminNotifications(tenantId);
}

export async function markNotificationsReadAction(tenantId: string): Promise<{ ok: boolean }> {
  await requireTenantAction(tenantId);
  await markAdminNotificationsRead(tenantId);
  return { ok: true };
}
