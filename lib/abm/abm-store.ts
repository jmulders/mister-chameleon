/**
 * ABM lead store — CRUD + lookup for the `abm_leads` table.
 *
 * Backs Account-Based Marketing personalized URLs (PURLs): an opaque identifier
 * (or vanity path) maps to a known lead profile + a redirect target. The Node
 * side (admin + AbmLeadEnricher) uses this store; the edge middleware does its
 * own lightweight identifier→target lookup (see middleware.ts).
 *
 * Accessed via the service-role client. See docs/abm-personalized-urls.md.
 */

import "server-only";

import { randomBytes } from "node:crypto";
import { getDb }  from "@/data/db";
import { logger } from "@/lib/logger";
import { orValue } from "@/data/postgrest-filter";

// ── Types ────────────────────────────────────────────────────────────────────

export interface AbmLeadProfile {
  /** Used for a named greeting, e.g. "Hi John". */
  firstName?:   string;
  /** Full name. */
  name?:        string;
  /** Work email — the canonical dedup key when syncing the Contact to a CRM. */
  email?:       string;
  company?:     string;
  role?:        string;
  industry?:    string;
  /** Free-form size bucket, e.g. "11-50", "1000+". */
  companySize?: string;
  linkedinUrl?: string;
  /** Postal address for letters (lib/abm/letters). Usually the company address. */
  street?:      string;
  postalCode?:  string;
  city?:        string;
  /** ISO 3166-1 alpha-2; empty means NL. */
  country?:     string;
  /** Any extra fields captured from the Sales Navigator import. */
  [key: string]: string | undefined;
}

export type AbmLeadStatus = "active" | "paused" | "expired";

export interface AbmLead {
  id:           string;
  tenantId:     string;
  identifier:   string;
  vanityPath:   string | null;
  targetPath:   string;
  profile:      AbmLeadProfile;
  segmentHint:  string | null;
  status:       AbmLeadStatus;
  expiresAt:    string | null;
  firstSeenAt:  string | null;
  lastSeenAt:   string | null;
  visitCount:   number;
  /** Back-office/CRM record id — the idempotent sync key (POST /api/abm/leads). */
  externalId:   string | null;
  /** Named contact (back-office sync). Kept as explicit columns, not profile JSON. */
  contactName:  string | null;
  contactEmail: string | null;
}

/** A single recorded visit (one /go arrival). */
export interface AbmLeadVisit {
  id:        string;
  leadId:    string;
  path:      string;
  visitedAt: string;
}

// ── Mapping ──────────────────────────────────────────────────────────────────

function mapRow(row: Record<string, unknown>): AbmLead {
  return {
    id:          String(row.id),
    tenantId:    String(row.tenant_id),
    identifier:  String(row.identifier),
    vanityPath:  (row.vanity_path as string | null) ?? null,
    targetPath:  (row.target_path as string) ?? "/",
    profile:     (row.profile as AbmLeadProfile) ?? {},
    segmentHint: (row.segment_hint as string | null) ?? null,
    status:      ((row.status as AbmLeadStatus) ?? "active"),
    expiresAt:   (row.expires_at as string | null) ?? null,
    firstSeenAt: (row.first_seen_at as string | null) ?? null,
    lastSeenAt:  (row.last_seen_at as string | null) ?? null,
    visitCount:  Number(row.visit_count ?? 0),
    externalId:   (row.external_id as string | null) ?? null,
    contactName:  (row.contact_name as string | null) ?? null,
    contactEmail: (row.contact_email as string | null) ?? null,
  };
}

/** An active lead is status=active and not past its expiry. */
function isLive(lead: AbmLead): boolean {
  if (lead.status !== "active") return false;
  if (lead.expiresAt && new Date(lead.expiresAt).getTime() < Date.now()) return false;
  return true;
}

// ── Reads ────────────────────────────────────────────────────────────────────

/**
 * Resolve a lead by its opaque identifier OR vanity path, scoped to a tenant.
 * Returns null for unknown, paused, or expired leads (fail-open at the caller).
 */
