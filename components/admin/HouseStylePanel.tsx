"use client";

/**
 * The house style in the tenant setup (known after step 2 of the site
 * process): a preset, a token file, or the tokens of an existing website,
 * plus the logo, the logo for dark backgrounds and the favicon, straight into
 * the CMS.
 */

import Link from "next/link";
import { useState, useTransition } from "react";
import {
  applyHouseStyleAction, extractHouseStyleAction, uploadBrandAssetsAction,
  type ExtractHouseStyleResult, type UploadBrandAssetsResult,
} from "@/app/admin/tenants/[tenantId]/setup/house-style-actions";
import { confirmDialog } from "@/components/admin/DialogHost";

type ApplyResult = Awaited<ReturnType<typeof applyHouseStyleAction>>;

function ApplyMessage({ result }: { result: ApplyResult | null }) {
  if (!result) return null;
  if (!result.ok) return <p className="text-xs text-red-700">✖ {result.errors.join(" ")}</p>;
  return (
    <p className="text-xs text-emerald-700">
      ✓ Applied{result.name ? ` (${result.name})` : ""}: {result.appliedKeys.join(", ")}.
      {result.warnings.length ? <span className="text-amber-700"> {result.warnings.join(" ")}</span> : null}
    </p>
  );
}

export function HouseStylePanel({ tenantId }: { tenantId: string }) {
  const [pending, start] = useTransition();
  const [url, setUrl] = useState("");
  const [extracted, setExtracted] = useState<ExtractHouseStyleResult | null>(null);
  const [applied, setApplied] = useState<ApplyResult | null>(null);
  const [upload, setUpload] = useState<UploadBrandAssetsResult | null>(null);

  const confirmReplace = () => confirmDialog(
    "Apply this house style? It replaces the tenant's current token overrides (colours, fonts, radius).",
    { confirmLabel: "Apply" },
  );

  return (
    <div className="space-y-5 text-sm">
      {/* 1. Preset */}
      <section>
        <h4 className="text-xs font-semibold text-neutral-800">A preset</h4>
        <p className="mt-0.5 text-xs text-neutral-500">
          Pick a ready look in{" "}
          <Link href={`/admin/tenants/${tenantId}/design`} className="text-indigo-600 hover:underline">Design → Theme</Link>.
        </p>
      </section>

      {/* 2. Token file */}
      <section>
        <h4 className="text-xs font-semibold text-neutral-800">A token file</h4>
        <p className="mt-0.5 text-xs text-neutral-500">
          The house style as design tokens: a Figma Variables or Tokens Studio export, W3C (DTCG) tokens, or our own format.
        </p>
        <label className="mt-1.5 inline-block cursor-pointer rounded border border-neutral-300 px-2 py-1 text-xs text-neutral-700 hover:bg-neutral-50">
          Upload tokens (.json)
          <input
            type="file" accept=".json,application/json" className="hidden" disabled={pending}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              const text = await f.text();
              if (!(await confirmReplace())) return;
              start(async () => setApplied(await applyHouseStyleAction(tenantId, text)));
            }}
          />
        </label>
      </section>

      {/* 3. From a website */}
      <section>
        <h4 className="text-xs font-semibold text-neutral-800">From a website</h4>
        <p className="mt-0.5 text-xs text-neutral-500">Read the colours, fonts and radius of an existing site (the client&apos;s own, or the style guide&apos;s page).</p>
        <div className="mt-1.5 flex gap-2">
          <input
            type="url" value={url} onChange={(e) => { setUrl(e.target.value); setExtracted(null); }}
            placeholder="https://www.example.nl"
            className="w-full max-w-sm rounded-md border border-neutral-300 px-2 py-1 text-xs"
          />
          <button
            type="button" disabled={pending || !url.trim()}
            onClick={() => start(async () => setExtracted(await extractHouseStyleAction(tenantId, url)))}
            className="rounded-md border border-neutral-300 px-3 py-1 text-xs font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-50"
          >
            {pending ? "Reading…" : "Read"}
          </button>
        </div>
        {extracted && !extracted.ok && <p className="mt-1 text-xs text-red-700">✖ {extracted.error}</p>}
        {extracted?.ok && (
          <div className="mt-2 space-y-2 rounded-lg border border-neutral-200 p-2">
            <div className="flex flex-wrap gap-2">
              {extracted.swatches.map((s) => (
                <div key={s.name} className="flex items-center gap-1.5 text-[11px] text-neutral-600">
                  <span className="inline-block size-5 rounded border border-neutral-200" style={{ background: s.value }} />
                  {s.name}
                </div>
              ))}
            </div>
            {extracted.fonts.length > 0 && <p className="text-[11px] text-neutral-600">Fonts: {extracted.fonts.join(", ")}</p>}
            {extracted.notes.length > 0 && <p className="text-[11px] text-neutral-500">{extracted.notes.join(" ")}</p>}
            <button
              type="button" disabled={pending}
              onClick={async () => {
                if (!(await confirmReplace())) return;
                start(async () => setApplied(await applyHouseStyleAction(tenantId, JSON.stringify(extracted.tokens))));
              }}
              className="rounded-md bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              Apply this house style
            </button>
          </div>
        )}
      </section>

      <ApplyMessage result={applied} />

      {/* 4. Logo and favicon */}
      <section>
        <h4 className="text-xs font-semibold text-neutral-800">Logo and favicon</h4>
        <p className="mt-0.5 text-xs text-neutral-500">
          Straight into the CMS site settings. SVG (letters as outlines) or PNG; the favicon square, at least 96 by 96.
        </p>
        <form
          className="mt-1.5 space-y-1.5"
          action={(form) => start(async () => setUpload(await uploadBrandAssetsAction(tenantId, form)))}
        >
          {[["logo", "Logo"], ["logo_dark", "Logo for dark backgrounds"], ["favicon", "Favicon"]].map(([name, label]) => (
            <label key={name} className="flex items-center gap-2 text-xs text-neutral-700">
              <span className="w-48">{label}</span>
              <input type="file" name={name} accept={name === "favicon" ? ".svg,.png,.webp,.ico" : ".svg,.png,.webp"} className="text-xs" />
            </label>
          ))}
          <button type="submit" disabled={pending} className="rounded-md border border-neutral-300 px-3 py-1 text-xs font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-50">
            {pending ? "Uploading…" : "Upload to the CMS"}
          </button>
        </form>
        {upload && !upload.ok && <p className="mt-1 text-xs text-red-700">✖ {upload.error}</p>}
        {upload?.ok && (
          <p className="mt-1 text-xs text-emerald-700">
            ✓ {upload.written.map((w) => `${w.kind}: ${w.file}`).join(", ")}.{" "}
            <a href={upload.commitUrl} target="_blank" rel="noreferrer" className="underline">Commit</a>. Live after the CMS deploys.
          </p>
        )}
      </section>
    </div>
  );
}
