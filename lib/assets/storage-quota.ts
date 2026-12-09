/**
 * Storage quota per tenant (owner, 9 Dec 2026: "Platform default moeten we dan
 * wel limiteren").
 *
 * Every storage option a tenant can pick (Platform default, Supabase, R2,
 * Sanity) runs on the platform's own accounts, so every upload counts against
 * the platform's bill. The quota follows the package; a tenant can carry an
 * explicit override (storage.quotaBytes). Usage is the sum of the file sizes
 * in the tenant's asset library.
 */

import { getDb } from "@/data/db";
import { getTenantById } from "@/tenant/server";
import { quotaRefusal, storageQuotaBytes } from "./storage-quota-rules";

export { formatBytes, quotaRefusal, storageQuotaBytes } from "./storage-quota-rules";

/** Bytes in the tenant's asset library. */
export async function storageUsageBytes(tenantId: string): Promise<number> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = (await (getDb() as any)
    .from("tenant_assets")
    .select("file_size")
    .eq("tenant_id", tenantId)) as { data: { file_size: number | null }[] | null; error: { message: string } | null };
  if (res.error || !res.data) return 0;
  return res.data.reduce((sum, r) => sum + (Number(r.file_size) || 0), 0);
}

/** Whether a file of `incomingBytes` still fits; the error to show when not. */
export async function checkStorageQuota(
  tenantId: string,
  incomingBytes: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const tenant = await getTenantById(tenantId);
  if (!tenant) return { ok: true };
  const refusal = quotaRefusal(await storageUsageBytes(tenantId), storageQuotaBytes(tenant), incomingBytes);
  return refusal ? { ok: false, error: refusal } : { ok: true };
}
