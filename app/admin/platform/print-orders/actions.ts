"use server";

/**
 * Platform › Print orders — Server Actions. Superadmin only: the price of
 * Mister Chameleon print, and the orders of every tenant.
 */

import { revalidatePath } from "next/cache";
import { requireSuperAdminAction } from "@/lib/admin-auth/action-guard";
import {
  getPrintService, savePrintService, listPrintOrders, advancePrintOrder, cancelPrintOrder,
} from "@/lib/abm/letters/print-service";
import type { PrintOrder, PrintService } from "@/lib/abm/letters/print-orders";
import {
  listPrintShops, savePrintShop, assignPrintShop, sendOrderToShop, printoneCampaignsForShop, type PrintShopInput,
} from "@/lib/abm/letters/print-shop-service";
import type { PrintoneCampaign } from "@/lib/abm/letters/printone";
import type { PrintShop } from "@/lib/abm/letters/print-shops";
import { resolveRequestBaseUrl } from "@/lib/base-url";

const PATH = "/admin/platform/print-orders";

export async function getPrintServiceAction(): Promise<PrintService> {
  await requireSuperAdminAction();
  return getPrintService();
}

export async function savePrintServiceAction(s: PrintService): Promise<{ ok: boolean }> {
  await requireSuperAdminAction();
  const ok = await savePrintService({
    enabled:    s.enabled === true,
    priceCents: Number.isFinite(s.priceCents) ? Math.round(s.priceCents) : 0,
    note:       String(s.note ?? ""),
  });
  revalidatePath(PATH);
  return { ok };
}

export async function listPrintOrdersAction(): Promise<PrintOrder[]> {
  await requireSuperAdminAction();
  return listPrintOrders({}, 500);
}

export async function advancePrintOrderAction(id: string, to: "printing" | "posted"): Promise<{ ok: boolean; error?: string }> {
  await requireSuperAdminAction();
  const res = await advancePrintOrder(id, to === "posted" ? "posted" : "printing");
  revalidatePath(PATH);
  return res;
}

export async function cancelPrintOrderAsAdminAction(id: string): Promise<{ ok: boolean; error?: string }> {
  await requireSuperAdminAction();
  const res = await cancelPrintOrder(id);
  revalidatePath(PATH);
  return res;
}

// ── Print shops (migration 212) ──────────────────────────────────────────────

export async function listPrintShopsAction(): Promise<PrintShop[]> {
  await requireSuperAdminAction();
  return listPrintShops();
}

export async function savePrintShopAction(input: PrintShopInput): Promise<{ ok: true; shop: PrintShop } | { ok: false; error: string }> {
  await requireSuperAdminAction();
  const res = await savePrintShop(input);
  revalidatePath(PATH);
  return res;
}

export async function assignPrintShopAction(orderId: string, shopId: string | null): Promise<{ ok: boolean; error?: string }> {
  await requireSuperAdminAction();
  const res = await assignPrintShop(orderId, shopId || null);
  revalidatePath(PATH);
  return res;
}

/** Email the print shop its link to the order. Returns the link once, to pass on another way too. */
export async function sendOrderToShopAction(orderId: string): Promise<{ ok: true; link: string | null; emailed: boolean; pushed?: number; failed?: number } | { ok: false; error: string }> {
  await requireSuperAdminAction();
  const res = await sendOrderToShop(orderId, await resolveRequestBaseUrl());
  revalidatePath(PATH);
  return res;
}

/** The campaigns of a Print.one shop's account, for its campaign picker. */
export async function printoneCampaignsForShopAction(shopId: string): Promise<{ ok: true; campaigns: PrintoneCampaign[] } | { ok: false; error: string }> {
  await requireSuperAdminAction();
  return printoneCampaignsForShop(shopId);
}
