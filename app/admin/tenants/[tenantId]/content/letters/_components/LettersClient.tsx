"use client";

import { ADMIN_LOCALE, ADMIN_TIME_ZONE } from "@/lib/admin-date";
import { useEffect, useMemo, useState, useTransition } from "react";
import type { AbmCampaign } from "@/lib/abm/letters/campaign-store";
import { campaignCodeFromName, readiness } from "@/lib/abm/letters/letter-core";
import {
  createCampaignAction, deleteCampaignAction, getCampaignDetailAction, renameCampaignAction,
  addRecipientsAction, removeRecipientsAction, listCampaignsAction,
  cancelLetterAction,
  type CampaignDetail, type SendingInfo,
} from "../actions";
import { LetterTextTab } from "./LetterTextTab";
import { SendingTab } from "./SendingTab";
import { ResultsTab } from "./ResultsTab";
import type { FollowUpSettings } from "@/lib/abm/letters/letter-results";
import type { LetterSettings, LetterVariant } from "@/lib/abm/letters/letter-template";

const INPUT = "w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200";
const LABEL = "block text-xs font-medium text-neutral-600 mb-1";
const BTN   = "rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50";
const BTN2  = "rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-50";

export interface LeadOption {
  id:         string;
  label:      string;
  company:    string;
  hasAddress: boolean;
  active:     boolean;
}

