/**
 * ABM letters — Mister Chameleon print (server): a tenant orders printing and
 * posting of a campaign's letters, paid per letter from the wallet; the
 * platform admin downloads the PDF for the print shop, marks the order
 * printing and then posted, or cancels it (the wallet is refunded).
 * Pure parts in print-orders.ts. Migration 211.
 */

import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getDb }  from "@/data/db";
import { logger } from "@/lib/logger";
import { debitWallet, creditWallet } from "@/billing/wallet";
import { loadCampaignLetters } from "./campaign-letters";
import { printableLetters, type CampaignLetter, type CampaignLetters } from "./letter-core";
import {
  PRINT_SERVICE_KEY, MC_PRINT_PROVIDER, printServiceFrom, printOrderFromRow, orderTotalCents,
  canCancelOrder, nextOrderStep, recipientStatusFor, euros,
  type PrintService, type PrintOrder, type PrintOrderStatus,
} from "./print-orders";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function db(): any { return getDb() as any; }
const walletClient = () => getDb() as unknown as SupabaseClient;

function warn(what: string, err: unknown): void {
  logger.warn(`[abm-print] ${what}`, { err: err instanceof Error ? err.message : String(err) });
}

// ── The service (platform setting) ───────────────────────────────────────────

export async function getPrintService(): Promise<PrintService> {
  try {
    const { data } = await db().from("platform_settings").select("value").eq("key", PRINT_SERVICE_KEY).maybeSingle();
    return printServiceFrom(data?.value);
  } catch { return printServiceFrom(null); }
}

export async function savePrintService(s: PrintService): Promise<boolean> {
  // Normalised: a price of 0 switches the service off.
  const value = printServiceFrom(s);
  const { error } = await db().from("platform_settings").upsert(
    { key: PRINT_SERVICE_KEY, value, updated_at: new Date().toISOString() },
    { onConflict: "key" },
  );
  return !error;
}

// ── Orders ───────────────────────────────────────────────────────────────────

export async function listPrintOrders(filter: { tenantId?: string; campaignId?: string; status?: PrintOrderStatus } = {}, limit = 200): Promise<PrintOrder[]> {
  try {
    let q = db().from("abm_print_orders").select("*");
    if (filter.tenantId)   q = q.eq("tenant_id", filter.tenantId);
    if (filter.campaignId) q = q.eq("campaign_id", filter.campaignId);
    if (filter.status)     q = q.eq("status", filter.status);
    const { data, error } = await q.order("ordered_at", { ascending: false }).limit(limit);
    if (error || !data) return [];
    return (data as Record<string, unknown>[]).map(printOrderFromRow);
  } catch { return []; }
}

export async function getPrintOrder(id: string): Promise<PrintOrder | null> {
  try {
    const { data } = await db().from("abm_print_orders").select("*").eq("id", id).maybeSingle();
    return data ? printOrderFromRow(data as Record<string, unknown>) : null;
  } catch { return null; }
}

export type PlaceOrderResult =
  | { ok: true; order: PrintOrder }
  | { ok: false; error: string; reason?: "off" | "nothing" | "balance" | "wallet" | "failed" };

/**
 * Order printing and posting of every letter of the campaign that is still to
 * print. Order: insert the order, debit the wallet (no money, no order), then
 * hand the letters to it. Letters that changed in between are refunded.
 */
export async function placePrintOrder(tenantId: string, campaignId: string, orderedBy: string | null): Promise<PlaceOrderResult> {
  const service = await getPrintService();
  if (!service.enabled) return { ok: false, error: "Printing by Mister Chameleon is not available.", reason: "off" };
  const data = await loadCampaignLetters(tenantId, campaignId);
  if (!data) return { ok: false, error: "Campaign not found.", reason: "failed" };
  const letters = printableLetters(data.letters);
  if (letters.length === 0) return { ok: false, error: "No letters to print.", reason: "nothing" };

  const total = orderTotalCents(letters.length, service.priceCents);
  const { data: row, error } = await db().from("abm_print_orders").insert({
    tenant_id: tenantId, campaign_id: campaignId, campaign_name: data.campaign.name,
    letters: letters.length, price_cents: service.priceCents, total_cents: total, status: "ordered", ordered_by: orderedBy,
  }).select("*").single();
  if (error || !row) {
    warn("insert order failed", error);
    return { ok: false, error: /does not exist|schema cache/i.test(String(error?.message)) ? "Run migration 211 first." : "Could not place the order.", reason: "failed" };
  }
  const order = printOrderFromRow(row as Record<string, unknown>);

  let debit: { success: boolean; error?: string };
  try {
    debit = await debitWallet(walletClient(), tenantId, total, "letter_print", order.id,
      `Print and post ${letters.length} letter${letters.length === 1 ? "" : "s"} · ${data.campaign.name}`);
  } catch (err) {
    warn("debit failed", err);
    debit = { success: false, error: "debit_failed" };
  }
  if (!debit.success) {
    await db().from("abm_print_orders").delete().eq("id", order.id);
    return debit.error === "insufficient_balance"
      ? { ok: false, error: `Not enough credit: this order costs ${euros(total)}. Top up under Billing.`, reason: "balance" }
      : { ok: false, error: "Your wallet is not active. Check Billing.", reason: "wallet" };
  }

  const now = new Date().toISOString();
  const { data: taken } = await db().from("abm_campaign_recipients")
    .update({ status: "queued", provider: MC_PRINT_PROVIDER, provider_ref: order.id, provider_status: "ordered", error: null, updated_at: now })
    .eq("tenant_id", tenantId).eq("campaign_id", campaignId).in("id", letters.map((l) => l.recipient.id))
    .is("provider", null).in("status", ["selected", "exported"])
    .select("id");
  const got = ((taken ?? []) as unknown[]).length;
  if (got < letters.length) {
    // Someone changed letters in between: refund those, and keep the order true.
    const back = orderTotalCents(letters.length - got, service.priceCents);
    await refund(tenantId, back, order.id, `Refund: ${letters.length - got} letter(s) no longer to print`);
    const update = got === 0
      ? { letters: 0, total_cents: 0, status: "cancelled", cancelled_at: now, updated_at: now }
      : { letters: got, total_cents: orderTotalCents(got, service.priceCents), updated_at: now };
    await db().from("abm_print_orders").update(update).eq("id", order.id);
    if (got === 0) return { ok: false, error: "The letters changed while ordering. Nothing was charged.", reason: "nothing" };
    return { ok: true, order: { ...order, letters: got, totalCents: orderTotalCents(got, service.priceCents) } };
  }
  logger.info("[abm-print] order placed", { tenantId, orderId: order.id, letters: got, totalCents: total });
  return { ok: true, order };
}

