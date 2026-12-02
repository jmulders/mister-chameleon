/**
 * Tenants that are never billed for enrichment: the platform's own site
 * (owner's decision, 2 Dec 2026: tenant statamic, whose wallet had been
 * suspended since September while its enrichments kept running unbilled).
 *
 *   BILLING_EXEMPT_TENANTS   Comma-separated tenant ids. Empty: nobody.
 *
 * For an exempt tenant the wallet guard never blocks and the tracker records
 * each enrichment with 0 credits and errorCode "billing_exempt", without a
 * wallet debit. Its usage stays visible; it just costs the tenant nothing.
 */

/** Pure: parse BILLING_EXEMPT_TENANTS. */
export function parseBillingExempt(raw: string | null | undefined): ReadonlySet<string> {
  return new Set((raw ?? "").split(",").map((s) => s.trim()).filter((s) => s !== ""));
}

export function isBillingExempt(tenantId: string | null | undefined, raw: string | null | undefined = process.env["BILLING_EXEMPT_TENANTS"]): boolean {
  return !!tenantId && parseBillingExempt(raw).has(tenantId);
}

/** The errorCode a usage row of an exempt tenant carries. */
export const BILLING_EXEMPT_CODE = "billing_exempt";
