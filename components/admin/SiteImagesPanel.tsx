"use client";

/**
 * SiteImagesPanel: upload the site's photos to the CMS during setup.
 *
 * Choose files or a whole folder. Optionally paste (or add) the sitemap and the
 * copy files: then only the images they name are uploaded, the rest is left
 * out. Large photos are shrunk in the browser first. Images go to the CMS under
 * their own name (the sitemap refers to them by name); videos go to the
 * platform's asset library (owner, 9 Dec 2026: no videos in the CMS repo).
 */

import { useMemo, useRef, useState } from "react";
import { uploadSiteImagesAction, type UploadSiteImagesResult } from "@/app/admin/tenants/[tenantId]/setup/site-images-actions";
import { uploadForPickerClient } from "@/lib/assets/upload-for-picker-client";
import { SITE_IMAGE_LIMITS, batchesOf, isVideoName, mediaNamesIn, siteImageName } from "@/lib/site-builder/site-images";

type Outcome =
  | { name: string; status: "written" | "replaced" }
  | { name: string; status: "video"; url: string }
  | { name: string; status: "skipped" | "refused"; reason: string };

/** Shrink a raster photo to the longest side, keeping its format. */
async function shrink(file: File): Promise<File> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!["jpg", "jpeg", "png", "webp"].includes(ext)) return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const longest = Math.max(bitmap.width, bitmap.height);
  if (longest <= SITE_IMAGE_LIMITS.maxEdgePx && file.size <= 1.5 * 1024 * 1024) { bitmap.close(); return file; }
  const scale = Math.min(1, SITE_IMAGE_LIMITS.maxEdgePx / longest);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const type = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.85));
  return blob ? new File([blob], file.name, { type }) : file;
}

