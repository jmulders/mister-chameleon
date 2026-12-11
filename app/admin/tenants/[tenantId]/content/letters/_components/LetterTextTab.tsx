"use client";

import { useState, useTransition } from "react";
import { FlatGroupEditor } from "@/components/rules/ConditionBuilder";
import type { RuleCondition } from "@/decision/rules/stored-rule";
import {
  DEFAULT_LETTER, STANDARD_PRIORITY, isStandardVariant, type LetterSettings, type LetterVariant,
} from "@/lib/abm/letters/letter-template";
import {
  listLetterVariantsAction, saveLetterVariantAction, deleteLetterVariantAction, saveLetterSettingsAction,
} from "../actions";
import { LetterLook } from "./LetterLook";

const INPUT = "w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200";
const LABEL = "block text-xs font-medium text-neutral-600 mb-1";
const BTN   = "rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50";
const BTN2  = "rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-50";

const FIRST_CONDITION: RuleCondition = { type: "field", field: "companyIndustry", operator: "contains", value: "" };

interface Draft {
  id?:        string;
  /** The tenant's standard letter: no name, scope, priority or condition. */
  standard:   boolean;
  label:      string;
  forAll:     boolean;
  priority:   number;
  useRule:    boolean;
  condition:  RuleCondition;
  headline:   string;
  salutation: string;
  body:       string;
  closing:    string;
  qrCaption:  string;
}

function draftFrom(v: LetterVariant | null): Draft {
  return v ? {
    id: v.id, standard: false, label: v.label, forAll: v.campaignId === null, priority: v.priority,
    useRule: v.condition !== null, condition: v.condition ?? FIRST_CONDITION,
    headline: v.headline, salutation: v.salutation, body: v.body, closing: v.closing, qrCaption: v.qrCaption,
  } : {
    standard: false, label: "", forAll: false, priority: 100, useRule: true, condition: FIRST_CONDITION,
    headline: "", salutation: "", body: "", closing: "", qrCaption: "",
  };
}

/** The standard letter as an editable draft: the stored one, else the built-in text written out. */
function standardDraft(v: LetterVariant | undefined): Draft {
  const src = v ?? DEFAULT_LETTER;
  return {
    id: v?.id, standard: true, label: "Standaardbrief", forAll: true, priority: STANDARD_PRIORITY,
    useRule: false, condition: FIRST_CONDITION,
    headline: src.headline || DEFAULT_LETTER.headline, salutation: src.salutation || DEFAULT_LETTER.salutation,
    body: src.body || DEFAULT_LETTER.body, closing: src.closing || DEFAULT_LETTER.closing,
    qrCaption: src.qrCaption || DEFAULT_LETTER.qrCaption,
  };
}

const FIELD_LABEL: Record<string, string> = {
  companyIndustry: "industry", companySize: "company size", companyName: "company",
  countryCode: "country", region: "region", city: "city", companyType: "company type", industryGroup: "industry group",
  // The letter before this one: a follow-up letter can respond to it.
  letterScanned: "previous letter scanned", letterCampaign: "previous letter campaign",
  letterVariant: "previous letter variant", daysSinceLetter: "days since previous letter",
};

/** A short, readable summary of a condition for the list. */
function describe(c: RuleCondition | null): string {
  if (!c) return "Every lead (fallback)";
  const leaf = (x: RuleCondition): string => {
    const f = x as { type?: string; field?: string; operator?: string; value?: unknown };
    if (f.type === "field") return `${FIELD_LABEL[f.field ?? ""] ?? f.field} ${String(f.operator).replace(/_/g, " ")} ${Array.isArray(f.value) ? f.value.join(", ") : String(f.value ?? "")}`.trim();
    return f.type ?? "condition";
  };
  const g = c as { type?: string; logic?: string; conditions?: RuleCondition[] };
  return g.type === "group" && g.conditions ? g.conditions.map(leaf).join(` ${g.logic ?? "and"} `) : leaf(c);
}

