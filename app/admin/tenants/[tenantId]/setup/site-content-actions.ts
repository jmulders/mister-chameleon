"use server";

/**
 * Write the uploaded copy to the tenant's CMS repo in one commit (see
 * lib/site-builder/content-upload.ts for the format and the merge rules).
 */

import { revalidatePath } from "next/cache";
import { requireTenantAction } from "@/lib/admin-auth/action-guard";
import { rethrowNextInternal } from "@/lib/server-action-guard";
import { getTenantById } from "@/tenant/server";
import { commitFilesToRepo, listRepoPaths, withSeedMirror } from "@/lib/site-builder/github-commit";
import { missingTerms, pathsToRead, planContentWrite, type ContentInputFile } from "@/lib/site-builder/content-upload";

const MAX_TOTAL_CHARS = 3_000_000;

export type UploadSiteContentResult =
  | {
      ok: true;
      pages: { uri: string; created: boolean }[];
      entries: { path: string; collection: string }[];
      settings: { path: string; keys: number }[];
      terms: { path: string; taxonomy: string }[];
      /** Terms the entries use that the site does not have ("location: midden-nederland"). */
      missingTerms: string[];
      skipped: { name: string; reason: string }[];
      commitUrl: string | null;
    }
  | { ok: false; error: string };

export async function uploadSiteContentAction(tenantId: string, inputs: ContentInputFile[]): Promise<UploadSiteContentResult> {
  await requireTenantAction(tenantId);
  try {
    if (!Array.isArray(inputs) || inputs.length === 0) return { ok: false, error: "Choose the copy files first." };
    const total = inputs.reduce((n, f) => n + (typeof f?.text === "string" ? f.text.length : 0), 0);
    if (total > MAX_TOTAL_CHARS) return { ok: false, error: "That is more copy than one upload takes (3 MB). Upload it in parts." };

    const tenant = await getTenantById(tenantId);
    if (!tenant) return { ok: false, error: `Tenant '${tenantId}' not found.` };
    if (tenant.cms?.provider !== "statamic") return { ok: false, error: "The copy is written to a Statamic CMS; this tenant uses another CMS." };

    const { provisioningSlug } = await import("@/lib/provisioning/cms-provisioner");
    const { getPlatformGithubSettings, githubFlags, resolveGithubToken } = await import("@/platform/platform-store");
    const ghRes = await getPlatformGithubSettings();
    if (!ghRes.ok) return { ok: false, error: "No GitHub settings configured." };
    const gh = githubFlags(ghRes.data);
    const token = resolveGithubToken(ghRes.data);
    if (!token) return { ok: false, error: "No GitHub token configured. Add one in Platform → Integrations → Provisioning." };
    const owner = gh.repoOwner;
    const repo = `${gh.templateRepo}-${provisioningSlug(tenantId)}`;

    // The pages and settings the copy touches, as they are now.
    const current: Record<string, string | null> = {};
    await Promise.all(pathsToRead(inputs).map(async (path) => {
      current[path] = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${path}?ref=main`, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github.raw+json" }, cache: "no-store",
      }).then((r) => (r.ok ? r.text() : null)).catch(() => null);
    }));

    const plan = planContentWrite(inputs, current);
    const pages = plan.pages.map((p) => ({ uri: p.uri, created: p.created }));
    const repoPaths = await listRepoPaths({ token, owner, repo });
    const missing = missingTerms(plan, repoPaths);
    if (Object.keys(plan.files).length === 0) {
      return { ok: true, pages, entries: plan.entries, settings: plan.settings, terms: plan.terms, missingTerms: missing, skipped: plan.skipped, commitUrl: null };
    }

    const commit = await commitFilesToRepo({
      token, owner, repo,
      files: withSeedMirror(plan.files, repoPaths),
      message: `Site copy: ${plan.pages.length} pages, ${plan.entries.length} entries, ${plan.settings.length} settings`,
    });
    if (!commit.ok) return { ok: false, error: commit.error };
    revalidatePath(`/admin/tenants/${tenantId}/setup`);
    return { ok: true, pages, entries: plan.entries, settings: plan.settings, terms: plan.terms, missingTerms: missing, skipped: plan.skipped, commitUrl: commit.url };
  } catch (err) {
    rethrowNextInternal(err);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
