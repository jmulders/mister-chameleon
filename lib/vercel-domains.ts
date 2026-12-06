/**
 * Vercel Domains API Integration (optional)
 *
 * Server-only wrapper around the Vercel Domains API. Enables custom domains
 * added via the admin UI to be registered on the Vercel project automatically,
 * and allows operators to check verification status without leaving the admin.
 *
 * ─── Activation ──────────────────────────────────────────────────────────────
 *
 *   Requires VERCEL_PROJECT_ID and a token. The token comes from two places,
 *   tried in this order:
 *
 *     1. Platform → Integrations → Domains (platform_settings "vercel":
 *        apiToken + teamId). These were stored but never used before
 *        (owner, 6 Dec 2026: the rollout's domain step said "Not authorized"
 *        while a working token sat in the settings).
 *     2. The env: VERCEL_API_TOKEN (or VERCEL_TOKEN) + VERCEL_TEAM_ID.
 *
 *   A request that Vercel refuses with 401/403 is tried again with the next
 *   token, so a stale stored token never breaks what the env token can do.
 *
 *   When either required variable is absent, `isVercelConfigured()` returns
 *   false and every helper returns a safe "unconfigured" result without
 *   making any network calls.
 *
 * ─── Status semantics ────────────────────────────────────────────────────────
 *
 *   Vercel configured + domain added:
 *     status = "pending" until Vercel confirms DNS verification.
 *     vercel_verification carries the CNAME/TXT records to configure.
 *
 *   Vercel not configured:
 *     status = "active" immediately (platform trusts operator intent).
 *     No verification records are generated.
 *
 * ─── DNS reference ───────────────────────────────────────────────────────────
 *
 *   Apex domain (e.g. acme.com):
 *     A     @   76.76.21.21
 *
 *   Subdomain (e.g. www.acme.com):
 *     CNAME www cname.vercel-dns.com
 *
 *   Vercel may additionally require a TXT record for domain ownership
 *   verification — surface `verification` records to the operator.
 *
 * ─── Security ────────────────────────────────────────────────────────────────
 *
 *   VERCEL_API_TOKEN is a bearer token — never logged or returned to clients.
 *   This file imports "server-only" to prevent bundling into client JS.
 */

import "server-only";

import { extractVercelCname } from "./vercel-cname";

// ── Types ─────────────────────────────────────────────────────────────────────

/** A single DNS verification record returned by Vercel. */
export interface VercelVerificationRecord {
  /** Record type: "TXT" or "CNAME" */
  type:   string;
  /** The hostname to set the record on, e.g. "_vercel.acme.com" */
  domain: string;
  /** The record value to configure at the DNS provider */
  value:  string;
  /** Human-readable reason this record is needed */
  reason: string;
}

/** Successful result of adding a domain to Vercel. */
export interface VercelAddDomainResult {
  ok:              true;
  vercelDomainId:  string;
  verification:    VercelVerificationRecord[];
  /** True when Vercel already considers the domain verified (no DNS action needed). */
  alreadyVerified: boolean;
}

/** Successful result of checking a domain's Vercel status. */
export interface VercelCheckDomainResult {
  ok:           true;
  verified:     boolean;
  verification: VercelVerificationRecord[];
}

/** Successful result of reading a domain's recommended DNS config. */
export interface VercelCnameResult {
  ok:    true;
  /** The project-specific CNAME target Vercel recommends (e.g.
   *  "xxxxxxxx.vercel-dns-017.com"), or null when Vercel returned none. */
  cname: string | null;
}

/** Failed result (network error, Vercel API error, or not configured). */
export interface VercelErrorResult {
  ok:    false;
  error: string;
}

export type VercelDomainResult      = VercelAddDomainResult  | VercelErrorResult;
export type VercelCheckResult       = VercelCheckDomainResult | VercelErrorResult;
export type VercelCnameLookupResult = VercelCnameResult       | VercelErrorResult;

// ── Internal helpers ──────────────────────────────────────────────────────────

/** The env token. Tries both common env var names. */
function envToken(): string | undefined {
  return process.env.VERCEL_API_TOKEN || process.env.VERCEL_TOKEN || undefined;
}

/** Returns the Vercel project ID. */
function getProjectId(): string | undefined {
  return process.env.VERCEL_PROJECT_ID || undefined;
}

