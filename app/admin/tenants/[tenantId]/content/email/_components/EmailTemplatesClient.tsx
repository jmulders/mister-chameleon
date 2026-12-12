"use client";

import { useState, useTransition } from "react";
import { saveEmailTemplatesAction, type EmailTemplatesOverview, type EmailTemplateInfo } from "../actions";
import type { EmailBlockEntry } from "@/lib/email/adaptive-email";
import { HtmlBlockEditor } from "./HtmlBlockEditor";

const isText = (b: EmailBlockEntry): b is { text: string } => typeof b === "object" && b !== null && "text" in b;
const isHtml = (b: EmailBlockEntry): b is { html: string } => typeof b === "object" && b !== null && "html" in b;

const card  = "rounded-xl border border-neutral-200 bg-white p-5 shadow-sm";
const label = "block text-xs font-semibold text-neutral-600 mb-1";
const input = "w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200";
const btn   = "inline-flex items-center rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50";
const btnGhost = "inline-flex items-center rounded-md border border-neutral-300 px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50";

interface Draft { subject: string; preheader: string; blocks: EmailBlockEntry[] }

export function EmailTemplatesClient({ tenantId, overview, only }:
  { tenantId: string; overview: EmailTemplatesOverview; /** Show just this template (the others are kept as they are on save). */ only?: string }) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => {
    const out: Record<string, Draft> = {};
    for (const t of overview.templates) out[t.key] = { subject: t.subject, preheader: t.preheader, blocks: [...t.blocks] };
    return out;
  });
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const set = (key: string, patch: Partial<Draft>) =>
    setDrafts((d) => ({ ...d, [key]: { ...d[key], ...patch } }));

  const addBlock = (key: string, block: string) => {
    if (!block) return;
    const cur = drafts[key].blocks;
    if (cur.includes(block)) return;
    set(key, { blocks: [...cur, block] });
  };
  const addText = (key: string) =>
    set(key, { blocks: [...drafts[key].blocks, { text: "" }] });
  const setText = (key: string, i: number, text: string) =>
    set(key, { blocks: drafts[key].blocks.map((b, idx) => (idx === i ? { text } : b)) });
  const addHtml = (key: string) =>
    set(key, { blocks: [...drafts[key].blocks, { html: "" }] });
  const setHtml = (key: string, i: number, html: string) =>
    set(key, { blocks: drafts[key].blocks.map((b, idx) => (idx === i ? { html } : b)) });
  const removeBlock = (key: string, i: number) =>
    set(key, { blocks: drafts[key].blocks.filter((_, idx) => idx !== i) });
  const move = (key: string, i: number, dir: -1 | 1) => {
    const cur = [...drafts[key].blocks];
    const j = i + dir;
    if (j < 0 || j >= cur.length) return;
    [cur[i], cur[j]] = [cur[j], cur[i]];
    set(key, { blocks: cur });
  };
  const resetToDefault = (t: EmailTemplateInfo) =>
    set(t.key, { subject: t.defaultSubject, preheader: t.defaultPreheader, blocks: [...t.defaultBlocks] });

  const save = () => {
    setMsg(null);
    const templates: Record<string, Draft> = {};
    for (const [k, d] of Object.entries(drafts)) templates[k] = { subject: d.subject, preheader: d.preheader, blocks: d.blocks };
    start(async () => {
      const r = await saveEmailTemplatesAction(tenantId, { templates });
      setMsg(r.ok ? { ok: true, text: "Saved." } : { ok: false, text: r.error });
    });
  };

  return (
    <div data-tour="content-email-templates" className={card}>
      <h3 className="text-base font-semibold text-neutral-900">Content</h3>
      <p className="mt-1 text-sm text-neutral-600">
        Set the subject, preheader, and which blocks this email uses (and in what order).
        Adaptive blocks pull their content from Adaptive blocks; add a <strong>Text</strong> block for plain copy
        or an <strong>HTML</strong> block (WYSIWYG: text, tables, images, links) in between; <strong>footer</strong> adds the unsubscribe line.
        Use <code className="rounded bg-neutral-100 px-1 text-xs">{"{name}"}</code> and{" "}
        <code className="rounded bg-neutral-100 px-1 text-xs">{"{company}"}</code> in the subject, preheader, and text.
      </p>

      <div className="mt-4 space-y-5">
        {overview.templates.filter((t) => !only || t.key === only).map((t) => {
          const d = drafts[t.key];
          const available = overview.allowedBlocks.filter((b) => !d.blocks.includes(b));
          return (
            <div key={t.key} className="rounded-lg border border-neutral-200 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-semibold text-neutral-800">{t.label} <span className="font-mono text-xs text-neutral-400">({t.key})</span></span>
                <button className="text-xs text-neutral-500 hover:underline" onClick={() => resetToDefault(t)}>Reset to default</button>
              </div>

              <label className={label}>Subject</label>
              <input className={input} value={d.subject} onChange={(e) => set(t.key, { subject: e.target.value })}
                placeholder={t.defaultSubject} />

              <label className={label + " mt-3"}>Preheader <span className="font-normal text-neutral-400">(inbox preview text)</span></label>
              <input className={input} value={d.preheader} onChange={(e) => set(t.key, { preheader: e.target.value })}
                placeholder={t.defaultPreheader || "Short line shown next to the subject in the inbox"} />

              <label className={label + " mt-3"}>Blocks (in order)</label>
              {d.blocks.length === 0 && <p className="text-xs text-amber-700">No blocks. The email would be empty. Add at least one.</p>}
              <ul className="space-y-1.5">
                {d.blocks.map((b, i) => (
                  <li key={i} className="rounded-md border border-neutral-200 bg-neutral-50 px-2.5 py-1.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-neutral-400">{i + 1}.</span>
                      <span className="flex-1 text-sm text-neutral-700">
                        {typeof b === "string"
                          ? <span className="capitalize">{b}</span>
                          : <span className="text-indigo-700">{isHtml(b) ? "HTML" : "Text"}</span>}
                      </span>
                      <button className={btnGhost} disabled={i === 0} onClick={() => move(t.key, i, -1)}>↑</button>
                      <button className={btnGhost} disabled={i === d.blocks.length - 1} onClick={() => move(t.key, i, 1)}>↓</button>
                      <button className="text-xs text-red-600 hover:underline" onClick={() => removeBlock(t.key, i)}>Remove</button>
                    </div>
                    {isText(b) && (
                      <textarea className={input + " mt-2 font-normal"} rows={3} value={b.text}
                        onChange={(e) => setText(t.key, i, e.target.value)}
                        placeholder="Type your own copy here… (supports {name} and {company})" />
                    )}
                    {isHtml(b) && (
                      <div className="mt-2">
                        <HtmlBlockEditor value={b.html} onChange={(h) => setHtml(t.key, i, h)} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {available.length > 0 && (
                  <select className={input + " max-w-[200px]"} value="" onChange={(e) => { addBlock(t.key, e.target.value); e.currentTarget.value = ""; }}>
                    <option value="">+ Add block…</option>
                    {available.map((b) => <option key={b} value={b} className="capitalize">{b}</option>)}
                  </select>
                )}
                <button className={btnGhost} onClick={() => addText(t.key)}>+ Add text</button>
                <button className={btnGhost} onClick={() => addHtml(t.key)}>+ Add HTML</button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex items-center gap-3">
        <button className={btn} disabled={pending} onClick={save}>{pending ? "Saving…" : "Save"}</button>
        {msg && <span className={"text-sm " + (msg.ok ? "text-green-700" : "text-red-600")}>{msg.text}</span>}
      </div>
    </div>
  );
}
