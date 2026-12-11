/**
 * ABM letters — sending through Stannp (fase 3): the settings, a batch send,
 * the status sync, the Stannp webhook and the automatic letter when a named
 * lead qualifies.
 *
 * Safety:
 *   - A test send posts nothing and costs nothing (Stannp test mode); it
 *     returns Stannp's own rendering so the admin can check the address window.
 *   - Real letters stop at the monthly cap (all campaigns together).
 *   - The idempotency key is per recipient and address: a double click or a
 *     retry never posts twice; a corrected address gets a fresh attempt.
 *   - Only letters that may go out (letter-core: active, address, not
 *     unsubscribed) and that were not sent before.
 */

import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { getDb }  from "@/data/db";
import { logger } from "@/lib/logger";
import { encryptSecret, decryptSecret } from "@/lib/email-crypto";
import { loadCampaignLetters } from "./campaign-letters";
import { updateRecipient, type RecipientStatus } from "./campaign-store";
import type { CampaignLetter } from "./letter-core";
import { getLetterSettings, getResolvedLetterStyle, letterTextsForCampaign, listLetterVariants, renderLetter } from "./letter-texts";
import { withPdfRenderer } from "./letter-pdf";
import { setLetterVariants } from "./letter-results";
import { autoSendCampaigns } from "./letter-funnel";

export { autoSendCampaigns } from "./letter-funnel";
import {
  stannpCreateLetter, stannpGetLetter, stannpCancelLetter, stannpBalance, mapStannpStatus,
  type StannpRecipient,
} from "./stannp";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function db(): any { return getDb() as any; }

function warn(what: string, err: unknown): void {
  logger.warn(`[abm-letters] ${what}`, { err: err instanceof Error ? err.message : String(err) });
}

export const LETTER_BUCKET = "abm-letters";
const SENDABLE: RecipientStatus[] = ["selected", "exported", "failed"];
const IN_TRANSIT: RecipientStatus[] = ["queued", "printing", "dispatched"];

// ── Settings ─────────────────────────────────────────────────────────────────

export interface SendingSettings {
  stannpConfigured:  boolean;
  webhookConfigured: boolean;
  monthlyCap:        number;
  autoEnabled:       boolean;
  autoCampaignId:    string | null;
  autoMinScore:      number;
}

const DEFAULT_SENDING: SendingSettings = {
  stannpConfigured: false, webhookConfigured: false, monthlyCap: 50,
  autoEnabled: false, autoCampaignId: null, autoMinScore: 70,
};

async function readRow(tenantId: string): Promise<Record<string, unknown> | null> {
  try {
    const { data, error } = await db().from("abm_settings")
      .select("stannp_api_key, stannp_webhook_secret, letter_monthly_cap, letter_auto_enabled, letter_auto_campaign_id, letter_auto_min_score")
      .eq("tenant_id", tenantId).maybeSingle();
    return error ? null : (data as Record<string, unknown> | null);
  } catch { return null; }
}

export async function getSendingSettings(tenantId: string): Promise<SendingSettings> {
  const r = await readRow(tenantId);
  if (!r) return { ...DEFAULT_SENDING };
  return {
    stannpConfigured:  typeof r.stannp_api_key === "string" && r.stannp_api_key.length > 0,
    webhookConfigured: typeof r.stannp_webhook_secret === "string" && r.stannp_webhook_secret.length > 0,
    monthlyCap:        typeof r.letter_monthly_cap === "number" ? r.letter_monthly_cap : 50,
    autoEnabled:       r.letter_auto_enabled === true,
    autoCampaignId:    (r.letter_auto_campaign_id as string | null) ?? null,
    autoMinScore:      typeof r.letter_auto_min_score === "number" ? r.letter_auto_min_score : 70,
  };
}

async function upsertSettings(tenantId: string, fields: Record<string, unknown>): Promise<boolean> {
  try {
    const { error } = await db().from("abm_settings")
      .upsert({ tenant_id: tenantId, ...fields, updated_at: new Date().toISOString() }, { onConflict: "tenant_id" });
    return !error;
  } catch (err) { warn("save sending settings failed", err); return false; }
}

export async function saveSendingSettings(
  tenantId: string, s: Pick<SendingSettings, "monthlyCap" | "autoEnabled" | "autoCampaignId" | "autoMinScore">,
): Promise<boolean> {
  if (s.autoCampaignId) {
    const { data: own } = await db().from("abm_campaigns").select("id").eq("tenant_id", tenantId).eq("id", s.autoCampaignId).maybeSingle();
    if (!own) return false;
  }
  return upsertSettings(tenantId, {
    letter_monthly_cap:      Math.max(0, Math.min(10_000, Math.round(s.monthlyCap))),
    letter_auto_enabled:     s.autoEnabled && !!s.autoCampaignId,
    letter_auto_campaign_id: s.autoCampaignId,
    letter_auto_min_score:   Math.max(0, Math.min(100, Math.round(s.autoMinScore))),
  });
}