export async function getAbmLeadByHandle(
  tenantId: string,
  handle:   string,
): Promise<AbmLead | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = getDb() as any;
    const { data, error } = await db
      .from("abm_leads")
      .select("*")
      .eq("tenant_id", tenantId)
      .or(`identifier.eq.${orValue(handle)},vanity_path.eq.${orValue(handle)}`)
      .limit(1)
      .maybeSingle();
    if (error || !data) return null;
    const lead = mapRow(data);
    return isLive(lead) ? lead : null;
  } catch (err) {
    logger.warn("[abm-store] getAbmLeadByHandle failed", {
      tenantId, handle, err: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

/** Fetch a single lead by its primary id (used by the Node enricher via cookie). */
export async function getAbmLeadById(id: string): Promise<AbmLead | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = getDb() as any;
    const { data, error } = await db.from("abm_leads").select("*").eq("id", id).maybeSingle();
    if (error || !data) return null;
    return mapRow(data);
  } catch (err) {
    logger.warn("[abm-store] getAbmLeadById failed", {
      id, err: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

/**
 * The tenant's primary domain, straight from tenant_settings. Deliberately not
 * via tenant/server, which pulls in next/headers: this runs in the lead
 * pipeline and in tests. Null when unset or unreadable.
 */
export async function getTenantPrimaryDomain(tenantId: string): Promise<string | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = getDb() as any;
    const { data } = await db.from("tenant_settings").select("primary_domain").eq("tenant_id", tenantId).maybeSingle();
    const d = (data?.primary_domain as string | null | undefined)?.trim();
    return d || null;
  } catch {
    return null;
  }
}

/** List all leads for a tenant (admin). Newest first. */
export async function listAbmLeads(tenantId: string): Promise<AbmLead[]> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = getDb() as any;
    const { data, error } = await db
      .from("abm_leads")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false });
    if (error || !data) return [];
    return (data as Record<string, unknown>[]).map(mapRow);
  } catch (err) {
    logger.warn("[abm-store] listAbmLeads failed", {
      tenantId, err: err instanceof Error ? err.message : String(err),
    });
    return [];
  }
}

// ── Writes ───────────────────────────────────────────────────────────────────

export interface AbmLeadInput {
  id?:           string;
  tenantId:      string;
  identifier:    string;
  vanityPath?:   string | null;
  targetPath:    string;
  profile:       AbmLeadProfile;
  segmentHint?:  string | null;
  status?:       AbmLeadStatus;
  expiresAt?:    string | null;
  externalId?:   string | null;
  contactName?:  string | null;
  contactEmail?: string | null;
}

