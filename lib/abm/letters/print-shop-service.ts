/**
 * ABM letters — the print shops behind Mister Chameleon print (server): the
 * list of shops, which shop an order goes to, and the shop's own link per
 * order. With the link a shop downloads the PDF and reports "printing
 * started" and "posted" itself (app/print-order/[token]). Only the SHA-256 of
 * a link's token is stored. Pure parts in print-shops.ts. Migration 212.
 */

import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { getDb }  from "@/data/db";
import { logger } from "@/lib/logger";
import { getPrintOrder, orderLetters, advancePrintOrder, listPrintOrders } from "./print-service";
import { encryptSecret, decryptSecret } from "@/lib/email-crypto";
import { printoneItemFor } from "./printone-sending";
import { getLetterSettings, letterTextsForCampaign } from "./letter-texts";
import { letterTextsFor, DEFAULT_LETTER } from "./letter-template";
import {
  PRINTONE_DESIGN_VERSION, PrintoneError, printoneListCampaigns, printoneGetCampaign, printoneCampaignProblem,
  printoneCreateLetterDesign, printoneAddItem, printoneGetItem, printoneCancelItem, printoneItemPreview, mapPrintoneStatus,
  letterMergeVariables, printoneRecipientOf, type PrintoneCampaign,
} from "./printone";
import QRCode from "qrcode";
import { printOrderFromRow, type PrintOrder } from "./print-orders";
import {
  printShopFromRow, pickPrintShop, shopCanTakeOrders, SHOP_LINK_DAYS, type PrintShop,
} from "./print-shops";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function db(): any { return getDb() as any; }

function warn(what: string, err: unknown): void {
  logger.warn(`[abm-print-shops] ${what}`, { err: err instanceof Error ? err.message : String(err) });
}

/** SHA-256 hex of a link token: what is stored and looked up. */
export function hashShopToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// ── The shops ────────────────────────────────────────────────────────────────

export async function listPrintShops(): Promise<PrintShop[]> {
  try {
    const { data, error } = await db().from("print_shops").select("*").order("name");
    if (error || !data) return [];
    return (data as Record<string, unknown>[]).map(printShopFromRow);
  } catch { return []; }
}

export async function getPrintShop(id: string): Promise<PrintShop | null> {
  try {
    const { data } = await db().from("print_shops").select("*").eq("id", id).maybeSingle();
    return data ? printShopFromRow(data as Record<string, unknown>) : null;
  } catch { return null; }
}

export type PrintShopInput = Omit<PrintShop, "id" | "hasApiKey"> & {
  id?: string | null;
  /** Print.one: a new API key; empty keeps the stored one. */
  apiKey?: string | null;
};

export async function savePrintShop(input: PrintShopInput): Promise<{ ok: true; shop: PrintShop } | { ok: false; error: string }> {
  const name  = input.name.trim().slice(0, 120);
  const email = input.email.trim().slice(0, 200);
  const kind  = input.kind === "printone" ? "printone" : "email";
  if (!name) return { ok: false, error: "Give the print shop a name." };
  if (kind === "email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: "Fill in a valid email address." };
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: "Fill in a valid email address, or leave it empty." };
  // A new Print.one key is checked with Print.one before it is stored (encrypted).
  const newKey = kind === "printone" ? (input.apiKey ?? "").trim() : "";
  if (newKey) {
    try { await printoneListCampaigns(newKey); }
    catch (err) { return { ok: false, error: printoneReason(err) }; }
  }
  const dpa = input.dpaSignedOn && /^\d{4}-\d{2}-\d{2}$/.test(input.dpaSignedOn) ? input.dpaSignedOn : null;
  const row = {
    name, email,
    contact_name:  input.contactName.trim().slice(0, 120) || null,
    phone:         input.phone.trim().slice(0, 40) || null,
    cost_cents:    Math.max(0, Math.round(Number(input.costCents) || 0)),
    regions:       input.regions.trim().slice(0, 200),
    active:        input.active,
    dpa_signed_on: dpa,
    notes:         input.notes.trim().slice(0, 1000),
    kind,
    printone_campaign_id: kind === "printone" ? (input.printoneCampaignId?.trim() || null) : null,
    ...(newKey ? { printone_api_key: encryptSecret(newKey), printone_design_id: null, printone_design_version: null } : {}),
    updated_at:    new Date().toISOString(),
  };
  try {
    const q = input.id ? db().from("print_shops").update(row).eq("id", input.id) : db().from("print_shops").insert(row);
    const { data, error } = await q.select("*").maybeSingle();
    if (error) return { ok: false, error: /does not exist|schema cache/i.test(String(error.message)) ? "Run migration 212 first." : "Could not save the print shop." };
    if (!data) return { ok: false, error: "Print shop not found." };
    return { ok: true, shop: printShopFromRow(data as Record<string, unknown>) };
  } catch (err) { warn("savePrintShop failed", err); return { ok: false, error: "Could not save the print shop." }; }
}

