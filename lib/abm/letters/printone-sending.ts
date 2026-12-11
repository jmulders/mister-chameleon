/**
 * ABM letters — sending through the tenant's own Print.one account (server).
 * The client and the pure parts are printone.ts. Migration 213.
 *
 * Connect: the API key is checked by listing the account's campaigns, then
 * stored encrypted. The tenant picks a Print.one campaign whose product for
 * the Netherlands is Letter A4. Our letter design is added to it once (and
 * again after a template change). A test letter is a free draft item whose
 * PDF preview comes back, after which the draft is cancelled. Sending adds an
 * item per letter within the monthly cap (shared with Stannp).
 */

import "server-only";

import QRCode from "qrcode";
import { getDb }  from "@/data/db";
import { logger } from "@/lib/logger";
import { encryptSecret, decryptSecret } from "@/lib/email-crypto";
import { loadCampaignLetters } from "./campaign-letters";
import { updateRecipient, type RecipientStatus } from "./campaign-store";
import type { CampaignLetter } from "./letter-core";
import { getLetterSettings, letterTextsForCampaign } from "./letter-texts";
import { letterTextsFor, DEFAULT_LETTER, privacyLine, letterDate } from "./letter-template";
import { setLetterVariants } from "./letter-results";
import { getSendingSettings, realLettersThisMonth } from "./letter-sending";
import {
  PRINTONE_DESIGN_VERSION, PrintoneError,
  printoneListCampaigns, printoneGetCampaign, printoneCampaignProblem, printoneCreateLetterDesign,
  printoneAddItem, printoneGetItem, printoneCancelItem, printoneItemPreview, mapPrintoneStatus,
  letterMergeVariables, printoneRecipientOf,
  type PrintoneCampaign,
} from "./printone";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function db(): any { return getDb() as any; }

function warn(what: string, err: unknown): void {
  logger.warn(`[abm-printone] ${what}`, { err: err instanceof Error ? err.message : String(err) });
}

export const PRINTONE_PROVIDER = "printone";
const SENDABLE: RecipientStatus[] = ["selected", "exported", "failed"];
const IN_TRANSIT: RecipientStatus[] = ["queued", "printing", "dispatched"];

interface Row { key: string | null; campaignId: string | null; designId: string | null; designVersion: number | null }

async function readRow(tenantId: string): Promise<Row> {
  try {
    const { data } = await db().from("abm_settings")
      .select("printone_api_key, printone_campaign_id, printone_design_id, printone_design_version")
      .eq("tenant_id", tenantId).maybeSingle();
    let key: string | null = null;
    if (typeof data?.printone_api_key === "string" && data.printone_api_key) {
      try { key = decryptSecret(data.printone_api_key) || null; } catch { key = null; }
    }
    return {
      key,
      campaignId:    (data?.printone_campaign_id as string | null) ?? null,
      designId:      (data?.printone_design_id as string | null) ?? null,
      designVersion: typeof data?.printone_design_version === "number" ? data.printone_design_version : null,
    };
  } catch { return { key: null, campaignId: null, designId: null, designVersion: null }; }
}

async function save(tenantId: string, fields: Record<string, unknown>): Promise<boolean> {
  const { error } = await db().from("abm_settings")
    .upsert({ tenant_id: tenantId, ...fields, updated_at: new Date().toISOString() }, { onConflict: "tenant_id" });
  if (error) warn("save failed", error);
  return !error;
}

function reason(err: unknown): string {
  if (err instanceof PrintoneError) {
    if (err.status === 401 || err.status === 403) return "Print.one did not accept the API key.";
    return `Print.one: ${err.message}`;
  }
  return err instanceof Error ? err.message : String(err);
}

// ── Connecting ───────────────────────────────────────────────────────────────

export interface PrintoneInfo {
  connected:   boolean;
  campaignId:  string | null;
  /** The account's campaigns (only when connected and reachable). */
  campaigns:   PrintoneCampaign[];
  /** Why the chosen campaign cannot take our letters, or null. */
  problem:     string | null;
  error:       string | null;
}

export async function getPrintoneInfo(tenantId: string): Promise<PrintoneInfo> {
  const row = await readRow(tenantId);
  if (!row.key) return { connected: false, campaignId: null, campaigns: [], problem: null, error: null };
  try {
    const campaigns = await printoneListCampaigns(row.key);
    const chosen = campaigns.find((c) => c.id === row.campaignId) ?? null;
    return {
      connected: true, campaignId: row.campaignId, campaigns,
      problem: row.campaignId ? (chosen ? printoneCampaignProblem(chosen) : "The chosen Print.one campaign no longer exists.") : null,
      error: null,
    };
  } catch (err) {
    return { connected: true, campaignId: row.campaignId, campaigns: [], problem: null, error: reason(err) };
  }
}

/** Check the key with Print.one, then store it encrypted. */
export async function connectPrintone(tenantId: string, key: string): Promise<{ ok: boolean; error?: string }> {
  const k = key.trim();
  if (!k) return { ok: false, error: "Paste the API key." };
  try {
    await printoneListCampaigns(k);
  } catch (err) {
    return { ok: false, error: reason(err) };
  }
  const ok = await save(tenantId, { printone_api_key: encryptSecret(k) });
  return ok ? { ok } : { ok, error: "Could not save the key. Run migration 213 first?" };
}

