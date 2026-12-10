"use server";

/**
 * Tenant Workspace › ABM — Server Actions
 *
 * Manage account-based-marketing personalized-URL leads (the `abm_leads` table):
 * CRUD + a Sales Navigator CSV import. See docs/abm-personalized-urls.md.
 */

import { isSafeWebhookUrl } from "@/lib/webhooks/webhook-url";
import { revalidatePath }          from "next/cache";
import { randomBytes }             from "node:crypto";
import { getRequiredAdminSession } from "@/lib/admin-auth/authorization";
import {
  listAbmLeads,
  upsertAbmLead,
  deleteAbmLead,
  listAbmLeadVisits,
  getAbmWebhookUrl,
  setAbmWebhookUrl,
  getAbmWebhookSecret,
  setAbmWebhookSecret,
  getAbmHubspotToken,
  setAbmHubspotToken,
  getAbmNotifySettings,
  setAbmNotifySettings,
  getAbmSyncApiKey,
  setAbmSyncApiKey,
  listAbmAccountActivity,
  type AbmNotifySettings,
  type AbmAccountActivity,
  type AbmLead,
  type AbmLeadProfile,
  type AbmLeadStatus,
  type AbmLeadVisit,
  getAbmLeadById,
}                                  from "@/lib/abm/abm-store";
import { encryptSecret }           from "@/lib/email-crypto";
import { syncCompanyToHubspot }    from "@/lib/lead-base/hubspot-sync";
import { leadScore }               from "@/lib/lead-base/lead-scoring";
import type { IdentityLevel }      from "@/lib/lead-base/profile-gate";
import { getTenantById }           from "@/tenant/server";
import { normaliseCountry, normalisePostalCode } from "@/lib/abm/letters/letter-core";
import { requireAdminAction, requireTenantAction } from "@/lib/admin-auth/action-guard";

/** Short, URL-safe, unguessable identifier (~8 chars). */
function genIdentifier(): string {
  return randomBytes(6).toString("base64url");
}

// ── Read ──────────────────────────────────────────────────────────────────────

export async function listAbmLeadsAction(tenantId: string): Promise<AbmLead[]> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  return listAbmLeads(tenantId);
}

/** Recent visit timeline for a single lead (lazy-loaded when a row is expanded). */
export async function listAbmLeadVisitsAction(leadId: string): Promise<AbmLeadVisit[]> {
  await requireAdminAction();
  // The lead id comes from the client: the lead's own tenant decides who may
  // read its visits. An unknown id returns nothing.
  const lead = typeof leadId === "string" && leadId ? await getAbmLeadById(leadId) : null;
  if (!lead) return [];
  await requireTenantAction(lead.tenantId);
  return listAbmLeadVisits(leadId);
}

// ── Account dashboard ───────────────────────────────────────────────────────────

export interface AbmDashboardRow {
  lead:     AbmLead;
  activity: AbmAccountActivity | null;  // null = not yet observed visiting
  score:    number;                     // 0–100 hot score (0 when no activity)
}

/** Target accounts joined with their observed activity, hottest first. */
export async function listAbmDashboardAction(tenantId: string): Promise<AbmDashboardRow[]> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  const [leads, activity, tenant] = await Promise.all([
    listAbmLeads(tenantId),
    listAbmAccountActivity(tenantId),
    getTenantById(tenantId),
  ]);
  const scoreConfig = tenant?.enrichment?.leadScoring;
  const rows = leads.map((lead): AbmDashboardRow => {
    const act = activity[lead.id] ?? null;
    const score = act
      ? leadScore({
          identityLevel: (act.identityLevel as IdentityLevel),
          intentScore:   act.intentScore,
          lastSeenAt:    act.lastSeenAt,
          visitCount:    act.visitCount,
        }, Date.now(), scoreConfig)
      : 0;
    return { lead, activity: act, score };
  });
  return rows.sort((a, b) => b.score - a.score);
}

// ── Settings (outbound webhook) ─────────────────────────────────────────────────

export async function getAbmWebhookUrlAction(tenantId: string): Promise<string | null> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  return getAbmWebhookUrl(tenantId);
}