// ── Which shop an order goes to ──────────────────────────────────────────────

/**
 * Give an order to a shop (or none), with what that shop charges for it. A
 * different shop invalidates the old link. Only while the order is "ordered".
 */
export async function assignPrintShop(orderId: string, shopId: string | null): Promise<{ ok: boolean; error?: string }> {
  const order = await getPrintOrder(orderId);
  if (!order) return { ok: false, error: "Order not found." };
  if (order.status !== "ordered") return { ok: false, error: "Only an order that is not printing yet can go to another print shop." };
  let cost: number | null = null;
  if (shopId) {
    const shop = await getPrintShop(shopId);
    if (!shop) return { ok: false, error: "Print shop not found." };
    if (!shopCanTakeOrders(shop)) return { ok: false, error: "This print shop cannot take orders: it needs to be active, with an email and a signed data processing agreement." };
    cost = shop.costCents * order.letters;
  }
  const same = shopId === order.printShopId;
  const { error } = await db().from("abm_print_orders").update({
    print_shop_id: shopId, cost_cents: cost, updated_at: new Date().toISOString(),
    ...(same ? {} : { shop_token_hash: null, shop_token_expires_at: null, sent_to_shop_at: null }),
  }).eq("id", orderId).eq("status", "ordered");
  return error ? { ok: false, error: "Could not assign the print shop." } : { ok: true };
}

/**
 * A new order goes to the shop that serves most of its addresses (cheapest on
 * a tie). Fail-open: no shop that fits, then the platform admin picks one.
 */
export async function autoAssignPrintShop(orderId: string): Promise<PrintShop | null> {
  try {
    const order = await getPrintOrder(orderId);
    if (!order || order.printShopId) return null;
    const found = await orderLetters(order);
    const postcodes = (found?.letters ?? []).map((l) => l.address?.postalCode ?? "").filter(Boolean);
    const shop = pickPrintShop(await listPrintShops(), postcodes);
    if (!shop) return null;
    const res = await assignPrintShop(orderId, shop.id);
    return res.ok ? shop : null;
  } catch (err) { warn("autoAssignPrintShop failed", err); return null; }
}

// ── The shop's link ──────────────────────────────────────────────────────────

/**
 * Make the shop's link to an order (a new one replaces the old) and email it.
 * The link is returned once, so the admin can also pass it on another way.
 */
export async function sendOrderToShop(orderId: string, baseUrl: string): Promise<{ ok: true; link: string | null; emailed: boolean; pushed?: number; failed?: number } | { ok: false; error: string }> {
  const order = await getPrintOrder(orderId);
  if (!order) return { ok: false, error: "Order not found." };
  if (order.status !== "ordered" && order.status !== "printing") return { ok: false, error: "Only an open order can go to a print shop." };
  if (!order.printShopId) return { ok: false, error: "Choose a print shop first." };
  const shop = await getPrintShop(order.printShopId);
  if (!shop || !shopCanTakeOrders(shop)) return { ok: false, error: "This print shop cannot take orders: it needs to be active, reachable, and with a signed data processing agreement." };
  if (shop.kind === "printone") {
    // Through the API: no link, the letters go straight to Print.one.
    const res = await pushOrderToPrintone(orderId);
    return res.pushed > 0 || res.ok ? { ok: true, link: null, emailed: false, pushed: res.pushed, failed: res.failed } : { ok: false, error: res.error ?? "Nothing reached Print.one." };
  }

  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expires = new Date(now.getTime() + SHOP_LINK_DAYS * 86_400_000);
  const { error } = await db().from("abm_print_orders").update({
    shop_token_hash: hashShopToken(token), shop_token_expires_at: expires.toISOString(),
    sent_to_shop_at: now.toISOString(), updated_at: now.toISOString(),
  }).eq("id", orderId).in("status", ["ordered", "printing"]);
  if (error) return { ok: false, error: "Could not make the link." };

  const link = `${baseUrl.replace(/\/+$/, "")}/print-order/${token}`;
  const emailed = await emailShop(shop, order, link, expires);
  logger.info("[abm-print-shops] order sent to print shop", { orderId, shopId: shop.id, emailed });
  return { ok: true, link, emailed };
}

