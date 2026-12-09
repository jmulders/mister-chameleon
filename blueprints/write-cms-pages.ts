/**
 * Blueprint → Statamic page writer.
 *
 * Creates real page entries in a tenant's external Statamic CMS from a
 * blueprint's page list, so activation scaffolds pages that render on the live
 * site (not just platform page-store records). Each page carries a
 * `page_blocks` Replicator built from the canonical context-slot anchors
 * (hero/proof/cta, so the blueprint's personalization rules have targets) plus
 * the blueprint's content blocks with Dutch starter copy.
 *
 * A tenant with its own CMS repo gets the pages in ONE commit on main, like the
 * sitemap, and a page whose file is already in the repo is skipped unless
 * `force`. See blueprints/cms-page-files.ts for why not the CMS write route: a
 * write there lands on `cms-content` and wins over main on every deploy.
 *
 * A tenant without its own repo (the shared CMS) still goes through the write
 * route, StatamicClient.upsertEntry("pages", slug, data), with the live CMS as
 * the existence check. Fail-open per page: a failed write is a warning.
 *
 * Server-only. See blueprints/apply-blueprint.ts.
 */

import "server-only";

import { StatamicClient }                 from "@/cms/providers/statamic-client";
import { createCMSProviderAsync }         from "@/cms/providers/create-cms-provider";
import { getPlatformStatamicSettings }    from "@/platform/platform-store";
import { logger }                         from "@/lib/logger";
import { commitFilesToRepo, listRepoPaths, withSeedMirror } from "@/lib/site-builder/github-commit";
import type { TenantSettings }            from "@/tenant/types";
import type { Blueprint }                 from "./blueprint-types";
import {
  buildBlueprintPageBlocks, cmsPageKey, cmsPagePath, planBlueprintPageFiles, PAGES_TREE_PATH,
} from "./cms-page-files";

const PAGES_COLLECTION = "pages";

export interface WriteCmsPagesResult {
  created:  number;
  skipped:  number;
  warnings: string[];
  /** The commit, when the pages went to the tenant's repo. */
  commitUrl?: string;
}

interface TenantRepo { token: string; owner: string; repo: string; paths: Set<string> }

/** The tenant's own CMS repo and its file list, or null when it has none (or it cannot be read). */
async function tenantRepo(tenantId: string): Promise<TenantRepo | null> {
  const { getPlatformGithubSettings, githubFlags, resolveGithubToken } = await import("@/platform/platform-store");
  const { provisioningSlug } = await import("@/lib/provisioning/cms-provisioner");
  const ghRes = await getPlatformGithubSettings();
  if (!ghRes.ok) return null;
  const gh = githubFlags(ghRes.data);
  const token = resolveGithubToken(ghRes.data);
  if (!gh || !token) return null;
  const repo = `${gh.templateRepo}-${provisioningSlug(tenantId)}`;
  const paths = await listRepoPaths({ token, owner: gh.repoOwner, repo });
  return paths ? { token, owner: gh.repoOwner, repo, paths } : null;
}

async function readRepoFile(r: TenantRepo, path: string): Promise<string | null> {
  try {
    const res = await fetch(`https://api.github.com/repos/${r.owner}/${r.repo}/contents/${path}?ref=main`, {
      headers: { Authorization: `Bearer ${r.token}`, Accept: "application/vnd.github.raw+json" }, cache: "no-store",
    });
    return res.ok ? await res.text() : null;
  } catch { return null; }
}

