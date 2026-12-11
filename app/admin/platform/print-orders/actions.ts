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