async function emailShop(shop: PrintShop, order: PrintOrder, link: string, expires: Date): Promise<boolean> {
  try {
    const { sendMail, resolveTransportConfig } = await import("@/forms/mail-transport");
    const { serverEnv }                        = await import("@/lib/env");
    const { getPlatformEmailSettings }         = await import("@/platform/platform-store");
    const { PLATFORM_FROM }                    = await import("@/lib/platform-contact");
    const settings  = await getPlatformEmailSettings();
    const transport = resolveTransportConfig(null, settings.ok ? settings.data : null);
    const until = expires.toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Amsterdam" });
    const hello = shop.contactName ? `Beste ${shop.contactName},` : "Beste,";
    const text = [
      hello, "",
      `Er staat een nieuwe printopdracht voor je klaar: ${order.letters} brief${order.letters === 1 ? "" : "ven"}, A4 enkelzijdig, in een vensterenvelop C5 of DL met het venster links.`,
      "", `Download de PDF en meld de voortgang via deze link (geldig tot ${until}):`, link, "",
      "Klik op \"Printen gestart\" zodra je begint, en op \"Gepost\" als de brieven bij de post zijn.",
      "De brieven bevatten namen en adressen: gebruik ze alleen voor deze opdracht en verwijder de PDF na het posten.", "",
      "Met vriendelijke groet,", "Mister Chameleon",
    ].join("\n");
    const res = await sendMail({
      from: serverEnv.email.fromAddress ?? PLATFORM_FROM, to: [shop.email],
      subject: `Printopdracht: ${order.letters} brief${order.letters === 1 ? "" : "ven"}`, text,
    }, transport);
    return res.ok;
  } catch (err) { warn("emailShop failed", err); return false; }
}

/** The order behind a shop's link, while the link works; null otherwise. */
export async function orderForShopToken(token: string): Promise<{ order: PrintOrder; shop: PrintShop | null } | null> {
  if (!/^[A-Za-z0-9_-]{30,100}$/.test(token)) return null;
  try {
    const { data } = await db().from("abm_print_orders").select("*").eq("shop_token_hash", hashShopToken(token)).maybeSingle();
    if (!data) return null;
    const order = printOrderFromRow(data as Record<string, unknown>);
    const expires = order.shopLinkExpiresAt ? Date.parse(order.shopLinkExpiresAt) : 0;
    if (order.status === "cancelled" || !(expires > Date.now())) return null;
    return { order, shop: order.printShopId ? await getPrintShop(order.printShopId) : null };
  } catch { return null; }
}

/** The shop reports progress through its link: printing started, or posted. */
export async function shopAdvanceByToken(token: string, to: "printing" | "posted"): Promise<{ ok: boolean; error?: string }> {
  const found = await orderForShopToken(token);
  if (!found) return { ok: false, error: "This link no longer works." };
  // "Posted" straight from "ordered": the printing step happened too.
  if (to === "posted" && found.order.status === "ordered") {
    const first = await advancePrintOrder(found.order.id, "printing");
    if (!first.ok) return first;
  }
  return advancePrintOrder(found.order.id, to);
}

// ── Print.one as a print shop (migration 214) ────────────────────────────────

function printoneReason(err: unknown): string {
  if (err instanceof PrintoneError) return err.status === 401 || err.status === 403 ? "Print.one did not accept the API key." : `Print.one: ${err.message}`;
  return err instanceof Error ? err.message : String(err);
}

interface PrintoneShopRow { key: string | null; campaignId: string | null; designId: string | null; designVersion: number | null }

async function printoneShopRow(shopId: string): Promise<PrintoneShopRow> {
  const { data } = await db().from("print_shops")
    .select("kind, printone_api_key, printone_campaign_id, printone_design_id, printone_design_version").eq("id", shopId).maybeSingle();
  let key: string | null = null;
  if (data?.kind === "printone" && typeof data.printone_api_key === "string" && data.printone_api_key) {
    try { key = decryptSecret(data.printone_api_key) || null; } catch { key = null; }
  }
  return {
    key,
    campaignId:    (data?.printone_campaign_id as string | null) ?? null,
    designId:      (data?.printone_design_id as string | null) ?? null,
    designVersion: typeof data?.printone_design_version === "number" ? data.printone_design_version : null,
  };
}

/** The Print.one campaigns of a shop's account, for the campaign picker. */
export async function printoneCampaignsForShop(shopId: string): Promise<{ ok: true; campaigns: PrintoneCampaign[] } | { ok: false; error: string }> {
  const row = await printoneShopRow(shopId);
  if (!row.key) return { ok: false, error: "Save the Print.one API key first." };
  try { return { ok: true, campaigns: await printoneListCampaigns(row.key) }; }
  catch (err) { return { ok: false, error: printoneReason(err) }; }
}

