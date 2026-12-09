"use server";

/**
 * Upload the site's images to the tenant's CMS (step 5 of the site process,
 * "grafisch ontwerp en assets"; owner, 8 and 9 Dec 2026).
 *
 * The sitemap and the copy name images by file name (`beeld=installatie.jpg`).
 * This writes them under that name to public/assets/ of the tenant's CMS repo,
 * one commit per batch, so the CMS serves them at /assets/<name>.
 *
 * Kept small on purpose ("moeten we wel uitkijken dat dit niet enorm veel
 * wordt"): the browser shrinks large photos before sending, a file may be at
 * most 3 MB, a batch at most ~4 MB (Vercel's body cap), and the repo's
 * public/assets/ at most 200 MB per tenant. Videos never go into the repo;
 * the client sends them to the platform's asset library instead.
 */

import { revalidatePath } from "next/cache";
import { requireTenantAction } from "@/lib/admin-auth/action-guard";
import { rethrowNextInternal } from "@/lib/server-action-guard";
import { getTenantById } from "@/tenant/server";
import { commitFilesToRepo, listRepoPaths, withSeedMirror } from "@/lib/site-builder/github-commit";
import { unsafeSvgReason } from "@/lib/site-builder/svg-safety";
import { siteImageName, SITE_IMAGE_LIMITS } from "@/lib/site-builder/site-images";

const EXT_FOR_TYPE: Readonly<Record<string, string>> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/svg+xml": "svg", "image/avif": "avif",
};

export type UploadSiteImagesResult =
  | {
      ok: true;
      written: string[];
      replaced: string[];
      refused: { name: string; reason: string }[];
      commitUrl: string | null;
      usedBytes: number;
    }
  | { ok: false; error: string };

async function repoTarget(tenantId: string) {
  const { provisioningSlug } = await import("@/lib/provisioning/cms-provisioner");
  const { getPlatformGithubSettings, githubFlags, resolveGithubToken } = await import("@/platform/platform-store");
  const ghRes = await getPlatformGithubSettings();
  if (!ghRes.ok) return { error: "No GitHub settings configured." } as const;
  const gh = githubFlags(ghRes.data);
  const token = resolveGithubToken(ghRes.data);
  if (!token) return { error: "No GitHub token configured. Add one in Platform → Integrations → Provisioning." } as const;
  return { token, owner: gh.repoOwner, repo: `${gh.templateRepo}-${provisioningSlug(tenantId)}` } as const;
}

/** Bytes under public/assets/ in the repo, and the paths there. */
async function assetUsage(token: string, owner: string, repo: string): Promise<{ bytes: number; paths: Set<string> } | null> {
  try {
    const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/trees/main?recursive=1`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" }, cache: "no-store",
    });
    if (!res.ok) return null;
    const body = await res.json() as { tree?: { path: string; type: string; size?: number }[] };
    let bytes = 0;
    const paths = new Set<string>();
    for (const e of body.tree ?? []) {
      if (e.type !== "blob" || !e.path.startsWith("public/assets/")) continue;
      bytes += e.size ?? 0;
      paths.add(e.path);
    }
    return { bytes, paths };
  } catch {
    return null;
  }
}

export async function uploadSiteImagesAction(tenantId: string, form: FormData): Promise<UploadSiteImagesResult> {
  await requireTenantAction(tenantId);
  try {
    const tenant = await getTenantById(tenantId);
    if (!tenant) return { ok: false, error: `Tenant '${tenantId}' not found.` };
    if (tenant.cms?.provider !== "statamic") return { ok: false, error: "Images are written to a Statamic CMS; this tenant uses another CMS." };

    const target = await repoTarget(tenantId);
    if ("error" in target) return { ok: false, error: target.error ?? "No repository." };
    const usage = await assetUsage(target.token, target.owner, target.repo);
    if (!usage) return { ok: false, error: `Could not read ${target.owner}/${target.repo}.` };

    const files: Record<string, { base64: string }> = {};
    const written: string[] = [];
    const replaced: string[] = [];
    const refused: { name: string; reason: string }[] = [];
    let batchBytes = 0;

    for (const entry of form.getAll("files")) {
      if (!(entry instanceof File) || entry.size === 0) continue;
      const name = siteImageName(entry.name);
      if (!name) { refused.push({ name: entry.name, reason: "the name has no usable letters or extension" }); continue; }
      const ext = name.split(".").pop()!;
      if (entry.type.startsWith("video/") || /^(mp4|webm|mov|ogv)$/.test(ext)) {
        refused.push({ name, reason: "videos go to the asset library, not the CMS" }); continue;
      }
      if (!Object.values(EXT_FOR_TYPE).includes(ext)) { refused.push({ name, reason: "not an image (JPG, PNG, WebP, GIF, AVIF or SVG)" }); continue; }
      if (entry.size > SITE_IMAGE_LIMITS.maxFileBytes) {
        refused.push({ name, reason: `larger than ${SITE_IMAGE_LIMITS.maxFileBytes / 1024 / 1024} MB after shrinking` }); continue;
      }
      const bytes = Buffer.from(await entry.arrayBuffer());
      if (ext === "svg") {
        const reason = unsafeSvgReason(bytes.toString("utf8"));
        if (reason) { refused.push({ name, reason: `this SVG is refused because ${reason}` }); continue; }
      }
      if (usage.bytes + batchBytes + bytes.length > SITE_IMAGE_LIMITS.maxRepoAssetBytes) {
        refused.push({ name, reason: `the CMS assets would pass ${SITE_IMAGE_LIMITS.maxRepoAssetBytes / 1024 / 1024} MB for this tenant` }); continue;
      }
      const path = `public/assets/${name}`;
      files[path] = { base64: bytes.toString("base64") };
      batchBytes += bytes.length;
      (usage.paths.has(path) ? replaced : written).push(name);
    }

    if (Object.keys(files).length === 0) {
      return { ok: true, written, replaced, refused, commitUrl: null, usedBytes: usage.bytes };
    }

    const repoPaths = await listRepoPaths({ token: target.token, owner: target.owner, repo: target.repo });
    const commit = await commitFilesToRepo({
      token: target.token, owner: target.owner, repo: target.repo,
      files: withSeedMirror(files, repoPaths),
      message: `Site images: ${[...written, ...replaced].slice(0, 6).join(", ")}${written.length + replaced.length > 6 ? ", …" : ""}`,
    });
    if (!commit.ok) return { ok: false, error: commit.error };
    revalidatePath(`/admin/tenants/${tenantId}/setup`);
    return { ok: true, written, replaced, refused, commitUrl: commit.url, usedBytes: usage.bytes + batchBytes };
  } catch (err) {
    rethrowNextInternal(err);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