export async function saveAbmWebhookUrlAction(
  tenantId: string,
  webhookUrl: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  const trimmed = webhookUrl.trim();
  // The server calls this URL: only https to a public host (no internal addresses).
  if (trimmed && !isSafeWebhookUrl(trimmed)) {
    return { ok: false, error: "The webhook must be an https address on a public host." };
  }
  const ok = await setAbmWebhookUrl(tenantId, trimmed || null);
  if (!ok) return { ok: false, error: "Save failed." };
  revalidatePath(`/admin/tenants/${tenantId}/audience/accounts`);
  return { ok: true };
}

export async function getAbmWebhookSecretAction(tenantId: string): Promise<string | null> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  return getAbmWebhookSecret(tenantId);
}

export async function saveAbmWebhookSecretAction(
  tenantId: string,
  secret:   string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  const ok = await setAbmWebhookSecret(tenantId, secret.trim() || null);
  if (!ok) return { ok: false, error: "Save failed." };
  revalidatePath(`/admin/tenants/${tenantId}/audience/accounts`);
  return { ok: true };
}

/** Generate a strong random signing secret, store it, and return it for display. */
export async function generateAbmWebhookSecretAction(
  tenantId: string,
): Promise<{ ok: true; secret: string } | { ok: false; error: string }> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  const secret = `whsec_${randomBytes(32).toString("base64url")}`;
  const ok = await setAbmWebhookSecret(tenantId, secret);
  if (!ok) return { ok: false, error: "Save failed." };
  revalidatePath(`/admin/tenants/${tenantId}/audience/accounts`);
  return { ok: true, secret };
}

// ── Back-office sync API key ────────────────────────────────────────────────────

/**
 * Whether a back-office sync API key is configured for this tenant. Never returns
 * the key itself — the plaintext is shown only once, at generation.
 */
export async function getAbmSyncApiKeyStatusAction(tenantId: string): Promise<{ configured: boolean }> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  const stored = await getAbmSyncApiKey(tenantId);
  return { configured: Boolean(stored) };
}

/**
 * Generate (or rotate) the tenant's back-office sync API key. Stores it encrypted
 * and returns the plaintext ONCE for the operator to copy — it cannot be shown
 * again. Rotating invalidates the previous key immediately.
 */
export async function generateAbmSyncApiKeyAction(
  tenantId: string,
): Promise<{ ok: true; key: string } | { ok: false; error: string }> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  const key = `mcsk_${randomBytes(24).toString("base64url")}`;
  const ok = await setAbmSyncApiKey(tenantId, encryptSecret(key));
  if (!ok) return { ok: false, error: "Save failed." };
  revalidatePath(`/admin/tenants/${tenantId}/audience/leads`);
  return { ok: true, key };
}

/** Revoke the tenant's back-office sync API key (disables POST /api/abm/leads → 401). */
export async function revokeAbmSyncApiKeyAction(
  tenantId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  const ok = await setAbmSyncApiKey(tenantId, null);
  if (!ok) return { ok: false, error: "Revoke failed." };
  revalidatePath(`/admin/tenants/${tenantId}/audience/leads`);
  return { ok: true };
}

export async function getAbmNotifySettingsAction(tenantId: string): Promise<AbmNotifySettings> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  return getAbmNotifySettings(tenantId);
}

export async function saveAbmNotifySettingsAction(
  tenantId: string,
  slackUrl: string,
  minScore: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  const trimmed = slackUrl.trim();
  if (trimmed && !/^https:\/\/hooks\.slack\.com\//i.test(trimmed)) {
    return { ok: false, error: "Enter a Slack incoming-webhook URL (https://hooks.slack.com/…)." };
  }
  const ok = await setAbmNotifySettings(tenantId, trimmed || null, minScore);
  if (!ok) return { ok: false, error: "Save failed." };
  revalidatePath(`/admin/tenants/${tenantId}/audience/accounts`);
  return { ok: true };
}

export async function getAbmHubspotTokenAction(tenantId: string): Promise<string | null> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  return getAbmHubspotToken(tenantId);
}

