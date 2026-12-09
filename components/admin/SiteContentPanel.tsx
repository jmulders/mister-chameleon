"use client";

/**
 * SiteContentPanel: upload the site's copy during setup, after the sitemap.
 * Pick the copy folder (paginas/, collecties/, site_settings.yaml, …) or the
 * files; the panel writes them to the CMS in one commit.
 */

import { useState } from "react";
import { uploadSiteContentAction, type UploadSiteContentResult } from "@/app/admin/tenants/[tenantId]/setup/site-content-actions";

export function SiteContentPanel({ tenantId }: { tenantId: string }) {
  const [files, setFiles] = useState<{ name: string; text: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<UploadSiteContentResult | null>(null);

  async function choose(list: FileList | null) {
    const picked = [...(list ?? [])].filter((f) => /\.ya?ml$/i.test(f.name));
    setResult(null);
    setFiles(await Promise.all(picked.map(async (f) => ({
      name: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name,
      text: await f.text(),
    }))));
  }

  async function run() {
    setBusy(true);
    try { setResult(await uploadSiteContentAction(tenantId, files)); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-3 text-xs" data-testid="site-content-panel">
      <p className="text-neutral-500">
        Upload the copy per page, after the sitemap: a YAML file per page (its address, SEO and the blocks with their
        text), the collection entries (cases, vacancies, team), the taxonomy terms they use and the site settings. A page is matched by its address;
        settings are merged, the logos and favicon stay as set in House style.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="cursor-pointer rounded border border-neutral-300 px-2 py-1 text-neutral-700 hover:bg-neutral-50">
          Choose the copy folder
          <input
            type="file" multiple className="hidden"
            // @ts-expect-error -- non-standard attribute for picking a folder
            webkitdirectory=""
            onChange={(e) => void choose(e.target.files)}
          />
        </label>
        <label className="cursor-pointer rounded border border-neutral-300 px-2 py-1 text-neutral-700 hover:bg-neutral-50">
          Choose files
          <input type="file" multiple accept=".yaml,.yml" className="hidden" onChange={(e) => void choose(e.target.files)} />
        </label>
        <span className="text-neutral-500">{files.length ? `${files.length} YAML file${files.length === 1 ? "" : "s"}` : "No files chosen"}</span>
      </div>
      <button
        type="button" onClick={() => void run()} disabled={busy || files.length === 0}
        className="rounded-md bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
      >
        {busy ? "Writing…" : "Write the copy to the CMS"}
      </button>
      {result && !result.ok && <p className="rounded border border-red-200 bg-red-50 px-2 py-1.5 text-red-700">✖ {result.error}</p>}
      {result?.ok && (
        <div className="space-y-1 rounded border border-neutral-200 bg-white p-2" data-testid="site-content-result">
          <p className="text-neutral-700">
            {result.pages.length} pages ({result.pages.filter((p) => p.created).length} new), {result.entries.length} collection entries,{" "}
            {result.terms.length ? `${result.terms.length} taxonomy terms, ` : ""}
            {result.settings.length} settings files. {result.commitUrl ? <a href={result.commitUrl} target="_blank" rel="noreferrer" className="underline">Commit</a> : null}
            {" "}Shows after the CMS deploys (Ploi), then Refresh CMS cache.
          </p>
          {result.missingTerms.length > 0 && (
            <p className="text-amber-700" data-testid="site-content-missing-terms">
              The entries use terms the site does not have, so they show as their slug: {result.missingTerms.join(", ")}.
              Add each as taxonomieen/&lt;taxonomy&gt;/&lt;term&gt;.yaml with a title, or create it in Statamic under Taxonomies.
            </p>
          )}
          {result.pages.some((p) => p.created) && (
            <p className="text-amber-700">Not in the sitemap, so created without a menu place: {result.pages.filter((p) => p.created).map((p) => p.uri).join(", ")}</p>
          )}
          {result.skipped.length > 0 && (
            <ul className="list-disc pl-4 text-neutral-500">{result.skipped.map((s, i) => <li key={i}>{s.name}: {s.reason}</li>)}</ul>
          )}
        </div>
      )}
    </div>
  );
}
