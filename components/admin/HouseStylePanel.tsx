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
import type { HouseStyleAsset, HouseStyleSummary } from "@/lib/admin/house-style-summary";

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

/** Small row of colour chips for a preset. */
export function PresetSwatch({ colours }: { colours: readonly string[] }) {
  return (
    <span className="inline-flex overflow-hidden rounded border border-neutral-200" aria-hidden="true">
      {colours.map((c, i) => <span key={i} className="inline-block h-4 w-3" style={{ background: c }} />)}
    </span>
  );
}

/** What is set now for one logo slot: a thumbnail and where it comes from. */
function CurrentAsset({ label, asset, dark, tenantId }: { label: string; asset: HouseStyleAsset | null; dark?: boolean; tenantId: string }) {
  return (
    <div className="flex items-center gap-2 text-xs text-neutral-700" data-testid="house-style-current-asset">
      <span className="w-28 shrink-0 sm:w-48">{label}</span>
      {asset ? (
        <>
          <span className={`inline-flex h-10 min-w-10 items-center justify-center rounded border px-2 ${dark ? "border-neutral-800 bg-neutral-900" : "border-neutral-200 bg-white"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- remote CMS or asset URL, any size */}
            <img src={asset.url} alt={asset.alt ?? label} className="max-h-7 max-w-32 object-contain" />
          </span>
          <span className="text-neutral-500">
            {asset.source === "design"
              ? <Link href={`/admin/tenants/${tenantId}/design?tab=layout`} className="text-indigo-600 hover:underline">Design → Header &amp; footer</Link>
              : "CMS site settings"}
          </span>
        </>
      ) : (
        <span className="text-neutral-400">Not set</span>
      )}
    </div>
  );
}

export function HouseStylePanel({ tenantId, summary }: { tenantId: string; summary?: HouseStyleSummary | null }) {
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
        {summary?.preset ? (
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-neutral-700" data-testid="house-style-preset">
            Now:
            <Link href={summary.preset.href} className="inline-flex items-center gap-1.5 rounded-md border border-neutral-200 px-2 py-1 font-medium text-indigo-700 hover:border-indigo-300 hover:bg-indigo-50">
              <PresetSwatch colours={summary.preset.swatch} />
              {summary.preset.name}
            </Link>
            <span className="text-neutral-500">
              Another look? Pick one in{" "}
              <Link href={`/admin/tenants/${tenantId}/design`} className="text-indigo-600 hover:underline">Design → Theme</Link>.
            </span>
          </p>
        ) : (
          <p className="mt-0.5 text-xs text-neutral-500">
            {summary ? "Now: an own look, not from a preset. " : ""}Pick a ready look in{" "}
            <Link href={`/admin/tenants/${tenantId}/design`} className="text-indigo-600 hover:underline">Design → Theme</Link>.
          </p>
        )}
      </section>

      {/* 2. Token file */}
      <section>
        <h4 className="text-xs font-semibold text-neutral-800">A token file</h4>
        <p className="mt-0.5 text-xs text-neutral-500">
          The house style as design tokens: a Figma Variables or Tokens Studio export, W3C (DTCG) tokens, or our own format.
          Our format may also carry <code className="font-mono">brandLayer</code> (decoration, e.g. soft-shapes) and{" "}
          <code className="font-mono">blockTypeEffects</code> (an effect per block type, e.g. stats count up).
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
        {summary && (
          <div className="mt-2 space-y-1.5 rounded-lg border border-neutral-100 bg-neutral-50/60 p-2">
            <p className="text-[11px] font-medium uppercase tracking-wide text-neutral-400">Now on the site</p>
            <CurrentAsset label="Logo" asset={summary.logo} tenantId={tenantId} />
            <CurrentAsset label="Logo for dark backgrounds" asset={summary.logoDark} dark tenantId={tenantId} />
            <CurrentAsset label="Favicon" asset={summary.favicon} tenantId={tenantId} />
            {(summary.logo?.source === "design" || summary.logoDark?.source === "design") && (
              <p className="text-[11px] text-neutral-500">A logo set under Design → Header &amp; footer wins over one uploaded to the CMS here.</p>
            )}
          </div>
        )}
        {summary && <p className="mt-2 text-[11px] font-medium uppercase tracking-wide text-neutral-400">Replace</p>}
        <form
          className="mt-1.5 space-y-1.5"
          action={(form) => start(async () => setUpload(await uploadBrandAssetsAction(tenantId, form)))}
        >
          {[["logo", "Logo"], ["logo_dark", "Logo for dark backgrounds"], ["favicon", "Favicon"]].map(([name, label]) => (
            <label key={name} className="flex flex-col gap-1 text-xs text-neutral-700 sm:flex-row sm:items-center sm:gap-2">
              <span className="sm:w-48 sm:shrink-0">{label}</span>
              <input type="file" name={name} accept={name === "favicon" ? ".svg,.png,.webp,.ico" : ".svg,.png,.webp"} className="min-w-0 max-w-full text-xs" />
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
