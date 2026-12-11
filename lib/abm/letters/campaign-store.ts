/**
 * ABM letter campaigns — store for abm_campaigns and abm_campaign_recipients
 * (migration 205). Service-role via getDb, like the rest of lib/abm. Every
 * write is scoped to the tenant: an id from another tenant changes nothing.
 */

import "server-only";

import { getDb }  from "@/data/db";
import { logger } from "@/lib/logger";
import { normaliseCampaignCode } from "./letter-core";
import { summarizeCampaigns, type CampaignSummary } from "./letter-lists";
import { letterContextFrom, type LetterContext, type LetterContextRow } from "./letter-context";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function db(): any { return getDb() as any; }

function warn(what: string, err: unknown): void {
  logger.warn(`[abm-letters] ${what}`, { err: err instanceof Error ? err.message : String(err) });
}

// ── Types ────────────────────────────────────────────────────────────────────

export interface AbmCampaign {
  id:        string;
  tenantId:  string;
  code:      string;
  name:      string;
  createdAt: string;
}

export type RecipientStatus =
  | "selected" | "exported" | "queued" | "printing" | "dispatched"
  | "delivered" | "returned" | "cancelled" | "failed";

export interface AbmCampaignRecipient {
  id:             string;
  campaignId:     string;
  leadId:         string;
  status:         RecipientStatus;
  exportedAt:     string | null;
  sentAt:         string | null;
  deliveredAt:    string | null;
  provider:       string | null;
  providerRef:    string | null;
  providerStatus: string | null;
  costCents:      number | null;
  error:          string | null;
}

function mapCampaign(r: Record<string, unknown>): AbmCampaign {
  return {
    id:        String(r.id),
    tenantId:  String(r.tenant_id),
    code:      String(r.code),
    name:      String(r.name),
    createdAt: String(r.created_at ?? ""),
  };
}

function mapRecipient(r: Record<string, unknown>): AbmCampaignRecipient {
  return {
    id:             String(r.id),
    campaignId:     String(r.campaign_id),
    leadId:         String(r.lead_id),
    status:         (r.status as RecipientStatus) ?? "selected",
    exportedAt:     (r.exported_at as string | null) ?? null,
    sentAt:         (r.sent_at as string | null) ?? null,
    deliveredAt:    (r.delivered_at as string | null) ?? null,
    provider:       (r.provider as string | null) ?? null,
    providerRef:    (r.provider_ref as string | null) ?? null,
    providerStatus: (r.provider_status as string | null) ?? null,
    costCents:      typeof r.cost_cents === "number" ? r.cost_cents : null,
    error:          (r.error as string | null) ?? null,
  };
}

// ── Campaigns ────────────────────────────────────────────────────────────────

export async function listCampaigns(tenantId: string): Promise<AbmCampaign[]> {
  try {
    const { data, error } = await db().from("abm_campaigns").select("*")
      .eq("tenant_id", tenantId).order("created_at", { ascending: false });
    if (error || !data) return [];
    return (data as Record<string, unknown>[]).map(mapCampaign);
  } catch (err) { warn("listCampaigns failed", err); return []; }
}

export async function getCampaign(tenantId: string, id: string): Promise<AbmCampaign | null> {
  try {
    const { data, error } = await db().from("abm_campaigns").select("*")
      .eq("tenant_id", tenantId).eq("id", id).maybeSingle();
    return error || !data ? null : mapCampaign(data);
  } catch (err) { warn("getCampaign failed", err); return null; }
}

export async function getCampaignByCode(tenantId: string, code: string): Promise<AbmCampaign | null> {
  const c = normaliseCampaignCode(code);
  if (!c) return null;
  try {
    const { data, error } = await db().from("abm_campaigns").select("*")
      .eq("tenant_id", tenantId).eq("code", c).maybeSingle();
    return error || !data ? null : mapCampaign(data);
  } catch (err) { warn("getCampaignByCode failed", err); return null; }
}