/**
 * A Vercel team id starts with "team_". Anything else is not sent as a team:
 * a project id ("prj_…") had ended up in the stored Team ID field (owner,
 * 6 Dec 2026), and Vercel refuses a request with a wrong team. Personal
 * accounts have no team at all.
 */
export function isVercelTeamId(value: string | null | undefined): value is string {
  return typeof value === "string" && /^team_[A-Za-z0-9]+$/.test(value.trim());
}

/** The team id to send, or undefined when the value is not a team id. */
function teamOrNone(value: string | null | undefined): string | undefined {
  return isVercelTeamId(value) ? value.trim() : undefined;
}

/** One way to call the API: a token and the team it belongs to. */
export interface VercelCredentials {
  token:   string;
  teamId?: string;
  source:  "settings" | "env";
}

let credentialCache: { at: number; list: VercelCredentials[] } | null = null;
const CREDENTIAL_TTL_MS = 60_000;

/** Forget the remembered credentials, e.g. after the settings were saved. */
export function forgetVercelCredentials(): void {
  credentialCache = null;
}

/**
 * The tokens to try, stored settings first, then the env. Deduplicated, so the
 * same token and team is never tried twice. Never throws: a failed settings
 * read just leaves the env token.
 */
export function buildCredentialCandidates(
  stored: { apiToken?: string | null; teamId?: string | null } | null,
  env:    { token?: string; teamId?: string },
): VercelCredentials[] {
  const list: VercelCredentials[] = [];
  const push = (c: VercelCredentials) => {
    if (!list.some((x) => x.token === c.token && (x.teamId ?? "") === (c.teamId ?? ""))) list.push(c);
  };
  if (stored?.apiToken) push({ token: stored.apiToken, teamId: teamOrNone(stored.teamId) ?? teamOrNone(env.teamId), source: "settings" });
  if (env.token) push({ token: env.token, teamId: teamOrNone(env.teamId), source: "env" });
  return list;
}

async function credentialCandidates(): Promise<VercelCredentials[]> {
  if (credentialCache && Date.now() - credentialCache.at < CREDENTIAL_TTL_MS) return credentialCache.list;
  let stored: { apiToken?: string | null; teamId?: string | null } | null = null;
  try {
    const { getPlatformVercelSettings } = await import("@/platform/platform-store");
    const r = await getPlatformVercelSettings();
    if (r.ok) stored = r.data;
  } catch { /* settings unavailable: the env token still works */ }
  const list = buildCredentialCandidates(stored, { token: envToken(), teamId: process.env.VERCEL_TEAM_ID });
  credentialCache = { at: Date.now(), list };
  return list;
}