export function SiteImagesPanel({ tenantId }: { tenantId: string }) {
  const [files, setFiles] = useState<File[]>([]);
  const [namedText, setNamedText] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [used, setUsed] = useState<number | null>(null);
  const folderRef = useRef<HTMLInputElement>(null);

  const named = useMemo(() => mediaNamesIn(namedText), [namedText]);

  async function addNamedFiles(list: FileList | null) {
    if (!list) return;
    const texts = await Promise.all([...list].map((f) => f.text()));
    setNamedText((t) => [t, ...texts].filter(Boolean).join("\n"));
  }

  async function run() {
    setBusy(true); setError(null); setOutcomes([]);
    const out: Outcome[] = [];
    try {
      const images: File[] = [];
      for (const f of files) {
        const name = siteImageName(f.name) ?? f.name;
        if (named.size > 0 && !named.has(name)) { out.push({ name, status: "skipped", reason: "not named in the sitemap or copy" }); continue; }
        if (isVideoName(name) || f.type.startsWith("video/")) {
          setProgress(`Video ${name} to the asset library…`);
          const fd = new FormData();
          fd.append("file", f); fd.append("tenantId", tenantId);
          const r = await uploadForPickerClient(fd);
          out.push(r.ok ? { name, status: "video", url: r.asset.publicUrl } : { name, status: "refused", reason: r.error });
          continue;
        }
        images.push(await shrink(f));
      }
      const batches = batchesOf(images);
      for (let i = 0; i < batches.length; i++) {
        setProgress(`Batch ${i + 1} of ${batches.length} to the CMS…`);
        const fd = new FormData();
        for (const f of batches[i]) fd.append("files", f, f.name);
        const r: UploadSiteImagesResult = await uploadSiteImagesAction(tenantId, fd);
        if (!r.ok) { setError(r.error); break; }
        out.push(...r.written.map((name) => ({ name, status: "written" as const })));
        out.push(...r.replaced.map((name) => ({ name, status: "replaced" as const })));
        out.push(...r.refused.map((x) => ({ name: x.name, status: "refused" as const, reason: x.reason })));
        setUsed(r.usedBytes);
      }
    } finally {
      setOutcomes(out); setBusy(false); setProgress("");
    }
  }

  const count = (s: Outcome["status"]) => outcomes.filter((o) => o.status === s).length;

  return (
    <div className="space-y-3 text-xs" data-testid="site-images-panel">
      <p className="text-neutral-500">
        Upload the photos the sitemap and the copy name. They go to the CMS under their own name; large photos are
        shrunk to {SITE_IMAGE_LIMITS.maxEdgePx} px first. Videos go to the asset library. At most{" "}
        {SITE_IMAGE_LIMITS.maxRepoAssetBytes / 1024 / 1024} MB of images per site.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <label className="cursor-pointer rounded border border-neutral-300 px-2 py-1 text-neutral-700 hover:bg-neutral-50">
          Choose files
          <input type="file" multiple accept="image/*,video/*" className="hidden" onChange={(e) => setFiles([...(e.target.files ?? [])])} />
        </label>
        <label className="cursor-pointer rounded border border-neutral-300 px-2 py-1 text-neutral-700 hover:bg-neutral-50">
          Choose a folder
          <input
            ref={folderRef} type="file" multiple className="hidden"
            // @ts-expect-error -- non-standard attribute for picking a folder
            webkitdirectory=""
            onChange={(e) => setFiles([...(e.target.files ?? [])].filter((f) => /^(image|video)\//.test(f.type) || /\.(svg|avif)$/i.test(f.name)))}
          />
        </label>
        <span className="text-neutral-500">{files.length ? `${files.length} file${files.length === 1 ? "" : "s"} chosen` : "No files chosen"}</span>
      </div>

      <details className="rounded border border-neutral-200 bg-white">
        <summary className="cursor-pointer px-2 py-1.5 text-neutral-700">
          Only what the site uses{named.size ? `: ${named.size} names found` : " (optional)"}
        </summary>
        <div className="space-y-2 border-t border-neutral-100 p-2">
          <p className="text-neutral-500">Paste the sitemap and the copy, or add their files. Images they do not name are left out.</p>
          <textarea
            value={namedText} onChange={(e) => setNamedText(e.target.value)} rows={4}
            className="w-full rounded border border-neutral-300 px-2 py-1 font-mono text-[11px]"
            placeholder={"Home /  [hero:video beeld=hero.mp4] …"}
          />
          <label className="inline-block cursor-pointer rounded border border-neutral-300 px-2 py-1 text-neutral-700 hover:bg-neutral-50">
            Add sitemap or copy files
            <input type="file" multiple accept=".txt,.csv,.yaml,.yml,.md,.json" className="hidden" onChange={(e) => void addNamedFiles(e.target.files)} />
          </label>
        </div>
      </details>

      <div className="flex items-center gap-3">
        <button
          type="button" onClick={() => void run()} disabled={busy || files.length === 0}
          className="rounded-md bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {busy ? "Uploading…" : "Upload to the CMS"}
        </button>
        {busy && <span className="text-neutral-500">{progress}</span>}
      </div>

      {error && <p className="rounded border border-red-200 bg-red-50 px-2 py-1.5 text-red-700">✖ {error}</p>}

      {outcomes.length > 0 && (
        <div className="space-y-1.5 rounded border border-neutral-200 bg-white p-2" data-testid="site-images-result">
          <p className="text-neutral-700">
            {count("written")} new, {count("replaced")} replaced, {count("video")} video{count("video") === 1 ? "" : "s"} in the library,{" "}
            {count("skipped")} left out, {count("refused")} refused.
            {used !== null && <> CMS images now {Math.round(used / 1024 / 1024)} MB of {SITE_IMAGE_LIMITS.maxRepoAssetBytes / 1024 / 1024} MB.</>}
            {" "}They show after the CMS deploys (Ploi).
          </p>
          {count("replaced") > 0 && <p className="text-amber-700">A replaced image can stay cached for up to a year. Give a changed image a new name (hero-v2.jpg).</p>}
          <ul className="max-h-48 space-y-0.5 overflow-auto font-mono text-[11px]">
            {outcomes.map((o, i) => (
              <li key={i} className={o.status === "refused" ? "text-red-700" : o.status === "skipped" ? "text-neutral-400" : "text-neutral-700"}>
                {o.status === "video" ? `▶ ${o.name} → ${o.url}` : `${o.status === "written" ? "✓" : o.status === "replaced" ? "↻" : o.status === "skipped" ? "–" : "✖"} ${o.name}`}
                {"reason" in o ? ` (${o.reason})` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
