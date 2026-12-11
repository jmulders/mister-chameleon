"use server";

/**
 * Tenant Workspace › Content › Letters — Server Actions
 *
 * Letter campaigns with a personal QR code per lead (lib/abm/letters).
 * Every action checks the admin may work on this tenant, and every store call
 * is scoped to it.
 */

import { revalidatePath }      from "next/cache";
import { requireTenantAction } from "@/lib/admin-auth/action-guard";
import {
  listCampaigns, createCampaign, deleteCampaign, addRecipients, removeRecipients, renameCampaign, campaignCodeInUse,
  listCampaignVisits, listCampaignSummaries, markPosted, type AbmCampaign, type RecipientStatus,
} from "@/lib/abm/letters/campaign-store";
import type { CampaignSummary } from "@/lib/abm/letters/letter-lists";
import { loadCampaignLetters, SKIP_LABELS } from "@/lib/abm/letters/campaign-letters";
import { printableLetters } from "@/lib/abm/letters/letter-core";
import { getPrintService, listPrintOrders, placePrintOrder, cancelPrintOrder, type PlaceOrderResult } from "@/lib/abm/letters/print-service";
import type { PrintOrder } from "@/lib/abm/letters/print-orders";
import { autoAssignPrintShop } from "@/lib/abm/letters/print-shop-service";
import {
  getPrintoneInfo, connectPrintone, disconnectPrintone, choosePrintoneCampaign, sendPrintoneLetters, cancelPrintoneLetter,
  type PrintoneInfo, type PrintoneSendResult,
} from "@/lib/abm/letters/printone-sending";
import { getDb } from "@/data/db";

/** Who prints and posts a letter: "stannp", "printone", … or null. */
async function letterProvider(tenantId: string, recipientId: string): Promise<string | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data } = await (getDb() as any).from("abm_campaign_recipients").select("provider").eq("tenant_id", tenantId).eq("id", recipientId).maybeSingle();
  return (data?.provider as string | null) ?? null;
}
import { getCreditBalance } from "@/lib/billing/billing-store";
import {
  listLetterVariants, saveLetterVariant, deleteLetterVariant, getLetterSettings, saveLetterSettings,
  getLetterStyle, saveLetterStyle, getTenantBrand,
  type LetterVariantInput,
} from "@/lib/abm/letters/letter-texts";
import { letterStyleFromRow, type LetterStyle, type TenantBrand } from "@/lib/abm/letters/letter-design";
import type { LetterVariant, LetterSettings } from "@/lib/abm/letters/letter-template";
import { validateRuleCondition } from "@/decision/rules/stored-rule";
import {
  getSendingSettings, saveSendingSettings, setStannpApiKey, generateStannpWebhookSecret,
  getStannpBalance, realLettersThisMonth, sendCampaignLetters, cancelLetter,
  type SendingSettings, type SendResult,
} from "@/lib/abm/letters/letter-sending";
import { stannpBalance } from "@/lib/abm/letters/stannp";
import { resolvePublicBaseUrl } from "@/lib/base-url";
import {
  getCampaignResults, getFollowUpSettings, saveFollowUpSettings, getScanAlertEmails, saveScanAlertEmails,
  type CampaignResults, type FollowUpSettings,
} from "@/lib/abm/letters/letter-results";

const path = (tenantId: string) => `/admin/tenants/${tenantId}/content/letters`;

export async function listCampaignsAction(tenantId: string): Promise<AbmCampaign[]> {
  await requireTenantAction(tenantId);
  return listCampaigns(tenantId);
}

/** One row per campaign with its counts, for the campaign list. */
export async function listCampaignSummariesAction(tenantId: string): Promise<CampaignSummary[]> {
  await requireTenantAction(tenantId);
  return listCampaignSummaries(tenantId);
}

export async function createCampaignAction(
  tenantId: string, name: string, code: string,
): Promise<{ ok: true; campaign: AbmCampaign } | { ok: false; error: string }> {
  await requireTenantAction(tenantId);
  const res = await createCampaign(tenantId, name, code);
  if (res.ok) revalidatePath(path(tenantId));
  return res;
}

export async function renameCampaignAction(
  tenantId: string, campaignId: string, name: string, code: string | null,
): Promise<{ ok: true; campaign: AbmCampaign } | { ok: false; error: string }> {
  await requireTenantAction(tenantId);
  const res = await renameCampaign(tenantId, campaignId, name, code);
  if (res.ok) revalidatePath(path(tenantId));
  return res;
}

export async function deleteCampaignAction(tenantId: string, campaignId: string): Promise<{ ok: boolean }> {
  await requireTenantAction(tenantId);
  const ok = await deleteCampaign(tenantId, campaignId);
  revalidatePath(path(tenantId));
  return { ok };
}

