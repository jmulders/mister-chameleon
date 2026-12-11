"use client";

/**
 * Content › Letters › one campaign: its letters (with search, a filter,
 * sorting and pages), the letter text, sending and results.
 */

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { AbmCampaign } from "@/lib/abm/letters/campaign-store";
import { readiness, PDF_PART_SIZE } from "@/lib/abm/letters/letter-core";
import {
  LETTER_FILTERS, filterLetters, letterFilterCounts,
  type LetterFilter, type LetterSort,
} from "@/lib/abm/letters/letter-lists";
import { usePagination, PaginationControls } from "@/components/admin/Pagination";
import {
  deleteCampaignAction, getCampaignDetailAction, renameCampaignAction,
  addRecipientsAction, removeRecipientsAction, cancelLetterAction, markPostedAction,
  type CampaignDetail, type SendingInfo,
} from "../actions";
import { LetterTextTab } from "./LetterTextTab";
import { SendingTab } from "./SendingTab";
import { PrintOrderSection } from "./PrintOrderSection";
import { PrintoneSection } from "./PrintoneSection";
import { ResultsTab } from "./ResultsTab";
import { BTN, BTN2, INPUT, LABEL, SELECT, SortTh, fmtWhen } from "./list-ui";
import type { FollowUpSettings } from "@/lib/abm/letters/letter-results";
import type { LetterSettings, LetterVariant } from "@/lib/abm/letters/letter-template";

export interface LeadOption {
  id:         string;
  label:      string;
  company:    string;
  hasAddress: boolean;
  active:     boolean;
}

/** What a letter's status means, in words. */
export const STATUS_LABEL: Record<string, string> = {
  selected:   "To print",
  exported:   "In print file",
  queued:     "Sent for printing",
  printing:   "Printing",
  dispatched: "In the post",
  delivered:  "Delivered",
  returned:   "Returned",
  cancelled:  "Cancelled",
  failed:     "Failed",
};

const STATUS_STYLE: Record<string, string> = {
  selected:   "bg-neutral-100 text-neutral-600",
  exported:   "bg-sky-50 text-sky-700",
  queued:     "bg-sky-50 text-sky-700",
  printing:   "bg-sky-50 text-sky-700",
  dispatched: "bg-indigo-50 text-indigo-700",
  delivered:  "bg-emerald-50 text-emerald-700",
  returned:   "bg-amber-50 text-amber-700",
  cancelled:  "bg-neutral-100 text-neutral-500",
  failed:     "bg-red-50 text-red-700",
};

type Tab = "letters" | "text" | "sending" | "results";

const TABS: [Tab, string][] = [["letters", "Letters"], ["text", "Letter text"], ["sending", "Sending"], ["results", "Results"]];