/** Store (encrypted) or clear the Stannp API key. */
export async function setStannpApiKey(tenantId: string, key: string | null): Promise<boolean> {
  const k = key?.trim();
  return upsertSettings(tenantId, { stannp_api_key: k ? encryptSecret(k) : null });
}

/** A fresh webhook secret: stored encrypted, returned once for Stannp's settings page. */
export async function generateStannpWebhookSecret(tenantId: string): Promise<string | null> {
  const secret = randomBytes(24).toString("base64url");
  return (await upsertSettings(tenantId, { stannp_webhook_secret: encryptSecret(secret) })) ? secret : null;
}

function decrypt(stored: unknown): string | null {
  if (typeof stored !== "string" || !stored) return null;
  try { return decryptSecret(stored) || null; } catch { return null; }
}

export async function getStannpApiKey(tenantId: string): Promise<string | null> {
  return decrypt((await readRow(tenantId))?.stannp_api_key);
}

export async function getStannpWebhookSecret(tenantId: string): Promise<string | null> {
  return decrypt((await readRow(tenantId))?.stannp_webhook_secret);
}

export async function getStannpBalance(tenantId: string): Promise<string | null> {
  const key = await getStannpApiKey(tenantId);
  if (!key) return null;
  try { return await stannpBalance(key); } catch (err) { warn("balance failed", err); return null; }
}

// ── The monthly cap ──────────────────────────────────────────────────────────

/** Start of the current calendar month in Amsterdam, as an ISO string. */
export function monthStartIso(now = new Date()): string {
  const [y, m] = now.toLocaleDateString("en-CA", { timeZone: "Europe/Amsterdam" }).split("-").map(Number);
  // Midnight Amsterdam ≈ 22:00 or 23:00 UTC the day before; take the earlier one.
  return new Date(Date.UTC(y, m - 1, 1) - 2 * 3600_000).toISOString();
}

export async function realLettersThisMonth(tenantId: string): Promise<number> {
  try {
    const { count } = await db().from("abm_campaign_recipients").select("id", { count: "exact", head: true })
      // Every letter a service printed and posted this month: Stannp and Print.one share the cap.
      .eq("tenant_id", tenantId).in("provider", ["stannp", "printone"]).gte("sent_at", monthStartIso());
    return typeof count === "number" ? count : 0;
  } catch { return 0; }
}

// ── Sending ──────────────────────────────────────────────────────────────────

/** Pure: Stannp's recipient from a letter. Exported for the tests. */
export function stannpRecipientOf(letter: CampaignLetter): StannpRecipient {
  const p = letter.lead!.profile;
  const a = letter.address!;
  const first = (p.firstName || p.name?.split(/\s+/)[0] || "").trim();
  const last  = (p.name && first && p.name.startsWith(first) ? p.name.slice(first.length) : p.name && !first ? p.name : "").trim();
  return {
    firstName: first,
    lastName:  last,
    company:   (p.company ?? "").trim(),
    address1:  a.street,
    city:      a.city,
    postcode:  a.postalCode,
    country:   a.country,
  };
}

/** Pure: one key per recipient and address, so a retry never posts twice. */
export function idempotencyKeyFor(recipientId: string, r: StannpRecipient, test: boolean): string {
  const h = createHash("sha256").update(JSON.stringify(r)).digest("hex").slice(0, 16);
  return test ? `mc-test-${recipientId}-${Date.now()}` : `mc-${recipientId}-${h}`;
}

export interface SendResult {
  sent:      number;
  failed:    number;
  /** Letters that could have gone but did not fit under the monthly cap. */
  overCap:   number;
  /** Letters still waiting (time ran out); call again. */
  remaining: number;
  errors:    string[];
  /** Test sends: Stannp's sample PDF and the price. */
  tests:     { recipientId: string; pdfUrl: string | null; costCents: number | null }[];
}

