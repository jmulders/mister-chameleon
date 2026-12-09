/**
 * Build a tenant's site from a sitemap (indented text or a spreadsheet).
 *
 * "check" reads the sitemap and shows what would be written. "apply" then:
 *   1. commits the pages, the page tree and the menus to the tenant's CMS repo,
 *      in one commit on main;
 *   2. creates a platform hero block for every page with a hero, unless the
 *      tenant has one with that key already (edited copy is never replaced);
 *   3. switches on the block types of its adaptive places (feature, proof, …);
 *   4. adds the sitemap's functionality modules to the tenant.
 * Nothing is deleted: a page in the CMS that the sitemap leaves out stays.
 * The site shows the new pages after the CMS deploys (Ploi, or on push).
 */

"use server";

import { revalidatePath }        from "next/cache";
import { sitemapSlugs } from "@/lib/site-builder/expected-pages";
import { requireTenantAction }   from "@/lib/admin-auth/action-guard";
import { rethrowNextInternal }   from "@/lib/server-action-guard";
import { getTenantById, saveTenant } from "@/tenant/server";
import { parseSitemap }          from "@/lib/site-builder/sitemap/parse";
import { sitemapToStatamic, keepOtherPages } from "@/lib/site-builder/sitemap/to-statamic";
import { commitFilesToRepo, listRepoPaths, withSeedMirror } from "@/lib/site-builder/github-commit";
import type { SitemapIssue }     from "@/lib/site-builder/sitemap/types";
import type { ContextBlockKey }  from "@/tenant/types";

export interface SitemapPreviewPage {
  title:   string;
  path:    string;
  depth:   number;
  menu:    string;
  blocks:  string[];
  modules: string[];
}

export type SitemapActionResult =
  | {
      ok:       true;
      applied:  boolean;
      pages:    SitemapPreviewPage[];
      issues:   SitemapIssue[];
      modules:  string[];
      media:    string[];
      files:    string[];
      heroes:   string[];
      repo:     string | null;
      steps:    { label: string; ok: boolean; note: string }[];
    }
  | { ok: false; error: string; issues?: SitemapIssue[] };

function blockLabel(b: { type: string; variant?: string; target?: string; media?: string }): string {
  const name = b.type === "context_slot" ? (b.target ?? "hero") : b.type;
  const extra = [b.variant, b.type !== "context_slot" ? b.target : undefined].filter(Boolean).join(" ");
  return `${name}${extra ? ` (${extra})` : ""}${b.media ? ` · ${b.media}` : ""}`;
}