function fmtWhen(iso: string | null): string {
  if (!iso) return "·";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "·";
  return d.toLocaleString(ADMIN_LOCALE, { timeZone: ADMIN_TIME_ZONE, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** What a letter's status means, in words. */
export const STATUS_LABEL: Record<string, string> = {
  selected:   "To print",
  exported:   "In print file",
  queued:     "Sent to Stannp",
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

export function LettersClient({
  tenantId, initialCampaigns, leads, initialVariants, initialSettings, sendingInfo, followUp, slackConfigured,
}: {
  tenantId:         string;
  initialCampaigns: AbmCampaign[];
  leads:            LeadOption[];
  initialVariants:  LetterVariant[];
  initialSettings:  LetterSettings;
  sendingInfo:      SendingInfo;
  followUp:         FollowUpSettings;
  slackConfigured:  boolean;
}) {
  const [campaigns, setCampaigns] = useState(initialCampaigns);
  const [openId, setOpenId]       = useState<string | null>(initialCampaigns[0]?.id ?? null);
  const [detail, setDetail]       = useState<CampaignDetail | null>(null);
  // Lives here so the checklist above the tabs follows a save on Letter text.
  const [settings, setSettings]   = useState(initialSettings);
  const [msg, setMsg]             = useState<string | null>(null);
  const [pending, start]          = useTransition();

  // New campaign form
  const [creating, setCreating] = useState(initialCampaigns.length === 0);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [codeTouched, setCodeTouched] = useState(false);

  function load(id: string) {
    setOpenId(id);
    setDetail(null);
    start(async () => { setDetail(await getCampaignDetailAction(tenantId, id)); });
  }

  // On mount: load the campaign that is open (the newest).
  useEffect(() => {
    if (openId) load(openId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, []);

  function create() {
    start(async () => {
      const res = await createCampaignAction(tenantId, name, codeTouched ? code : campaignCodeFromName(name));
      if (!res.ok) { setMsg(res.error); return; }
      setCampaigns(await listCampaignsAction(tenantId));
      setName(""); setCode(""); setCodeTouched(false); setCreating(false); setMsg(null);
      load(res.campaign.id);
    });
  }

  function remove(id: string) {
    start(async () => {
      await deleteCampaignAction(tenantId, id);
      const fresh = await listCampaignsAction(tenantId);
      setCampaigns(fresh);
      if (openId === id) { setOpenId(null); setDetail(null); }
    });
  }

  function renamed(c: AbmCampaign) {
    setCampaigns((cur) => cur.map((x) => (x.id === c.id ? c : x)));
    setDetail((d) => (d && d.campaign.id === c.id ? { ...d, campaign: c } : d));
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
      {/* ── Campaign list ─────────────────────────────────────────── */}
      <aside className="space-y-3" data-tour="content-letters-campaigns">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-neutral-800">Campaigns</p>
          {!creating && <button type="button" onClick={() => setCreating(true)} className="text-xs font-medium text-brand-700 hover:text-brand-900">+ New</button>}
        </div>
        {creating && (
          <div className="space-y-3 rounded-lg border border-neutral-200 bg-neutral-50 p-3">
            <div><label className={LABEL}>Name</label><input className={INPUT} value={name} onChange={(e) => setName(e.target.value)} placeholder="Brief Q1 2027" /></div>
            <div>
              <label className={LABEL}>Code in the QR link (?c=)</label>
              <input className={`${INPUT} font-mono`} value={codeTouched ? code : campaignCodeFromName(name)} onChange={(e) => { setCode(e.target.value); setCodeTouched(true); }} placeholder="brief-q1-2027" />
            </div>
            <div className="flex items-center gap-3">
              <button type="button" onClick={create} disabled={pending || !name.trim()} className={BTN}>Create</button>
              {campaigns.length > 0 && <button type="button" onClick={() => setCreating(false)} className="text-sm text-neutral-500 hover:text-neutral-900">Cancel</button>}
            </div>
            {msg && <p className="text-xs text-red-600">{msg}</p>}
          </div>
        )}
        <ul className="space-y-1">
          {campaigns.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => load(c.id)}
                aria-current={openId === c.id}
                className={`w-full rounded-md px-3 py-2 text-left text-sm ${openId === c.id ? "bg-brand-50 font-medium text-brand-900" : "text-neutral-700 hover:bg-neutral-50"}`}
              >
                {c.name}
                <span className="block font-mono text-[11px] text-neutral-400">{c.code}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      {/* ── Campaign detail ───────────────────────────────────────── */}
      <section className="min-w-0">
        {!openId ? (
          <p className="text-sm text-neutral-500">Create a campaign to start.</p>
        ) : !detail ? (
          <p className="text-sm text-neutral-400">Loading…</p>
        ) : (
          <CampaignPanel
            key={detail.campaign.id}
            tenantId={tenantId}
            detail={detail}
            leads={leads}
            variants={initialVariants}
            settings={settings}
            onSettingsSaved={setSettings}
            sendingInfo={sendingInfo}
            followUp={followUp}
            slackConfigured={slackConfigured}
            pending={pending}
            reload={() => load(detail.campaign.id)}
            onDelete={() => remove(detail.campaign.id)}
            onRenamed={renamed}
          />
        )}
      </section>
    </div>
  );
}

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

function CampaignPanel({
  tenantId, detail, leads, variants, settings, onSettingsSaved, sendingInfo, followUp, slackConfigured, pending, reload, onDelete, onRenamed,
}: {
  tenantId: string;
  detail:   CampaignDetail;
  leads:    LeadOption[];
  variants: LetterVariant[];
  settings: LetterSettings;
  onSettingsSaved: (s: LetterSettings) => void;
  sendingInfo: SendingInfo;
  followUp: FollowUpSettings;
  slackConfigured: boolean;
  pending:  boolean;
  reload:   () => void;
  onDelete: () => void;
  onRenamed: (c: AbmCampaign) => void;
}) {
  const [tab, setTab] = useState<Tab>("letters");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName]   = useState(detail.campaign.name);
  const [newCode, setNewCode]   = useState(detail.campaign.code);
  const [renameMsg, setRenameMsg] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const { campaign, rows } = detail;
  const ready   = rows.filter((r) => !r.problem).length;
  const scanned = rows.filter((r) => r.scans > 0).length;
  const sendable = rows.filter((r) => !r.problem && ["selected", "exported", "failed"].includes(r.status)).length;
  const api     = `/api/admin/tenants/${encodeURIComponent(tenantId)}/letters/${encodeURIComponent(campaign.id)}`;
  const check   = readiness(settings, ready, rows.length);

  function saveName() {
    start(async () => {
      const res = await renameCampaignAction(tenantId, campaign.id, newName, detail.codeLocked ? null : newCode);
      if (!res.ok) { setRenameMsg(res.error); return; }
      onRenamed(res.campaign);
      setRenaming(false); setRenameMsg(null);
    });
  }

  return (
    <div className="space-y-5">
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
          <div className="min-w-0">
            <h2 className="flex flex-wrap items-baseline gap-x-2 text-lg font-semibold text-neutral-900">
              {campaign.name}
              <button type="button" onClick={() => setRenaming(true)} className="text-xs font-normal text-brand-700 hover:text-brand-900">Rename</button>
            </h2>
            <p className="text-xs text-neutral-500">
              QR links end in <span className="font-mono">?c={campaign.code}</span> · {rows.length} letter{rows.length === 1 ? "" : "s"}, {ready} ready to print · {scanned} scanned
            </p>
          </div>
        )}
        {!renaming && (confirmDelete ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-neutral-600">Delete the campaign and its list of letters? The scans stay with the leads.</span>
            <button type="button" onClick={onDelete} className="font-medium text-red-600 hover:text-red-800">Delete</button>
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
          tenantId={tenantId} detail={detail} leads={leads} pending={pending} reload={reload}
          printBase={`${api}/print-file`} previewBase={`${api}/preview`} ready={ready}
          privacyMissing={!check.privacy} goToText={() => setTab("text")}
        />
      )}
      {tab === "results" && (
        <ResultsTab tenantId={tenantId} campaignId={campaign.id} initialFollowUp={followUp} slackConfigured={slackConfigured} />
      )}
      {tab === "sending" && (
        <SendingTab tenantId={tenantId} campaignId={campaign.id} campaignName={campaign.name} initialInfo={sendingInfo} sendable={sendable} onSent={reload} />
      )}
      {tab === "text" && (
        <LetterTextTab
          tenantId={tenantId} campaignId={campaign.id} initialVariants={variants} initialSettings={settings}
          onSettingsSaved={onSettingsSaved} previewBase={`${api}/preview`} hasLetters={ready > 0}
        />
      )}
    </div>
  );
}

function LettersTab({
  tenantId, detail, leads, pending, reload, printBase, previewBase, ready, privacyMissing, goToText,
}: {
  tenantId:       string;
  detail:         CampaignDetail;
  leads:          LeadOption[];
  pending:        boolean;
  reload:         () => void;
  printBase:      string;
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
  const [filter, setFilter]   = useState("");
  const [note, setNote]       = useState<string | null>(null);
  const [excel, setExcel]     = useState(false);
  const [warnPrivacy, setWarnPrivacy] = useState(false);

  const printUrl   = excel ? `${printBase}?sep=semicolon` : printBase;
  const inCampaign = useMemo(() => new Set(rows.map((r) => r.leadId)), [rows]);
  const available  = leads.filter((l) => !inCampaign.has(l.id) && l.active)
    .filter((l) => !filter.trim() || `${l.label} ${l.company}`.toLowerCase().includes(filter.trim().toLowerCase()));

  function togglePick(id: string) {
    setPicked((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }
  function toggleCheck(id: string) {
    setChecked((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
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

  function download() {
    if (privacyMissing && !warnPrivacy) { setWarnPrivacy(true); return; }
    setWarnPrivacy(false);
    window.location.href = printUrl;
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
        {checked.size > 0 && <button type="button" onClick={removeChecked} disabled={busy || pending} className="text-xs text-red-500 hover:text-red-700">Remove {checked.size} selected</button>}
        {note && <span className="text-xs text-emerald-700">{note}</span>}
      </div>
      {warnPrivacy && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <span>The letters have no privacy line yet (where the data came from, how to opt out).</span>
          <button type="button" onClick={goToText} className="font-medium underline">Fill it in</button>
          <button type="button" onClick={download} className="text-amber-800 underline">Download anyway</button>
        </div>
      )}
      <p className="text-xs text-neutral-500">
        A zip for the print shop: one row per letter with the address and the personal link, a QR code per letter, and a readme.
        Tick &quot;For Excel (Dutch)&quot; if you open the list in Dutch Excel. Leads without a postal address, paused leads and people who unsubscribed are left out.
      </p>

      {picking && (
        <div className="space-y-3 rounded-lg border border-neutral-200 bg-neutral-50 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <input className={`${INPUT} max-w-xs`} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by name or company" />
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
        <div className="overflow-x-auto rounded-lg border border-neutral-200">
          <table className="w-full text-sm">
            <thead className="bg-neutral-50 text-left text-xs text-neutral-500">
              <tr>
                <th className="w-8 px-3 py-2" />
                <th className="px-3 py-2 font-medium">Lead</th>
                <th className="px-3 py-2 font-medium">Letter</th>
                <th className="px-3 py-2 text-right font-medium sm:text-left">Scans</th>
                <th className="hidden px-3 py-2 font-medium sm:table-cell">First scan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {rows.map((r) => (
                <tr key={r.recipientId}>
                  <td className="px-3 py-2 align-top"><input type="checkbox" aria-label="Select" checked={checked.has(r.recipientId)} onChange={() => toggleCheck(r.recipientId)} className="h-4 w-4 rounded border-neutral-300" /></td>
                  <td className="px-3 py-2 align-top">
                    <div className="font-medium text-neutral-900">{r.name || "·"}</div>
                    {r.company && <div className="text-xs text-neutral-500">{r.company}</div>}
                    {r.problem
                      ? <div className="text-xs text-amber-700">Not printed: {r.problem}</div>
                      : <a href={`${previewBase}?recipient=${encodeURIComponent(r.recipientId)}`} target="_blank" rel="noreferrer" className="text-xs text-brand-700 hover:text-brand-900">Preview</a>}
                    {r.error && <div className="text-xs text-red-600">{r.error}</div>}
                  </td>
                  <td className="px-3 py-2 align-top">
                    <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-xs ${STATUS_STYLE[r.status] ?? ""}`}>{STATUS_LABEL[r.status] ?? r.status}</span>
                    {r.status === "queued" && (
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
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