export async function disconnectPrintone(tenantId: string): Promise<boolean> {
  return save(tenantId, { printone_api_key: null, printone_campaign_id: null, printone_design_id: null, printone_design_version: null });
}

/** Pick the Print.one campaign the letters go to. Another campaign needs a new design. */
export async function choosePrintoneCampaign(tenantId: string, campaignId: string): Promise<{ ok: boolean; error?: string }> {
  const row = await readRow(tenantId);
  if (!row.key) return { ok: false, error: "Connect Print.one first." };
  try {
    const c = await printoneGetCampaign(row.key, campaignId);
    const problem = printoneCampaignProblem(c);
    if (problem) return { ok: false, error: problem };
  } catch (err) { return { ok: false, error: reason(err) }; }
  const same = campaignId === row.campaignId;
  return (await save(tenantId, { printone_campaign_id: campaignId, ...(same ? {} : { printone_design_id: null, printone_design_version: null }) }))
    ? { ok: true } : { ok: false, error: "Could not save." };
}

/** Our design in the campaign: made once, and again after a template change. */
async function ensureDesign(tenantId: string, row: Row): Promise<void> {
  if (row.designId && row.designVersion === PRINTONE_DESIGN_VERSION) return;
  const id = await printoneCreateLetterDesign(row.key!, row.campaignId!);
  await save(tenantId, { printone_design_id: id, printone_design_version: PRINTONE_DESIGN_VERSION });
}

// ── Letters ──────────────────────────────────────────────────────────────────

/** One letter as a Print.one item: recipient and merge variables (texts, QR code). Also used for Mister Chameleon print. */
export async function printoneItemFor(letter: CampaignLetter, texts: ReturnType<typeof letterTextsFor>, settings: Awaited<ReturnType<typeof getLetterSettings>>) {
  const png = await QRCode.toBuffer(letter.links!.purl, { errorCorrectionLevel: "M", margin: 2, type: "png", width: 600 });
  return {
    recipient: printoneRecipientOf(letter.lead!.profile, letter.address!),
    mergeVariables: letterMergeVariables({
      texts, sender: settings.sender, signature: settings.signature,
      privacy: privacyLine(settings, letter.lead!.profile), date: letterDate(),
      qrImage: `data:image/png;base64,${png.toString("base64")}`,
    }),
  };
}

async function ready(tenantId: string): Promise<{ ok: true; row: Row } | { ok: false; error: string }> {
  const row = await readRow(tenantId);
  if (!row.key) return { ok: false, error: "Print.one is not connected." };
  if (!row.campaignId) return { ok: false, error: "Pick the Print.one campaign first." };
  try { await ensureDesign(tenantId, row); } catch (err) { return { ok: false, error: `Could not add the letter design: ${reason(err)}` }; }
  return { ok: true, row: await readRow(tenantId) };
}

/**
 * A free test: the first letter that may go out, as a draft item, its PDF
 * preview, and the draft cancelled again. Nothing is printed.
 */
export async function printoneTestLetter(tenantId: string, campaignId: string): Promise<{ ok: true; pdf: Uint8Array } | { ok: false; error: string }> {
  const r = await ready(tenantId);
  if (!r.ok) return r;
  const data = await loadCampaignLetters(tenantId, campaignId);
  const letter = data?.letters.find((l) => !l.skip && SENDABLE.includes(l.recipient.status));
  if (!data || !letter) return { ok: false, error: "No letter in this campaign may go out yet." };
  const texts = (await letterTextsForCampaign(tenantId, { ...data, letters: [letter] })).get(letter.recipient.id)
    ?? letterTextsFor(DEFAULT_LETTER, letter.lead!.profile, letter.links!);
  try {
    const item = await printoneAddItem(r.row.key!, r.row.campaignId!, { ...(await printoneItemFor(letter, texts, await getLetterSettings(tenantId))), draft: true });
    try {
      // A preview can take a moment to render.
      let pdf: Uint8Array | null = null;
      for (let i = 0; i < 4 && !pdf; i++) {
        try { pdf = await printoneItemPreview(r.row.key!, r.row.campaignId!, item.id); }
        catch (err) { if (i === 3) throw err; await new Promise((res) => setTimeout(res, 2000)); }
      }
      return { ok: true, pdf: pdf! };
    } finally {
      await printoneCancelItem(r.row.key!, r.row.campaignId!, item.id).catch((err) => warn("cancel test draft failed", err));
    }
  } catch (err) { return { ok: false, error: reason(err) }; }
}

export interface PrintoneSendResult { sent: number; failed: number; overCap: number; remaining: number; errors: string[] }