export async function sendCampaignLetters(tenantId: string, campaignId: string, opts: {
  test:          boolean;
  recipientIds?: string[];
  /** Most letters in this call. */
  limit?:        number;
  /** Stop starting new letters after this moment (ms since epoch). */
  deadline?:     number;
  /** Only the automatic ones (the nightly job). */
  autoOnly?:     boolean;
}): Promise<SendResult> {
  const out: SendResult = { sent: 0, failed: 0, overCap: 0, remaining: 0, errors: [], tests: [] };
  const key = await getStannpApiKey(tenantId);
  if (!key) { out.errors.push("Stannp is not connected."); return out; }
  const data = await loadCampaignLetters(tenantId, campaignId);
  if (!data) { out.errors.push("Campaign not found."); return out; }

  let auto: Set<string> | null = null;
  if (opts.autoOnly) {
    const { data: rows } = await db().from("abm_campaign_recipients").select("id").eq("tenant_id", tenantId).eq("campaign_id", campaignId).eq("auto", true);
    auto = new Set(((rows ?? []) as { id: string }[]).map((r) => r.id));
  }
  let queue = data.letters.filter((l) =>
    !l.skip && SENDABLE.includes(l.recipient.status)
    && (!opts.recipientIds || opts.recipientIds.includes(l.recipient.id))
    && (!auto || auto.has(l.recipient.id)));

  if (opts.test) {
    queue = queue.slice(0, Math.min(opts.limit ?? 1, 3));
  } else {
    const settings = await getSendingSettings(tenantId);
    const room = Math.max(0, settings.monthlyCap - await realLettersThisMonth(tenantId));
    if (queue.length > room) { out.overCap = queue.length - room; queue = queue.slice(0, room); }
  }
  const limit = opts.limit ?? 15;
  if (queue.length > limit) { out.remaining = queue.length - limit; queue = queue.slice(0, limit); }
  if (queue.length === 0) return out;

  const [variants, settings, style] = await Promise.all([listLetterVariants(tenantId), getLetterSettings(tenantId), getResolvedLetterStyle(tenantId)]);
  const texts = await letterTextsForCampaign(tenantId, { ...data, letters: queue }, variants);
  const sentVariants = new Map<string, string>();

  await withPdfRenderer(async (renderPdf) => {
    for (const [i, letter] of queue.entries()) {
      if (opts.deadline && Date.now() > opts.deadline) { out.remaining += queue.length - i; break; }
      const rid = letter.recipient.id;
      try {
        const html = await renderLetter(tenantId, data, letter, { settings, style, texts: texts.get(rid) });
        const pdf  = await renderPdf(html);
        const path = `${tenantId}/${campaignId}/${rid}${opts.test ? "-test" : ""}.pdf`;
        const bucket = db().storage.from(LETTER_BUCKET);
        const up = await bucket.upload(path, pdf, { contentType: "application/pdf", upsert: true });
        if (up.error) throw new Error(`upload: ${up.error.message}`);
        const signed = await bucket.createSignedUrl(path, 3600);
        if (signed.error || !signed.data?.signedUrl) throw new Error("no signed link");
        const recipient = stannpRecipientOf(letter);
        let res: Awaited<ReturnType<typeof stannpCreateLetter>>;
        try {
          res = await stannpCreateLetter({
            apiKey: key, fileUrl: signed.data.signedUrl, recipient, test: opts.test,
            tags: ["mister-chameleon", data.campaign.code], idempotencyKey: idempotencyKeyFor(rid, recipient, opts.test),
          });
        } finally {
          // Stannp fetches the PDF while creating the letter. Keep no copy of a
          // name and address longer than needed.
          await bucket.remove([path]).catch(() => undefined);
        }
        if (opts.test) {
          out.tests.push({ recipientId: rid, pdfUrl: res.pdfUrl, costCents: res.costCents });
        } else {
          await updateRecipient(tenantId, rid, {
            status: mapStannpStatus(res.status) ?? "queued", sentAt: new Date().toISOString(),
            provider: "stannp", providerRef: res.id, providerStatus: res.status || "received",
            costCents: res.costCents, error: null,
          });
          const v = texts.get(rid)?.variant;
          if (v) sentVariants.set(rid, v);
        }
        out.sent++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        out.failed++;
        out.errors.push(`${letter.lead?.profile.company || letter.lead?.profile.name || rid}: ${msg}`);
        if (!opts.test) await updateRecipient(tenantId, rid, { status: "failed", error: msg.slice(0, 300) });
      }
    }
  });
  if (sentVariants.size) await setLetterVariants(tenantId, sentVariants);
  return out;
}

