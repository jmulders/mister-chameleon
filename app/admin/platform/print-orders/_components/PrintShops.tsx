"use client";

/**
 * Platform › Print orders › Print shops: the shops that print and post
 * Mister Chameleon print orders. A shop gets orders only when it is active
 * with a signed data processing agreement, and reachable: by email (a link
 * per order) or as Print.one through its API (key and campaign).
 */

import { useState, useTransition } from "react";
import { euros } from "@/lib/abm/letters/print-orders";
import { parseRegions, shopCanTakeOrders, type PrintShop } from "@/lib/abm/letters/print-shops";
import { savePrintShopAction, printoneCampaignsForShopAction } from "../actions";
import type { PrintoneCampaign } from "@/lib/abm/letters/printone";

const INPUT = "w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200";
const LABEL = "mb-1 block text-xs font-medium text-neutral-600";
const BTN   = "rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50";
const BTN2  = "rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-50";

type Draft = Omit<PrintShop, "id" | "costCents"> & { id: string | null; cost: string; apiKey: string };

const EMPTY: Draft = {
  id: null, kind: "email", hasApiKey: false, printoneCampaignId: null, apiKey: "",
  name: "", email: "", contactName: "", phone: "", cost: "", regions: "", active: true, dpaSignedOn: null, notes: "",
};

function draftOf(s: PrintShop): Draft {
  return { ...s, apiKey: "", cost: s.costCents ? (s.costCents / 100).toFixed(2).replace(".", ",") : "" };
}

function regionsText(regions: string): string {
  const r = parseRegions(regions);
  return r ? r.map(([a, b]) => (a === b ? String(a).padStart(2, "0") : `${String(a).padStart(2, "0")}-${String(b).padStart(2, "0")}`)).join(", ") : "Whole country";
}

