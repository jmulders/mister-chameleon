/**
 * Site images in the setup: the rules shared by the upload panel (browser) and
 * the server action. Pure, for the tests.
 */

export const SITE_IMAGE_LIMITS = {
  /** Longest side a photo is shrunk to in the browser before upload. */
  maxEdgePx:        2400,
  /** A single image, after shrinking. */
  maxFileBytes:     3 * 1024 * 1024,
  /** What one request may carry (Vercel's body cap is ~4.5 MB). */
  maxBatchBytes:    4 * 1024 * 1024,
  /** public/assets/ of one tenant's CMS repo. */
  maxRepoAssetBytes: 200 * 1024 * 1024,
} as const;

const MEDIA_EXT = ["jpg", "jpeg", "png", "webp", "gif", "avif", "svg", "mp4", "webm", "mov"];

/**
 * The file name as the CMS will serve it: lower case, spaces to dashes, only
 * letters, digits, dot, dash and underscore. "Monteur Dak.JPG" → "monteur-dak.jpg".
 * Null when nothing usable is left.
 */
export function siteImageName(raw: string): string | null {
  const base = raw.split(/[\\/]/).pop() ?? "";
  const m = base.match(/^(.*)\.([A-Za-z0-9]+)$/);
  if (!m) return null;
  let stem = m[1].normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
  stem = stem.replace(/\s+/g, "-").replace(/[^a-z0-9._-]/g, "").replace(/-+/g, "-").replace(/^[-.]+|[-.]+$/g, "");
  let ext = m[2].toLowerCase();
  if (ext === "jpeg") ext = "jpg";
  return stem ? `${stem}.${ext}` : null;
}

/**
 * Every media file name a sitemap or a copy file mentions (`beeld=hero.jpg`,
 * `image: frissel-team.jpg`, a full URL to /assets/…). Used to upload only
 * what the site uses.
 */
export function mediaNamesIn(text: string): Set<string> {
  const out = new Set<string>();
  const re = new RegExp(`([A-Za-z0-9][\\w.\\-]*\\.(?:${MEDIA_EXT.join("|")}))\\b`, "gi");
  for (const m of text.matchAll(re)) {
    const name = siteImageName(m[1]);
    if (name) out.add(name);
  }
  return out;
}

export function isVideoName(name: string): boolean {
  return /\.(mp4|webm|mov|ogv)$/i.test(name);
}

/** Split files into batches that stay under the request cap. */
export function batchesOf<T extends { size: number }>(files: readonly T[], maxBytes = SITE_IMAGE_LIMITS.maxBatchBytes): T[][] {
  const out: T[][] = [];
  let cur: T[] = [];
  let size = 0;
  for (const f of files) {
    if (cur.length > 0 && size + f.size > maxBytes) { out.push(cur); cur = []; size = 0; }
    cur.push(f);
    size += f.size;
  }
  if (cur.length > 0) out.push(cur);
  return out;
}
