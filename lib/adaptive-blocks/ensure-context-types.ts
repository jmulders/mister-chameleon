/**
 * Switch on the context block types a tenant's new adaptive blocks need
 * (see context-types.ts). Used by the sector starter and the sitemap step.
 */

import "server-only";
import { getPackageDefinition } from "@/tenant";
import { getTenantById, saveTenant } from "@/tenant/server";
import type { ContextBlockKey } from "@/tenant/types";
import { planContextTypes, type ContextTypesPlan } from "./context-types";

export async function ensureContextTypes(
  tenantId: string,
  needed: Iterable<ContextBlockKey | null | undefined>,
): Promise<ContextTypesPlan & { ok: boolean; error?: string }> {
  const tenant = await getTenantById(tenantId);
  if (!tenant) return { ok: false, error: "Tenant not found.", next: [], added: [], notInPackage: [] };
  const pkg = getPackageDefinition(tenant.packageKey);
  const plan = planContextTypes(needed, tenant.blocks?.context ?? [], pkg.allowedBlocks.context);
  if (!plan.added.length) return { ok: true, ...plan };
  const saved = await saveTenant({ ...tenant, blocks: { ...tenant.blocks, context: plan.next } });
  return saved.ok ? { ok: true, ...plan } : { ok: false, error: saved.error ?? "save failed", ...plan };
}
