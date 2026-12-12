"use client";

/**
 * Platform › Print orders: the price of Mister Chameleon print, and every
 * tenant's orders with their next step.
 */

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import {
  PRINT_ORDER_LABEL, canCancelOrder, euros, nextOrderStep, partOf,
  type PrintOrder, type PrintOrderStatus, type PrintService,
} from "@/lib/abm/letters/print-orders";
import { PDF_PART_SIZE } from "@/lib/abm/letters/letter-core";
import { ADMIN_LOCALE, ADMIN_TIME_ZONE } from "@/lib/admin-date";
import { usePagination, PaginationControls } from "@/components/admin/Pagination";
import {
  savePrintServiceAction, listPrintOrdersAction, advancePrintOrderAction, cancelPrintOrderAsAdminAction,
  assignPrintShopAction, sendOrderToShopAction,
} from "../actions";
import { orderMargin, shopCanTakeOrders, type PrintShop } from "@/lib/abm/letters/print-shops";
import { PrintShops } from "./PrintShops";

const INPUT = "w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200";
const LABEL = "mb-1 block text-xs font-medium text-neutral-600";
const BTN   = "rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50";
const BTN2  = "rounded-md border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-50";

const STATUS_STYLE: Record<PrintOrderStatus, string> = {
  ordered:   "bg-amber-50 text-amber-800",
  printing:  "bg-sky-50 text-sky-700",
  posted:    "bg-emerald-50 text-emerald-700",
  cancelled: "bg-neutral-100 text-neutral-500",
};

type Show = "open" | "all" | PrintOrderStatus;