/** Ready to send: key, a usable campaign, and our design in it (made once per template version). */
async function printoneShopReady(shopId: string): Promise<{ ok: true; row: PrintoneShopRow } | { ok: false; error: string }> {
  const row = await printoneShopRow(shopId);
  if (!row.key) return { ok: false, error: "This Print.one shop has no API key." };
  if (!row.campaignId) return { ok: false, error: "Pick the Print.one campaign of this shop first." };
  try {
    const problem = printoneCampaignProblem(await printoneGetCampaign(row.key, row.campaignId));
    if (problem) return { ok: false, error: problem };
    if (!row.designId || row.designVersion !== PRINTONE_DESIGN_VERSION) {
      const id = await printoneCreateLetterDesign(row.key, row.campaignId);
      await db().from("print_shops").update({ printone_design_id: id, printone_design_version: PRINTONE_DESIGN_VERSION, updated_at: new Date().toISOString() }).eq("id", shopId);
    }
    return { ok: true, row };
  } catch (err) { return { ok: false, error: printoneReason(err) }; }
}

/**
 * A free test with made-up details (no customer data): a draft item, its PDF
 * preview, and the draft cancelled. Shows where Print.one puts the address.
 */
export async function printoneShopTestLetter(shopId: string): Promise<{ ok: true; pdf: Uint8Array } | { ok: false; error: string }> {
  const r = await printoneShopReady(shopId);
  if (!r.ok) return r;
  const profile = { company: "Voorbeeld BV", name: "Anna Voorbeeld", firstName: "Anna" };
  const png = await QRCode.toBuffer("https://www.misterchameleon.nl", { errorCorrectionLevel: "M", margin: 2, type: "png", width: 600 });
  const texts = letterTextsFor(DEFAULT_LETTER, profile, { purl: "https://www.misterchameleon.nl", vanityUrl: "www.misterchameleon.nl/voorbeeld" });
  try {
    const item = await printoneAddItem(r.row.key!, r.row.campaignId!, {
      recipient: printoneRecipientOf(profile, { street: "Voorbeeldstraat 1", postalCode: "1234 AB", city: "Voorbeeldstad", country: "NL" }),
      mergeVariables: letterMergeVariables({
        texts, sender: "Mister Chameleon\nProefbrief", signature: "Mister Chameleon",
        privacy: "Dit is een proefbrief met verzonnen gegevens.", date: new Date().toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Amsterdam" }),
        qrImage: `data:image/png;base64,${png.toString("base64")}`,
      }),
      draft: true,
    });
    try {
      let pdf: Uint8Array | null = null;
      for (let i = 0; i < 4 && !pdf; i++) {
        try { pdf = await printoneItemPreview(r.row.key!, r.row.campaignId!, item.id); }
        catch (err) { if (i === 3) throw err; await new Promise((res) => setTimeout(res, 2000)); }
      }
      return { ok: true, pdf: pdf! };
    } finally {
      await printoneCancelItem(r.row.key!, r.row.campaignId!, item.id).catch((err) => warn("cancel test draft failed", err));
    }
  } catch (err) { return { ok: false, error: printoneReason(err) }; }
}

/**
 * Send an order's letters to its Print.one shop: one item per letter that has
 * none yet (fulfilment_ref), so a retry never posts twice. When every letter
 * is with Print.one the order goes to "printing". Returns what happened.
 */