/** Insert or update a lead (admin). Returns the saved row or null on failure. */
export async function upsertAbmLead(input: AbmLeadInput): Promise<AbmLead | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = getDb() as any;
    const row = {
      ...(input.id ? { id: input.id } : {}),
      tenant_id:    input.tenantId,
      identifier:   input.identifier,
      vanity_path:  input.vanityPath ?? null,
      target_path:  input.targetPath || "/",
      profile:      input.profile ?? {},
      segment_hint: input.segmentHint ?? null,
      status:       input.status ?? "active",
      // Left alone on an edit that does not send it (the admin form doesn't),
      // so an edit no longer clears a lead's expiry.
      ...(input.expiresAt !== undefined || !input.id ? { expires_at: input.expiresAt ?? null } : {}),
      updated_at:   new Date().toISOString(),
      // Only touch the back-office columns when the caller supplies them, so an
      // admin edit (which never sends these) can't null out a synced lead's
      // external_id / contact fields.
      ...(input.externalId   !== undefined ? { external_id:   input.externalId }   : {}),
      ...(input.contactName  !== undefined ? { contact_name:  input.contactName }  : {}),
      ...(input.contactEmail !== undefined ? { contact_email: input.contactEmail } : {}),
    };
    // Conflict target depends on whether this is an edit or a create:
    //   • Edit (id present): the row carries the existing primary key, so we must
    //     resolve the conflict on `id`. Using the (tenant_id,identifier) arbiter
    //     here makes Postgres hit the pkey unique constraint FIRST — a different
    //     index than the arbiter — which raises "duplicate key … abm_leads_pkey"
    //     instead of updating. That is why editing a lead silently failed.
    //   • Create (no id): dedupe on the natural key (tenant_id,identifier).
    //
    // An edit is an UPDATE within the tenant: an upsert on `id` would take over
    // another tenant's lead (row with that id, tenant_id overwritten). An id that
    // is not this tenant's updates nothing and returns null.
    const { id: _id, ...fields } = row as typeof row & { id?: string };
    void _id;
    const { data, error } = input.id
      ? await db.from("abm_leads").update(fields).eq("id", input.id).eq("tenant_id", input.tenantId).select("*").maybeSingle()
      : await db.from("abm_leads").upsert(row, { onConflict: "tenant_id,identifier" }).select("*").maybeSingle();
    if (error || !data) {
      logger.warn("[abm-store] upsertAbmLead failed", { error: error?.message });
      return null;
    }
    return mapRow(data);
  } catch (err) {
    logger.warn("[abm-store] upsertAbmLead threw", {
      err: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

// ── Back-office sync (external_id upsert) ────────────────────────────────────────

/** Short, URL-safe, unguessable opaque handle (~12 chars, non-sequential). */
export function genAbmIdentifier(): string {
  return randomBytes(9).toString("base64url");
}

/** Look up a lead by its back-office external_id, scoped to a tenant. Null on miss/error. */
export async function getAbmLeadByExternalId(
  tenantId:   string,
  externalId: string,
): Promise<AbmLead | null> {
  if (!externalId) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = getDb() as any;
    const { data, error } = await db
      .from("abm_leads")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("external_id", externalId)
      .maybeSingle();
    if (error || !data) return null;
    return mapRow(data);
  } catch (err) {
    logger.warn("[abm-store] getAbmLeadByExternalId failed", {
      tenantId, err: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

export interface AbmExternalUpsertInput {
  tenantId:      string;
  externalId:    string;
  profile:       AbmLeadProfile;
  contactName?:  string | null;
  contactEmail?: string | null;
  segmentHint?:  string | null;
  targetPath?:   string | null;
  expiresAt?:    string | null;
  status?:       AbmLeadStatus;
}

/** Injectable seams so the reuse-identifier orchestration is unit-testable without a DB. */
export interface AbmExternalUpsertDeps {
  getByExternalId?: (tenantId: string, externalId: string) => Promise<AbmLead | null>;
  upsert?:          (input: AbmLeadInput) => Promise<AbmLead | null>;
  gen?:             () => string;
}

/**
 * Idempotent upsert on (tenant_id, external_id) for the back-office sync API.
 *
 * If a lead with that external_id already exists we REUSE its opaque identifier
 * (so the /go/{handle} link a back-office already mailed stays stable) and its
 * row id, updating the fields. Otherwise we mint a fresh identifier and insert.
 * Fields left undefined by the caller are preserved from the existing row.
 *
 * Returns { lead, created } — `created` is true when a new row was inserted.
 */
export async function upsertAbmLeadByExternalId(
  input: AbmExternalUpsertInput,
  deps:  AbmExternalUpsertDeps = {},
): Promise<{ lead: AbmLead; created: boolean } | null> {
  const getByExternalId = deps.getByExternalId ?? getAbmLeadByExternalId;
  const upsert          = deps.upsert          ?? upsertAbmLead;
  const gen             = deps.gen             ?? genAbmIdentifier;

  const existing   = await getByExternalId(input.tenantId, input.externalId);
  const created    = !existing;
  const identifier = existing?.identifier ?? gen();

  const lead = await upsert({
    ...(existing ? { id: existing.id } : {}),
    tenantId:     input.tenantId,
    identifier,
    targetPath:   input.targetPath ?? existing?.targetPath ?? "/",
    profile:      input.profile,
    segmentHint:  input.segmentHint  !== undefined ? input.segmentHint  : (existing?.segmentHint  ?? null),
    status:       input.status       ?? existing?.status ?? "active",
    expiresAt:    input.expiresAt     !== undefined ? input.expiresAt     : (existing?.expiresAt     ?? null),
    externalId:   input.externalId,
    contactName:  input.contactName  !== undefined ? input.contactName  : (existing?.contactName  ?? null),
    contactEmail: input.contactEmail !== undefined ? input.contactEmail : (existing?.contactEmail ?? null),
  });
  if (!lead) return null;
  return { lead, created };
}

/**
 * Record a visit: bump visit_count, set first_seen_at if unset, refresh
 * last_seen_at, and append a row to the per-lead visit log. Fire-and-forget safe.
 */
export async function recordAbmVisit(id: string, path = "/", campaignCode: string | null = null): Promise<void> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = getDb() as any;
    const now = new Date().toISOString();
    const { data } = await db
      .from("abm_leads")
      .select("tenant_id, visit_count, first_seen_at")
      .eq("id", id)
      .maybeSingle();
    if (!data) return;
    const nextCount = Number(data.visit_count ?? 0) + 1;
    await db
      .from("abm_leads")
      .update({
        visit_count:   nextCount,
        first_seen_at: data.first_seen_at ?? now,
        last_seen_at:  now,
        updated_at:    now,
      })
      .eq("id", id);
    // Append to the activity log (best-effort; never blocks the redirect).
    const visit = { lead_id: id, tenant_id: String(data.tenant_id), path: path || "/", visited_at: now };
    const { error } = await db.from("abm_lead_visits").insert(
      campaignCode ? { ...visit, campaign_code: campaignCode } : visit,
    );
    // Before migration 205 the campaign_code column does not exist: keep the
    // visit itself rather than lose it.
    if (error && campaignCode) await db.from("abm_lead_visits").insert(visit);
  } catch (err) {
    logger.warn("[abm-store] recordAbmVisit failed", {
      id, err: err instanceof Error ? err.message : String(err),
    });
  }
}

/** List recent visits for a lead (admin), newest first. */
export async function listAbmLeadVisits(leadId: string, limit = 25): Promise<AbmLeadVisit[]> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = getDb() as any;
    const { data, error } = await db
      .from("abm_lead_visits")
      .select("id, lead_id, path, visited_at")
      .eq("lead_id", leadId)
      .order("visited_at", { ascending: false })
      .limit(limit);
    if (error || !data) return [];
    return (data as Record<string, unknown>[]).map((r) => ({
      id:        String(r.id),
      leadId:    String(r.lead_id),
      path:      String(r.path ?? "/"),
      visitedAt: String(r.visited_at),
    }));
  } catch (err) {
    logger.warn("[abm-store] listAbmLeadVisits failed", {
      leadId, err: err instanceof Error ? err.message : String(err),
    });
    return [];
  }
}

// ── ABM tenant settings (outbound webhook) ──────────────────────────────────────

/** Fetch the tenant's outbound webhook URL (or null when unset). */
export async function getAbmWebhookUrl(tenantId: string): Promise<string | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = getDb() as any;
    const { data, error } = await db
      .from("abm_settings")
      .select("webhook_url")
      .eq("tenant_id", tenantId)
      .maybeSingle();
    if (error || !data) return null;
    const url = (data.webhook_url as string | null) ?? null;
    return url && url.trim() ? url.trim() : null;
  } catch {
    return null;
  }
}

