"use client";

/**
 * Retargeting › Extra audiences: next to the main audience, more lists on the
 * same platform connection, each with its own filter. Built for printed
 * letters: "got letter campaign X and scanned it", or "never scanned it".
 * The daily sync reconciles each one (lib/ad-sync/audiences.ts).
 */

import { useState, useTransition } from "react";
import { ANY_LETTER_CAMPAIGN, type ExtraAudience } from "@/lib/ad-sync/audiences";
import type { AdSyncSegment } from "@/lib/ad-sync/types";
import {
  saveExtraAudienceAction, deleteExtraAudienceAction, previewExtraAudienceAction,
} from "../actions";

const INPUT = "mt-1 w-full rounded-md border border-neutral-300 px-2.5 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200";
const LABEL = "block text-xs font-medium text-neutral-700";
const BTN   = "rounded-md bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700 disabled:opacity-50";
const BTN2  = "rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-50";

type Scan = "any" | "yes" | "no";

interface Draft {
  id:                   string | null;
  name:                 string;
  letterCampaign:       string;
  scanned:              Scan;
  requireConsent:       boolean;
  googleUserListId:     string;
  metaAudienceId:       string;
  linkedinDmpSegmentId: string;
  enabled:              boolean;
}

const EMPTY: Draft = {
  id: null, name: "", letterCampaign: ANY_LETTER_CAMPAIGN, scanned: "yes", requireConsent: true,
  googleUserListId: "", metaAudienceId: "", linkedinDmpSegmentId: "", enabled: true,
};

function draftOf(a: ExtraAudience): Draft {
  return {
    id: a.id, name: a.name,
    letterCampaign: a.segment.letterCampaign ?? ANY_LETTER_CAMPAIGN,
    scanned: a.segment.letterScanned === true ? "yes" : a.segment.letterScanned === false ? "no" : "any",
    requireConsent: a.segment.requireConsent !== false,
    googleUserListId: a.googleUserListId ?? "", metaAudienceId: a.metaAudienceId ?? "", linkedinDmpSegmentId: a.linkedinDmpSegmentId ?? "",
    enabled: a.enabled,
  };
}

function segmentOf(d: Draft): AdSyncSegment {
  return {
    requireConsent: d.requireConsent,
    letterCampaign: d.letterCampaign,
    ...(d.scanned === "any" ? {} : { letterScanned: d.scanned === "yes" }),
  };
}