export async function saveAbmHubspotTokenAction(
  tenantId: string,
  token:    string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  const ok = await setAbmHubspotToken(tenantId, token.trim() || null);
  if (!ok) return { ok: false, error: "Save failed." };
  revalidatePath(`/admin/tenants/${tenantId}/audience/accounts`);
  return { ok: true };
}

/**
 * Live diagnostic: upsert a single, clearly-labelled "Sync Test" company in
 * HubSpot using the stored token, and surface the exact API result (status +
 * error body). Deduped by name, so it reuses one test company rather than
 * creating clutter. Lets you verify the token, scopes and payload end-to-end.
 */
export async function testAbmHubspotSyncAction(
  tenantId: string,
): Promise<{ ok: true; companyId?: string } | { ok: false; error: string }> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  const token = await getAbmHubspotToken(tenantId);
  if (!token) return { ok: false, error: "No HubSpot token set. Save one first." };

  const result = await syncCompanyToHubspot(token, {
    name: "Mister Chameleon Sync Test",
  });
  if (result.ok) return { ok: true, ...(result.companyId ? { companyId: result.companyId } : {}) };
  return { ok: false, error: result.error ?? "Onbekende fout." };
}

// ── Save ──────────────────────────────────────────────────────────────────────

export interface SaveAbmLeadInput {
  id?:          string;
  identifier?:  string;
  vanityPath?:  string;
  targetPath:   string;
  profile:      AbmLeadProfile;
  segmentHint?: string;
  status?:      AbmLeadStatus;
  expiresAt?:   string | null;
}

export async function saveAbmLeadAction(
  tenantId: string,
  input:    SaveAbmLeadInput,
): Promise<{ ok: true; lead: AbmLead } | { ok: false; error: string }> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();

  const target = input.targetPath.trim() || "/";
  if (!target.startsWith("/")) return { ok: false, error: "Target page must start with /." };

  // Normalize the vanity path to always carry a leading slash, so the [slug]
  // route (which looks it up as `/${slug}`) matches regardless of how it was typed.
  const vanityRaw  = input.vanityPath?.trim();
  const vanityPath = vanityRaw ? (vanityRaw.startsWith("/") ? vanityRaw : `/${vanityRaw}`) : null;

  // Postcode "1234ab" → "1234 AB" and country names → ISO codes, so the
  // address block on a letter comes out the same for every lead.
  const profile = { ...input.profile };
  if (profile.street || profile.postalCode || profile.city) {
    profile.country    = normaliseCountry(profile.country);
    profile.postalCode = normalisePostalCode(profile.postalCode, profile.country) || undefined;
  }

  const lead = await upsertAbmLead({
    id:          input.id,
    tenantId,
    identifier:  input.identifier?.trim() || genIdentifier(),
    vanityPath,
    targetPath:  target,
    profile,
    segmentHint: input.segmentHint?.trim() || null,
    status:      input.status ?? "active",
    // Only when the form sends it: an edit must not clear the expiry.
    ...(input.expiresAt !== undefined ? { expiresAt: input.expiresAt || null } : {}),
  });
  if (!lead) return { ok: false, error: "Save failed." };

  revalidatePath(`/admin/tenants/${tenantId}/audience/accounts`);
  return { ok: true, lead };
}

export async function deleteAbmLeadAction(
  tenantId: string,
  id:       string,
): Promise<{ ok: boolean }> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  const ok = await deleteAbmLead(id, tenantId);
  revalidatePath(`/admin/tenants/${tenantId}/audience/accounts`);
  return { ok };
}

// ── CSV import (Sales Navigator) ────────────────────────────────────────────────

export interface ImportResult {
  created: number;
  errors:  string[];
}

/**
 * Detect the column delimiter from the header line: comma, semicolon (NL/EU
 * Excel) or tab (pasted from a spreadsheet). Picks whichever occurs most outside
 * quotes; defaults to comma.
 */
