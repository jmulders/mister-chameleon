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
import { getPrintOrder, orderLetters, advancePrintOrder } from "./print-service";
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

export type PrintShopInput = Omit<PrintShop, "id"> & { id?: string | null };

export async function savePrintShop(input: PrintShopInput): Promise<{ ok: true; shop: PrintShop } | { ok: false; error: string }> {
  const name  = input.name.trim().slice(0, 120);
  const email = input.email.trim().slice(0, 200);
  if (!name) return { ok: false, error: "Give the print shop a name." };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: "Fill in a valid email address." };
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
export async function sendOrderToShop(orderId: string, baseUrl: string): Promise<{ ok: true; link: string; emailed: boolean } | { ok: false; error: string }> {
  const order = await getPrintOrder(orderId);
  if (!order) return { ok: false, error: "Order not found." };
  if (order.status !== "ordered" && order.status !== "printing") return { ok: false, error: "Only an open order can go to a print shop." };
  if (!order.printShopId) return { ok: false, error: "Choose a print shop first." };
  const shop = await getPrintShop(order.printShopId);
  if (!shop || !shopCanTakeOrders(shop)) return { ok: false, error: "This print shop cannot take orders: it needs to be active, with an email and a signed data processing agreement." };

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
