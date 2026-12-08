"use client";

/**
 * Build the site from the agency's own sitemap (step 4 of the site process):
 * paste indented text or upload a text or CSV file, check it, and write the
 * pages, the page tree and the menus to the CMS. See
 * lib/site-builder/sitemap/parse.ts for the format.
 */

import { useState, useTransition } from "react";
import { sitemapAction, type SitemapActionResult } from "@/app/admin/tenants/[tenantId]/setup/sitemap-actions";
import { confirmDialog } from "@/components/admin/DialogHost";

const EXAMPLE_TEXT = `# One line per page. Indent two spaces for a sub page.
# Blocks between [ ], modules between { }, beeld= names an image or video.
Home /                       [hero:video beeld=hero.mp4] [features] [stats] [testimonials] [cta]
Diensten /diensten           [hero:banner] [features:feature_grid_cards] [cta]
  Installatie /installatie   [hero:banner beeld=installatie.jpg] [text+image beeld=werk.jpg] [faq] [cta]
  Onderhoud /onderhoud       [hero:banner] [text] [steps] [cta]
Over ons /over-ons           [hero:banner] [text+image] [timeline] [team]
Werken bij /werken-bij       [hero:split] [listing:vacatures] [cta]   {vacatures}
Contact /contact             [hero:banner] [form:contact] [contact]   {contactformulier, kaart}
-- footer
Privacy /privacy             [text]   seo_title="Privacybeleid" seo_description="Hoe we met uw gegevens omgaan."
`;

const EXAMPLE_CSV = `niveau;titel;adres;menu;blokken;modules;seo_titel;seo_omschrijving
0;Home;/;hoofdmenu;hero:video beeld=hero.mp4, features, stats, testimonials, cta;;;
0;Diensten;/diensten;hoofdmenu;hero:banner, features:feature_grid_cards, cta;;;
1;Installatie;/installatie;hoofdmenu;hero:banner beeld=installatie.jpg, text+image beeld=werk.jpg, faq, cta;;;
0;Werken bij;/werken-bij;hoofdmenu;hero:split, listing:vacatures, cta;vacatures;;
0;Contact;/contact;hoofdmenu;hero:banner, form:contact, contact;contactformulier, kaart;;
0;Privacy;/privacy;footer;text;;Privacybeleid;Hoe we met uw gegevens omgaan.
`;

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

const MENU_LABEL: Record<string, string> = { main: "main menu", footer: "footer", hidden: "no menu" };