function Check({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      <span aria-hidden="true" className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${ok ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-800"}`}>{ok ? "✓" : "!"}</span>
      <span className={ok ? "text-neutral-600" : "text-neutral-800"}>{children}</span>
    </li>
  );
}

export function CampaignPanel({
  tenantId, initialDetail, leads, variants, initialSettings, sendingInfo, followUp, slackConfigured, campaigns,
}: {
  tenantId:        string;
  initialDetail:   CampaignDetail;
  leads:           LeadOption[];
  variants:        LetterVariant[];
  initialSettings: LetterSettings;
  sendingInfo:     SendingInfo;
  followUp:        FollowUpSettings;
  slackConfigured: boolean;
  /** Every campaign of the tenant (follow-up letters pick one). */
  campaigns:       { id: string; name: string }[];
}) {
  const router = useRouter();
  const [detail, setDetail] = useState(initialDetail);
  // Lives here so the checklist above the tabs follows a save on Letter text.
  const [settings, setSettings] = useState(initialSettings);
  const [tab, setTab] = useState<Tab>("letters");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName]   = useState(detail.campaign.name);
  const [newCode, setNewCode]   = useState(detail.campaign.code);
  const [renameMsg, setRenameMsg] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const { campaign, rows } = detail;
  const listHref = `/admin/tenants/${encodeURIComponent(tenantId)}/content/letters`;
  const ready    = rows.filter((r) => !r.problem).length;
  const scanned  = rows.filter((r) => r.scans > 0).length;
  const sendable = rows.filter((r) => !r.problem && ["selected", "exported", "failed"].includes(r.status)).length;
  const api      = `/api/admin/tenants/${encodeURIComponent(tenantId)}/letters/${encodeURIComponent(campaign.id)}`;
  const check    = readiness(settings, ready, rows.length);

  function reload() {
    start(async () => {
      const fresh = await getCampaignDetailAction(tenantId, campaign.id);
      if (fresh) setDetail(fresh);
    });
  }

  function remove() {
    start(async () => {
      await deleteCampaignAction(tenantId, campaign.id);
      router.push(listHref);
    });
  }

  function saveName() {
    start(async () => {
      const res = await renameCampaignAction(tenantId, campaign.id, newName, detail.codeLocked ? null : newCode);
      if (!res.ok) { setRenameMsg(res.error); return; }
      setDetail((d) => ({ ...d, campaign: res.campaign as AbmCampaign }));
      setRenaming(false); setRenameMsg(null);
      router.refresh(); // the page title above is the campaign's name

    });
  }

  return (
    <div className="space-y-5">
      <Link href={listHref} className="inline-block text-xs font-medium text-brand-700 hover:text-brand-900">← All campaigns</Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        {renaming ? (
          <div className="w-full space-y-2 rounded-lg border border-neutral-200 bg-neutral-50 p-3 sm:max-w-md">
            <div><label className={LABEL}>Name</label><input className={INPUT} value={newName} onChange={(e) => setNewName(e.target.value)} /></div>
            <div>
              <label className={LABEL}>Code in the QR link (?c=)</label>
              <input className={`${INPUT} font-mono disabled:bg-neutral-100 disabled:text-neutral-500`} value={newCode} onChange={(e) => setNewCode(e.target.value)} disabled={detail.codeLocked} />
              {detail.codeLocked && <p className="mt-1 text-xs text-neutral-500">Letters of this campaign are out, so the code stays: the printed QR codes use it.</p>}
            </div>
            <div className="flex items-center gap-3">
              <button type="button" onClick={saveName} disabled={busy || !newName.trim()} className={BTN}>Save</button>
              <button type="button" onClick={() => { setRenaming(false); setNewName(campaign.name); setNewCode(campaign.code); setRenameMsg(null); }} className="text-sm text-neutral-500 hover:text-neutral-900">Cancel</button>
            </div>
            {renameMsg && <p className="text-xs text-red-600">{renameMsg}</p>}
          </div>
        ) : (
          <p className="min-w-0 text-xs text-neutral-500">
            QR links end in <span className="font-mono">?c={campaign.code}</span> · {rows.length} letter{rows.length === 1 ? "" : "s"}, {ready} ready to print · {scanned} scanned
            <button type="button" onClick={() => setRenaming(true)} className="ml-2 font-medium text-brand-700 hover:text-brand-900">Rename</button>
          </p>
        )}
        {!renaming && (confirmDelete ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-neutral-600">Delete the campaign and its list of letters? The scans stay with the leads.</span>
            <button type="button" onClick={remove} disabled={busy} className="font-medium text-red-600 hover:text-red-800">Delete</button>
            <button type="button" onClick={() => setConfirmDelete(false)} className="text-neutral-500 hover:text-neutral-900">Keep</button>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirmDelete(true)} className="text-xs text-red-500 hover:text-red-700">Delete campaign</button>
        ))}
      </div>

      {/* ── Before you print ─────────────────────────────────────── */}
      {!(check.sender && check.privacy && check.letters) && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-sm" data-testid="letters-checklist">
          <p className="mb-2 font-medium text-neutral-900">Before you print</p>
          <ul className="space-y-1.5">
            <Check ok={check.letters}>
              {check.letters ? `${ready} of ${rows.length} letters have a postal address.` : <>No letter can be printed yet. <button type="button" onClick={() => setTab("letters")} className="text-brand-700 underline">Add leads with a postal address</button>.</>}
            </Check>
            <Check ok={check.sender}>
              {check.sender ? "Sender is filled in." : <>Fill in the sender (your company and address). <button type="button" onClick={() => setTab("text")} className="text-brand-700 underline">Letter text</button></>}
            </Check>
            <Check ok={check.privacy}>
              {check.privacy ? "Privacy line is filled in." : <>Fill in where the data came from and how to opt out: the law asks for it on every letter. <button type="button" onClick={() => setTab("text")} className="text-brand-700 underline">Letter text</button></>}
            </Check>
          </ul>
        </div>
      )}

      <div role="tablist" aria-label="Campaign" data-tour="content-letters-tabs" className="-mx-1 flex gap-1 overflow-x-auto border-b border-neutral-200 px-1">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-sm ${tab === id ? "border-brand-600 font-medium text-neutral-900" : "border-transparent text-neutral-500 hover:text-neutral-800"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "letters" && (
        <LettersTab
          tenantId={tenantId} detail={detail} leads={leads} pending={busy} reload={reload}
          printBase={`${api}/print-file`} pdfBase={`${api}/print-pdf`} previewBase={`${api}/preview`} ready={ready}
          privacyMissing={!check.privacy} goToText={() => setTab("text")}
        />
      )}
      {tab === "results" && (
        <ResultsTab tenantId={tenantId} campaignId={campaign.id} initialFollowUp={followUp} slackConfigured={slackConfigured} campaigns={campaigns} />
      )}
      {tab === "sending" && (
        <div className="space-y-6">
          <div className="text-sm text-neutral-700" data-testid="letters-sending-ways">
            <p className="font-medium text-neutral-900">Three ways to get the letters printed and posted</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-neutral-600">
              <li><strong>Mister Chameleon</strong> prints and posts them for you, paid per letter from your credit (below, when available).</li>
              <li><strong>Your own print shop</strong>: download the print-ready PDF or the print file on the <button type="button" onClick={() => setTab("letters")} className="text-brand-700 underline">Letters</button> tab and mark them posted afterwards.</li>
              <li><strong>A print-and-mail service</strong> with your own account: Print.one (Netherlands) or Stannp, connected from here.</li>
            </ul>
          </div>
          <PrintOrderSection tenantId={tenantId} campaignId={campaign.id} privacyMissing={!check.privacy} onOrdered={reload} />
          <PrintoneSection tenantId={tenantId} campaignId={campaign.id} sendable={sendable} privacyMissing={!check.privacy} onSent={reload} />
          <p className="text-sm font-semibold text-neutral-900">Through Stannp</p>
          <SendingTab tenantId={tenantId} campaignId={campaign.id} campaignName={campaign.name} initialInfo={sendingInfo} sendable={sendable} onSent={reload} />
        </div>
      )}
      {tab === "text" && (
        <LetterTextTab
          tenantId={tenantId} campaignId={campaign.id} initialVariants={variants} initialSettings={settings}
          onSettingsSaved={setSettings} previewBase={`${api}/preview`} hasLetters={ready > 0}
        />
      )}
    </div>
  );
}