/** Send the letters that may go out (or the given ones) as Print.one items, within the monthly cap. */
export async function sendPrintoneLetters(tenantId: string, campaignId: string, opts: { recipientIds?: string[]; limit?: number; deadline?: number } = {}): Promise<PrintoneSendResult> {
  const out: PrintoneSendResult = { sent: 0, failed: 0, overCap: 0, remaining: 0, errors: [] };
  const r = await ready(tenantId);
  if (!r.ok) { out.errors.push(r.error); return out; }
  const data = await loadCampaignLetters(tenantId, campaignId);
  if (!data) { out.errors.push("Campaign not found."); return out; }
  let queue = data.letters.filter((l) => !l.skip && SENDABLE.includes(l.recipient.status) && (!opts.recipientIds || opts.recipientIds.includes(l.recipient.id)));
  const room = Math.max(0, (await getSendingSettings(tenantId)).monthlyCap - await realLettersThisMonth(tenantId));
  if (queue.length > room) { out.overCap = queue.length - room; queue = queue.slice(0, room); }
  const limit = opts.limit ?? 25;
  if (queue.length > limit) { out.remaining = queue.length - limit; queue = queue.slice(0, limit); }
  if (queue.length === 0) return out;

  const [texts, settings] = await Promise.all([letterTextsForCampaign(tenantId, { ...data, letters: queue }), getLetterSettings(tenantId)]);
  const variants = new Map<string, string>();
  for (const [i, letter] of queue.entries()) {
    if (opts.deadline && Date.now() > opts.deadline) { out.remaining += queue.length - i; break; }
    const rid = letter.recipient.id;
    const t = texts.get(rid) ?? letterTextsFor(DEFAULT_LETTER, letter.lead!.profile, letter.links!);
    try {
      const item = await printoneAddItem(r.row.key!, r.row.campaignId!, { ...(await printoneItemFor(letter, t, settings)), draft: false });
      await updateRecipient(tenantId, rid, {
        status: mapPrintoneStatus(item.status, item.friendlyStatus) ?? "queued", sentAt: new Date().toISOString(),
        provider: PRINTONE_PROVIDER, providerRef: item.id, providerStatus: item.friendlyStatus || item.status || "created", error: null,
      });
      variants.set(rid, t.variant);
      out.sent++;
    } catch (err) {
      const msg = reason(err);
      out.failed++;
      out.errors.push(`${letter.lead?.profile.company || letter.lead?.profile.name || rid}: ${msg}`);
      await updateRecipient(tenantId, rid, { status: "failed", error: msg.slice(0, 300) });
    }
  }
  if (variants.size) await setLetterVariants(tenantId, variants);
  return out;
}

/** Cancel a letter Print.one has not started on. */
export async function cancelPrintoneLetter(tenantId: string, recipientId: string): Promise<{ ok: boolean; error?: string }> {
  const row = await readRow(tenantId);
  if (!row.key || !row.campaignId) return { ok: false, error: "Print.one is not connected." };
  const { data } = await db().from("abm_campaign_recipients").select("provider, provider_ref")
    .eq("tenant_id", tenantId).eq("id", recipientId).maybeSingle();
  if (data?.provider !== PRINTONE_PROVIDER || !data.provider_ref) return { ok: false, error: "This letter was not sent through Print.one." };
  try {
    await printoneCancelItem(row.key, row.campaignId, String(data.provider_ref));
    await updateRecipient(tenantId, recipientId, { status: "cancelled", providerStatus: "cancelled" });
    return { ok: true };
  } catch (err) { return { ok: false, error: `Print.one could not cancel it (printing may have started). ${reason(err)}` }; }
}

/** Nightly: ask Print.one how letters in transit are doing. */
export async function syncPrintoneStatuses(deadline: number, max = 200): Promise<{ checked: number; changed: number }> {
  const { data } = await db().from("abm_campaign_recipients")
    .select("id, tenant_id, status, provider_ref")
    .eq("provider", PRINTONE_PROVIDER).in("status", IN_TRANSIT)
    .order("updated_at", { ascending: true }).limit(max);
  const rows = (data ?? []) as { id: string; tenant_id: string; status: RecipientStatus; provider_ref: string | null }[];
  const settings = new Map<string, Row>();
  let checked = 0, changed = 0;
  for (const r of rows) {
    if (Date.now() > deadline) break;
    if (!r.provider_ref) continue;
    if (!settings.has(r.tenant_id)) settings.set(r.tenant_id, await readRow(r.tenant_id));
    const s = settings.get(r.tenant_id)!;
    if (!s.key || !s.campaignId) continue;
    try {
      const item = await printoneGetItem(s.key, s.campaignId, r.provider_ref);
      checked++;
      const next = mapPrintoneStatus(item.status, item.friendlyStatus);
      if (next && next !== r.status) {
        await updateRecipient(r.tenant_id, r.id, { status: next, providerStatus: item.friendlyStatus || item.status, ...(next === "delivered" ? { deliveredAt: new Date().toISOString() } : {}) });
        changed++;
      } else {
        await updateRecipient(r.tenant_id, r.id, { providerStatus: item.friendlyStatus || item.status }); // also moves it to the back of the queue
      }
    } catch (err) { warn("status sync failed for one letter", err); }
  }
  return { checked, changed };
}
