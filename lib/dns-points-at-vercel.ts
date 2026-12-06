/**
 * Does a hostname actually point at the platform (Vercel)?
 *
 * The guided setup's DNS step used to read the tenant_domains row, but the
 * rollout writes that row as "active" straight away, before anyone has set a
 * record (owner, 6 Dec 2026: step 3 showed Done while the CNAME at Strato was
 * not there yet). This asks the DNS itself: a CNAME to one of Vercel's DNS
 * targets, or an A record in Vercel's anycast range.
 *
 * Never throws: a failed lookup is "not pointing yet".
 */

import { promises as dns } from "node:dns";

/** `cname.vercel-dns.com`, or a project target like `1a2b3c.vercel-dns-017.com`. */
export function isVercelCnameTarget(target: string): boolean {
  return /(^|\.)vercel-dns(-\d+)?\.com\.?$/i.test(target.trim());
}

/** Vercel's anycast addresses (76.76.21.0/24). */
export function isVercelAddress(ip: string): boolean {
  return /^76\.76\.21\.\d{1,3}$/.test(ip.trim());
}

export interface DnsPointResult {
  points: boolean;
  /** What the DNS returned, for the operator: CNAME targets or A records. */
  found:  string[];
}

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]).catch(() => null);
}

export async function dnsPointsAtVercel(host: string, timeoutMs = 2500): Promise<DnsPointResult> {
  const name = host.trim().toLowerCase();
  if (!name) return { points: false, found: [] };

  const cnames = (await withTimeout(dns.resolveCname(name), timeoutMs)) ?? [];
  if (cnames.some(isVercelCnameTarget)) return { points: true, found: cnames };

  const addresses = (await withTimeout(dns.resolve4(name), timeoutMs)) ?? [];
  if (addresses.some(isVercelAddress)) return { points: true, found: addresses };

  return { points: false, found: [...cnames, ...addresses] };
}