function LettersTab({
  tenantId, detail, leads, pending, reload, printBase, pdfBase, previewBase, ready, privacyMissing, goToText,
}: {
  tenantId:       string;
  detail:         CampaignDetail;
  leads:          LeadOption[];
  pending:        boolean;
  reload:         () => void;
  printBase:      string;
  pdfBase:        string;
  previewBase:    string;
  ready:          number;
  privacyMissing: boolean;
  goToText:       () => void;
}) {
  const { campaign, rows } = detail;
  const [busy, start] = useTransition();
  const [picking, setPicking] = useState(false);
  const [picked, setPicked]   = useState<Set<string>>(new Set());
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [leadFilter, setLeadFilter] = useState("");
  const [note, setNote]       = useState<string | null>(null);
  const [excel, setExcel]     = useState(false);
  // The download waiting for "Download anyway" when the privacy line is missing.
  const [warnPrivacy, setWarnPrivacy] = useState<null | (() => void)>(null);
  const [makingPdf, setMakingPdf]     = useState<number | null>(null);
  const [confirmPostAll, setConfirmPostAll] = useState(false);

  // Printing through a print shop: one PDF per PDF_PART_SIZE letters.
  const toPrint     = rows.filter((r) => !r.problem && (r.status === "selected" || r.status === "exported")).length;
  const pdfParts    = Math.ceil(toPrint / PDF_PART_SIZE);
  const inPrintFile = rows.filter((r) => r.status === "exported" && !r.providerStatus);
  const checkedInPrintFile = inPrintFile.filter((r) => checked.has(r.recipientId)).map((r) => r.recipientId);

  // The list of letters: search, filter, sort, pages.
  const [search, setSearch] = useState("");
  const [show, setShow]     = useState<LetterFilter>("all");
  const [sort, setSort]     = useState<LetterSort>("name");
  const [dir, setDir]       = useState<"asc" | "desc">("asc");
  const counts  = useMemo(() => letterFilterCounts(rows), [rows]);
  const visible = useMemo(() => filterLetters(rows, { search, filter: show, sort, dir }), [rows, search, show, sort, dir]);
  const pager   = usePagination(visible, 50);
  const onSort  = (col: LetterSort, d: "asc" | "desc") => { setSort(col); setDir(d); pager.setPage(0); };
  const pageIds = pager.pageItems.map((r) => r.recipientId);
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => checked.has(id));

  const printUrl   = excel ? `${printBase}?sep=semicolon` : printBase;
  const inCampaign = useMemo(() => new Set(rows.map((r) => r.leadId)), [rows]);
  const available  = leads.filter((l) => !inCampaign.has(l.id) && l.active)
    .filter((l) => !leadFilter.trim() || `${l.label} ${l.company}`.toLowerCase().includes(leadFilter.trim().toLowerCase()));

  function togglePick(id: string) {
    setPicked((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }
  function toggleCheck(id: string) {
    setChecked((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }
  function togglePage() {
    setChecked((cur) => {
      const n = new Set(cur);
      for (const id of pageIds) if (allOnPage) n.delete(id); else n.add(id);
      return n;
    });
  }

  function add() {
    start(async () => {
      const res = await addRecipientsAction(tenantId, campaign.id, [...picked]);
      setNote(`${res.added} lead${res.added === 1 ? "" : "s"} added.`);
      setPicked(new Set()); setPicking(false);
      reload();
    });
  }

  function removeChecked() {
    start(async () => {
      const res = await removeRecipientsAction(tenantId, campaign.id, [...checked]);
      setNote(`${res.removed} removed${res.removed < checked.size ? " (letters already sent stay on the list)" : ""}.`);
      setChecked(new Set());
      reload();
    });
  }

  /** Run a download, after the privacy warning when the line is missing. */
  function guarded(go: () => void) {
    if (privacyMissing) { setWarnPrivacy(() => go); return; }
    go();
  }

  function download() {
    guarded(() => { window.location.href = printUrl; });
  }

  /** Fetch one part of the print-ready PDF, save it, and show the new statuses. */
  function downloadPdf(part: number) {
    guarded(async () => {
      setMakingPdf(part);
      try {
        const res = await fetch(`${pdfBase}?part=${part}`);
        if (!res.ok) {
          const why = await res.json().then((j: { detail?: string }) => j.detail).catch(() => null);
          setNote(`Could not make the PDF${why ? `: ${why}` : ". Try again."}`);
          return;
        }
        const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? `brieven-${campaign.code}.pdf`;
        const url = URL.createObjectURL(await res.blob());
        const a = document.createElement("a");
        a.href = url; a.download = name; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        setNote(`${res.headers.get("x-letters") ?? ""} letters in ${name}.`);
        reload();
      } catch {
        setNote("Could not make the PDF. Try again.");
      } finally {
        setMakingPdf(null);
      }
    });
  }

  function markPosted(ids: string[]) {
    start(async () => {
      const res = await markPostedAction(tenantId, campaign.id, ids);
      setNote(`${res.posted} letter${res.posted === 1 ? "" : "s"} marked as posted.`);
      setConfirmPostAll(false);
      setChecked(new Set());
      reload();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" onClick={() => setPicking((p) => !p)} data-tour="content-letters-add" className={BTN2}>{picking ? "Close" : "+ Add leads"}</button>
        <span data-tour="content-letters-print" className="inline-flex flex-wrap items-center gap-x-3 gap-y-2">
          <button type="button" onClick={download} disabled={ready === 0} className={BTN2}>Download print file (zip)</button>
          <label className="inline-flex items-center gap-1.5 text-xs text-neutral-600">
            <input type="checkbox" checked={excel} onChange={(e) => setExcel(e.target.checked)} className="h-3.5 w-3.5 rounded border-neutral-300" />
            For Excel (Dutch)
          </label>
        </span>
        {note && <span className="text-xs text-emerald-700">{note}</span>}
      </div>
      {warnPrivacy && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <span>The letters have no privacy line yet (where the data came from, how to opt out).</span>
          <button type="button" onClick={() => { setWarnPrivacy(null); goToText(); }} className="font-medium underline">Fill it in</button>
          <button type="button" onClick={() => { const go = warnPrivacy; setWarnPrivacy(null); go(); }} className="text-amber-800 underline">Download anyway</button>
        </div>
      )}
      <p className="text-xs text-neutral-500">
        A zip for the print shop: one row per letter with the address and the personal link, a QR code per letter, and a readme.
        Tick &quot;For Excel (Dutch)&quot; if you open the list in Dutch Excel. Leads without a postal address, paused leads and people who unsubscribed are left out.
      </p>

      <div className="space-y-2 rounded-lg border border-neutral-200 p-3" data-testid="letters-print-shop">
        <p className="text-sm font-medium text-neutral-900">Through a print shop</p>
        <p className="text-xs text-neutral-500">
          One PDF with every letter still to print, one A4 page each. The address sits in the window of a C5 or DL window envelope with the window on the left.
          Send it to your print shop. Downloading marks the letters &quot;In print file&quot;. When the print shop has posted them, mark them as posted here: then the
          follow-ups count from that day.
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {toPrint === 0 ? (
            <span className="text-xs text-neutral-500">No letters to print.</span>
          ) : Array.from({ length: pdfParts }, (_, i) => i + 1).map((part) => (
            <button key={part} type="button" onClick={() => downloadPdf(part)} disabled={makingPdf !== null} className={BTN2}>
              {makingPdf === part ? "Making the PDF…" : pdfParts === 1
                ? `Print-ready PDF (${toPrint} letter${toPrint === 1 ? "" : "s"})`
                : `PDF part ${part} (${(part - 1) * PDF_PART_SIZE + 1}–${Math.min(part * PDF_PART_SIZE, toPrint)})`}
            </button>
          ))}
          {inPrintFile.length > 0 && (checkedInPrintFile.length > 0 ? (
            <button type="button" onClick={() => markPosted(checkedInPrintFile)} disabled={busy} className={BTN2}>
              Mark {checkedInPrintFile.length} selected as posted
            </button>
          ) : confirmPostAll ? (
            <span className="inline-flex flex-wrap items-center gap-2 text-xs">
              <span className="text-neutral-600">Mark all {inPrintFile.length} letters in a print file as posted today?</span>
              <button type="button" onClick={() => markPosted(inPrintFile.map((r) => r.recipientId))} disabled={busy} className="font-medium text-brand-700 hover:text-brand-900">Mark as posted</button>
              <button type="button" onClick={() => setConfirmPostAll(false)} className="text-neutral-500 hover:text-neutral-900">Cancel</button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirmPostAll(true)} className={BTN2}>
              Mark all {inPrintFile.length} in print file as posted
            </button>
          ))}
        </div>
      </div>

      {picking && (
        <div className="space-y-3 rounded-lg border border-neutral-200 bg-neutral-50 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <input className={`${INPUT} max-w-xs`} value={leadFilter} onChange={(e) => setLeadFilter(e.target.value)} placeholder="Filter by name or company" />
            <button type="button" onClick={() => setPicked(new Set(available.filter((l) => l.hasAddress).map((l) => l.id)))} className="text-xs text-brand-700 hover:text-brand-900">Select all with an address</button>
            <button type="button" onClick={() => setPicked(new Set())} className="text-xs text-neutral-500 hover:text-neutral-900">Clear</button>
          </div>
          {available.length === 0 ? (
            <p className="text-xs text-neutral-500">No more active leads to add.</p>
          ) : (
            <ul className="max-h-72 divide-y divide-neutral-100 overflow-y-auto rounded-md border border-neutral-200 bg-white">
              {available.map((l) => (
                <li key={l.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm">
                    <input type="checkbox" checked={picked.has(l.id)} onChange={() => togglePick(l.id)} className="h-4 w-4 rounded border-neutral-300" />
                    <span className="min-w-0 flex-1 truncate">{l.label}{l.company && <span className="text-neutral-400"> · {l.company}</span>}</span>
                    {!l.hasAddress && <span className="shrink-0 text-[11px] text-amber-700">no address</span>}
                  </label>
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={add} disabled={busy || picked.size === 0} className={BTN}>Add {picked.size || ""} to campaign</button>
        </div>
      )}

      {rows.length === 0 ? (
        <p className="text-sm text-neutral-500">No letters yet. Add leads to this campaign.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <input
              className={`${INPUT} sm:max-w-xs`}
              value={search}
              onChange={(e) => { setSearch(e.target.value); pager.setPage(0); }}
              placeholder="Search by name or company"
              aria-label="Search letters"
            />
            <select className={SELECT} value={show} onChange={(e) => { setShow(e.target.value as LetterFilter); pager.setPage(0); }} aria-label="Show">
              {LETTER_FILTERS.map(([id, label]) => <option key={id} value={id}>{label} ({counts[id]})</option>)}
            </select>
            {checked.size > 0 && (
              <span className="inline-flex items-center gap-3 text-xs">
                <span className="text-neutral-600">{checked.size} selected</span>
                <button type="button" onClick={removeChecked} disabled={busy || pending} className="text-red-500 hover:text-red-700">Remove from campaign</button>
                <button type="button" onClick={() => setChecked(new Set())} className="text-neutral-500 hover:text-neutral-900">Clear</button>
              </span>
            )}
          </div>

          <div className="rounded-lg border border-neutral-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-sm" data-testid="letters-list">
                <thead className="bg-neutral-50 text-left text-xs text-neutral-500">
                  <tr>
                    <th className="w-8 px-3 py-2">
                      <input type="checkbox" aria-label="Select all on this page" checked={allOnPage} onChange={togglePage} className="h-4 w-4 rounded border-neutral-300" />
                    </th>
                    <SortTh col="name" label="Lead" sort={sort} dir={dir} onSort={onSort} />
                    <SortTh col="company" label="Company" sort={sort} dir={dir} onSort={onSort} className="hidden md:table-cell" />
                    <SortTh col="status" label="Letter" sort={sort} dir={dir} onSort={onSort} />
                    <SortTh col="scans" label="Scans" sort={sort} dir={dir} onSort={onSort} firstDir="desc" className="text-right sm:text-left" />
                    <SortTh col="firstScanAt" label="First scan" sort={sort} dir={dir} onSort={onSort} firstDir="desc" className="hidden sm:table-cell" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {pager.pageItems.map((r) => (
                    <tr key={r.recipientId}>
                      <td className="px-3 py-2 align-top"><input type="checkbox" aria-label="Select" checked={checked.has(r.recipientId)} onChange={() => toggleCheck(r.recipientId)} className="h-4 w-4 rounded border-neutral-300" /></td>
                      <td className="px-3 py-2 align-top">
                        <div className="font-medium text-neutral-900">{r.name || "·"}</div>
                        {r.company && <div className="text-xs text-neutral-500 md:hidden">{r.company}</div>}
                        {r.problem
                          ? <div className="text-xs text-amber-700">Not printed: {r.problem}</div>
                          : <a href={`${previewBase}?recipient=${encodeURIComponent(r.recipientId)}`} target="_blank" rel="noreferrer" className="text-xs text-brand-700 hover:text-brand-900">Preview</a>}
                        {r.error && <div className="text-xs text-red-600">{r.error}</div>}
                      </td>
                      <td className="hidden px-3 py-2 align-top text-neutral-700 md:table-cell">{r.company || "·"}</td>
                      <td className="px-3 py-2 align-top">
                        <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-xs ${STATUS_STYLE[r.status] ?? ""}`}>{STATUS_LABEL[r.status] ?? r.status}</span>
                        {r.status === "queued" && (r.provider === "stannp" || r.provider === "printone") && (
                          <button
                            type="button"
                            onClick={() => start(async () => { const res = await cancelLetterAction(tenantId, r.recipientId); setNote(res.ok ? "Letter cancelled." : res.error ?? "Could not cancel."); reload(); })}
                            disabled={busy}
                            className="ml-2 text-xs text-red-500 hover:text-red-700"
                          >
                            Cancel
                          </button>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right align-top tabular-nums sm:text-left">
                        {r.scans}
                        {r.firstScanAt && <div className="text-[11px] text-neutral-400 sm:hidden">{fmtWhen(r.firstScanAt)}</div>}
                      </td>
                      <td className="hidden px-3 py-2 align-top text-xs text-neutral-500 sm:table-cell">{fmtWhen(r.firstScanAt)}</td>
                    </tr>
                  ))}
                  {visible.length === 0 && (
                    <tr><td colSpan={6} className="px-3 py-6 text-center text-sm text-neutral-500">No letter matches.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="px-3 pb-3">
              <PaginationControls {...pager} label="letters" />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
