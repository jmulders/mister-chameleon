"use client";

/**
 * Content › Letters: the list of campaigns, with search, a filter, sorting
 * and pages. A click on a campaign opens its own page with the letters.
 */

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { campaignCodeFromName } from "@/lib/abm/letters/letter-core";
import {
  CAMPAIGN_STAGES, filterCampaigns,
  type CampaignSort, type CampaignStage, type CampaignSummary,
} from "@/lib/abm/letters/letter-lists";
import { usePagination, PaginationControls } from "@/components/admin/Pagination";
import { createCampaignAction } from "../actions";
import { BTN, INPUT, LABEL, SELECT, SortTh, fmtDay } from "./list-ui";

export function CampaignList({ tenantId, campaigns }: { tenantId: string; campaigns: CampaignSummary[] }) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [stage, setStage]   = useState<CampaignStage>("all");
  const [sort, setSort]     = useState<CampaignSort>("createdAt");
  const [dir, setDir]       = useState<"asc" | "desc">("desc");

  const [creating, setCreating] = useState(campaigns.length === 0);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [codeTouched, setCodeTouched] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const rows  = useMemo(() => filterCampaigns(campaigns, { search, filter: stage, sort, dir }), [campaigns, search, stage, sort, dir]);
  const pager = usePagination(rows, 25);
  const base  = `/admin/tenants/${encodeURIComponent(tenantId)}/content/letters`;
  const onSort = (col: CampaignSort, d: "asc" | "desc") => { setSort(col); setDir(d); pager.setPage(0); };

  function create() {
    start(async () => {
      const res = await createCampaignAction(tenantId, name, codeTouched ? code : campaignCodeFromName(name));
      if (!res.ok) { setMsg(res.error); return; }
      router.push(`${base}/${encodeURIComponent(res.campaign.id)}`);
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3" data-tour="content-letters-campaigns">
        <input
          className={`${INPUT} sm:max-w-xs`}
          value={search}
          onChange={(e) => { setSearch(e.target.value); pager.setPage(0); }}
          placeholder="Search by name or code"
          aria-label="Search campaigns"
        />
        <select className={SELECT} value={stage} onChange={(e) => { setStage(e.target.value as CampaignStage); pager.setPage(0); }} aria-label="Show">
          {CAMPAIGN_STAGES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        {!creating && (
          <button type="button" onClick={() => setCreating(true)} className={`${BTN} sm:ml-auto`}>+ New campaign</button>
        )}
      </div>

      {creating && (
        <div className="grid gap-3 rounded-lg border border-neutral-200 bg-neutral-50 p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div><label className={LABEL}>Name</label><input className={INPUT} value={name} onChange={(e) => setName(e.target.value)} placeholder="Brief Q1 2027" /></div>
          <div>
            <label className={LABEL}>Code in the QR link (?c=)</label>
            <input className={`${INPUT} font-mono`} value={codeTouched ? code : campaignCodeFromName(name)} onChange={(e) => { setCode(e.target.value); setCodeTouched(true); }} placeholder="brief-q1-2027" />
          </div>
          <div className="flex items-center gap-3">
            <button type="button" onClick={create} disabled={pending || !name.trim()} className={BTN}>Create</button>
            {campaigns.length > 0 && <button type="button" onClick={() => { setCreating(false); setMsg(null); }} className="text-sm text-neutral-500 hover:text-neutral-900">Cancel</button>}
          </div>
          {msg && <p className="text-xs text-red-600 sm:col-span-3">{msg}</p>}
        </div>
      )}

      {campaigns.length === 0 ? (
        <p className="text-sm text-neutral-500">No campaigns yet. A campaign is one mailing: give it a name, then add the leads who get a letter.</p>
      ) : (
        <div className="rounded-lg border border-neutral-200 bg-white">
          <div className="overflow-x-auto">
            <table className="mc-stack w-full text-sm" data-testid="letters-campaigns">
              <thead className="bg-neutral-50 text-left text-xs text-neutral-500">
                <tr>
                  <SortTh col="name" label="Campaign" sort={sort} dir={dir} onSort={onSort} />
                  <SortTh col="letters" label="Letters" sort={sort} dir={dir} onSort={onSort} firstDir="desc" className="text-right" />
                  <SortTh col="out" label="Printed or posted" sort={sort} dir={dir} onSort={onSort} firstDir="desc" className="hidden text-right sm:table-cell" />
                  <SortTh col="scanned" label="Scanned" sort={sort} dir={dir} onSort={onSort} firstDir="desc" className="text-right" />
                  <SortTh col="lastActivityAt" label="Last activity" sort={sort} dir={dir} onSort={onSort} firstDir="desc" className="hidden md:table-cell" />
                  <SortTh col="createdAt" label="Created" sort={sort} dir={dir} onSort={onSort} firstDir="desc" className="hidden md:table-cell" />
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {pager.pageItems.map((c) => (
                  <tr key={c.id} className="hover:bg-neutral-50">
                    <td className="px-3 py-2.5">
                      <Link href={`${base}/${encodeURIComponent(c.id)}`} className="font-medium text-neutral-900 hover:text-brand-700">{c.name}</Link>
                      <div className="font-mono text-[11px] text-neutral-400">{c.code}</div>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {c.letters}
                      {c.toPrint > 0 && <div className="text-[11px] text-neutral-400">{c.toPrint} to print</div>}
                    </td>
                    <td className="hidden px-3 py-2.5 text-right tabular-nums sm:table-cell">{c.out}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{c.scanned}</td>
                    <td className="hidden px-3 py-2.5 text-xs text-neutral-500 md:table-cell">{fmtDay(c.lastActivityAt)}</td>
                    <td className="hidden px-3 py-2.5 text-xs text-neutral-500 md:table-cell">{fmtDay(c.createdAt)}</td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr><td colSpan={6} className="px-3 py-6 text-center text-sm text-neutral-500">No campaign matches.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="px-3 pb-3">
            <PaginationControls {...pager} label="campaigns" />
          </div>
        </div>
      )}
    </div>
  );
}