export async function createCampaign(
  tenantId: string, name: string, code: string,
): Promise<{ ok: true; campaign: AbmCampaign } | { ok: false; error: string }> {
  const c = normaliseCampaignCode(code);
  if (!name.trim()) return { ok: false, error: "Give the campaign a name." };
  if (!c) return { ok: false, error: "The code may only contain lowercase letters, digits and dashes." };
  try {
    const { data, error } = await db().from("abm_campaigns")
      .insert({ tenant_id: tenantId, name: name.trim(), code: c }).select("*").maybeSingle();
    if (error || !data) {
      return { ok: false, error: /duplicate|unique/i.test(error?.message ?? "") ? "That code is already in use." : "Save failed." };
    }
    return { ok: true, campaign: mapCampaign(data) };
  } catch (err) { warn("createCampaign failed", err); return { ok: false, error: "Save failed." }; }
}

/**
 * Rename a campaign. The code may change only while no letter of it has gone
 * out and nobody visited with it: printed QR codes point at the old code.
 */
export async function renameCampaign(
  tenantId: string, id: string, name: string, code: string | null,
): Promise<{ ok: true; campaign: AbmCampaign } | { ok: false; error: string }> {
  if (!name.trim()) return { ok: false, error: "Give the campaign a name." };
  try {
    const current = await getCampaign(tenantId, id);
    if (!current) return { ok: false, error: "Campaign not found." };
    const row: Record<string, unknown> = { name: name.trim(), updated_at: new Date().toISOString() };
    const wanted = code === null ? current.code : normaliseCampaignCode(code);
    if (!wanted) return { ok: false, error: "The code may only contain lowercase letters, digits and dashes." };
    if (wanted !== current.code) {
      if (await campaignCodeInUse(tenantId, id, current.code)) {
        return { ok: false, error: "Letters of this campaign are already out, so its code stays: the printed QR codes use it." };
      }
      row.code = wanted;
    }
    const { data, error } = await db().from("abm_campaigns").update(row).eq("tenant_id", tenantId).eq("id", id).select("*").maybeSingle();
    if (error || !data) {
      return { ok: false, error: /duplicate|unique/i.test(error?.message ?? "") ? "That code is already in use." : "Save failed." };
    }
    return { ok: true, campaign: mapCampaign(data) };
  } catch (err) { warn("renameCampaign failed", err); return { ok: false, error: "Save failed." }; }
}

/** True when a letter of the campaign went out (print file or post) or someone visited with its code. */
export async function campaignCodeInUse(tenantId: string, campaignId: string, code: string): Promise<boolean> {
  const { data: out } = await db().from("abm_campaign_recipients").select("id")
    .eq("tenant_id", tenantId).eq("campaign_id", campaignId)
    .or("exported_at.not.is.null,sent_at.not.is.null").limit(1);
  if (Array.isArray(out) && out.length) return true;
  const { data: visits } = await db().from("abm_lead_visits").select("id").eq("tenant_id", tenantId).eq("campaign_code", code).limit(1);
  return Array.isArray(visits) && visits.length > 0;
}

export async function deleteCampaign(tenantId: string, id: string): Promise<boolean> {
  try {
    const { data, error } = await db().from("abm_campaigns").delete()
      .eq("tenant_id", tenantId).eq("id", id).select("id");
    return !error && Array.isArray(data) && data.length > 0;
  } catch (err) { warn("deleteCampaign failed", err); return false; }
}

// ── Recipients ───────────────────────────────────────────────────────────────

export async function listRecipients(tenantId: string, campaignId: string): Promise<AbmCampaignRecipient[]> {
  try {
    const { data, error } = await db().from("abm_campaign_recipients").select("*")
      .eq("tenant_id", tenantId).eq("campaign_id", campaignId).order("created_at", { ascending: true });
    if (error || !data) return [];
    return (data as Record<string, unknown>[]).map(mapRecipient);
  } catch (err) { warn("listRecipients failed", err); return []; }
}

