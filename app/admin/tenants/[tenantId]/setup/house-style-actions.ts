/**
 * The house style in the tenant setup (known after step 2 of the site
 * process): take it from a website or a token file, and put the logo, the
 * logo for dark backgrounds and the favicon straight into the CMS.
 *
 *   extractHouseStyleAction  — read a website's tokens, for a preview
 *   applyHouseStyleAction    — apply tokens (from a website or a file) to the tenant
 *   uploadBrandAssetsAction  — commit logo / dark logo / favicon to the CMS repo
 *                              and point the site settings at them
 */

"use server";

import { revalidatePath }      from "next/cache";
import { requireTenantAction } from "@/lib/admin-auth/action-guard";
import { rethrowNextInternal } from "@/lib/server-action-guard";
import { getTenantById, saveTenant } from "@/tenant/server";
import { importDesignPresetAction } from "@/app/admin/tenants/[tenantId]/actions";
import { commitFilesToRepo, listRepoPaths, withSeedMirror } from "@/lib/site-builder/github-commit";
import { setTopLevelKeys }     from "@/lib/site-builder/site-settings-yaml";
import { unsafeSvgReason }     from "@/lib/site-builder/svg-safety";

export type ExtractHouseStyleResult =
  | { ok: true; tokens: Record<string, unknown>; swatches: { name: string; value: string }[]; fonts: string[]; notes: string[] }
  | { ok: false; error: string };

