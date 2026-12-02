/**
 * Input handling for "Look up an IP address" on the IP cache page.
 *
 * The store is keyed by ipHash(ip) of the address exactly as the request
 * header gave it (trimmed). We hash what the admin typed, plus its lowercase
 * form for IPv6 written in capitals. Nothing here stores or logs the address.
 */

import { isIP } from "node:net";

/** The forms of the typed address to hash, or null when it is not an IP. */
export function ipLookupCandidates(input: string): string[] | null {
  const clean = String(input ?? "").trim();
  if (!clean || isIP(clean) === 0) return null;
  return [...new Set([clean, clean.toLowerCase()])];
}