export function SitemapPanel({ tenantId }: { tenantId: string }) {
  const [source, setSource] = useState("");
  const [fileName, setFileName] = useState<string | undefined>();
  const [content, setContent] = useState<"fill" | "none">("fill");
  const [result, setResult] = useState<SitemapActionResult | null>(null);
  const [pending, start] = useTransition();

  const run = (mode: "check" | "apply") => start(async () => {
    if (mode === "apply" && !(await confirmDialog("Write these pages and menus to the CMS repo? Pages with the same address are replaced; other pages stay.", { confirmLabel: "Write to the CMS" }))) return;
    setResult(await sitemapAction(tenantId, { source, fileName, content }, mode));
  });

  const errors = result && "issues" in result && result.issues ? result.issues.filter((i) => i.level === "error") : [];
  const warnings = result && "issues" in result && result.issues ? result.issues.filter((i) => i.level === "warning") : [];
  const canApply = result?.ok && !result.applied && errors.length === 0 && result.pages.length > 0;

  return (
    <div className="space-y-3 text-sm">
      <p className="text-xs text-neutral-500">
        Paste the sitemap from the functional design, or upload it as a text file or a spreadsheet (CSV).
        Each page gets its blocks in order, the menus follow the indenting, and every hero gets a block on the platform.
      </p>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <button type="button" onClick={() => download("sitemap-voorbeeld.txt", EXAMPLE_TEXT, "text/plain")} className="rounded border border-neutral-300 px-2 py-1 text-neutral-700 hover:bg-neutral-50">Example (text)</button>
        <button type="button" onClick={() => download("sitemap-voorbeeld.csv", EXAMPLE_CSV, "text/csv")} className="rounded border border-neutral-300 px-2 py-1 text-neutral-700 hover:bg-neutral-50">Example (spreadsheet)</button>
        <label className="cursor-pointer rounded border border-neutral-300 px-2 py-1 text-neutral-700 hover:bg-neutral-50">
          Upload file
          <input
            type="file" accept=".txt,.csv,.md,text/plain,text/csv" className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setSource(await f.text()); setFileName(f.name); setResult(null);
            }}
          />
        </label>
        {fileName && <span className="text-neutral-500">{fileName}</span>}
      </div>
      <textarea
        value={source}
        onChange={(e) => { setSource(e.target.value); setFileName(undefined); setResult(null); }}
        placeholder={EXAMPLE_TEXT}
        rows={12}
        spellCheck={false}
        className="w-full rounded-md border border-neutral-300 p-2 font-mono text-xs leading-relaxed"
      />
      <div className="flex flex-wrap items-center gap-4 text-xs text-neutral-700">
        <label className="flex items-center gap-1.5">
          <input type="radio" checked={content === "fill"} onChange={() => setContent("fill")} /> Starter copy in the blocks
        </label>
        <label className="flex items-center gap-1.5">
          <input type="radio" checked={content === "none"} onChange={() => setContent("none")} /> Empty blocks
        </label>
      </div>
      <div className="flex gap-2">
        <button type="button" disabled={pending || !source.trim()} onClick={() => run("check")} className="rounded-md border border-neutral-300 px-3 py-1.5 font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-50">
          {pending ? "Working…" : "Check"}
        </button>
        <button type="button" disabled={pending || !canApply} onClick={() => run("apply")} className="rounded-md bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
          Write to the CMS
        </button>
      </div>

      {result && !result.ok && <p className="rounded-md bg-red-50 p-2 text-xs text-red-700">{result.error}</p>}

      {(errors.length > 0 || warnings.length > 0) && (
        <ul className="space-y-1 text-xs">
          {errors.map((i, n) => <li key={`e${n}`} className="text-red-700">✖ {i.line ? `Line ${i.line}: ` : ""}{i.message}</li>)}
          {warnings.map((i, n) => <li key={`w${n}`} className="text-amber-700">⚠ {i.line ? `Line ${i.line}: ` : ""}{i.message}</li>)}
        </ul>
      )}

      {result?.ok && (
        <div className="space-y-3 rounded-lg border border-neutral-200 p-3">
          <p className="text-xs text-neutral-600">
            {result.pages.length} pages, {result.files.length} files
            {result.repo ? <> to <code>{result.repo}</code></> : null}
            {result.heroes.length ? `, ${result.heroes.length} hero blocks` : ""}.
          </p>
          <ul className="space-y-1">
            {result.pages.map((p) => (
              <li key={p.path} style={{ paddingLeft: `${p.depth * 1.25}rem` }} className="text-xs">
                <span className="font-medium text-neutral-900">{p.title}</span>{" "}
                <code className="text-neutral-500">{p.path}</code>{" "}
                {p.menu !== "main" && <span className="rounded bg-neutral-100 px-1 text-[10px] text-neutral-600">{MENU_LABEL[p.menu]}</span>}
                <div className="mt-0.5 flex flex-wrap gap-1">
                  {p.blocks.map((b, n) => <span key={n} className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] text-indigo-800">{b}</span>)}
                  {p.modules.map((m) => <span key={m} className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] text-emerald-800">{m}</span>)}
                </div>
              </li>
            ))}
          </ul>
          {result.media.length > 0 && (
            <p className="text-xs text-neutral-600">
              Images and videos the sitemap names (upload them to the CMS assets before going live): {result.media.join(", ")}
            </p>
          )}
          {result.steps.length > 0 && (
            <ul className="space-y-1 border-t border-neutral-100 pt-2 text-xs">
              {result.steps.map((s) => (
                <li key={s.label} className={s.ok ? "text-neutral-700" : "text-red-700"}>
                  {s.ok ? "✓" : "✖"} {s.label}: <span className="text-neutral-500">{s.note}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
