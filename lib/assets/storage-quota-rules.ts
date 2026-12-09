/**
 * The pure part of the storage quota: the quota per tenant and the refusal
 * text. Kept apart from the database reads so the tests can load it.
 */

import { getPackageDefinition } from "@/tenant/packages";
import type { TenantSettings } from "@/tenant/types";

const MB = 1024 * 1024;

/** The tenant's quota in bytes: its own override, else its package's. */
export function storageQuotaBytes(tenant: Pick<TenantSettings, "packageKey" | "storage">): number {
  const own = tenant.storage?.quotaBytes;
  if (typeof own === "number" && own > 0) return own;
  return getPackageDefinition(tenant.packageKey).limits.maxStorageBytes;
}

/** "312 MB", "1.2 GB". */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * MB) return `${(bytes / (1024 * MB)).toFixed(1).replace(/\.0$/, "")} GB`;
  return `${Math.max(0, Math.round(bytes / MB))} MB`;
}

/** The refusal when a file does not fit, or null when it does. Pure, for the tests. */
export function quotaRefusal(usedBytes: number, quotaBytes: number, incomingBytes: number): string | null {
  if (!Number.isFinite(quotaBytes)) return null;
  if (usedBytes + incomingBytes <= quotaBytes) return null;
  return `Storage is full: ${formatBytes(usedBytes)} of ${formatBytes(quotaBytes)} used, and this file is ${formatBytes(incomingBytes)}. Remove files from the library, or ask for a larger plan.`;
}