export function LetterTextTab({
  tenantId, campaignId, initialVariants, initialSettings, onSettingsSaved, previewBase, hasLetters,
}: {
  tenantId:        string;
  campaignId:      string;
  initialVariants: LetterVariant[];
  initialSettings: LetterSettings;
  onSettingsSaved: (s: LetterSettings) => void;
  previewBase:     string;
  hasLetters:      boolean;
}) {
  const [variants, setVariants] = useState(initialVariants);
  const [settings, setSettings] = useState(initialSettings);
  const [draft, setDraft]       = useState<Draft | null>(null);
  const [msg, setMsg]           = useState<string | null>(null);
  const [settingsMsg, setSettingsMsg] = useState<string | null>(null);
  const [pending, start]        = useTransition();

  const standard = variants.find(isStandardVariant);
  const relevant = variants
    .filter((v) => !isStandardVariant(v) && (v.campaignId === null || v.campaignId === campaignId))
    .sort((a, b) => (a.campaignId ? 0 : 1) - (b.campaignId ? 0 : 1) || a.priority - b.priority);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));

  function save() {
    if (!draft) return;
    start(async () => {
      const res = await saveLetterVariantAction(tenantId, {
        id:         draft.id,
        campaignId: draft.standard || draft.forAll ? null : campaignId,
        label:      draft.standard ? "Standaardbrief" : draft.label,
        priority:   draft.standard ? STANDARD_PRIORITY : Math.min(draft.priority, STANDARD_PRIORITY - 1),
        condition:  !draft.standard && draft.useRule ? draft.condition : null,
        headline:   draft.headline, salutation: draft.salutation, body: draft.body,
        closing:    draft.closing,  qrCaption:  draft.qrCaption,
      });
      if (!res.ok) { setMsg(res.error); return; }
      setVariants(await listLetterVariantsAction(tenantId));
      setDraft(null); setMsg("Saved.");
    });
  }

  function remove(id: string) {
    start(async () => {
      await deleteLetterVariantAction(tenantId, id);
      setVariants((cur) => cur.filter((v) => v.id !== id));
      if (draft?.id === id) setDraft(null);
    });
  }

  function saveSettings() {
    start(async () => {
      const res = await saveLetterSettingsAction(tenantId, settings);
      setSettingsMsg(res.ok ? "Saved." : "Save failed.");
      if (res.ok) onSettingsSaved(settings);
    });
  }

  const art14Missing = !settings.dataSource.trim() || !settings.optOut.trim();

  const form = draft && (
    <div className="space-y-4 rounded-lg border border-neutral-200 bg-neutral-50 p-5">
      {draft.standard ? (
        <p className="text-sm font-medium text-neutral-800">Standard letter <span className="text-xs font-normal text-neutral-500">· every lead that no variant is for gets this text</span></p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div><label className={LABEL}>Name</label><input className={INPUT} value={draft.label} onChange={(e) => set("label", e.target.value)} placeholder="Logistics" /></div>
            <div>
              <label className={LABEL}>For</label>
              <select className={INPUT} value={draft.forAll ? "all" : "this"} onChange={(e) => set("forAll", e.target.value === "all")}>
                <option value="this">This campaign</option>
                <option value="all">All campaigns</option>
              </select>
            </div>
            <div><label className={LABEL}>Order (lower is checked first)</label><input type="number" className={INPUT} value={draft.priority} onChange={(e) => set("priority", Number(e.target.value) || 0)} /></div>
          </div>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm text-neutral-700">
              <input type="checkbox" checked={draft.useRule} onChange={(e) => set("useRule", e.target.checked)} className="h-4 w-4 rounded border-neutral-300" />
              Only for leads that match
            </label>
            {draft.useRule && <FlatGroupEditor condition={draft.condition} onChange={(c) => set("condition", c)} />}
          </div>
        </>
      )}

      <p className="text-xs text-neutral-500">
        Placeholders: {"{firstName}"} {"{name}"} {"{company}"} {"{role}"} {"{industry}"} {"{vanityLink}"} (the short link).
        {!draft.standard && " Leave a field empty to use the text of the standard letter."}
      </p>
      <div><label className={LABEL}>Headline</label><input className={INPUT} value={draft.headline} onChange={(e) => set("headline", e.target.value)} placeholder={DEFAULT_LETTER.headline} /></div>
      <div><label className={LABEL}>Salutation</label><input className={INPUT} value={draft.salutation} onChange={(e) => set("salutation", e.target.value)} placeholder={DEFAULT_LETTER.salutation} /></div>
      <div><label className={LABEL}>Body (blank line = new paragraph)</label><textarea className={INPUT} rows={8} value={draft.body} onChange={(e) => set("body", e.target.value)} placeholder={DEFAULT_LETTER.body} /></div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div><label className={LABEL}>Closing</label><input className={INPUT} value={draft.closing} onChange={(e) => set("closing", e.target.value)} placeholder={DEFAULT_LETTER.closing} /></div>
        <div><label className={LABEL}>Text under the QR code</label><input className={INPUT} value={draft.qrCaption} onChange={(e) => set("qrCaption", e.target.value)} placeholder={DEFAULT_LETTER.qrCaption} /></div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} disabled={pending || (!draft.standard && !draft.label.trim())} className={BTN}>
          {pending ? "Saving…" : draft.standard ? "Save standard letter" : draft.id ? "Update variant" : "Add variant"}
        </button>
        <button type="button" onClick={() => setDraft(null)} className="text-sm text-neutral-500 hover:text-neutral-900">Cancel</button>
        {draft.standard && standard && (
          <button type="button" onClick={() => remove(standard.id)} disabled={pending} className="text-xs text-neutral-500 hover:text-neutral-900">Back to the built-in text</button>
        )}
        {msg && <span className="text-xs text-red-600">{msg}</span>}
      </div>
    </div>
  );

  return (
    <div className="space-y-8">
      {/* ── Preview ──────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-2">
        <a href={previewBase} target="_blank" rel="noreferrer" className={`${BTN2} ${hasLetters ? "" : "pointer-events-none opacity-50"}`}>Preview a letter</a>
        <a href={`${previewBase}?format=pdf`} target="_blank" rel="noreferrer" className={`${BTN2} ${hasLetters ? "" : "pointer-events-none opacity-50"}`}>Preview as PDF</a>
        <span className="text-xs text-neutral-500">Shows the first letter of this campaign. For one lead: Preview in its row on the Letters tab.</span>
      </div>

      {/* ── 1. The look (all campaigns) ──────────────────────────── */}
      <section className="space-y-3">
        <div>
          <p className="text-sm font-semibold text-neutral-800">1. The look <span className="text-xs font-normal text-neutral-400">(all campaigns)</span></p>
          <p className="text-xs text-neutral-500">How the letter looks on paper: plain, in your house style, or on your own letterhead.</p>
        </div>
        <LetterLook tenantId={tenantId} />
      </section>

      {/* ── 2. On every letter (all campaigns) ───────────────────── */}
      <section className="space-y-3">
        <div>
          <p className="text-sm font-semibold text-neutral-800">2. On every letter <span className="text-xs font-normal text-neutral-400">(all campaigns)</span></p>
          <p className="text-xs text-neutral-500">Who the letter is from, and the privacy line the law asks for.</p>
        </div>
        {art14Missing && (
          <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
            When the data did not come from the person (for example LinkedIn Sales Navigator), the letter must say where it came from and how to opt out
            (article 14 GDPR). Fill in both; they are printed small at the bottom of every letter.
          </p>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div><label className={LABEL}>Sender (top right, one item per line)</label><textarea className={INPUT} rows={4} value={settings.sender} onChange={(e) => setSettings({ ...settings, sender: e.target.value })} placeholder={"Acme BV\nKeizersgracht 1\n1015 AA Amsterdam\nacme.nl"} /></div>
          <div><label className={LABEL}>Signature (under the closing)</label><textarea className={INPUT} rows={4} value={settings.signature} onChange={(e) => setSettings({ ...settings, signature: e.target.value })} placeholder={"Jan de Vries\nDirecteur"} /></div>
          <div><label className={LABEL}>Where the data came from</label><input className={INPUT} value={settings.dataSource} onChange={(e) => setSettings({ ...settings, dataSource: e.target.value })} placeholder="LinkedIn Sales Navigator" /></div>
          <div><label className={LABEL}>How to opt out (email address or URL)</label><input className={INPUT} value={settings.optOut} onChange={(e) => setSettings({ ...settings, optOut: e.target.value })} placeholder="privacy@acme.nl" /></div>
        </div>
        <div className="flex items-center gap-3">
          <button type="button" onClick={saveSettings} disabled={pending} className={BTN}>Save</button>
          {settingsMsg && <span className="text-xs text-neutral-500">{settingsMsg}</span>}
        </div>
      </section>

      {/* ── 3. The standard letter ───────────────────────────────── */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-neutral-800">3. The letter</p>
            <p className="text-xs text-neutral-500">The text every lead gets{relevant.length ? ", unless a variant below is for them" : ""}.</p>
          </div>
          {!draft && <button type="button" onClick={() => { setDraft(standardDraft(standard)); setMsg(null); }} className={BTN2}>Edit the letter</button>}
        </div>
        {draft?.standard ? form : (
          <div className="rounded-lg border border-neutral-200 px-4 py-3 text-sm">
            <div className="font-medium text-neutral-900">{(standard?.headline || DEFAULT_LETTER.headline)}</div>
            <div className="mt-1 line-clamp-2 text-xs text-neutral-500">{(standard?.body || DEFAULT_LETTER.body)}</div>
            <div className="mt-1 text-[11px] text-neutral-400">{standard ? "Your own text" : "Built-in text"}</div>
          </div>
        )}
        {msg && !draft && <p className="text-xs text-emerald-700">{msg}</p>}
      </section>

      {/* ── 4. Variants (optional) ───────────────────────────────── */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-neutral-800">4. Variants <span className="text-xs font-normal text-neutral-400">(optional)</span></p>
            <p className="text-xs text-neutral-500">
              A different text per industry, company size or country, with the same conditions as rules and segments.
              Each lead gets the first variant that fits, otherwise the letter above.
            </p>
          </div>
          {!draft && <button type="button" onClick={() => { setDraft(draftFrom(null)); setMsg(null); }} className={BTN2}>+ New variant</button>}
        </div>

        {relevant.length > 0 && (
          <ul className="divide-y divide-neutral-100 rounded-lg border border-neutral-200">
            {relevant.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-neutral-900">{v.label} <span className="text-xs font-normal text-neutral-400">· {v.campaignId ? "this campaign" : "all campaigns"}</span></div>
                  <div className="truncate text-xs text-neutral-500">{v.condition ? `When ${describe(v.condition)}` : "Every lead"}</div>
                </div>
                <button type="button" onClick={() => { setDraft(draftFrom(v)); setMsg(null); }} className="text-xs text-neutral-500 hover:text-neutral-900">Edit</button>
                <button type="button" onClick={() => remove(v.id)} disabled={pending} className="text-xs text-red-500 hover:text-red-700">Delete</button>
              </li>
            ))}
          </ul>
        )}
        {draft && !draft.standard && form}
      </section>
    </div>
  );
}