export interface CampaignRow {
  recipientId:    string;
  leadId:         string;
  name:           string;
  company:        string;
  status:         RecipientStatus;
  /** Why no letter may go out, in words, or null. */
  problem:        string | null;
  exportedAt:     string | null;
  sentAt:         string | null;
  deliveredAt:    string | null;
  providerStatus: string | null;
  /** stannp, print-shop (the tenant's own) or mc-print (Mister Chameleon), or null. */
  provider:       string | null;
  error:          string | null;
  scans:          number;
  firstScanAt:    string | null;
  link:           string | null;
}

export interface CampaignDetail {
  campaign:   AbmCampaign;
  rows:       CampaignRow[];
  /** Letters went out or someone visited with the code: the code can no longer change. */
  codeLocked: boolean;
}

export async function getCampaignDetailAction(tenantId: string, campaignId: string): Promise<CampaignDetail | null> {
  await requireTenantAction(tenantId);
  const data = await loadCampaignLetters(tenantId, campaignId);
  if (!data) return null;
  const visits = await listCampaignVisits(tenantId, data.campaign.code);
  const byLead = new Map<string, { n: number; first: string }>();
  for (const v of visits) {
    const cur = byLead.get(v.leadId);
    if (cur) cur.n++;
    else byLead.set(v.leadId, { n: 1, first: v.visitedAt });
  }
  return {
    campaign: data.campaign,
    codeLocked: await campaignCodeInUse(tenantId, campaignId, data.campaign.code),
    rows: data.letters.map((l) => {
      const scan = byLead.get(l.recipient.leadId);
      return {
        recipientId:    l.recipient.id,
        leadId:         l.recipient.leadId,
        name:           l.lead?.profile.name || l.lead?.profile.firstName || "",
        company:        l.lead?.profile.company || "",
        status:         l.recipient.status,
        problem:        l.skip ? SKIP_LABELS[l.skip] : null,
        exportedAt:     l.recipient.exportedAt,
        sentAt:         l.recipient.sentAt,
        deliveredAt:    l.recipient.deliveredAt,
        providerStatus: l.recipient.providerStatus,
        provider:       l.recipient.provider,
        error:          l.recipient.error,
        scans:          scan?.n ?? 0,
        firstScanAt:    scan?.first ?? null,
        link:           l.links?.purl ?? null,
      };
    }),
  };
}

export async function addRecipientsAction(tenantId: string, campaignId: string, leadIds: string[]): Promise<{ added: number }> {
  await requireTenantAction(tenantId);
  const added = await addRecipients(tenantId, campaignId, leadIds.slice(0, 2000));
  revalidatePath(path(tenantId));
  return { added };
}

/** The print shop posted these letters: "In print file" → "In the post". */
export async function markPostedAction(tenantId: string, campaignId: string, recipientIds: string[]): Promise<{ posted: number }> {
  await requireTenantAction(tenantId);
  const posted = await markPosted(tenantId, campaignId, recipientIds);
  revalidatePath(path(tenantId));
  return { posted };
}

export async function removeRecipientsAction(tenantId: string, campaignId: string, recipientIds: string[]): Promise<{ removed: number }> {
  await requireTenantAction(tenantId);
  const removed = await removeRecipients(tenantId, campaignId, recipientIds);
  revalidatePath(path(tenantId));
  return { removed };
}

// ── Letter texts (fase 2) ────────────────────────────────────────────────────

export async function listLetterVariantsAction(tenantId: string): Promise<LetterVariant[]> {
  await requireTenantAction(tenantId);
  return listLetterVariants(tenantId);
}

const TEXT_MAX = 4000;

export async function saveLetterVariantAction(
  tenantId: string, input: LetterVariantInput,
): Promise<{ ok: true; variant: LetterVariant } | { ok: false; error: string }> {
  await requireTenantAction(tenantId);
  if (input.condition) {
    const errors = validateRuleCondition(input.condition);
    if (errors.length) return { ok: false, error: `Condition: ${errors[0]}` };
  }
  const tooLong = (["headline", "salutation", "body", "closing", "qrCaption"] as const).find((k) => (input[k] ?? "").length > TEXT_MAX);
  if (tooLong) return { ok: false, error: `${tooLong} is too long.` };
  const variant = await saveLetterVariant(tenantId, input);
  if (!variant) return { ok: false, error: "Save failed." };
  revalidatePath(path(tenantId));
  return { ok: true, variant };
}

export async function deleteLetterVariantAction(tenantId: string, id: string): Promise<{ ok: boolean }> {
  await requireTenantAction(tenantId);
  const ok = await deleteLetterVariant(tenantId, id);
  revalidatePath(path(tenantId));
  return { ok };
}