function when(iso: string | null): string {
  if (!iso) return "·";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "·" : d.toLocaleString(ADMIN_LOCALE, { timeZone: ADMIN_TIME_ZONE, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function PrintOrdersClient({ initialService, initialOrders, initialShops }: {
  initialService: PrintService; initialOrders: PrintOrder[]; initialShops: PrintShop[];
}) {
  const [shops, setShops]     = useState(initialShops);
  const [sentLink, setSentLink] = useState<{ orderId: string; link: string; emailed: boolean } | null>(null);
  const shopKind = (id: string | null) => shops.find((x) => x.id === id)?.kind ?? "email";
  const shopName = (id: string | null) => shops.find((x) => x.id === id)?.name ?? null;
  const usable   = shops.filter(shopCanTakeOrders);
  const [service, setService] = useState(initialService);
  const [price, setPrice]     = useState(initialService.priceCents ? (initialService.priceCents / 100).toFixed(2).replace(".", ",") : "");
  const [orders, setOrders]   = useState(initialOrders);
  const [show, setShow]       = useState<Show>("open");
  const [confirm, setConfirm] = useState<{ id: string; action: "posted" | "cancel" } | null>(null);
  const [msg, setMsg]         = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start]      = useTransition();

  const priceCents = Math.round(Number(price.replace(/\./g, "").replace(",", ".")) * 100);
  const priceValid = Number.isFinite(priceCents) && priceCents > 0;
  const visible = useMemo(() => orders.filter((o) =>
    show === "all" ? true : show === "open" ? o.status === "ordered" || o.status === "printing" : o.status === show), [orders, show]);
  const pager = usePagination(visible, 25);
  const open = orders.filter((o) => o.status === "ordered" || o.status === "printing");

  function saveService() {
    start(async () => {
      const next = { enabled: service.enabled && priceValid, priceCents: priceValid ? priceCents : 0, note: service.note };
      const res = await savePrintServiceAction(next);
      if (res.ok) setService(next);
      setMsg(res.ok ? { ok: true, text: next.enabled ? "Saved. Tenants can order." : "Saved. The service is off for tenants." } : { ok: false, text: "Save failed." });
    });
  }

  function act(id: string, action: "printing" | "posted" | "cancel") {
    start(async () => {
      const res = action === "cancel" ? await cancelPrintOrderAsAdminAction(id) : await advancePrintOrderAction(id, action);
      setConfirm(null);
      setMsg(res.ok
        ? { ok: true, text: action === "cancel" ? "Cancelled. The tenant's credit is refunded." : action === "posted" ? "Marked posted: the tenant's letters are in the post." : "Marked printing: the tenant can no longer cancel." }
        : { ok: false, text: res.error ?? "That did not work." });
      setOrders(await listPrintOrdersAction());
    });
  }

  function assign(orderId: string, shopId: string) {
    start(async () => {
      const res = await assignPrintShopAction(orderId, shopId || null);
      setMsg(res.ok ? { ok: true, text: "Print shop changed. Send the order to them." } : { ok: false, text: res.error ?? "That did not work." });
      setOrders(await listPrintOrdersAction());
    });
  }

  function send(orderId: string) {
    start(async () => {
      const res = await sendOrderToShopAction(orderId);
      if (res.ok && res.link === null) {
        setSentLink(null);
        setMsg({ ok: !res.failed, text: `${res.pushed ?? 0} letter(s) sent to Print.one${res.failed ? `, ${res.failed} failed (try again)` : ""}. The order follows Print.one's status every night.` });
      } else if (res.ok && res.link) {
        setSentLink({ orderId, link: res.link, emailed: res.emailed });
        setMsg({ ok: true, text: res.emailed ? "Sent: the print shop got an email with its link." : "The link is made, but the email did not go out. Pass the link below on yourself." });
      } else if (!res.ok) setMsg({ ok: false, text: res.error });
      setOrders(await listPrintOrdersAction());
    });
  }

  const posted = orders.filter((o) => o.status === "posted");
  const revenue = posted.reduce((n, o) => n + o.totalCents, 0);
  const cost = posted.reduce((n, o) => n + (o.costCents ?? 0), 0);

  return (
    <div className="space-y-6">
      <section className="space-y-3 rounded-lg border border-neutral-200 bg-white p-4">
        <p className="text-sm font-semibold text-neutral-900">The service</p>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={service.enabled} onChange={(e) => setService({ ...service, enabled: e.target.checked })} className="mt-0.5" />
          <span>Tenants can order printing and posting from Mister Chameleon</span>
        </label>
        <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
          <div>
            <label className={LABEL}>Price per letter (€)</label>
            <input className={INPUT} value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" placeholder="1,85" />
          </div>
          <div>
            <label className={LABEL}>Note for tenants (optional)</label>
            <input className={INPUT} value={service.note} onChange={(e) => setService({ ...service, note: e.target.value })} placeholder="Printed in the Netherlands, delivered in 2 to 4 working days." />
          </div>
        </div>
        <p className="text-xs text-neutral-500">
          The tenant pays this per letter from their credit, for printing, envelope and postage. Keep your print shop&apos;s price and the postage below it.
          The print shop gets names and addresses: have a data processing agreement with them.
        </p>
        {service.enabled && !priceValid && <p className="text-xs text-amber-700">Fill in a price, or the service stays off.</p>}
        <button type="button" onClick={saveService} disabled={pending} className={BTN}>Save</button>
      </section>

      <PrintShops shops={shops} onChange={setShops} />

      <section className="space-y-3 rounded-lg border border-neutral-200 bg-white p-4" data-testid="print-orders">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-semibold text-neutral-900">Orders {open.length > 0 && <span className="ml-1 rounded bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-800">{open.length} open</span>}</p>
          <select className="rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-sm" value={show} onChange={(e) => { setShow(e.target.value as Show); pager.setPage(0); }} aria-label="Show">
            <option value="open">Open (ordered or printing)</option>
            <option value="ordered">Ordered</option>
            <option value="printing">Printing</option>
            <option value="posted">Posted</option>
            <option value="cancelled">Cancelled</option>
            <option value="all">All</option>
          </select>
        </div>
        {msg && <p className={`text-xs ${msg.ok ? "text-emerald-700" : "text-red-600"}`}>{msg.text}</p>}
        {sentLink && (
          <div className="rounded-md bg-neutral-50 px-3 py-2 text-xs text-neutral-700">
            <p>The print shop&apos;s link (shown once, works for 14 days):</p>
            <code className="mt-1 block break-all font-mono text-[11px]">{sentLink.link}</code>
          </div>
        )}
        {posted.length > 0 && (
          <p className="text-xs text-neutral-500">
            Posted so far: {euros(revenue)} from tenants, {euros(cost)} to print shops, margin <strong className="text-neutral-800">{euros(revenue - cost)}</strong>.
          </p>
        )}
        {usable.length === 0 && <p className="text-xs text-amber-700">No print shop can take orders yet: add one below the service settings, with its email and the date of the data processing agreement.</p>}
        <div className="overflow-x-auto">
          <table className="mc-stack w-full text-sm">
            <thead className="bg-neutral-50 text-left text-xs text-neutral-500">
              <tr>{["Ordered", "Tenant", "Campaign", "Letters", "Amount", "Print shop", "Margin", "Status", "PDF", ""].map((h, i) => <th key={i} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {pager.pageItems.map((o) => {
                const step = nextOrderStep(o.status);
                const parts = partOf(Array.from({ length: o.letters }), 1, PDF_PART_SIZE).parts;
                return (
                  <tr key={o.id}>
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-neutral-600">{when(o.orderedAt)}</td>
                    <td className="whitespace-nowrap px-3 py-2">{o.tenantId}</td>
                    <td className="px-3 py-2">
                      {o.campaignId
                        ? <Link href={`/admin/tenants/${encodeURIComponent(o.tenantId)}/content/letters/${encodeURIComponent(o.campaignId)}`} className="text-brand-700 hover:text-brand-900">{o.campaignName || "Campaign"}</Link>
                        : <span className="text-neutral-500">{o.campaignName || "Deleted campaign"}</span>}
                    </td>
                    <td className="px-3 py-2 tabular-nums">{o.letters}</td>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">{euros(o.totalCents)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs">
                      {o.status === "ordered" ? (
                        <span className="inline-flex flex-wrap items-center gap-2">
                          <select className="rounded-md border border-neutral-300 bg-white px-1.5 py-1 text-xs" value={o.printShopId ?? ""} onChange={(e) => assign(o.id, e.target.value)} disabled={pending} aria-label="Print shop">
                            <option value="">No print shop</option>
                            {usable.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                          </select>
                          {o.printShopId && (
                            <button type="button" onClick={() => send(o.id)} disabled={pending} className={BTN2}>
                              {shopKind(o.printShopId) === "printone" ? "Send to Print.one" : o.sentToShopAt ? "Send again" : "Send to print shop"}
                            </button>
                          )}
                        </span>
                      ) : (shopName(o.printShopId) ?? "·")}
                      {o.sentToShopAt && <span className="block text-[11px] text-neutral-400">sent {when(o.sentToShopAt)}</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs tabular-nums">
                      {(() => { const m = orderMargin(o.totalCents, o.costCents); return m.margin === null ? "·" : euros(m.margin); })()}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2"><span className={`rounded px-1.5 py-0.5 text-xs ${STATUS_STYLE[o.status]}`}>{PRINT_ORDER_LABEL[o.status]}</span></td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs">
                      {(o.status === "ordered" || o.status === "printing") && o.letters > 0 && Array.from({ length: parts }, (_, i) => i + 1).map((p) => (
                        <a key={p} href={`/api/admin/platform/print-orders/${encodeURIComponent(o.id)}/pdf?part=${p}`} className="mr-2 text-brand-700 hover:text-brand-900">
                          {parts === 1 ? "Download" : `Part ${p}`}
                        </a>
                      ))}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right text-xs">
                      {confirm?.id === o.id ? (
                        <span className="inline-flex items-center gap-2">
                          <span className="text-neutral-600">{confirm.action === "posted" ? "Posted today?" : "Cancel and refund?"}</span>
                          <button type="button" onClick={() => act(o.id, confirm.action)} disabled={pending} className={`font-medium ${confirm.action === "cancel" ? "text-red-600 hover:text-red-800" : "text-brand-700 hover:text-brand-900"}`}>Yes</button>
                          <button type="button" onClick={() => setConfirm(null)} className="text-neutral-500 hover:text-neutral-900">No</button>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-2">
                          {step === "printing" && <button type="button" onClick={() => act(o.id, "printing")} disabled={pending} className={BTN2}>Mark printing</button>}
                          {step === "posted" && <button type="button" onClick={() => setConfirm({ id: o.id, action: "posted" })} disabled={pending} className={BTN2}>Mark posted</button>}
                          {canCancelOrder(o.status) && <button type="button" onClick={() => setConfirm({ id: o.id, action: "cancel" })} className="text-red-500 hover:text-red-700">Cancel</button>}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {visible.length === 0 && <tr><td colSpan={10} className="px-3 py-6 text-center text-sm text-neutral-500">No orders here.</td></tr>}
            </tbody>
          </table>
        </div>
        <PaginationControls {...pager} label="orders" />
      </section>
    </div>
  );
}