export async function extractHouseStyleAction(tenantId: string, url: string): Promise<ExtractHouseStyleResult> {
  await requireTenantAction(tenantId);
  try {
    const { extractTokensFromUrl } = await import("@/lib/design-tokens/extract-from-url");
    const res = await extractTokensFromUrl(url, 5);
    if (!res.ok) return res;
    const color = (res.tokens.color ?? {}) as Record<string, unknown>;
    const swatches = Object.entries(color)
      .filter(([, v]) => typeof v === "string" && /^#|^rgb|^hsl/i.test(v as string))
      .map(([name, value]) => ({ name, value: value as string }));
    const typography = (res.tokens.typography ?? {}) as Record<string, unknown>;
    const fonts = [...new Set(Object.entries(typography)
      .filter(([k, v]) => /font/i.test(k) && typeof v === "string")
      .map(([, v]) => (v as string).split(",")[0]!.replace(/["']/g, "").trim()))].filter(Boolean);
    return { ok: true, tokens: res.tokens, swatches, fonts, notes: res.notes };
  } catch (err) {
    rethrowNextInternal(err);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Apply tokens (grouped, DTCG, Figma Variables or Tokens Studio JSON) to the
 * tenant. Replaces its token overrides. A `brandLayer` and `blockTypeEffects`
 * next to the token groups are applied after the tokens (house-style-extras.ts).
 */
export async function applyHouseStyleAction(tenantId: string, tokensJson: string) {
  await requireTenantAction(tenantId);
  let parsed: unknown;
  try { parsed = JSON.parse(tokensJson); } catch { parsed = null; }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    // Let the import explain what is wrong with the file.
    return importDesignPresetAction(tenantId, tokensJson);
  }

  const { splitHouseStyleExtras } = await import("@/lib/design/house-style-extras");
  const { isRegisteredBlockType } = await import("@/page-config/registry");
  const isEffectBlockType = (t: string) => (CONTEXT_EFFECT_TYPES as readonly string[]).includes(t) || isRegisteredBlockType(t);
  const { tokens, extras, warnings } = splitHouseStyleExtras(parsed as Record<string, unknown>, isEffectBlockType);

  const res = await importDesignPresetAction(tenantId, JSON.stringify(tokens));
  if (res.ok && (extras.brandLayer || extras.blockTypeEffects)) {
    try {
      const tenant = await getTenantById(tenantId);
      if (tenant) {
        const saved = await saveTenant({
          ...tenant,
          design: {
            ...tenant.design,
            ...(extras.brandLayer ? { brandLayer: extras.brandLayer } : {}),
            ...(extras.blockTypeEffects ? { blockTypeEffects: { ...(tenant.design?.blockTypeEffects ?? {}), ...extras.blockTypeEffects } } : {}),
          },
        });
        if (saved.ok) {
          if (extras.brandLayer) res.appliedKeys.push("brandLayer");
          if (extras.blockTypeEffects) res.appliedKeys.push(`blockTypeEffects (${Object.keys(extras.blockTypeEffects).join(", ")})`);
        } else {
          warnings.push(`Decoration and effects not saved: ${saved.error ?? "save failed"}.`);
        }
      }
    } catch (err) {
      rethrowNextInternal(err);
      warnings.push(`Decoration and effects not saved: ${err instanceof Error ? err.message : String(err)}.`);
    }
  }
  if (res.ok) res.warnings.push(...warnings);
  revalidatePath(`/admin/tenants/${tenantId}/setup`);
  revalidatePath(`/admin/tenants/${tenantId}/design`);
  return res;
}

/** Adaptive slot types that can carry a per-type effect (as in design/effect-set-actions.ts). */
const CONTEXT_EFFECT_TYPES = ["hero", "proof", "cta", "feature", "conversion", "notification"] as const;

// ── Logo and favicon ─────────────────────────────────────────────────────────

const KINDS = {
  logo:      { key: "logo",      max: 1_000_000, label: "Logo" },
  logo_dark: { key: "logo_dark", max: 1_000_000, label: "Logo for dark backgrounds" },
  favicon:   { key: "favicon",   max:   300_000, label: "Favicon" },
} as const;
type Kind = keyof typeof KINDS;

const EXT: Readonly<Record<string, string>> = {
  "image/svg+xml": "svg", "image/png": "png", "image/webp": "webp",
  "image/x-icon": "ico", "image/vnd.microsoft.icon": "ico",
};


export type UploadBrandAssetsResult =
  | { ok: true; written: { kind: string; file: string }[]; commitUrl: string }
  | { ok: false; error: string };

export async function uploadBrandAssetsAction(tenantId: string, form: FormData): Promise<UploadBrandAssetsResult> {
  await requireTenantAction(tenantId);
  try {
    const tenant = await getTenantById(tenantId);
    if (!tenant) return { ok: false, error: `Tenant '${tenantId}' not found.` };
    if (tenant.cms?.provider !== "statamic") return { ok: false, error: "Logo upload writes to a Statamic CMS; this tenant uses another CMS." };

    const { provisioningSlug } = await import("@/lib/provisioning/cms-provisioner");
    const slug = provisioningSlug(tenantId);
    const stamp = Date.now().toString(36);
    const files: Record<string, string | { base64: string }> = {};
    const settings: Record<string, string> = {};
    const written: { kind: string; file: string }[] = [];

    for (const kind of Object.keys(KINDS) as Kind[]) {
      const file = form.get(kind);
      if (!(file instanceof File) || file.size === 0) continue;
      const spec = KINDS[kind];
      const ext = EXT[file.type] ?? (/\.ico$/i.test(file.name) ? "ico" : undefined);
      if (!ext || (ext === "ico" && kind !== "favicon")) return { ok: false, error: `${spec.label}: use an SVG, PNG or WebP file${kind === "favicon" ? " (or ICO)" : ""}.` };
      if (file.size > spec.max) return { ok: false, error: `${spec.label}: the file is larger than ${Math.round(spec.max / 1000)} KB.` };
      const bytes = Buffer.from(await file.arrayBuffer());
      if (ext === "svg") {
        const reason = unsafeSvgReason(bytes.toString("utf8"));
        if (reason) return { ok: false, error: `${spec.label}: this SVG is refused because ${reason}.` };
      }
      // A new name every time: the CMS caches assets for a year.
      const name = `${slug}-${kind.replace("_", "-")}-${stamp}.${ext}`;
      files[`public/assets/${name}`] = { base64: bytes.toString("base64") };
      settings[spec.key] = name;
      written.push({ kind: spec.label, file: name });
    }
    if (written.length === 0) return { ok: false, error: "Choose at least one file." };

    const { getPlatformGithubSettings, githubFlags, resolveGithubToken } = await import("@/platform/platform-store");
    const ghRes = await getPlatformGithubSettings();
    if (!ghRes.ok) return { ok: false, error: "No GitHub settings configured." };
    const gh = githubFlags(ghRes.data);
    const token = resolveGithubToken(ghRes.data);
    if (!token) return { ok: false, error: "No GitHub token configured. Add one in Platform → Integrations → Provisioning." };
    const repo = `${gh.templateRepo}-${slug}`;

    const settingsPath = "content/globals/nl/site_settings.yaml";
    const current = await fetch(
      `https://api.github.com/repos/${gh.repoOwner}/${repo}/contents/${settingsPath}?ref=main`,
      { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github.raw+json" }, cache: "no-store" },
    ).then((r) => (r.ok ? r.text() : null)).catch(() => null);
    if (current === null) return { ok: false, error: `Could not read ${settingsPath} from ${gh.repoOwner}/${repo}.` };
    files[settingsPath] = setTopLevelKeys(current, settings);

    const repoPaths = await listRepoPaths({ token, owner: gh.repoOwner, repo });
    const commit = await commitFilesToRepo({
      token, owner: gh.repoOwner, repo,
      files: withSeedMirror(files, repoPaths),
      message: `House style: ${written.map((w) => w.kind.toLowerCase()).join(", ")}`,
    });
    if (!commit.ok) return { ok: false, error: commit.error };
    revalidatePath(`/admin/tenants/${tenantId}/setup`);
    return { ok: true, written, commitUrl: commit.url };
  } catch (err) {
    rethrowNextInternal(err);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