export async function getLetterSettingsAction(tenantId: string): Promise<LetterSettings> {
  await requireTenantAction(tenantId);
  return getLetterSettings(tenantId);
}

export async function saveLetterSettingsAction(tenantId: string, settings: LetterSettings): Promise<{ ok: boolean }> {
  await requireTenantAction(tenantId);
  const clip = (v: string) => (v ?? "").slice(0, 1000);
  const ok = await saveLetterSettings(tenantId, {
    sender: clip(settings.sender), signature: clip(settings.signature),
    dataSource: clip(settings.dataSource), optOut: clip(settings.optOut),
  });
  revalidatePath(path(tenantId));
  return { ok };
}

// ── The look (migration 216) ─────────────────────────────────────────────────

export async function getLetterStyleAction(tenantId: string): Promise<{ style: LetterStyle; brand: TenantBrand }> {
  await requireTenantAction(tenantId);
  const [style, brand] = await Promise.all([getLetterStyle(tenantId), getTenantBrand(tenantId)]);
  return { style, brand };
}

export async function saveLetterStyleAction(tenantId: string, style: LetterStyle): Promise<{ ok: boolean; style: LetterStyle }> {
  await requireTenantAction(tenantId);
  const clean = letterStyleFromRow(style);
  const ok = await saveLetterStyle(tenantId, clean);
  revalidatePath(path(tenantId));
  return { ok, style: clean };
}

// ── Sending through Stannp (fase 3) ──────────────────────────────────────────

export interface SendingInfo extends SendingSettings {
  balance:       string | null;
  sentThisMonth: number;
  webhookUrl:    string;
}

export async function getSendingInfoAction(tenantId: string): Promise<SendingInfo> {
  await requireTenantAction(tenantId);
  const [settings, sentThisMonth, balance] = await Promise.all([
    getSendingSettings(tenantId), realLettersThisMonth(tenantId), getStannpBalance(tenantId),
  ]);
  return { ...settings, balance, sentThisMonth, webhookUrl: `${resolvePublicBaseUrl()}/api/webhooks/stannp/${encodeURIComponent(tenantId)}` };
}

/** Check the key against Stannp (reads the balance) before storing it. */
export async function saveStannpKeyAction(tenantId: string, key: string): Promise<{ ok: boolean; error?: string }> {
  await requireTenantAction(tenantId);
  const k = key.trim();
  if (!k) return { ok: false, error: "Paste the API key." };
  try {
    await stannpBalance(k);
  } catch (err) {
    return { ok: false, error: `Stannp did not accept this key: ${err instanceof Error ? err.message : String(err)}` };
  }
  const ok = await setStannpApiKey(tenantId, k);
  revalidatePath(path(tenantId));
  return ok ? { ok } : { ok, error: "Save failed." };
}

export async function clearStannpKeyAction(tenantId: string): Promise<{ ok: boolean }> {
  await requireTenantAction(tenantId);
  const ok = await setStannpApiKey(tenantId, null);
  revalidatePath(path(tenantId));
  return { ok };
}

/** A new webhook secret, shown once. */
export async function generateStannpWebhookSecretAction(tenantId: string): Promise<{ secret: string | null }> {
  await requireTenantAction(tenantId);
  return { secret: await generateStannpWebhookSecret(tenantId) };
}

export async function saveSendingSettingsAction(
  tenantId: string, s: { monthlyCap: number; autoEnabled: boolean; autoCampaignId: string | null; autoMinScore: number },
): Promise<{ ok: boolean }> {
  await requireTenantAction(tenantId);
  const ok = await saveSendingSettings(tenantId, s);
  revalidatePath(path(tenantId));
  return { ok };
}

/**
 * Send letters of a campaign. `test`: one letter in Stannp's test mode, nothing
 * posted, no charge. Real: up to 15 per call within the monthly cap; the admin
 * calls again while `remaining` > 0.
 */
export async function sendLettersAction(
  tenantId: string, campaignId: string, opts: { test: boolean; recipientIds?: string[] },
): Promise<SendResult> {
  await requireTenantAction(tenantId);
  const res = await sendCampaignLetters(tenantId, campaignId, {
    test: opts.test, recipientIds: opts.recipientIds, limit: opts.test ? 1 : 15, deadline: Date.now() + 45_000,
  });
  if (!opts.test) revalidatePath(path(tenantId));
  return res;
}

export async function cancelLetterAction(tenantId: string, recipientId: string): Promise<{ ok: boolean; error?: string }> {
  await requireTenantAction(tenantId);
  // Stannp or Print.one, by who has the letter.
  const via = await letterProvider(tenantId, recipientId);
  const res = via === "printone" ? await cancelPrintoneLetter(tenantId, recipientId) : await cancelLetter(tenantId, recipientId);
  revalidatePath(path(tenantId));
  return res;
}

