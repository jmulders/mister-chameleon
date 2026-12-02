/**
 * Platform - first-party company DB (read-only).
 *
 * The durable, platform-wide IP to company store (ip_company_cache): a paid
 * Leadinfo identify per IP per freshness window, shared across every tenant and
 * reused first-party to skip paid calls. This screen shows the firmographics we
 * hold (incl. the raw provider payload and pool stats) and lets a super-admin
 * clear the whole store. Read-only per row. Keyed by a one-way IP hash; no IP or
 * hash is shown.
 */

import { requireSuperAdmin } from "@/lib/admin-auth/authorization";
import { fetchIpCacheAction } from "./actions";
import { IpCacheClient } from "./_components/IpCacheClient";
import {
  MATCH_TTL_MS,
  NO_MATCH_TTL_MS,
  HARD_RETENTION_MATCH_MS,
  HARD_RETENTION_NO_MATCH_MS,
} from "@/enrichment/ip-company-cache-ttl";
import type { ReactNode } from "react";

const DAY_MS = 24 * 60 * 60 * 1_000;
const days = (ms: number) => `${Math.round(ms / DAY_MS)} days`;

function Fact({ title, tone = "plain", children }: { title: string; tone?: "plain" | "warn"; children: ReactNode }) {
  const box = tone === "warn" ? "border-amber-200 bg-amber-50" : "border-neutral-200 bg-white";
  const text = tone === "warn" ? "text-amber-800" : "text-neutral-600";
  return (
    <div className={`rounded-lg border px-4 py-3 ${box}`}>
      <dt className={`text-xs font-semibold ${tone === "warn" ? "text-amber-900" : "text-neutral-900"}`}>{title}</dt>
      <dd className={`mt-1 text-xs leading-relaxed ${text}`}>{children}</dd>
    </div>
  );
}

export const dynamic = "force-dynamic";

export default async function IpCachePage() {
  await requireSuperAdmin();
  const overview = await fetchIpCacheAction();

  return (
    <div className="p-4 sm:p-8">
      <div className="text-xs font-semibold uppercase tracking-wide text-indigo-600">Platform</div>
      <h1 className="mt-1 text-xl font-semibold text-neutral-900">First-party company DB</h1>
      <p className="mt-1 text-sm text-neutral-600">
        Company data we resolved from visitor IPs. One store for the whole platform, so each IP is looked up at
        most once per freshness window and the result is reused by every tenant.
      </p>

      <dl className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Fact title="Shared, first-party">
          A paid Leadinfo lookup runs once per IP per window. Every later visit from that IP, for any tenant, is
          served from this store.
        </Fact>
        <Fact title="Freshness">
          <table className="w-full text-xs tabular-nums">
            <thead>
              <tr className="text-left text-neutral-400">
                <th className="pb-1 font-medium" />
                <th className="pb-1 font-medium">Fresh</th>
                <th className="pb-1 font-medium">Kept until</th>
              </tr>
            </thead>
            <tbody className="text-neutral-700">
              <tr><td className="pr-2 text-neutral-500">Matched</td><td>{days(MATCH_TTL_MS)}</td><td>{days(HARD_RETENTION_MATCH_MS)}</td></tr>
              <tr><td className="pr-2 text-neutral-500">Unmatched</td><td>{days(NO_MATCH_TTL_MS)}</td><td>{days(HARD_RETENTION_NO_MATCH_MS)}</td></tr>
            </tbody>
          </table>
          <span className="mt-1 block">After the fresh period an entry is still served while it is re-verified.</span>
        </Fact>
        <Fact title="Privacy">
          Keyed by a one-way IP hash. No IP address or hash is stored or shown. To check one address, look it up
          below: it is hashed on the server and not kept. The raw payload is company-level data, not personal data.
        </Fact>
        <Fact title="Read-only, safe to clear" tone="warn">
          Entries refresh on the next lookup after they expire. Clearing the store only discards data we would
          query again and does not change any tenant configuration.
        </Fact>
      </dl>

      <div className="mt-6">
        <IpCacheClient initial={overview} />
      </div>
    </div>
  );
}