/** Add leads to a campaign. Leads already in it are left as they are. Returns how many were new. */
export async function addRecipients(tenantId: string, campaignId: string, leadIds: string[]): Promise<number> {
  if (leadIds.length === 0) return 0;
  try {
    // The leads must be this tenant's: an id from elsewhere is dropped.
    const { data: own } = await db().from("abm_leads").select("id").eq("tenant_id", tenantId).in("id", leadIds);
    const ids = ((own ?? []) as { id: string }[]).map((r) => r.id);
    if (ids.length === 0) return 0;
    const rows = ids.map((leadId) => ({ tenant_id: tenantId, campaign_id: campaignId, lead_id: leadId }));
    const { data, error } = await db().from("abm_campaign_recipients")
      .upsert(rows, { onConflict: "campaign_id,lead_id", ignoreDuplicates: true }).select("id");
    if (error) { warn("addRecipients failed", error.message); return 0; }
    return Array.isArray(data) ? data.length : 0;
  } catch (err) { warn("addRecipients threw", err); return 0; }
}

/** Remove recipients that have not been sent yet (a letter in the post cannot be taken back here). */
export async function removeRecipients(tenantId: string, campaignId: string, recipientIds: string[]): Promise<number> {
  if (recipientIds.length === 0) return 0;
  try {
    const { data, error } = await db().from("abm_campaign_recipients").delete()
      .eq("tenant_id", tenantId).eq("campaign_id", campaignId).in("id", recipientIds)
      .in("status", ["selected", "exported", "failed", "cancelled"]).select("id");
    return !error && Array.isArray(data) ? data.length : 0;
  } catch (err) { warn("removeRecipients failed", err); return 0; }
}

/** Mark recipients as exported to a print file (first export only: a later one keeps the date). */
export async function markExported(tenantId: string, recipientIds: string[]): Promise<void> {
  if (recipientIds.length === 0) return;
  try {
    const now = new Date().toISOString();
    await db().from("abm_campaign_recipients")
      .update({ status: "exported", exported_at: now, updated_at: now })
      .eq("tenant_id", tenantId).in("id", recipientIds).eq("status", "selected");
  } catch (err) { warn("markExported failed", err); }
}

/** Update one recipient's send state (fase 3: print-and-post provider). */
export async function updateRecipient(
  tenantId: string, recipientId: string,
  patch: Partial<Pick<AbmCampaignRecipient, "status" | "sentAt" | "deliveredAt" | "provider" | "providerRef" | "providerStatus" | "costCents" | "error">>,
): Promise<void> {
  const row: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.status         !== undefined) row.status          = patch.status;
  if (patch.sentAt         !== undefined) row.sent_at         = patch.sentAt;
  if (patch.deliveredAt    !== undefined) row.delivered_at    = patch.deliveredAt;
  if (patch.provider       !== undefined) row.provider        = patch.provider;
  if (patch.providerRef    !== undefined) row.provider_ref    = patch.providerRef;
  if (patch.providerStatus !== undefined) row.provider_status = patch.providerStatus;
  if (patch.costCents      !== undefined) row.cost_cents      = patch.costCents;
  if (patch.error          !== undefined) row.error           = patch.error;
  try {
    await db().from("abm_campaign_recipients").update(row).eq("tenant_id", tenantId).eq("id", recipientId);
  } catch (err) { warn("updateRecipient failed", err); }
}

// ── Scans ────────────────────────────────────────────────────────────────────

export interface CampaignVisit { leadId: string; visitedAt: string }

/** Every /go visit with this campaign code, oldest first. */
export async function listCampaignVisits(tenantId: string, code: string): Promise<CampaignVisit[]> {
  try {
    const { data, error } = await db().from("abm_lead_visits").select("lead_id, visited_at")
      .eq("tenant_id", tenantId).eq("campaign_code", code).order("visited_at", { ascending: true }).limit(5000);
    if (error || !data) return [];
    return (data as { lead_id: string; visited_at: string }[]).map((r) => ({ leadId: String(r.lead_id), visitedAt: String(r.visited_at) }));
  } catch (err) { warn("listCampaignVisits failed", err); return []; }
}

// ── Campaign list ────────────────────────────────────────────────────────────