// ── Print.one (migration 213) ────────────────────────────────────────────────

export async function getPrintoneInfoAction(tenantId: string): Promise<PrintoneInfo> {
  await requireTenantAction(tenantId);
  return getPrintoneInfo(tenantId);
}

export async function connectPrintoneAction(tenantId: string, key: string): Promise<{ ok: boolean; error?: string }> {
  await requireTenantAction(tenantId);
  const res = await connectPrintone(tenantId, String(key ?? ""));
  revalidatePath(path(tenantId));
  return res;
}

export async function disconnectPrintoneAction(tenantId: string): Promise<{ ok: boolean }> {
  await requireTenantAction(tenantId);
  const ok = await disconnectPrintone(tenantId);
  revalidatePath(path(tenantId));
  return { ok };
}

export async function choosePrintoneCampaignAction(tenantId: string, printoneCampaignId: string): Promise<{ ok: boolean; error?: string }> {
  await requireTenantAction(tenantId);
  return choosePrintoneCampaign(tenantId, String(printoneCampaignId ?? ""));
}

export async function sendPrintoneLettersAction(tenantId: string, campaignId: string, recipientIds?: string[]): Promise<PrintoneSendResult> {
  await requireTenantAction(tenantId);
  const res = await sendPrintoneLetters(tenantId, campaignId, { recipientIds, limit: 25, deadline: Date.now() + 45_000 });
  revalidatePath(path(tenantId));
  return res;
}

// ── Results and follow-up (fase 4) ───────────────────────────────────────────

export async function getCampaignResultsAction(tenantId: string, campaignId: string): Promise<CampaignResults | null> {
  await requireTenantAction(tenantId);
  return getCampaignResults(tenantId, campaignId);
}

export async function getFollowUpSettingsAction(tenantId: string): Promise<FollowUpSettings> {
  await requireTenantAction(tenantId);
  return getFollowUpSettings(tenantId);
}

export async function saveFollowUpSettingsAction(tenantId: string, s: FollowUpSettings): Promise<{ ok: boolean }> {
  await requireTenantAction(tenantId);
  const ok = await saveFollowUpSettings(tenantId, s);
  revalidatePath(path(tenantId));
  return { ok };
}

// ── Mister Chameleon print (migration 211) ───────────────────────────────────

export interface PrintServiceInfo {
  /** The platform offers it. */
  enabled:    boolean;
  priceCents: number;
  note:       string;
  /** Letters of this campaign still to print. */
  toPrint:    number;
  /** The tenant's wallet balance in cents; null when it could not be read. */
  balanceCents: number | null;
  orders:     PrintOrder[];
}

export async function getPrintServiceInfoAction(tenantId: string, campaignId: string): Promise<PrintServiceInfo> {
  await requireTenantAction(tenantId);
  const [service, data, orders, balanceCents] = await Promise.all([
    getPrintService(),
    loadCampaignLetters(tenantId, campaignId),
    listPrintOrders({ tenantId, campaignId }, 50),
    getCreditBalance(tenantId).catch(() => null),
  ]);
  return {
    enabled: service.enabled, priceCents: service.priceCents, note: service.note,
    toPrint: data ? printableLetters(data.letters).length : 0,
    balanceCents, orders,
  };
}

export async function placePrintOrderAction(tenantId: string, campaignId: string): Promise<PlaceOrderResult> {
  const session = await requireTenantAction(tenantId);
  const res = await placePrintOrder(tenantId, campaignId, session.email ?? null);
  // To the print shop that serves most of the addresses (the platform can change it).
  if (res.ok) await autoAssignPrintShop(res.order.id);
  revalidatePath(path(tenantId));
  return res;
}

export async function cancelPrintOrderAction(tenantId: string, orderId: string): Promise<{ ok: boolean; error?: string }> {
  await requireTenantAction(tenantId);
  const res = await cancelPrintOrder(orderId, tenantId);
  revalidatePath(path(tenantId));
  return res;
}

// ── Alerts to sales (migration 215) ──────────────────────────────────────────

/** Who gets an email on a first scan, and the signed-in admin's address as a suggestion. */
export async function getScanAlertSettingsAction(tenantId: string): Promise<{ emails: string[]; suggestion: string | null }> {
  const session = await requireTenantAction(tenantId);
  return { emails: await getScanAlertEmails(tenantId), suggestion: session.email ?? null };
}

export async function saveScanAlertEmailsAction(tenantId: string, raw: string): Promise<{ ok: boolean; emails: string[] }> {
  await requireTenantAction(tenantId);
  return saveScanAlertEmails(tenantId, String(raw ?? ""));
}