export function ExtraAudiences({
  tenantId, initialAudiences, letterCampaigns, connected, syncEnabled,
}: {
  tenantId:         string;
  initialAudiences: ExtraAudience[];
  letterCampaigns:  { code: string; name: string }[];
  connected:        { google: boolean; meta: boolean; linkedin: boolean };
  syncEnabled:      boolean;
}) {
  const [audiences, setAudiences] = useState(initialAudiences);
  const [draft, setDraft]   = useState<Draft | null>(null);
  const [count, setCount]   = useState<number | null>(null);
  const [msg, setMsg]       = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [pending, start]    = useTransition();
  const anyConnected = connected.google || connected.meta || connected.linkedin;
  const campaignName = (code: string | undefined) =>
    !code || code === ANY_LETTER_CAMPAIGN ? "any letter campaign" : (letterCampaigns.find((c) => c.code === code)?.name ?? code);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => { setDraft((d) => (d ? { ...d, [k]: v } : d)); setCount(null); };

  function save() {
    if (!draft) return;
    start(async () => {
      const res = await saveExtraAudienceAction(tenantId, {
        id: draft.id, name: draft.name, segment: segmentOf(draft),
        googleUserListId: draft.googleUserListId || null, metaAudienceId: draft.metaAudienceId || null,
        linkedinDmpSegmentId: draft.linkedinDmpSegmentId || null, enabled: draft.enabled,
      });
      if (!res.ok) { setMsg(res.error); return; }
      setAudiences((cur) => (cur.some((a) => a.id === res.audience.id) ? cur.map((a) => (a.id === res.audience.id ? res.audience : a)) : [...cur, res.audience]));
      setDraft(null); setCount(null); setMsg("Saved. The next sync fills the list.");
    });
  }

  function remove(id: string) {
    start(async () => {
      const res = await deleteExtraAudienceAction(tenantId, id);
      if (res.ok) setAudiences((cur) => cur.filter((a) => a.id !== id));
      setConfirmId(null);
      setMsg(res.ok ? "Deleted. The list itself stays on the ad platform: remove it there, or reuse it." : "Could not delete.");
    });
  }

  function countPeople() {
    if (!draft) return;
    start(async () => setCount((await previewExtraAudienceAction(tenantId, segmentOf(draft))).count));
  }

  return (
    <section className="rounded-lg border border-neutral-200 bg-white p-4" data-testid="extra-audiences">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-neutral-900">Extra audiences</h2>
          <p className="mt-1 text-xs text-neutral-500">
            More lists next to the main audience, each with its own filter, for example everyone who scanned a letter campaign.
            Create an empty customer list on the ad platform first and paste its id here. They use the connection above and sync with it every day.
          </p>
        </div>
        {!draft && <button type="button" onClick={() => { setDraft({ ...EMPTY }); setMsg(null); }} className={BTN} disabled={!anyConnected}>+ New audience</button>}
      </div>

      {!anyConnected && <p className="mt-3 text-xs text-amber-700">Connect Google, Meta or LinkedIn above first.</p>}
      {anyConnected && !syncEnabled && <p className="mt-3 text-xs text-amber-700">The sync is off above, so these lists are not filled yet.</p>}

      {audiences.length > 0 && (
        <ul className="mt-3 divide-y divide-neutral-100 rounded-md border border-neutral-200">
          {audiences.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="font-medium text-neutral-900">{a.name}</span>
                {!a.enabled && <span className="ml-2 rounded bg-neutral-100 px-1.5 py-0.5 text-[11px] text-neutral-500">paused</span>}
                <span className="block text-xs text-neutral-500">
                  Got a letter of {campaignName(a.segment.letterCampaign)}
                  {a.segment.letterScanned === true ? ", and scanned it" : a.segment.letterScanned === false ? ", never scanned it" : ""}
                  {" · "}
                  {[a.googleUserListId && "Google", a.metaAudienceId && "Meta", a.linkedinDmpSegmentId && "LinkedIn"].filter(Boolean).join(", ") || "no list id yet"}
                </span>
              </span>
              {confirmId === a.id ? (
                <span className="flex items-center gap-2 text-xs">
                  <span className="text-neutral-600">Delete this audience?</span>
                  <button type="button" onClick={() => remove(a.id)} disabled={pending} className="font-medium text-red-600 hover:text-red-800">Delete</button>
                  <button type="button" onClick={() => setConfirmId(null)} className="text-neutral-500 hover:text-neutral-900">Keep</button>
                </span>
              ) : (
                <span className="flex items-center gap-3 text-xs">
                  <button type="button" onClick={() => { setDraft(draftOf(a)); setCount(null); setMsg(null); }} className="font-medium text-brand-700 hover:text-brand-900">Edit</button>
                  <button type="button" onClick={() => setConfirmId(a.id)} className="text-red-500 hover:text-red-700">Delete</button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {draft && (
        <div className="mt-3 space-y-3 rounded-md border border-neutral-200 bg-neutral-50 p-3">
          <label className={LABEL}>Name
            <input className={INPUT} value={draft.name} onChange={(e) => set("name", e.target.value)} placeholder="Scanned letter Q1 2027" />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={LABEL}>Got a letter of
              <select className={INPUT} value={draft.letterCampaign} onChange={(e) => set("letterCampaign", e.target.value)}>
                <option value={ANY_LETTER_CAMPAIGN}>Any letter campaign</option>
                {letterCampaigns.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            </label>
            <label className={LABEL}>Scanned it
              <select className={INPUT} value={draft.scanned} onChange={(e) => set("scanned", e.target.value as Scan)}>
                <option value="yes">Scanned it</option>
                <option value="no">Never scanned it</option>
                <option value="any">Either</option>
              </select>
            </label>
          </div>
          <label className="flex items-start gap-2 text-xs text-neutral-700">
            <input type="checkbox" checked={draft.requireConsent} onChange={(e) => set("requireConsent", e.target.checked)} className="mt-0.5" />
            Only leads with consent or first-party (target accounts)
          </label>
          <div className="grid gap-3 sm:grid-cols-3">
            {connected.google && (
              <label className={LABEL}>Google user list id
                <input className={INPUT} value={draft.googleUserListId} onChange={(e) => set("googleUserListId", e.target.value)} inputMode="numeric" />
              </label>
            )}
            {connected.meta && (
              <label className={LABEL}>Meta audience id
                <input className={INPUT} value={draft.metaAudienceId} onChange={(e) => set("metaAudienceId", e.target.value)} inputMode="numeric" />
              </label>
            )}
            {connected.linkedin && (
              <label className={LABEL}>LinkedIn DMP segment id
                <input className={INPUT} value={draft.linkedinDmpSegmentId} onChange={(e) => set("linkedinDmpSegmentId", e.target.value)} inputMode="numeric" />
              </label>
            )}
          </div>
          <p className="text-[11px] text-neutral-500">
            Use a new, empty list per audience: the sync adds and removes people in it, so a list shared with the main audience would get mixed up.
            Only people with an email address can be matched.
          </p>
          <label className="flex items-center gap-2 text-xs text-neutral-700">
            <input type="checkbox" checked={draft.enabled} onChange={(e) => set("enabled", e.target.checked)} />
            Sync this audience
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={save} disabled={pending || !draft.name.trim()} className={BTN}>Save audience</button>
            <button type="button" onClick={countPeople} disabled={pending} className={BTN2}>Count people</button>
            <button type="button" onClick={() => { setDraft(null); setCount(null); }} className="text-xs text-neutral-500 hover:text-neutral-900">Cancel</button>
            {count !== null && <span className="text-xs text-neutral-600" data-testid="extra-audience-count">{count} {count === 1 ? "person" : "people"} with an email or phone right now</span>}
          </div>
        </div>
      )}
      {msg && <p className="mt-2 text-xs text-neutral-600">{msg}</p>}
    </section>
  );
}
