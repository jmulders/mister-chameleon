/**
 * Admin: the operator's choice of decoration (design.brandLayer).
 *
 * "soft-shapes" draws soft rounded tiles in the tenant's own colours on heroes,
 * step numbers and feature icons (app/brand/soft-shapes.css). It is not a
 * preset: it suits any look and stays when the look changes. A preset that
 * carries its own shapes (Mister Chameleon) is left alone here.
 */

"use server";

import { revalidatePath } from "next/cache";
import { getTenantById, saveTenant } from "@/tenant/server";
import { requireTenantAction } from "@/lib/admin-auth/action-guard";
import { OPERATOR_LAYERS } from "@/lib/brand/brand-layer";
import type { TenantDesignSettings } from "@/tenant/types";

export type DecorationChoice = "none" | "soft-shapes";

export async function saveDecorationAction(
  tenantId: string,
  choice: DecorationChoice,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireTenantAction(tenantId);
  if (choice !== "none" && !OPERATOR_LAYERS.includes(choice)) {
    return { ok: false, error: `Unknown decoration "${String(choice)}".` };
  }

  const current = await getTenantById(tenantId);
  if (!current) return { ok: false, error: `Tenant "${tenantId}" not found.` };

  const existing = current.design?.brandLayer;
  if (existing && !OPERATOR_LAYERS.includes(existing)) {
    return { ok: false, error: "This look brings its own shapes. Apply another look first." };
  }

  const design: TenantDesignSettings = {
    ...current.design,
    brandLayer: choice === "none" ? undefined : choice,
  };
  const saved = await saveTenant({ ...current, design });
  if (!saved.ok) return { ok: false, error: saved.error };

  revalidatePath(`/admin/tenants/${tenantId}/design`);
  return { ok: true };
}