function detectDelimiter(headerLine: string): string {
  const candidates = [",", ";", "\t"] as const;
  const counts: Record<string, number> = { ",": 0, ";": 0, "\t": 0 };
  let inQuotes = false;
  for (const ch of headerLine) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && (ch === "," || ch === ";" || ch === "\t")) counts[ch]++;
  }
  let best = ",";
  for (const d of candidates) if (counts[d] > counts[best]) best = d;
  return best;
}

function splitCsvLine(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuotes) {
      if (c === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; } else inQuotes = false;
      } else cur += c;
    } else if (c === '"') inQuotes = true;
    else if (c === delim) { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

function parseCsv(text: string): Record<string, string>[] {
  const lines = text.replace(/^﻿/, "").trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const delim   = detectDelimiter(lines[0]);
  const headers = splitCsvLine(lines[0], delim).map((h) => h.trim().toLowerCase());
  return lines.slice(1).filter((l) => l.trim()).map((line) => {
    const cells = splitCsvLine(line, delim);
    const row: Record<string, string> = {};
    headers.forEach((h, i) => { row[h] = (cells[i] ?? "").trim(); });
    return row;
  });
}

/** Read the first matching header (case-insensitive). */
function pick(row: Record<string, string>, ...candidates: string[]): string | undefined {
  for (const c of candidates) {
    const v = row[c.toLowerCase()];
    if (v) return v;
  }
  return undefined;
}

/**
 * Import leads from pasted CSV (Sales Navigator export or similar). Auto-detects
 * common column names; generates an identifier per row; assigns the shared
 * targetPath. One bad row never aborts the batch.
 */
export async function importAbmLeadsCsvAction(
  tenantId:   string,
  csv:        string,
  targetPath: string,
): Promise<ImportResult> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();

  const target = targetPath.trim() || "/";
  const rows   = parseCsv(csv);
  const errors: string[] = [];
  let created = 0;

  for (const [idx, row] of rows.entries()) {
    const firstName = pick(row, "first name", "firstname", "voornaam");
    const lastName  = pick(row, "last name", "lastname", "achternaam");
    const email     = pick(row, "email", "e-mail", "email address", "work email", "e-mailadres");
    const company   = pick(row, "company", "company name", "bedrijf", "account name");
    const role      = pick(row, "title", "position", "job title", "role", "functie");
    const industry  = pick(row, "industry", "branche");
    const size      = pick(row, "company size", "employees", "headcount", "bedrijfsgrootte");
    const linkedin  = pick(row, "profile url", "linkedin", "linkedin url", "person linkedin url");
    // Postal address, for letters (lib/abm/letters). Usually the company address.
    const street    = pick(row, "street", "address", "address line 1", "street address", "company street", "straat", "adres");
    const country   = normaliseCountry(pick(row, "country", "country code", "land"));
    const postal    = normalisePostalCode(pick(row, "postcode", "postal code", "zip", "zip code", "zipcode"), country);
    const city      = pick(row, "city", "town", "plaats", "woonplaats", "vestigingsplaats");

    if (!firstName && !company) {
      errors.push(`Row ${idx + 2}: no first name or company, skipped.`);
      continue;
    }

    const profile: AbmLeadProfile = {
      ...(firstName ? { firstName } : {}),
      ...(firstName || lastName ? { name: [firstName, lastName].filter(Boolean).join(" ") } : {}),
      ...(email    ? { email }    : {}),
      ...(company  ? { company }  : {}),
      ...(role     ? { role }     : {}),
      ...(industry ? { industry } : {}),
      ...(size     ? { companySize: size } : {}),
      ...(linkedin ? { linkedinUrl: linkedin } : {}),
      ...(street   ? { street } : {}),
      ...(postal   ? { postalCode: postal } : {}),
      ...(city     ? { city } : {}),
      ...(street || postal || city ? { country } : {}),
    };

    const lead = await upsertAbmLead({
      tenantId,
      identifier: genIdentifier(),
      targetPath: target.startsWith("/") ? target : "/",
      profile,
      status:     "active",
    });
    if (lead) created++;
    else errors.push(`Row ${idx + 2}: save failed.`);
  }

  revalidatePath(`/admin/tenants/${tenantId}/audience/accounts`);
  return { created, errors };
}
