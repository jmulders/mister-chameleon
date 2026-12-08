"use server";

/**
 * Saves the tenant's way of working (lib/site-mode.ts). The admin navigation
 * and Setup follow it, so both are revalidated for the whole workspace.
 */

import { revalidatePath }      from "next/cache";
import { requireTenantAction } from "@/lib/admin-auth/action-guard";
import { rethrowNextInternal } from "@/lib/server-action-guard";
import { getTenantById, saveTenant } from "@/tenant/server";
import { isSiteMode }          from "@/lib/site-mode";

export async function saveSiteModeAction(
  tenantId: string,
  mode:     string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireTenantAction(tenantId);
  if (!isSiteMode(mode)) return { ok: false, error: "Unknown way of working." };
  try {
    const tenant = await getTenantById(tenantId);
    if (!tenant) return { ok: false, error: "Tenant not found." };
    const saved = await saveTenant({ ...tenant, siteMode: mode });
    if (!saved.ok) return { ok: false, error: saved.error ?? "Saving failed." };
    revalidatePath(`/admin/tenants/${tenantId}`, "layout");
    return { ok: true };
  } catch (err) {
    rethrowNextInternal(err);
    return { ok: false, error: "Saving failed." };
  }
}