async function writeToRepo(r: TenantRepo, blueprint: Blueprint, force: boolean): Promise<WriteCmsPagesResult> {
  const currentTree = r.paths.has(PAGES_TREE_PATH) ? await readRepoFile(r, PAGES_TREE_PATH) : null;
  const currentFiles: Record<string, string> = {};
  if (force) {
    for (const page of blueprint.pages) {
      const path = cmsPagePath(cmsPageKey(page.slug));
      if (page.slug.includes("[") || !r.paths.has(path)) continue;
      const text = await readRepoFile(r, path);
      if (text) currentFiles[path] = text;
    }
  }
  const plan = planBlueprintPageFiles({ pages: blueprint.pages, repoPaths: r.paths, currentTree, currentFiles, force });
  const result: WriteCmsPagesResult = { created: 0, skipped: plan.skipped.length, warnings: [] };
  if (Object.keys(plan.files).length === 0) return result;

  const commit = await commitFilesToRepo({
    token: r.token, owner: r.owner, repo: r.repo,
    files: withSeedMirror(plan.files, r.paths),
    message: `Starter "${blueprint.name}": ${plan.created.length} pages added${plan.replaced.length ? `, ${plan.replaced.length} replaced` : ""}`,
  });
  if (!commit.ok) {
    result.warnings.push(`Pages not written to the CMS repo: ${commit.error}`);
    return result;
  }
  result.created = plan.created.length + plan.replaced.length;
  result.commitUrl = commit.url;
  return result;
}

/**
 * Write a blueprint's pages into the tenant's Statamic CMS.
 * Returns per-page counts; never throws.
 */
export async function writeBlueprintPagesToStatamic(
  tenant:    TenantSettings,
  blueprint: Blueprint,
  force:     boolean,
): Promise<WriteCmsPagesResult> {
  const result: WriteCmsPagesResult = { created: 0, skipped: 0, warnings: [] };

  // The tenant's own repo first: one commit on main, existence by file.
  try {
    const repo = await tenantRepo(tenant.tenantId);
    if (repo) return await writeToRepo(repo, blueprint, force);
  } catch (err) {
    result.warnings.push(`Pages not written to the CMS repo: ${err instanceof Error ? err.message : String(err)}`);
    return result;
  }

  try {
    // No own repo (the shared CMS): the write route. Resolve base URL + write credential (tenant override → platform settings).
    const platform = await getPlatformStatamicSettings();
    const platformData = platform.ok ? platform.data : undefined;
    const baseUrl =
      (tenant.cms as { statamicBaseUrl?: string }).statamicBaseUrl?.trim() ||
      platformData?.baseUrl?.trim() ||
      "";
    const apiKey = platformData?.apiKey?.trim() || undefined;

    if (!baseUrl) {
      result.warnings.push("Statamic base URL not configured — pages not written to CMS.");
      return result;
    }

    const client = new StatamicClient(baseUrl, apiKey);

    // Provider (read side) for a non-destructive existence check.
    // tenant.tenantId — TenantSettings has no `id`. It read `tenant.id`, which is
    // undefined, so the provider was built with no tenant scope at all and fell
    // back to platform-wide adaptive blocks while writing THIS tenant's pages.
    const provider = await createCMSProviderAsync(tenant.cms, tenant.tenantId);

    for (const page of blueprint.pages) {
      // Skip dynamic route templates (e.g. "/vacatures/[slug]") — not real pages.
      if (page.slug.includes("[")) continue;
      const slug   = cmsPageKey(page.slug);
      const isHome = slug === "home";

      // Non-destructive: keep an existing page unless force.
      if (!force) {
        try {
          const existing = await provider.getPageBySlug(slug);
          if (existing) { result.skipped++; continue; }
        } catch {
          // Existence check failed — fall through and attempt the write anyway.
        }
      }

      try {
        await client.upsertEntry(PAGES_COLLECTION, slug, {
          title:           page.title,
          blueprint:       "pages",
          template:        isHome ? "home" : "default",
          seo_description: "",
          page_blocks:     buildBlueprintPageBlocks(page, slug),
        });
        result.created++;
      } catch (err) {
        result.warnings.push(
          `Page "${slug}" not written: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  } catch (err) {
    logger.warn("[apply-blueprint] Statamic page write failed", {
      tenantId: tenant.tenantId, err: err instanceof Error ? err.message : String(err),
    });
    result.warnings.push(err instanceof Error ? err.message : String(err));
  }

  return result;
}