export async function sitemapAction(
  tenantId: string,
  input: { source: string; fileName?: string; content: "fill" | "none" },
  mode: "check" | "apply",
): Promise<SitemapActionResult> {
  await requireTenantAction(tenantId);
  try {
    const tenant = await getTenantById(tenantId);
    if (!tenant) return { ok: false, error: `Tenant '${tenantId}' not found.` };
    if (tenant.cms?.provider !== "statamic") return { ok: false, error: "The site builder writes to a Statamic CMS; this tenant uses another CMS." };

    const sitemap = parseSitemap(input.source, input.fileName);
    const cmsBaseUrl = tenant.cms?.statamicBaseUrl?.trim() || undefined;
    const build = sitemapToStatamic(sitemap, { content: input.content, cmsBaseUrl });

    const { getPlatformGithubSettings, githubFlags, resolveGithubToken } = await import("@/platform/platform-store");
    const { provisioningSlug } = await import("@/lib/provisioning/cms-provisioner");
    const ghRes = await getPlatformGithubSettings();
    const gh = ghRes.ok ? githubFlags(ghRes.data) : null;
    const token = ghRes.ok ? resolveGithubToken(ghRes.data) : null;
    const repo = gh ? `${gh.templateRepo}-${provisioningSlug(tenantId)}` : null;

    const preview = {
      pages: sitemap.pages.map((p) => ({
        title: p.title, path: p.path, depth: p.depth, menu: p.menu,
        blocks: p.blocks.map(blockLabel), modules: [...p.modules],
      })),
      issues: [...sitemap.issues],
      modules: [...sitemap.modules],
      media: [...sitemap.media],
      files: Object.keys(build.files),
      heroes: build.heroBundle.blocks.map((b) => b.key),
      repo: gh && repo ? `${gh.repoOwner}/${repo}` : null,
    };
    if (mode === "check") return { ok: true, applied: false, steps: [], ...preview };

    if (sitemap.issues.some((i) => i.level === "error")) {
      return { ok: false, error: "The sitemap has errors; fix them and check again.", issues: [...sitemap.issues] };
    }
    if (sitemap.pages.length === 0) return { ok: false, error: "The sitemap has no pages." };
    if (!gh || !token || !repo) return { ok: false, error: "No GitHub token configured. Add one in Platform → Integrations → Provisioning." };

    const steps: { label: string; ok: boolean; note: string }[] = [];

    // 1. Pages, page tree and menus, in one commit. Pages the sitemap leaves
    //    out stay in the page tree, so they keep their address.
    const treePath = "content/trees/collections/nl/pages.yaml";
    const currentTree = await fetch(
      `https://api.github.com/repos/${gh.repoOwner}/${repo}/contents/${treePath}?ref=main`,
      { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github.raw+json" }, cache: "no-store" },
    ).then((r) => (r.ok ? r.text() : null)).catch(() => null);
    const merged = keepOtherPages(build.files[treePath]!, currentTree);
    const repoPaths = await listRepoPaths({ token, owner: gh.repoOwner, repo });
    const files = withSeedMirror({ ...build.files, [treePath]: merged.yaml }, repoPaths);
    const commit = await commitFilesToRepo({
      token, owner: gh.repoOwner, repo, files,
      message: `Site builder: ${sitemap.pages.length} pages from the sitemap`,
    });
    steps.push({
      label: "Write pages and menus to the CMS repo", ok: commit.ok,
      note: commit.ok
        ? `${commit.files} files, ${commit.url}${merged.kept.length ? `. Kept in the page tree: ${merged.kept.join(", ")}` : ""}`
        : commit.error,
    });
    if (!commit.ok) return { ok: true, applied: false, steps, ...preview };

    // 2. Hero blocks that do not exist yet. Each is a placeholder (the page
    //    title, no audience variants): its fingerprint is recorded, so a sector
    //    starter applied later replaces it while nobody has edited it.
    const { getAdaptiveBlockByKey, upsertAdaptiveBlock } = await import("@/lib/adaptive-blocks/adaptive-blocks-store");
    const { parseImportBundle } = await import("@/lib/adaptive-blocks/import-bundle");
    const { blockFingerprint } = await import("@/lib/adaptive-blocks/scaffold");
    const parsed = parseImportBundle(JSON.stringify(build.heroBundle));
    const scaffolds: Record<string, string> = {};
    if (parsed.ok) {
      const created: string[] = [], kept: string[] = [], failed: string[] = [];
      for (const block of parsed.bundle.blocks) {
        if (await getAdaptiveBlockByKey(block.key, tenantId)) { kept.push(block.key); continue; }
        const res = await upsertAdaptiveBlock({ ...block, tenantId });
        (res.ok ? created : failed).push(block.key);
        // The block as stored, so the starter compares like with like.
        const stored = res.ok ? await getAdaptiveBlockByKey(block.key, tenantId) : null;
        if (stored) scaffolds[block.key] = blockFingerprint(stored);
      }
      steps.push({
        label: "Create hero blocks", ok: failed.length === 0,
        note: [created.length ? `${created.length} created` : "", kept.length ? `${kept.length} kept (already there)` : "", failed.length ? `failed: ${failed.join(", ")}` : ""].filter(Boolean).join(", ") || "no heroes",
      });
    } else {
      steps.push({ label: "Create hero blocks", ok: false, note: parsed.errors.join("; ") });
    }

    // 3. The block types of the adaptive places, so a [adaptief:features]
    //    block renders without a trip to Settings. Within the package.
    const { ensureContextTypes } = await import("@/lib/adaptive-blocks/ensure-context-types");
    const slotTypes = sitemap.pages.flatMap((p) => p.blocks.filter((b) => b.type === "context_slot").map((b) => (b.target ?? "hero") as ContextBlockKey));
    const types = await ensureContextTypes(tenantId, slotTypes);
    if (types.added.length || types.notInPackage.length || !types.ok) {
      steps.push({
        label: "Switch on block types", ok: types.ok && types.notInPackage.length === 0,
        note: [types.added.length ? `on: ${types.added.join(", ")}` : "", types.notInPackage.length ? `not in the package: ${types.notInPackage.join(", ")}` : "", types.error ?? ""].filter(Boolean).join(", "),
      });
    }

    // 4. Functionality modules, and the site counts as initialised (Setup
    //    step 4 is done, step 5 opens). Re-read: step 3 may have saved.
    const fresh = (await getTenantById(tenantId)) ?? tenant;
    const modules = [...new Set([...(fresh.selectedModules ?? []), ...sitemap.modules])];
    const saved = await saveTenant({
      ...fresh,
      ...(sitemap.modules.length ? { selectedModules: modules } : {}),
      siteInitializedAt: fresh.siteInitializedAt ?? new Date().toISOString(),
      // The pages this sitemap wrote (last path segment = Statamic slug), so
      // step 4 no longer checks the template pages of an earlier Initialize run.
      siteInitializedSlugs: sitemapSlugs(sitemap.pages.map((p) => p.path)),
      ...(Object.keys(scaffolds).length
        ? { sitemapHeroScaffolds: { ...(fresh.sitemapHeroScaffolds ?? {}), ...scaffolds } }
        : {}),
    });
    steps.push({
      label: sitemap.modules.length ? "Add functionality modules, mark the site initialised" : "Mark the site initialised",
      ok: saved.ok,
      note: saved.ok ? (sitemap.modules.length ? modules.join(", ") : "done") : (saved.error ?? "failed"),
    });

    steps.push({
      label: "Deploy the CMS", ok: true,
      note: "The site shows the new pages after the CMS app deploys (Ploi), then Refresh CMS cache on the CMS tab.",
    });
    revalidatePath(`/admin/tenants/${tenantId}/setup`);
    return { ok: true, applied: true, steps, ...preview };
  } catch (err) {
    rethrowNextInternal(err);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
