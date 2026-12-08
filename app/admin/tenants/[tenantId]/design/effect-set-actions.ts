/**
 * Admin: Design Effect Set server actions
 *
 * CRUD for the declarative-effect library (design_effect_sets) plus the
 * tenant-wide default effects (design.defaultEffects). Each action is
 * admin-guarded. All incoming effect configs pass sanitizeEffectConfigs, which
 * validates them against the effect registry and drops anything unknown — the
 * storage boundary that enforces "declarative only, no raw JS".
 */

"use server";

import { revalidatePath } from "next/cache";
import { getRequiredAdminSession } from "@/lib/admin-auth/authorization";
import { sanitizeEffectConfigs, type BlockEffectConfig } from "@/design-system/effects/effect-ref";
import { upsertDesignEffectSet, deleteDesignEffectSet } from "@/lib/design-effect-sets/effect-sets-store";
import { getTenantById, saveTenant } from "@/tenant/server";
import { isRegisteredBlockType } from "@/page-config/registry";
import { requireTenantAction } from "@/lib/admin-auth/action-guard";

function designPath(tenantId: string): string {
  return `/admin/tenants/${tenantId}/design`;
}

/** Context (adaptive-slot) block types that can carry a per-type default effect. */
const CONTEXT_BLOCK_TYPES = ["hero", "proof", "cta", "feature", "conversion", "notification"] as const;
type ContextBlockType = (typeof CONTEXT_BLOCK_TYPES)[number];
function isContextBlockType(v: string): v is ContextBlockType {
  return (CONTEXT_BLOCK_TYPES as readonly string[]).includes(v);
}

/**
 * A per-type default effect can be set for an adaptive slot type (hero/proof/...)
 * OR a registered content block type (stats/featureGrid/...); both are keyed into
 * the same design.blockTypeEffects map, matched at render by block type.
 */
function isEffectBlockType(v: string): boolean {
  return isContextBlockType(v) || isRegisteredBlockType(v);
}

/** Create or update a tenant-scoped effect set. Effects are validated/sanitised. */
export async function saveEffectSetAction(
  tenantId: string,
  input: { id?: string; name: string; effects: unknown; slots?: string[] | null },
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();

  const name = (input.name ?? "").trim();
  if (!name) return { ok: false, error: "A name is required." };
  const effects = sanitizeEffectConfigs(input.effects);
  if (effects.length === 0) return { ok: false, error: "Add at least one known effect." };

  const res = await upsertDesignEffectSet({
    id:       input.id,
    tenantId,
    name,
    effects,
    slots:    input.slots && input.slots.length > 0 ? input.slots : null,
  });
  if (res.ok) revalidatePath(designPath(tenantId));
  return res;
}

/** Delete an effect set by id. */
export async function deleteEffectSetAction(
  tenantId: string,
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  // Within the tenant: an id from another tenant, or a platform set, deletes nothing.
  const res = await deleteDesignEffectSet(id, undefined, tenantId);
  if (res.ok) revalidatePath(designPath(tenantId));
  return res;
}

/**
 * Set (or clear) the tenant-wide default effects on design.defaultEffects.
 * Pass an empty array to clear.
 */
export async function setDefaultEffectsAction(
  tenantId: string,
  effects: unknown,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();

  const tenant = await getTenantById(tenantId);
  if (!tenant) return { ok: false, error: "Tenant not found." };

  const sanitized = sanitizeEffectConfigs(effects);
  const next = {
    ...tenant,
    design: {
      ...tenant.design,
      defaultEffects: sanitized.length > 0 ? sanitized : undefined,
    },
  };

  const res = await saveTenant(next);
  if (!res.ok) return { ok: false, error: res.error ?? "Save failed." };
  revalidatePath(designPath(tenantId));
  return { ok: true };
}

/**
 * Set (or clear) the per-block-type default effects for one context block type
 * on design.blockTypeEffects[blockType]. Pass an empty array to clear that type.
 * Mirrors setDefaultEffectsAction; effects are validated against the registry.
 */
export async function setBlockTypeEffectsAction(
  tenantId: string,
  blockType: string,
  effects: unknown,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();

  if (!isEffectBlockType(blockType)) return { ok: false, error: "Unknown block type." };

  const tenant = await getTenantById(tenantId);
  if (!tenant) return { ok: false, error: "Tenant not found." };

  const sanitized = sanitizeEffectConfigs(effects);
  const current: Record<string, readonly BlockEffectConfig[]> = { ...(tenant.design?.blockTypeEffects ?? {}) };
  if (sanitized.length > 0) current[blockType] = sanitized;
  else delete current[blockType];

  const next = {
    ...tenant,
    design: {
      ...tenant.design,
      blockTypeEffects: Object.keys(current).length > 0 ? current : undefined,
    },
  };

  const res = await saveTenant(next);
  if (!res.ok) return { ok: false, error: res.error ?? "Save failed." };
  revalidatePath(`/admin/tenants/${tenantId}/settings`);
  revalidatePath(designPath(tenantId));
  return { ok: true };
}