/** Every row of a query, 1000 at a time (PostgREST caps a response at max_rows). */
async function allRows<T>(query: (from: number, to: number) => Promise<{ data: T[] | null; error: unknown }>, cap = 50_000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < cap; from += 1000) {
    const { data, error } = await query(from, from + 999);
    if (error || !data) break;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

/**
 * One row per campaign with its counts, for the campaign list: two queries for
 * the whole tenant instead of one per campaign.
 */
export async function listCampaignSummaries(tenantId: string): Promise<CampaignSummary[]> {
  try {
    const campaigns = await listCampaigns(tenantId);
    if (campaigns.length === 0) return [];
    const codes = campaigns.map((c) => c.code);
    const [recipients, visits] = await Promise.all([
      allRows<Record<string, unknown>>((from, to) => db().from("abm_campaign_recipients")
        .select("campaign_id, status, exported_at, sent_at").eq("tenant_id", tenantId).order("id").range(from, to)),
      allRows<Record<string, unknown>>((from, to) => db().from("abm_lead_visits")
        .select("campaign_code, lead_id, visited_at").eq("tenant_id", tenantId).in("campaign_code", codes).order("id").range(from, to)),
    ]);
    return summarizeCampaigns(
      campaigns,
      recipients.map((r) => ({
        campaignId: String(r.campaign_id),
        status:     (r.status as RecipientStatus) ?? "selected",
        exportedAt: (r.exported_at as string | null) ?? null,
        sentAt:     (r.sent_at as string | null) ?? null,
      })),
      visits.map((v) => ({ code: String(v.campaign_code), leadId: String(v.lead_id), visitedAt: String(v.visited_at) })),
    );
  } catch (err) { warn("listCampaignSummaries failed", err); return []; }
}

// ── Letter context (rules on the site, email and follow-up letters) ─────────

/**
 * The newest printed letter that went out to a lead, as context variables
 * (lib/abm/letters/letter-context.ts). Null when no letter reached them, or on
 * any error: the page then renders as for any known lead.
 */
export async function loadLetterContext(
  tenantId: string, leadId: string, excludeCampaignId?: string | null,
): Promise<LetterContext | null> {
  try {
    const { data, error } = await db().from("abm_campaign_recipients")
      .select("campaign_id, status, exported_at, sent_at, first_scan_at, letter_variant")
      .eq("tenant_id", tenantId).eq("lead_id", leadId).limit(200);
    if (error || !data || data.length === 0) return null;
    const rows: LetterContextRow[] = (data as Record<string, unknown>[]).map((r) => ({
      campaignId:    String(r.campaign_id),
      status:        (r.status as RecipientStatus) ?? "selected",
      exportedAt:    (r.exported_at as string | null) ?? null,
      sentAt:        (r.sent_at as string | null) ?? null,
      firstScanAt:   (r.first_scan_at as string | null) ?? null,
      letterVariant: (r.letter_variant as string | null) ?? null,
    }));
    const ids = [...new Set(rows.map((r) => r.campaignId))];
    const { data: camps } = await db().from("abm_campaigns").select("id, code").eq("tenant_id", tenantId).in("id", ids);
    const codes = new Map(((camps ?? []) as { id: string; code: string }[]).map((c) => [String(c.id), String(c.code)]));
    return letterContextFrom(rows, codes, new Date(), excludeCampaignId);
  } catch (err) { warn("loadLetterContext failed", err); return null; }
}

/**
 * The print shop posted these letters: "In print file" becomes "In the post",
 * with the date they went out. Only letters the tenant prints themselves (no
 * Stannp) and that are in a print file. Returns how many changed.
 */
export async function markPosted(tenantId: string, campaignId: string, recipientIds: string[]): Promise<number> {
  if (recipientIds.length === 0) return 0;
  try {
    const now = new Date().toISOString();
    const { data, error } = await db().from("abm_campaign_recipients")
      .update({ status: "dispatched", sent_at: now, provider: "print-shop", updated_at: now })
      .eq("tenant_id", tenantId).eq("campaign_id", campaignId).in("id", recipientIds.slice(0, 5000))
      .eq("status", "exported").is("provider", null)
      .select("id");
    if (error || !data) return 0;
    return (data as unknown[]).length;
  } catch (err) { warn("markPosted failed", err); return 0; }
}
