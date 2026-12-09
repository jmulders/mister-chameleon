/**
 * Tenant — Storage Settings
 *
 * Lets the operator override which storage provider is used for this
 * tenant's asset uploads.  Provider credentials (R2 keys, Supabase,
 * Sanity write token) are always configured at the platform level;
 * only the active provider selection is per-tenant.
 *
 * Resolution order used by uploadAssetAction:
 *   1. This tenant's override  ← configured here
 *   2. Platform default        ← /admin/platform/integrations/storage
 *   3. Auto-detect from env vars
 *   4. supabase_storage (always available)
 */

import Link                              from "next/link";
import { getTenantStorageStateAction }   from "./actions";
import { StorageTenantClient }           from "./_components/StorageTenantClient";
import { getTenantById }                 from "@/tenant/server";
import { storageQuotaBytes, storageUsageBytes, formatBytes } from "@/lib/assets/storage-quota";

interface Props {
  params: Promise<{ tenantId: string }>;
}

export default async function TenantStoragePage({ params }: Props) {
  const { tenantId } = await params;
  const result = await getTenantStorageStateAction(tenantId);
  // How much of the quota is in use. Every option runs on the platform's
  // accounts, so the quota counts for all of them.
  const tenant = result.ok ? await getTenantById(tenantId) : null;
  const quota  = tenant ? storageQuotaBytes(tenant) : null;
  const used   = tenant ? await storageUsageBytes(tenantId).catch(() => 0) : 0;
  const pct    = quota ? Math.min(100, Math.round((used / quota) * 100)) : 0;

  return (
    <div className="p-4 sm:p-8 space-y-8">

      {/* Header */}
      <div>
        <h1 className="text-xl font-semibold text-neutral-900">Asset storage</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Choose which storage provider is used when uploading assets for this tenant.
          Leave on <strong className="text-neutral-700">Platform default</strong> unless
          this tenant needs a dedicated provider.
          Provider credentials are managed at{" "}
          <Link
            href="/admin/platform/integrations/storage"
            className="text-brand-600 hover:underline"
          >
            Platform → Storage
          </Link>.
        </p>
      </div>

      {/* Error */}
      {!result.ok && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          Failed to load storage settings: {result.error}
        </div>
      )}

      {/* Quota: what is used of the package's storage */}
      {quota !== null && Number.isFinite(quota) && (
        <div className="rounded-xl border border-neutral-200 bg-white px-5 py-4" data-testid="storage-quota">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm font-semibold text-neutral-900">Storage used</p>
            <p className="text-sm text-neutral-700">
              <span className="font-medium">{formatBytes(used)}</span> of {formatBytes(quota)}
            </p>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-neutral-100" aria-hidden="true">
            <div className={`h-full rounded-full ${pct >= 90 ? "bg-red-500" : pct >= 75 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${Math.max(pct, used > 0 ? 1 : 0)}%` }} />
          </div>
          <p className="mt-2 text-xs text-neutral-500">
            The limit comes with the plan ({tenant?.packageKey}) and counts for every option below: they all run on the
            platform&apos;s accounts. A full library refuses new uploads until files are removed.
          </p>
        </div>
      )}

      {/* Client-side provider picker */}
      {result.ok && (
        <StorageTenantClient
          tenantId={tenantId}
          initialState={result.state}
        />
      )}

    </div>
  );
}