async function refund(tenantId: string, cents: number, orderId: string, note: string): Promise<void> {
  if (cents <= 0) return;
  try {
    await creditWallet(walletClient(), tenantId, cents, "top_up_refund", "letter_print", orderId, note, "refund");
  } catch (err) {
    // The money is owed: log loudly so it can be refunded by hand.
    logger.error("[abm-print] REFUND FAILED, refund by hand", { tenantId, orderId, cents, err: err instanceof Error ? err.message : String(err) });
  }
}

/** The letters of an order, for its PDF. */
export async function orderLetters(order: PrintOrder): Promise<{ data: CampaignLetters; letters: CampaignLetter[] } | null> {
  if (!order.campaignId) return null;
  const data = await loadCampaignLetters(order.tenantId, order.campaignId);
  if (!data) return null;
  return {
    data,
    letters: data.letters.filter((l) => l.recipient.provider === MC_PRINT_PROVIDER && l.recipient.providerRef === order.id),
  };
}

/** Platform admin: ordered → printing → posted. Moves the letters along. */
export async function advancePrintOrder(id: string, to: "printing" | "posted"): Promise<{ ok: boolean; error?: string }> {
  const order = await getPrintOrder(id);
  if (!order) return { ok: false, error: "Order not found." };
  if (nextOrderStep(order.status) !== to) return { ok: false, error: `An order that is ${order.status} cannot go to ${to}.` };
  const now = new Date().toISOString();
  const { data: moved } = await db().from("abm_print_orders")
    .update({ status: to, ...(to === "printing" ? { printing_at: now } : { posted_at: now }), updated_at: now })
    .eq("id", id).eq("status", order.status).select("id");
  if (!((moved ?? []) as unknown[]).length) return { ok: false, error: "The order changed. Reload the page." };
  await db().from("abm_campaign_recipients")
    .update({ status: recipientStatusFor(to), provider_status: to, updated_at: now, ...(to === "posted" ? { sent_at: now } : {}) })
    .eq("tenant_id", order.tenantId).eq("provider", MC_PRINT_PROVIDER).eq("provider_ref", id);
  return { ok: true };
}

/**
 * Cancel an order nobody started printing, refund the wallet, and put its
 * letters back on the list to print. `tenantId`: only that tenant's order.
 */
export async function cancelPrintOrder(id: string, tenantId?: string): Promise<{ ok: boolean; error?: string }> {
  const order = await getPrintOrder(id);
  if (!order || (tenantId && order.tenantId !== tenantId)) return { ok: false, error: "Order not found." };
  if (!canCancelOrder(order.status)) {
    return { ok: false, error: order.status === "cancelled" ? "This order was already cancelled."
      : order.status === "posted" ? "This order was already posted."
      : "Printing has started, so this order can no longer be cancelled." };
  }
  const now = new Date().toISOString();
  // Only one caller wins: the status must still be "ordered".
  const { data: won } = await db().from("abm_print_orders")
    .update({ status: "cancelled", cancelled_at: now, updated_at: now })
    .eq("id", id).eq("status", "ordered").select("id");
  if (!((won ?? []) as unknown[]).length) return { ok: false, error: "The order changed. Reload the page." };
  await refund(order.tenantId, order.totalCents, id, `Refund: print order cancelled · ${order.campaignName}`);
  await db().from("abm_campaign_recipients")
    .update({ status: "selected", provider: null, provider_ref: null, provider_status: null, updated_at: now })
    .eq("tenant_id", order.tenantId).eq("provider", MC_PRINT_PROVIDER).eq("provider_ref", id);
  return { ok: true };
}
