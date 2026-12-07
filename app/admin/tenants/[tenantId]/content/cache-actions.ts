/**
 * Tenant Content — refresh the platform's copy of the tenant's CMS content.
 *
 * A CMS deploy (content committed to the repo, then deployed in Ploi Cloud)
 * tells the platform nothing. The platform then keeps serving what it fetched
 * before through three layers: the Next.js fetch cache (60 s), the shared
 * site-settings data cache (120 s) and an in-memory cache per server (5 min).
 * Each hands its stale value to the next, so after the Frissel deploy of
 * 6 Dec 2026 the old footer stayed up for some twenty minutes. A CP save does
 * not have this problem, because the CMS webhook clears the cache then.
 *
 * This action expires the shared layers at once. The in-memory layer can only
 * be cleared on the server that runs the action; on the others it runs out
 * within five minutes, which the button says.
 */

"use server";

import { updateTag }                from "next/cache";
import { requireTenantAction }      from "@/lib/admin-auth/action-guard";
import { rethrowNextInternal }      from "@/lib/server-action-guard";
import { STATAMIC_CACHE_TAG }       from "@/cms/providers/statamic-client";
import { SITE_SETTINGS_CACHE_TAG }  from "@/cms/providers/cached-cms-provider";
import { tenantRulesCacheTag }      from "@/decision/rules/load-tenant-rules";
import { handleInvalidation }       from "@/cache/invalidation";
import { logger }                   from "@/lib/logger";

export type RefreshCmsCacheResult =
  | { ok: true;  refreshedAt: string }
  | { ok: false; error: string };

export async function refreshTenantCmsCacheAction(tenantId: string): Promise<RefreshCmsCacheResult> {
  await requireTenantAction(tenantId);
  try {
    // The shared layers: CMS fetches, site settings, this tenant's rules.
    // updateTag expires at once; revalidateTag would still serve the stale
    // value to the next request while it refetches.
    for (const tag of [STATAMIC_CACHE_TAG, SITE_SETTINGS_CACHE_TAG, tenantRulesCacheTag(tenantId)]) {
      updateTag(tag);
    }
    await handleInvalidation({ type: "tenant-config-changed", tenantId });
    logger.info("[admin] CMS cache refreshed", { tenantId });
    return { ok: true, refreshedAt: new Date().toISOString() };
  } catch (err) {
    rethrowNextInternal(err);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