/** Appends teamId as a query param to an existing URL (which may already have params). */
function withTeamId(url: string, teamId: string | undefined): string {
  if (!teamId) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}teamId=${encodeURIComponent(teamId)}`;
}

/**
 * Call the Vercel API with the first token that Vercel accepts: a 401 or 403
 * moves on to the next token. Returns the last response, and which token it
 * came from, or null when there is no token at all.
 */
async function vercelRequest(
  url: string,
  init: { method: string; body?: string },
): Promise<{ resp: Response; source: VercelCredentials["source"] } | null> {
  const candidates = await credentialCandidates();
  let last: { resp: Response; source: VercelCredentials["source"] } | null = null;
  for (const c of candidates) {
    const resp = await fetch(withTeamId(url, c.teamId), {
      method:  init.method,
      headers: {
        Authorization: `Bearer ${c.token}`,
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      ...(init.body !== undefined ? { body: init.body } : {}),
    });
    last = { resp, source: c.source };
    if (resp.status !== 401 && resp.status !== 403) return last;
  }
  return last;
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * True when there is a project id and a token: the env token, or a stored
 * token remembered from an earlier call (see loadVercelCredentials).
 */
export function isVercelConfigured(): boolean {
  const hasStored = Boolean(credentialCache?.list.some((c) => c.source === "settings"));
  return !!(getProjectId() && (envToken() || hasStored));
}

/**
 * Read the stored settings now, so isVercelConfigured() also knows about a
 * token that only exists in Platform → Integrations → Domains. Call before
 * isVercelConfigured() in a request that may run before any Vercel call.
 */
export async function loadVercelCredentials(): Promise<void> {
  await credentialCandidates();
}

/**
 * Try the credentials against the project, for the Domains settings page:
 * which token works, and if none does, what Vercel said.
 */
export async function testVercelConnection(): Promise<
  | { ok: true; source: VercelCredentials["source"]; projectName: string }
  | { ok: false; error: string }
> {
  forgetVercelCredentials();
  const projectId = getProjectId();
  if (!projectId) return { ok: false, error: "VERCEL_PROJECT_ID is not set." };
  if ((await credentialCandidates()).length === 0) return { ok: false, error: "No Vercel token: not in the settings and not in the env." };
  try {
    const r = await vercelRequest(`https://api.vercel.com/v9/projects/${encodeURIComponent(projectId)}`, { method: "GET" });
    if (!r) return { ok: false, error: "No Vercel token." };
    const body = await r.resp.json().catch(() => ({})) as Record<string, unknown>;
    if (!r.resp.ok) {
      const err = body.error as Record<string, unknown> | undefined;
      const ignored = [
        process.env.VERCEL_TEAM_ID && !isVercelTeamId(process.env.VERCEL_TEAM_ID) ? "VERCEL_TEAM_ID in the env" : null,
      ].filter(Boolean);
      return {
        ok: false,
        error: `${(err?.message as string | undefined) ?? `Vercel API error ${r.resp.status}`} (tried ${r.source === "env" ? "every token, last the env token" : "the stored token"})`
          + (ignored.length ? `. Not sent as a team because it does not start with "team_": ${ignored.join(", ")}.` : ""),
      };
    }
    return { ok: true, source: r.source, projectName: String(body.name ?? projectId) };
  } catch (err) {
    return { ok: false, error: `Vercel API request failed: ${err instanceof Error ? err.message : String(err)}` };
  }
}

/**
 * Registers a custom domain on the Vercel project.
 *
 * POST /v10/projects/{projectId}/domains[?teamId=…]
 *
 * Returns:
 *   ok: true  — domain registered; `verification` carries DNS records to configure.
 *               `alreadyVerified` is true when Vercel considers DNS already done.
 *   ok: false — API error, network failure, or Vercel integration not configured.
 *
 * When the domain is already registered on this project, returns ok:true with
 * alreadyVerified:true (idempotent).
 *
 * @param hostname  Normalised hostname, e.g. "acme.com" (no protocol).
 */
export async function addVercelDomain(
  hostname: string,
): Promise<VercelDomainResult> {
  const projectId = getProjectId();
  if (!projectId) {
    return { ok: false, error: "Vercel integration not configured" };
  }

  try {
    const r = await vercelRequest(`https://api.vercel.com/v10/projects/${projectId}/domains`, {
      method: "POST",
      body:   JSON.stringify({ name: hostname }),
    });
    if (!r) return { ok: false, error: "Vercel integration not configured" };
    const resp = r.resp;

    const body = await resp.json() as Record<string, unknown>;

    if (!resp.ok) {
      const err     = body.error as Record<string, unknown> | undefined;
      const code    = err?.code    as string | undefined;
      const message = err?.message as string | undefined;

      // Domain already on this project — idempotent success.
      if (code === "domain_already_in_use" || code === "domain_already_exists") {
        return { ok: true, vercelDomainId: hostname, verification: [], alreadyVerified: true };
      }

      return { ok: false, error: message ?? `Vercel API error ${resp.status}` };
    }

    const vercelDomainId  = (body.id ?? body.name ?? hostname) as string;
    const verifiedRaw     = body.verified      as boolean                    | undefined;
    const verificationRaw = body.verification  as VercelVerificationRecord[] | undefined;
    const verification    = verificationRaw ?? [];

    return {
      ok:              true,
      vercelDomainId,
      verification,
      alreadyVerified: verifiedRaw === true || verification.length === 0,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `Vercel API request failed: ${message}` };
  }
}

/**
 * Checks the current verification status of a domain on the Vercel project.
 *
 * GET /v9/projects/{projectId}/domains/{hostname}[?teamId=…]
 *
 * Returns:
 *   ok: true  — `verified` reflects current Vercel status.
 *               `verification` carries any outstanding DNS records.
 *   ok: false — domain not found on Vercel, API error, or not configured.
 *
 * Use this to refresh a "pending" domain after the operator has updated DNS.
 *
 * @param hostname  Normalised hostname to check.
 */