/** Fetch the tenant's HubSpot private-app token (or null when unset). */
export async function getAbmHubspotToken(tenantId: string): Promise<string | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = getDb() as any;
    const { data, error } = await db
      .from("abm_settings")
      .select("hubspot_token")
      .eq("tenant_id", tenantId)
      .maybeSingle();
    if (error || !data) return null;
    const token = (data.hubspot_token as string | null) ?? null;
    return token && token.trim() ? token.trim() : null;
  } catch {
    return null;
  }
}

/** Upsert the tenant's HubSpot private-app token (admin). Pass null/empty to clear. */
export async function setAbmHubspotToken(tenantId: string, token: string | null): Promise<boolean> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = getDb() as any;
    const { error } = await db
      .from("abm_settings")
      .upsert(
        { tenant_id: tenantId, hubspot_token: token?.trim() || null, updated_at: new Date().toISOString() },
        { onConflict: "tenant_id" },
      );
    return !error;
  } catch (err) {
    logger.warn("[abm-store] setAbmHubspotToken failed", {
      tenantId, err: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

export interface AbmNotifySettings { slackUrl: string | null; minScore: number }

/** Fetch the tenant's hot-lead Slack alert settings. */
export async function getAbmNotifySettings(tenantId: string): Promise<AbmNotifySettings> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = getDb() as any;
    const { data, error } = await db
      .from("abm_settings")
      .select("notify_slack_url, notify_min_score")
      .eq("tenant_id", tenantId)
      .maybeSingle();
    if (error || !data) return { slackUrl: null, minScore: 60 };
    const slackUrl = (data.notify_slack_url as string | null) ?? null;
    const minScore = typeof data.notify_min_score === "number" ? data.notify_min_score : 60;
    return { slackUrl: slackUrl && slackUrl.trim() ? slackUrl.trim() : null, minScore };
  } catch {
    return { slackUrl: null, minScore: 60 };
  }
}

/** Upsert the tenant's hot-lead Slack alert settings (admin). */
export async function setAbmNotifySettings(tenantId: string, slackUrl: string | null, minScore: number): Promise<boolean> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = getDb() as any;
    const { error } = await db
      .from("abm_settings")
      .upsert(
        {
          tenant_id:        tenantId,
          notify_slack_url: slackUrl?.trim() || null,
          notify_min_score: Math.min(100, Math.max(0, Math.round(minScore))),
          updated_at:       new Date().toISOString(),
        },
        { onConflict: "tenant_id" },
      );
    return !error;
  } catch (err) {
    logger.warn("[abm-store] setAbmNotifySettings failed", {
      tenantId, err: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

/** Fetch the tenant's webhook signing secret (or null when unset). */
export async function getAbmWebhookSecret(tenantId: string): Promise<string | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = getDb() as any;
    const { data, error } = await db
      .from("abm_settings")
      .select("webhook_secret")
      .eq("tenant_id", tenantId)
      .maybeSingle();
    if (error || !data) return null;
    const secret = (data.webhook_secret as string | null) ?? null;
    return secret && secret.trim() ? secret.trim() : null;
  } catch {
    return null;
  }
}

/** Upsert the tenant's webhook signing secret (admin). Pass null/empty to clear. */
export async function setAbmWebhookSecret(tenantId: string, secret: string | null): Promise<boolean> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = getDb() as any;
    const { error } = await db
      .from("abm_settings")
      .upsert(
        { tenant_id: tenantId, webhook_secret: secret?.trim() || null, updated_at: new Date().toISOString() },
        { onConflict: "tenant_id" },
      );
    return !error;
  } catch (err) {
    logger.warn("[abm-store] setAbmWebhookSecret failed", {
      tenantId, err: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

/**
 * Fetch the tenant's back-office sync API key AS STORED (encrypted), or null when
 * unset. The caller decrypts + constant-time-compares; this store stays dumb.
 */
export async function getAbmSyncApiKey(tenantId: string): Promise<string | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = getDb() as any;
    const { data, error } = await db
      .from("abm_settings")
      .select("sync_api_key")
      .eq("tenant_id", tenantId)
      .maybeSingle();
    if (error || !data) return null;
    const key = (data.sync_api_key as string | null) ?? null;
    return key && key.trim() ? key : null;
  } catch {
    return null;
  }
}

/**
 * Upsert the tenant's back-office sync API key (admin). Pass the already-encrypted
 * value, or null/empty to clear (which disables the sync endpoint → 401).
 */
export async function setAbmSyncApiKey(tenantId: string, encryptedKey: string | null): Promise<boolean> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = getDb() as any;
    const { error } = await db
      .from("abm_settings")
      .upsert(
        { tenant_id: tenantId, sync_api_key: encryptedKey?.trim() || null, updated_at: new Date().toISOString() },
        { onConflict: "tenant_id" },
      );
    return !error;
  } catch (err) {
    logger.warn("[abm-store] setAbmSyncApiKey failed", {
      tenantId, err: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

/** Upsert the tenant's outbound webhook URL (admin). Pass null/empty to clear. */
export async function setAbmWebhookUrl(tenantId: string, webhookUrl: string | null): Promise<boolean> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = getDb() as any;
    const { error } = await db
      .from("abm_settings")
      .upsert(
        { tenant_id: tenantId, webhook_url: webhookUrl?.trim() || null, updated_at: new Date().toISOString() },
        { onConflict: "tenant_id" },
      );
    return !error;
  } catch (err) {
    logger.warn("[abm-store] setAbmWebhookUrl failed", {
      tenantId, err: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

/** Delete a lead (admin), within the tenant: an id from another tenant deletes nothing. */
export async function deleteAbmLead(id: string, tenantId: string): Promise<boolean> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = getDb() as any;
    const { data, error } = await db.from("abm_leads").delete().eq("id", id).eq("tenant_id", tenantId).select("id");
    return !error && Array.isArray(data) && data.length > 0;
  } catch {
    return false;
  }
}

// ── ABM account dashboard — observed activity per target account ─────────────────

export interface AbmAccountActivity {
  sessionCount:  number;       // linked visitor_profiles (browsers/sessions)
  visitCount:    number;       // summed page visits
  lastSeenAt:    string | null;
  identityLevel: string;       // highest reached
  status:        string;       // highest reached
  intentScore:   number | null; // max
  segmentIds:    string[];     // union
  hubspotSynced: boolean;      // any linked profile pushed to HubSpot
}

const LEVEL_RANK:  Record<string, number> = { anonymous: 0, recognised: 1, known: 2, customer: 3 };
const STATUS_RANK: Record<string, number> = { visitor: 0, engaged: 1, mql: 2, sql: 3, customer: 4, churned: 0 };

/**
 * Aggregate the observed activity (from visitor_profiles) per ABM lead, so the
 * dashboard can show which target accounts actually engaged. Keyed on abm_lead_id.
 */
export async function listAbmAccountActivity(tenantId: string): Promise<Record<string, AbmAccountActivity>> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = getDb() as any;
    const { data, error } = await db
      .from("visitor_profiles")
      .select("abm_lead_id, identity_level, status, intent_score, visit_count, last_seen_at, segment_ids, hubspot_company_id")
      .eq("tenant_id", tenantId)
      .not("abm_lead_id", "is", null);
    if (error || !data) return {};

    const out: Record<string, AbmAccountActivity> = {};
    for (const r of data as Record<string, unknown>[]) {
      const leadId = String(r.abm_lead_id);
      const a = out[leadId] ?? (out[leadId] = {
        sessionCount: 0, visitCount: 0, lastSeenAt: null,
        identityLevel: "anonymous", status: "visitor", intentScore: null,
        segmentIds: [], hubspotSynced: false,
      });
      a.sessionCount += 1;
      a.visitCount   += typeof r.visit_count === "number" ? r.visit_count : 0;
      const seen = (r.last_seen_at as string | null) ?? null;
      if (seen && (!a.lastSeenAt || Date.parse(seen) > Date.parse(a.lastSeenAt))) a.lastSeenAt = seen;
      const lvl = String(r.identity_level ?? "anonymous");
      if ((LEVEL_RANK[lvl] ?? 0) > (LEVEL_RANK[a.identityLevel] ?? 0)) a.identityLevel = lvl;
      const st = String(r.status ?? "visitor");
      if ((STATUS_RANK[st] ?? 0) > (STATUS_RANK[a.status] ?? 0)) a.status = st;
      if (typeof r.intent_score === "number") a.intentScore = Math.max(a.intentScore ?? 0, r.intent_score);
      if (Array.isArray(r.segment_ids)) for (const s of r.segment_ids as string[]) if (!a.segmentIds.includes(s)) a.segmentIds.push(s);
      if (r.hubspot_company_id) a.hubspotSynced = true;
    }
    return out;
  } catch (err) {
    logger.warn("[abm-store] listAbmAccountActivity failed", {
      err: err instanceof Error ? err.message : String(err),
    });
    return {};
  }
}