export async function pushOrderToPrintone(orderId: string, deadline = Date.now() + 45_000): Promise<{ ok: boolean; pushed: number; failed: number; error?: string }> {
  const order = await getPrintOrder(orderId);
  if (!order || (order.status !== "ordered" && order.status !== "printing")) return { ok: false, pushed: 0, failed: 0, error: "Only an open order can go to Print.one." };
  if (!order.printShopId) return { ok: false, pushed: 0, failed: 0, error: "Choose a print shop first." };
  const shop = await getPrintShop(order.printShopId);
  if (!shop || shop.kind !== "printone" || !shopCanTakeOrders(shop)) return { ok: false, pushed: 0, failed: 0, error: "This print shop cannot take orders through Print.one." };
  const r = await printoneShopReady(shop.id);
  if (!r.ok) return { ok: false, pushed: 0, failed: 0, error: r.error };
  const found = await orderLetters(order);
  if (!found) return { ok: false, pushed: 0, failed: 0, error: "No letters in this order." };

  const { data: refs } = await db().from("abm_campaign_recipients").select("id, fulfilment_ref")
    .in("id", found.letters.map((l) => l.recipient.id));
  const done = new Set(((refs ?? []) as { id: string; fulfilment_ref: string | null }[]).filter((x) => x.fulfilment_ref).map((x) => x.id));
  const todo = found.letters.filter((l) => !done.has(l.recipient.id));
  const [texts, settings] = await Promise.all([
    letterTextsForCampaign(order.tenantId, { ...found.data, letters: todo }), getLetterSettings(order.tenantId),
  ]);
  let pushed = 0, failed = 0;
  const errors: string[] = [];
  for (const l of todo) {
    if (Date.now() > deadline) break;
    const t = texts.get(l.recipient.id) ?? letterTextsFor(DEFAULT_LETTER, l.lead!.profile, l.links!);
    try {
      const item = await printoneAddItem(r.row.key!, r.row.campaignId!, { ...(await printoneItemFor(l, t, settings)), draft: false });
      await db().from("abm_campaign_recipients").update({ fulfilment_ref: item.id, provider_status: "printone", updated_at: new Date().toISOString() })
        .eq("tenant_id", order.tenantId).eq("id", l.recipient.id);
      pushed++;
    } catch (err) {
      failed++;
      errors.push(printoneReason(err));
    }
  }
  const allThere = done.size + pushed === found.letters.length;
  if (allThere && order.status === "ordered") {
    await db().from("abm_print_orders").update({ sent_to_shop_at: new Date().toISOString() }).eq("id", orderId);
    await advancePrintOrder(orderId, "printing");
  }
  if (failed) logger.warn("[abm-print-shops] some letters did not reach Print.one", { orderId, failed, errors: errors.slice(0, 3) });
  return { ok: failed === 0, pushed, failed, ...(errors.length ? { error: errors[0] } : {}) };
}

/** Nightly: orders for a Print.one shop that are still "ordered" go out (tenants could cancel during the day). */
export async function pushDuePrintoneOrders(deadline: number): Promise<{ orders: number; pushed: number }> {
  const shops = (await listPrintShops()).filter((s) => s.kind === "printone");
  if (shops.length === 0) return { orders: 0, pushed: 0 };
  const ids = new Set(shops.map((s) => s.id));
  const due = (await listPrintOrders({ status: "ordered" }, 50)).filter((o) => o.printShopId && ids.has(o.printShopId));
  let orders = 0, pushed = 0;
  for (const o of due) {
    if (Date.now() > deadline) break;
    const res = await pushOrderToPrintone(o.id, deadline);
    orders++; pushed += res.pushed;
  }
  return { orders, pushed };
}

/**
 * Nightly: how the letters of Print.one orders are doing. When Print.one has
 * sent (or delivered) every letter of an order, the order is posted.
 */
export async function syncPrintoneShopOrders(deadline: number): Promise<{ checked: number; posted: number }> {
  const shops = (await listPrintShops()).filter((s) => s.kind === "printone");
  if (shops.length === 0) return { checked: 0, posted: 0 };
  const ids = new Set(shops.map((s) => s.id));
  const open = (await listPrintOrders({ status: "printing" }, 50)).filter((o) => o.printShopId && ids.has(o.printShopId));
  let checked = 0, posted = 0;
  for (const o of open) {
    if (Date.now() > deadline) break;
    const row = await printoneShopRow(o.printShopId!);
    if (!row.key || !row.campaignId) continue;
    const { data } = await db().from("abm_campaign_recipients").select("id, fulfilment_ref")
      .eq("tenant_id", o.tenantId).eq("provider", "mc-print").eq("provider_ref", o.id);
    const letters = (data ?? []) as { id: string; fulfilment_ref: string | null }[];
    let sent = 0;
    for (const l of letters) {
      if (!l.fulfilment_ref || Date.now() > deadline) continue;
      try {
        const item = await printoneGetItem(row.key, row.campaignId, l.fulfilment_ref);
        checked++;
        const s = mapPrintoneStatus(item.status, item.friendlyStatus);
        if (s === "dispatched" || s === "delivered") sent++;
        await db().from("abm_campaign_recipients").update({ provider_status: `printone: ${item.friendlyStatus || item.status}`, updated_at: new Date().toISOString() })
          .eq("tenant_id", o.tenantId).eq("id", l.id);
      } catch (err) { warn("Print.one status failed for one letter", err); }
    }
    if (letters.length > 0 && sent === letters.length) {
      const res = await advancePrintOrder(o.id, "posted");
      if (res.ok) posted++;
    }
  }
  return { checked, posted };
}