/** Cancel a real letter that Stannp has not started printing yet. */
export async function cancelLetter(tenantId: string, recipientId: string): Promise<{ ok: boolean; error?: string }> {
  const key = await getStannpApiKey(tenantId);
  if (!key) return { ok: false, error: "Stannp is not connected." };
  const { data } = await db().from("abm_campaign_recipients").select("provider, provider_ref, status")
    .eq("tenant_id", tenantId).eq("id", recipientId).maybeSingle();
  if (!data?.provider_ref || data.provider !== "stannp") return { ok: false, error: "This letter was not sent through Stannp." };
  try {
    const ok = await stannpCancelLetter(key, String(data.provider_ref));
    if (ok) await updateRecipient(tenantId, recipientId, { status: "cancelled", providerStatus: "cancelled" });
    return ok ? { ok } : { ok, error: "Stannp could not cancel it (printing may have started)." };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

// ── Status: webhook and nightly sync ─────────────────────────────────────────

async function applyStatus(tenantId: string, recipientId: string, current: RecipientStatus, stannpStatus: string): Promise<boolean> {
  const next = mapStannpStatus(stannpStatus);
  if (!next || next === current) return false;
  await updateRecipient(tenantId, recipientId, {
    status: next, providerStatus: stannpStatus,
    ...(next === "delivered" ? { deliveredAt: new Date().toISOString() } : {}),
  });
  return true;
}

/** Apply a Stannp webhook (mailpiece_status) for one tenant. Returns how many letters changed. */
export async function applyStannpWebhook(tenantId: string, payload: unknown): Promise<number> {
  const p = (payload ?? {}) as { event?: string; mailpieces?: unknown[] };
  if (p.event !== "mailpiece_status" || !Array.isArray(p.mailpieces)) return 0;
  let changed = 0;
  for (const m of p.mailpieces) {
    const mp = (m ?? {}) as { id?: unknown; status?: unknown };
    if (mp.id === undefined || typeof mp.status !== "string") continue;
    const { data } = await db().from("abm_campaign_recipients").select("id, status")
      .eq("tenant_id", tenantId).eq("provider", "stannp").eq("provider_ref", String(mp.id)).maybeSingle();
    if (data && await applyStatus(tenantId, String(data.id), data.status as RecipientStatus, mp.status)) changed++;
  }
  return changed;
}

/** Poll Stannp for letters in transit (for tenants without the webhook, and as a net). */
export async function syncLetterStatuses(deadline: number, max = 200): Promise<{ checked: number; changed: number }> {
  const { data } = await db().from("abm_campaign_recipients")
    .select("id, tenant_id, status, provider_ref, updated_at")
    .eq("provider", "stannp").in("status", IN_TRANSIT)
    .order("updated_at", { ascending: true }).limit(max);
  const rows = (data ?? []) as { id: string; tenant_id: string; status: RecipientStatus; provider_ref: string | null }[];
  const keys = new Map<string, string | null>();
  let checked = 0, changed = 0;
  for (const r of rows) {
    if (Date.now() > deadline) break;
    if (!r.provider_ref) continue;
    if (!keys.has(r.tenant_id)) keys.set(r.tenant_id, await getStannpApiKey(r.tenant_id));
    const key = keys.get(r.tenant_id);
    if (!key) continue;
    try {
      const l = await stannpGetLetter(key, r.provider_ref);
      checked++;
      if (await applyStatus(r.tenant_id, r.id, r.status, l.status)) changed++;
      else await updateRecipient(r.tenant_id, r.id, {}); // touch updated_at: next run checks the others first
    } catch (err) { warn("status sync failed for one letter", err); }
  }
  return { checked, changed };
}

// ── Automatic letters ────────────────────────────────────────────────────────
//
// queueAutoLetter (lib/abm/letters/auto-queue.ts) puts a qualifying lead on
// the automatic campaign; the nightly job below sends it.

export { queueAutoLetter } from "./auto-queue";

/**
 * Nightly: send the queued automatic letters (a lead that just qualified, a
 * follow-up letter) of every tenant with Stannp connected. Only the letters
 * put there automatically: the ones the tenant added by hand wait for them.
 */
export async function sendAutoLetters(deadline: number): Promise<{ sent: number; failed: number }> {
  let { data, error } = await db().from("abm_settings")
    .select("tenant_id, letter_auto_enabled, letter_auto_campaign_id, letter_followup_mode, letter_followup_campaign_id, letter_noscan_enabled, letter_noscan_campaign_id")
    .not("stannp_api_key", "is", null);
  if (error) {
    // Before migration 209: only the automatic campaign.
    ({ data, error } = await db().from("abm_settings").select("tenant_id, letter_auto_enabled, letter_auto_campaign_id").not("stannp_api_key", "is", null));
  }
  let sent = 0, failed = 0;
  for (const row of (data ?? []) as Record<string, unknown>[]) {
    for (const campaignId of autoSendCampaigns(row)) {
      if (Date.now() > deadline) return { sent, failed };
      const tenantId = String(row.tenant_id);
      const r = await sendCampaignLetters(tenantId, campaignId, { test: false, autoOnly: true, limit: 10, deadline });
      sent += r.sent; failed += r.failed;
      if (r.errors.length) logger.warn("[abm-letters] auto send errors", { tenantId, errors: r.errors.slice(0, 5) });
    }
  }
  return { sent, failed };
}