export function PrintShops({ shops, onChange }: { shops: PrintShop[]; onChange: (s: PrintShop[]) => void }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [msg, setMsg]     = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start]  = useTransition();
  const [campaigns, setCampaigns] = useState<PrintoneCampaign[] | null>(null);
  const [testing, setTesting]     = useState<string | null>(null);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));

  function loadCampaigns(shopId: string) {
    start(async () => {
      const res = await printoneCampaignsForShopAction(shopId);
      if (res.ok) setCampaigns(res.campaigns); else setMsg({ ok: false, text: res.error });
    });
  }

  async function testLetter(shopId: string) {
    setTesting(shopId); setMsg(null);
    try {
      const res = await fetch(`/api/admin/platform/print-shops/${encodeURIComponent(shopId)}/printone-test`);
      if (!res.ok) {
        const why = await res.json().then((j: { detail?: string }) => j.detail).catch(() => null);
        setMsg({ ok: false, text: why ?? "The test did not work." });
        return;
      }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url; a.download = "printone-proefbrief.pdf"; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setMsg({ ok: true, text: "Test letter downloaded: Print.one's own preview with made-up details. Check that the address sits in the window. Nothing was printed." });
    } finally { setTesting(null); }
  }

  function save() {
    if (!draft) return;
    const costCents = Math.round(Number(draft.cost.replace(/\./g, "").replace(",", ".")) * 100) || 0;
    start(async () => {
      const res = await savePrintShopAction({ ...draft, costCents, apiKey: draft.kind === "printone" ? draft.apiKey : null });
      if (!res.ok) { setMsg({ ok: false, text: res.error }); return; }
      onChange(shops.some((s) => s.id === res.shop.id) ? shops.map((s) => (s.id === res.shop.id ? res.shop : s)) : [...shops, res.shop].sort((a, b) => a.name.localeCompare(b.name)));
      if (res.shop.kind === "printone" && !res.shop.printoneCampaignId) {
        // Next step for a Print.one shop: pick its campaign.
        setDraft(draftOf(res.shop));
        loadCampaigns(res.shop.id);
        setMsg({ ok: true, text: "Saved. Now pick the Print.one campaign (product Letter A4 for the Netherlands) and save again." });
        return;
      }
      setDraft(null); setCampaigns(null);
      setMsg({ ok: true, text: shopCanTakeOrders(res.shop) ? "Saved. This print shop can take orders." : "Saved. It takes no orders yet: it needs to be active, reachable and have a signed data processing agreement." });
    });
  }

  return (
    <section className="space-y-3 rounded-lg border border-neutral-200 bg-white p-4" data-testid="print-shops">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-neutral-900">Print shops</p>
          <p className="mt-1 text-xs text-neutral-500">
            A new order goes to the shop that serves most of its addresses, the cheapest on a tie. You can change it per order.
          </p>
        </div>
        {!draft && <button type="button" onClick={() => { setDraft({ ...EMPTY }); setMsg(null); }} className={BTN2}>+ New print shop</button>}
      </div>

      {shops.length > 0 && (
        <div className="overflow-x-auto rounded-md border border-neutral-200">
          <table className="mc-stack w-full text-sm">
            <thead className="bg-neutral-50 text-left text-xs text-neutral-500">
              <tr>{["Print shop", "Cost per letter", "Postcode areas", "Agreement", "Orders", ""].map((h, i) => <th key={i} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {shops.map((s) => (
                <tr key={s.id}>
                  <td className="px-3 py-2">
                    <span className="font-medium text-neutral-900">{s.name}</span>
                    <span className="block text-xs text-neutral-500">{s.kind === "printone" ? "Print.one API" : s.email}</span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums">{s.costCents ? euros(s.costCents) : "·"}</td>
                  <td className="px-3 py-2 text-xs text-neutral-600">{regionsText(s.regions)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs">{s.dpaSignedOn ? `Signed ${s.dpaSignedOn}` : <span className="text-amber-700">Not signed</span>}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs">{shopCanTakeOrders(s) ? <span className="text-emerald-700">Takes orders</span> : <span className="text-neutral-500">{s.active ? "Not yet" : "Paused"}</span>}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right text-xs">
                    {s.kind === "printone" && s.hasApiKey && s.printoneCampaignId && (
                      <button type="button" onClick={() => testLetter(s.id)} disabled={testing !== null} className="mr-3 text-brand-700 hover:text-brand-900">
                        {testing === s.id ? "Making…" : "Test letter"}
                      </button>
                    )}
                    <button type="button" onClick={() => { setDraft(draftOf(s)); setCampaigns(null); setMsg(null); if (s.kind === "printone" && s.hasApiKey) loadCampaigns(s.id); }} className="font-medium text-brand-700 hover:text-brand-900">Edit</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {draft && (
        <div className="space-y-3 rounded-md border border-neutral-200 bg-neutral-50 p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={LABEL}>How it gets orders</label>
              <select className={INPUT} value={draft.kind} onChange={(e) => set("kind", e.target.value === "printone" ? "printone" : "email")}>
                <option value="email">By email: a link per order</option>
                <option value="printone">Print.one: straight through its API</option>
              </select>
            </div>
            <div><label className={LABEL}>Name</label><input className={INPUT} value={draft.name} onChange={(e) => set("name", e.target.value)} placeholder={draft.kind === "printone" ? "Print.one" : "Drukkerij De Pers"} /></div>
            {draft.kind === "printone" && (
              <>
                <div>
                  <label className={LABEL}>Print.one API key</label>
                  <input className={INPUT} value={draft.apiKey} onChange={(e) => set("apiKey", e.target.value)} autoComplete="off"
                         placeholder={draft.hasApiKey ? "Stored. Paste a new key to replace it." : "From your Print.one settings"} />
                </div>
                <div>
                  <label className={LABEL}>Print.one campaign (Letter A4, Netherlands)</label>
                  {draft.id && draft.hasApiKey ? (
                    <select className={INPUT} value={draft.printoneCampaignId ?? ""} onChange={(e) => set("printoneCampaignId", e.target.value || null)} disabled={campaigns === null}>
                      <option value="">{campaigns === null ? "Loading…" : "Choose a campaign…"}</option>
                      {(campaigns ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}{c.nlProduct ? ` (${c.nlProduct})` : ""}{c.status ? ` · ${c.status}` : ""}</option>)}
                    </select>
                  ) : (
                    <p className="pt-2 text-xs text-neutral-500">Save the key first, then pick the campaign here.</p>
                  )}
                </div>
              </>
            )}
            <div><label className={LABEL}>{draft.kind === "printone" ? "Contact email (optional)" : "Email for orders"}</label><input className={INPUT} value={draft.email} onChange={(e) => set("email", e.target.value)} placeholder={draft.kind === "printone" ? "" : "orders@drukkerij.nl"} /></div>
            <div><label className={LABEL}>Contact person</label><input className={INPUT} value={draft.contactName} onChange={(e) => set("contactName", e.target.value)} /></div>
            <div><label className={LABEL}>Phone</label><input className={INPUT} value={draft.phone} onChange={(e) => set("phone", e.target.value)} /></div>
            <div><label className={LABEL}>Cost per letter (€, print, envelope and postage)</label><input className={INPUT} value={draft.cost} onChange={(e) => set("cost", e.target.value)} inputMode="decimal" placeholder="1,60" /></div>
            <div>
              <label className={LABEL}>Postcode areas (first two digits)</label>
              <input className={INPUT} value={draft.regions} onChange={(e) => set("regions", e.target.value)} placeholder="10-19, 35 (empty = whole country)" />
            </div>
            <div><label className={LABEL}>Data processing agreement signed on</label><input type="date" className={INPUT} value={draft.dpaSignedOn ?? ""} onChange={(e) => set("dpaSignedOn", e.target.value || null)} /></div>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input type="checkbox" checked={draft.active} onChange={(e) => set("active", e.target.checked)} />
              Active
            </label>
          </div>
          <div><label className={LABEL}>Notes (only for you)</label><textarea className={INPUT} rows={2} value={draft.notes} onChange={(e) => set("notes", e.target.value)} /></div>
          <p className="text-xs text-neutral-500">
            The print shop handles names and addresses, so it is a sub-processor: it only gets orders once the agreement date is filled in.
            {draft.kind === "printone" && " Orders for Print.one go out the night after they were placed (tenants can cancel until then), or right away with Send to Print.one."}
          </p>
          <div className="flex items-center gap-3">
            <button type="button" onClick={save} disabled={pending || !draft.name.trim()} className={BTN}>Save print shop</button>
            <button type="button" onClick={() => setDraft(null)} className="text-sm text-neutral-500 hover:text-neutral-900">Cancel</button>
          </div>
        </div>
      )}
      {msg && <p className={`text-xs ${msg.ok ? "text-emerald-700" : "text-red-600"}`}>{msg.text}</p>}
    </section>
  );
}