export async function checkVercelDomain(
  hostname: string,
): Promise<VercelCheckResult> {
  const projectId = getProjectId();
  if (!projectId) {
    return { ok: false, error: "Vercel integration not configured" };
  }

  try {
    const r = await vercelRequest(
      `https://api.vercel.com/v9/projects/${projectId}/domains/${encodeURIComponent(hostname)}`,
      { method: "GET" },
    );
    if (!r) return { ok: false, error: "Vercel integration not configured" };
    const resp = r.resp;

    if (!resp.ok) {
      const body    = await resp.json().catch(() => ({})) as Record<string, unknown>;
      const err     = body.error as Record<string, unknown> | undefined;
      const message = err?.message as string | undefined;

      if (resp.status === 404) {
        return { ok: false, error: `Domain "${hostname}" is not registered on this Vercel project.` };
      }
      return { ok: false, error: message ?? `Vercel API error ${resp.status}` };
    }

    const body        = await resp.json() as Record<string, unknown>;
    const verified    = (body.verified     as boolean                    | undefined) ?? false;
    const verification = (body.verification as VercelVerificationRecord[] | undefined) ?? [];

    return { ok: true, verified, verification };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `Vercel API request failed: ${message}` };
  }
}

/**
 * Reads the DNS config Vercel recommends for a domain and returns the CNAME
 * target the operator must point their subdomain at.
 *
 * GET /v6/domains/{domain}/config[?teamId=…]
 *
 * The domain must already be registered on the project (call addVercelDomain
 * first). Returns:
 *   ok: true  — `cname` is the recommended target, or null when Vercel gave none.
 *   ok: false — API error, network failure, or not configured.
 *
 * @param hostname  Normalised hostname, e.g. "acme.demo.misterchameleon.nl".
 */
export async function getVercelRecommendedCname(
  hostname: string,
): Promise<VercelCnameLookupResult> {
  try {
    const r = await vercelRequest(
      `https://api.vercel.com/v6/domains/${encodeURIComponent(hostname)}/config`,
      { method: "GET" },
    );
    if (!r) return { ok: false, error: "Vercel integration not configured" };
    const resp = r.resp;

    if (!resp.ok) {
      const body    = await resp.json().catch(() => ({})) as Record<string, unknown>;
      const err     = body.error as Record<string, unknown> | undefined;
      const message = err?.message as string | undefined;
      return { ok: false, error: message ?? `Vercel API error ${resp.status}` };
    }

    const body = await resp.json() as Record<string, unknown>;
    return { ok: true, cname: extractVercelCname(body) };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `Vercel API request failed: ${message}` };
  }
}

/**
 * Removes a custom domain from the Vercel project.
 *
 * DELETE /v9/projects/{projectId}/domains/{hostname}[?teamId=…]
 *
 * Silently succeeds when the domain is not found on Vercel (already removed
 * or never registered).  A non-fatal warning is returned on other errors.
 *
 * @param hostname  Normalised hostname to remove.
 */
export async function removeVercelDomain(
  hostname: string,
): Promise<{ ok: true } | VercelErrorResult> {
  const projectId = getProjectId();
  if (!projectId) {
    // Not configured — nothing to clean up on Vercel's side.
    return { ok: true };
  }

  try {
    const r = await vercelRequest(
      `https://api.vercel.com/v9/projects/${projectId}/domains/${encodeURIComponent(hostname)}`,
      { method: "DELETE" },
    );
    // Not configured — nothing to clean up on Vercel's side.
    if (!r) return { ok: true };
    const resp = r.resp;

    if (!resp.ok) {
      const body    = await resp.json().catch(() => ({})) as Record<string, unknown>;
      const err     = body.error as Record<string, unknown> | undefined;
      const code    = err?.code    as string | undefined;
      const message = err?.message as string | undefined;

      // Domain not found → already removed, treat as success.
      if (resp.status === 404 || code === "not_found") return { ok: true };

      return { ok: false, error: message ?? `Vercel API error ${resp.status}` };
    }

    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `Vercel API request failed: ${message}` };
  }
}
