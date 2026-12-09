/**
 * CMS tenant provisioner (server-only)
 *
 * Automates standing up a new Statamic-backed tenant on Ploi Cloud:
 *
 *   Fase 1 — generateRepoFromTemplate():
 *     Creates a per-tenant GitHub repo from the template repository via the
 *     GitHub "generate" API. Each tenant gets its OWN complete repo (full copy
 *     of the template, including the committed platform fieldsets) so content
 *     and Statamic Git Sync don't collide. This prevents the "incomplete repo"
 *     failure mode (an empty/partial repo → missing public/index.php → the app
 *     404s on everything).
 *
 *   Fase 1b — seedNeutralContentIntoRepo():
 *     A generated repo is a full copy of the template, live content included.
 *     Applies the template's seed/ over it and drops every collection entry the
 *     seed doesn't provide, so a tenant starts on a neutral site instead of
 *     inheriting ours. Only ever run against a just-generated repo.
 *
 *   Fase 2 — applyPloiInfrastructure():
 *     Creates the Ploi Cloud application via the Infrastructure-as-Code API
 *     (POST /infrastructure/apply) from a generated YAML definition that points
 *     at the per-tenant repo, sets the env secrets, build/init commands, health
 *     check and PHP extensions that we know work for these instances.
 *
 * No `mc:sync`/`please` commands are needed at deploy time: the platform
 * fieldsets are committed into the template repo and bake into the image.
 *
 * NOTE: tokens never leave the server. Callers resolve them from
 * platform-store (stored token → env fallback) and pass them in.
 */

import "server-only";

import { randomInt } from "crypto";

import { generateOpenSshKeyPair } from "./openssh-key";

const GITHUB_API = "https://api.github.com";
// Ploi Cloud API base. NB: the IaC doc page shows "api.ploi.cloud" but that host
// does not resolve ("fetch failed"); the authoritative auth doc + live resolution
// use ploi.cloud/api/v1. Override via PLOI_CLOUD_API_BASE if Ploi changes it.
const PLOI_API   = process.env["PLOI_CLOUD_API_BASE"] ?? "https://ploi.cloud/api/v1";

export interface ProvisionResult {
  ok:      boolean;
  message: string;
  detail?: string;
}

// ── Fase 1: GitHub repo from template ────────────────────────────────────────────

export interface GenerateRepoInput {
  token:         string;       // GitHub PAT (resolved by caller)
  templateOwner: string;       // e.g. "jmulders"
  templateRepo:  string;       // e.g. "mister-chameleon-cms"
  owner:         string;       // owner for the new repo (user/org)
  name:          string;       // new repo name, e.g. "mister-chameleon-cms-acme"
  privateRepo:   boolean;      // create as private
  description?:  string;
}

export interface GenerateRepoResult {
  ok:        boolean;
  message:   string;
  repoOwner?: string;
  repoName?:  string;
  fullName?:  string;
  htmlUrl?:   string;
  cloneUrl?:  string;
  alreadyExisted?: boolean;
}

/**
 * Create a new repo from the template via POST /repos/{owner}/{repo}/generate.
 * Idempotent-ish: if the target repo already exists, returns ok with
 * `alreadyExisted: true` instead of failing.
 */
export async function generateRepoFromTemplate(
  input: GenerateRepoInput,
): Promise<GenerateRepoResult> {
  const { token, templateOwner, templateRepo, owner, name, privateRepo, description } = input;

  if (!token)         return { ok: false, message: "GitHub token is not configured." };
  if (!templateOwner || !templateRepo) return { ok: false, message: "Template owner/repo is not configured." };
  if (!owner || !name) return { ok: false, message: "Target owner/name is required." };

  const headers = {
    Authorization:         `Bearer ${token}`,
    Accept:                "application/vnd.github+json",
    "Content-Type":        "application/json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent":          "mister-chameleon-provisioner",
  };

  // Pre-check: does the target repo already exist?
  const existing = await fetch(`${GITHUB_API}/repos/${owner}/${name}`, { headers, cache: "no-store" });
  if (existing.ok) {
    const body = await existing.json().catch(() => ({})) as { full_name?: string; html_url?: string; clone_url?: string };
    return {
      ok:             true,
      message:        `Repo ${owner}/${name} already exists — reusing it.`,
      repoOwner:      owner,
      repoName:       name,
      fullName:       body.full_name ?? `${owner}/${name}`,
      htmlUrl:        body.html_url,
      cloneUrl:       body.clone_url,
      alreadyExisted: true,
    };
  }

  const res = await fetch(
    `${GITHUB_API}/repos/${templateOwner}/${templateRepo}/generate`,
    {
      method: "POST",
      headers,
      cache:  "no-store",
      body: JSON.stringify({
        owner,
        name,
        description: description ?? `Mister Chameleon CMS instance (${name})`,
        private:     privateRepo,
        include_all_branches: false,
      }),
    },
  );

  if (res.status === 201) {
    const body = await res.json().catch(() => ({})) as { full_name?: string; html_url?: string; clone_url?: string };
    return {
      ok:        true,
      message:   `Created ${owner}/${name} from ${templateOwner}/${templateRepo}.`,
      repoOwner: owner,
      repoName:  name,
      fullName:  body.full_name ?? `${owner}/${name}`,
      htmlUrl:   body.html_url,
      cloneUrl:  body.clone_url,
    };
  }

  const errBody = await res.json().catch(() => ({})) as { message?: string };
  return {
    ok:      false,
    message: errBody.message
      ? `GitHub: ${errBody.message}`
      : `GitHub API returned HTTP ${res.status}.`,
  };
}

// ── Seed site settings: the tenant's name instead of the placeholder ────────────

/** The seed's site settings global, in any locale. */
const SITE_SETTINGS_PATH = /^content\/globals\/[^/]+\/site_settings\.yaml$/;

/** The placeholder brands of the template's seeds. */
const PLACEHOLDER_BRANDS = ["Your brand", "Acme"];

/**
 * Put the tenant's name into a seed's site_settings.yaml.
 *
 * The template's seeds carry a placeholder brand ("Your brand" in seed/,
 * "Acme" in demo-seed/), so a new tenant went live under that name until
 * someone edited it by hand (Frissel demo, 6 Dec 2026). site_name, logo_alt and
 * logo_dark_alt get the name; in the copyright line only the placeholder is
 * replaced, so "© {year}" stays. Line based on purpose: the file is flat YAML,
 * and a YAML round trip would rewrite every other line.
 */
export function withSiteName(yaml: string, siteName: string): string {
  const name = siteName.trim();
  if (!name) return yaml;
  const quoted = `'${name.replace(/'/g, "''")}'`;
  return yaml
    .split("\n")
    .map((line) => {
      const key = /^(site_name|logo_alt|logo_dark_alt):/.exec(line)?.[1];
      if (key) return `${key}: ${quoted}`;
      if (/^footer_bottom_copyright:/.test(line)) {
        let out = line;
        for (const brand of PLACEHOLDER_BRANDS) out = out.split(brand).join(name.replace(/'/g, "''"));
        return out;
      }
      return line;
    })
    .join("\n");
}

// ── Seed logo: the tenant's name instead of the placeholder ─────────────────────

/** The placeholder logos of the template's seeds (demo-logo.svg, demo-logo-dark.svg, placeholder-logo.svg). */
const SEED_LOGO_PATH = /^public\/assets\/(demo-logo(-dark)?|placeholder-logo)\.svg$/;

const xmlEscape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * A plain logo with the tenant's name: a rounded tile with the first letter,
 * and the name beside it.
 *
 * The seeds' logos said "Acme" or "Your brand", and the Acme tile drew an A,
 * so a new tenant went live with another name in its header (Frissel demo,
 * 7 Dec 2026). This is a stand-in until the client's own logo arrives: it is
 * live SVG text, which an <img> shows in the visitor's system font. The width
 * follows the name, so a long name is not cut off.
 */
export function brandLogoSvg(siteName: string, dark: boolean): string {
  const name = siteName.trim();
  const initial = xmlEscape((Array.from(name)[0] ?? "?").toUpperCase());
  const label = xmlEscape(name);
  const ink = dark ? "#F9FAFB" : "#1F2937";
  const tileInk = dark ? "#1F2937" : "#F9FAFB";
  const width = Math.ceil(44 + Array.from(name).length * 22 * 0.6 + 8);
  const font = "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 48" width="${width}" height="48" role="img" aria-label="${label}">
  <title>${label}</title>
  <rect x="0" y="10" width="28" height="28" rx="8" fill="${ink}"/>
  <text x="14" y="30.5" text-anchor="middle" font-family="${font}" font-size="17" font-weight="700" fill="${tileInk}">${initial}</text>
  <text x="40" y="31" font-family="${font}" font-size="22" font-weight="600" letter-spacing="-0.5" fill="${ink}">${label}</text>
</svg>
`;
}

// ── Fase 1b: seed neutral content into a freshly-generated repo ──────────────────

export interface SeedRepoInput {
  token:   string;
  owner:   string;
  name:    string;
  branch?: string;   // default "main"
  /**
   * Which seed directory in the template to apply. Both are laid out the same
   * way and go through the same apply-and-prune mechanism; they differ only in
   * what they contain.
   *
   *   "seed"       — the neutral starter: a couple of blank-slate pages.
   *   "demo-seed"  — a curated, brand-free example site.
   *
   * Defaults to "seed" so existing callers keep their behaviour.
   */
  seedRoot?: SeedRoot;
  /**
   * The tenant's name, written into the seed's site settings in place of the
   * template's placeholder brand ("Your brand", "Acme"). Left out: the seed
   * goes in as it is.
   */
  siteName?: string;
  /**
   * Pause between tree-read attempts, ms (default 2500). Exists so tests can
   * exercise the retry path without sleeping through it; production callers
   * should leave it alone.
   */
  retryDelayMs?: number;
}

export interface SeedRepoResult {
  ok:      boolean;
  message: string;
  seeded:  string[];   // repo paths written from the seed
  removed: string[];   // repo paths deleted because the seed doesn't have them
}

/** The seed directories a rollout can apply. */
export type SeedRoot = "seed" | "demo-seed";

/**
 * Subdirectories of a seed root that are applied, and where they land. A file
 * at `<root>/content/x/y.md` is written to `content/x/y.md`.
 *
 * Deliberately an allowlist: a seed root also holds a README and shell scripts
 * that must NOT be copied to the repo root.
 */
const SEED_SUBDIRS = ["content/", "public/"] as const;

/** Prefix under which a collection's ENTRIES live. */
const COLLECTIONS_PREFIX = "content/collections/";

/**
 * True for a collection ENTRY (`content/collections/pages/nl/home.md`), false
 * for a collection's CONFIGURATION (`content/collections/pages.yaml`), which
 * sits one level up and defines the collection itself.
 *
 * The distinction is the whole point of the prune step: a tenant should start
 * with the template's collection structure but none of its entries.
 */
function isCollectionEntryPath(path: string): boolean {
  if (!path.startsWith(COLLECTIONS_PREFIX)) return false;
  return path.slice(COLLECTIONS_PREFIX.length).includes("/");
}

/** Map a `<root>/...` path to where it belongs in the repo, or undefined. */
export function seedDestination(path: string, seedRoot: SeedRoot): string | undefined {
  const prefix = `${seedRoot}/`;
  for (const sub of SEED_SUBDIRS) {
    const full = prefix + sub;
    if (path.startsWith(full) && path.length > full.length) {
      return path.slice(prefix.length);
    }
  }
  return undefined;
}

interface GitTreeEntry { path?: string; type?: string; sha?: string }

/**
 * Apply one of the template's seeds to a NEWLY generated tenant repo, so the
 * tenant rolls out on its own content instead of inheriting whatever currently
 * sits in the template.
 *
 * A repo generated from a template is a full copy of it — including its live
 * content/. Two things therefore have to happen:
 *
 *   1. WRITE   everything under `<seedRoot>/content/**` → `content/**` and
 *              `<seedRoot>/public/**` → `public/**` (overwriting the copy).
 *   2. PRUNE   every collection ENTRY the seed does not provide. That covers
 *              the template's own pages in every locale AND its editorial
 *              collections (blog, case studies, testimonials, …). Collection
 *              CONFIG (`content/collections/<name>.yaml`) is left alone, so the
 *              tenant keeps the structure and loses only the content.
 *
 * Nothing here enumerates collections or pages by name: the seed directory in
 * the template repo IS the definition of what a tenant starts with. Adding a
 * file there ships it to the next tenant; an entry not represented there is
 * removed. That is what lets a second seed — the curated demo site — reuse this
 * function unchanged: `seedRoot` picks the directory, the mechanism is identical.
 *
 * ─── Safety ──────────────────────────────────────────────────────────────────
 *
 * Only ever call this for a repo that was JUST generated (never one that already
 * existed), so it can never touch an existing tenant's content. On top of that,
 * this function refuses to prune anything unless it actually found seed files —
 * a template without a seed leaves the repo untouched rather than emptied.
 *
 * Best-effort and non-fatal per file: a single failed write or delete is logged
 * in the result, not thrown.
 */
export async function seedNeutralContentIntoRepo(input: SeedRepoInput): Promise<SeedRepoResult> {
  const { token, owner, name } = input;
  const branch   = input.branch   ?? "main";
  const seedRoot = input.seedRoot ?? "seed";
  const empty = { seeded: [] as string[], removed: [] as string[] };
  if (!token || !owner || !name) return { ok: false, message: "owner/name/token required", ...empty };

  const headers = {
    Authorization:          `Bearer ${token}`,
    Accept:                 "application/vnd.github+json",
    "Content-Type":         "application/json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent":           "mister-chameleon-provisioner",
  };
  const api    = `${GITHUB_API}/repos/${owner}/${name}`;
  const sleep  = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const retryDelayMs = input.retryDelayMs ?? 2500;

  // ── 1. One recursive tree read gives every path AND its blob sha ───────────
  //
  // Cheaper than walking the Contents API directory by directory, and the shas
  // come along for free — needed to overwrite a file and to delete one.
  //
  // GitHub populates a generated repo asynchronously, so retry before giving up.
  let tree: GitTreeEntry[] | null = null;
  let truncated = false;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(`${api}/git/trees/${branch}?recursive=1`, { headers, cache: "no-store" });
      if (res.ok) {
        const body = await res.json() as { tree?: GitTreeEntry[]; truncated?: boolean };
        if (Array.isArray(body.tree)) { tree = body.tree; truncated = body.truncated === true; break; }
      }
    } catch { /* retry */ }
    await sleep(retryDelayMs);
  }
  if (!tree) {
    return { ok: false, message: `Could not read the tree of ${owner}/${name} — left template content as-is.`, ...empty };
  }

  const blobs = tree.filter((e): e is { path: string; type: string; sha: string } =>
    e.type === "blob" && typeof e.path === "string" && typeof e.sha === "string");
  const shaByPath = new Map(blobs.map((b) => [b.path, b.sha]));

  // ── 2. Work out what the seed says the repo should contain ────────────────
  const seedFiles: Array<{ src: string; dest: string; sha: string }> = [];
  for (const blob of blobs) {
    const dest = seedDestination(blob.path, seedRoot);
    if (dest) seedFiles.push({ src: blob.path, dest, sha: blob.sha });
  }
  if (seedFiles.length === 0) {
    // The seed root is missing or empty — do NOT prune, or we would empty the
    // tenant instead of seeding it. This is the guard that makes a typo'd or
    // not-yet-created seedRoot harmless.
    return { ok: false, message: `No files found under ${seedRoot}/ in ${owner}/${name} — left template content as-is.`, ...empty };
  }
  if (truncated) {
    return {
      ok:      false,
      message: `Tree listing for ${owner}/${name} was truncated — refusing to prune on a partial view.`,
      ...empty,
    };
  }
  const seedDests = new Set(seedFiles.map((f) => f.dest));

  const seeded:  string[] = [];
  const removed: string[] = [];

  // ── 3. Write the seed over the copied template content ────────────────────
  for (const file of seedFiles) {
    try {
      // Blobs API (not Contents) — takes the sha we already have and has no
      // 1 MB ceiling, so a larger seed asset still copies.
      const blobRes = await fetch(`${api}/git/blobs/${file.sha}`, { headers, cache: "no-store" });
      if (!blobRes.ok) continue;
      let contentB64 = ((await blobRes.json() as { content?: string }).content ?? "").replace(/\s+/g, "");
      if (!contentB64) continue;
      if (input.siteName && SITE_SETTINGS_PATH.test(file.dest)) {
        const yaml = Buffer.from(contentB64, "base64").toString("utf8");
        contentB64 = Buffer.from(withSiteName(yaml, input.siteName), "utf8").toString("base64");
      }
      if (input.siteName?.trim() && SEED_LOGO_PATH.test(file.dest)) {
        contentB64 = Buffer.from(brandLogoSvg(input.siteName, file.dest.includes("-dark")), "utf8").toString("base64");
      }

      const existingSha = shaByPath.get(file.dest);
      const putRes = await fetch(`${api}/contents/${file.dest}`, {
        method: "PUT",
        headers,
        cache:  "no-store",
        body: JSON.stringify({
          message: `seed(${seedRoot}): ${file.dest}`,
          content: contentB64,
          branch,
          ...(existingSha ? { sha: existingSha } : {}),
        }),
      });
      if (putRes.ok) seeded.push(file.dest);
    } catch { /* non-fatal per file */ }
  }

  // ── 4. Prune every collection entry the seed does not provide ─────────────
  for (const blob of blobs) {
    if (!isCollectionEntryPath(blob.path)) continue;
    if (seedDests.has(blob.path)) continue;
    try {
      const delRes = await fetch(`${api}/contents/${blob.path}`, {
        method: "DELETE",
        headers,
        cache:  "no-store",
        body: JSON.stringify({
          message: `seed: drop template content ${blob.path}`,
          sha:     blob.sha,
          branch,
        }),
      });
      if (delRes.ok) removed.push(blob.path);
    } catch { /* non-fatal per file */ }
  }

  return {
    ok:      seeded.length > 0,
    message: seeded.length
      ? `Applied ${seeded.length} file(s) from ${seedRoot}/; removed ${removed.length} template entr${removed.length === 1 ? "y" : "ies"}.`
      : `No files applied from ${seedRoot}/.`,
    seeded,
    removed,
  };
}

/**
 * @deprecated Renamed to seedNeutralContentIntoRepo now that it seeds navigation,
 * globals and assets too — not just pages. Kept so existing callers keep working.
 */
export const seedNeutralPagesIntoRepo = seedNeutralContentIntoRepo;

// ── Fase 2: Ploi Cloud Infrastructure-as-Code ────────────────────────────────────

export interface PloiSecret { key: string; value: string }

export interface BuildInfraInput {
  appName:        string;            // unique within the team, e.g. "mc-cms-acme"
  team:           string;            // Ploi team id or name
  repoUrl:        string;            // https://github.com/owner/name
  repoOwner:      string;
  repoName:       string;
  branch?:        string;            // default "main"
  phpVersion?:    string;            // default "8.4"
  healthCheckPath?: string;          // default "/cp/auth/login"
  secrets:        PloiSecret[];      // env vars (APP_URL, siteKey, etc.)
  domain?:        string;            // optional public domain
  /**
   * Extra build commands, appended AFTER `composer install`. Used for
   * `php artisan mc:ensure-super-user`, which needs the vendor tree to exist
   * and must run on every deploy (the container filesystem is ephemeral, so a
   * user created once would not survive the next one). Every command here must
   * be idempotent for that reason.
   */
  extraBuildCommands?: readonly string[];
}

/**
 * Build the Ploi Cloud IaC YAML for a headless Statamic instance.
 *
 * Deliberate choices, learned the hard way:
 *  - No Node.js / npm build (the CP assets ship with the package; the public
 *    site is rendered by the Next.js platform via the REST API).
 *  - No `php please mc:sync` at build/init — the fieldsets are committed in the
 *    repo and bake into the image. Build = composer install only.
 *  - Health check = /cp/auth/login (host-agnostic, always 200) — NOT /up, which
 *    Statamic's frontend catch-all can shadow.
 *  - Document root = /public (Statamic/Laravel).
 */
export function buildStatamicInfraYaml(input: BuildInfraInput): string {
  const {
    appName, team, repoUrl, repoOwner, repoName,
    branch = "main", phpVersion = "8.4",
    healthCheckPath = "/cp/auth/login", secrets, domain,
    extraBuildCommands = [],
  } = input;

  const yamlEscape = (v: string): string => {
    // Quote values containing characters that break bare YAML scalars.
    if (v === "" || /[:#\n"'{}\[\],&*?|<>=!%@`]/.test(v) || /^\s|\s$/.test(v)) {
      return JSON.stringify(v); // valid YAML double-quoted scalar
    }
    return v;
  };

  const lines: string[] = [];
  lines.push("apiVersion: v1");
  lines.push("kind: Infrastructure");
  lines.push("metadata:");
  lines.push(`  name: ${yamlEscape(appName)}`);
  lines.push(`  team: ${yamlEscape(team)}`);
  lines.push("spec:");
  lines.push("  application:");
  lines.push(`    name: ${yamlEscape(appName)}`);
  lines.push("    type: statamic");
  lines.push("    repository:");
  lines.push(`      url: ${yamlEscape(repoUrl)}`);
  lines.push(`      owner: ${yamlEscape(repoOwner)}`);
  lines.push(`      name: ${yamlEscape(repoName)}`);
  lines.push(`      branch: ${yamlEscape(branch)}`);
  lines.push("    runtime:");
  lines.push(`      php_version: ${yamlEscape(phpVersion)}`);
  lines.push("    commands:");
  lines.push("      build:");
  lines.push("        - composer install --no-interaction --optimize-autoloader --no-dev");
  for (const cmd of extraBuildCommands) lines.push(`        - ${yamlEscape(cmd)}`);
  lines.push("    settings:");
  lines.push(`      health_check_path: ${yamlEscape(healthCheckPath)}`);
  lines.push("      document_root: /public");
  lines.push("    php:");
  lines.push("      extensions:");
  for (const ext of ["gd", "intl", "zip", "exif"]) lines.push(`        - ${ext}`);

  if (domain) {
    lines.push("  domains:");
    lines.push(`    - domain: ${yamlEscape(domain)}`);
  }

  lines.push("  secrets:");
  for (const s of secrets) {
    lines.push(`    - key: ${yamlEscape(s.key)}`);
    lines.push(`      value: ${yamlEscape(s.value)}`);
  }

  return lines.join("\n") + "\n";
}

export interface ApplyInfraResult {
  ok:           boolean;
  message:      string;
  changes?:     string[];
  deploymentId?: number;
  /** The application the YAML created or updated (documented in the apply response). */
  applicationId?: number;
  raw?:         unknown;
}

/**
 * Apply an infrastructure YAML to Ploi Cloud.
 * `dryRun` previews changes without applying.
 */
export async function applyPloiInfrastructure(opts: {
  token:       string;
  yaml:        string;
  dryRun?:     boolean;
  autoDeploy?: boolean;
}): Promise<ApplyInfraResult> {
  const { token, yaml, dryRun = false, autoDeploy = true } = opts;
  if (!token) return { ok: false, message: "Ploi Cloud API token is not configured." };

  const params = new URLSearchParams();
  if (dryRun)       params.set("dry_run", "true");
  if (!autoDeploy)  params.set("auto_deploy", "false");
  const qs = params.toString() ? `?${params.toString()}` : "";

  let res: Response;
  try {
    res = await fetch(`${PLOI_API}/infrastructure/apply${qs}`, {
      method: "POST",
      headers: {
        Authorization:  `Bearer ${token}`,
        "Content-Type": "application/yaml",
        Accept:         "application/json",
        "User-Agent":   "mister-chameleon-provisioner",
      },
      body:  yaml,
      cache: "no-store",
    });
  } catch (err) {
    return { ok: false, message: `Network error reaching Ploi Cloud: ${err instanceof Error ? err.message : String(err)}` };
  }

  const body = await res.json().catch(() => ({})) as {
    success?: boolean;
    changes?: string[];
    errors?: string[];
    deployment_id?: number;
    application_id?: number;
    message?: string;
  };

  if (!res.ok || body.success === false) {
    const err = body.errors?.length ? body.errors.join("; ") : body.message;
    return { ok: false, message: err ?? `Ploi Cloud returned HTTP ${res.status}.`, raw: body };
  }

  return {
    ok:           true,
    message:      dryRun ? "Dry run OK — no changes applied." : "Infrastructure applied.",
    changes:      body.changes ?? [],
    deploymentId: body.deployment_id,
    ...(typeof body.application_id === "number" ? { applicationId: body.application_id } : {}),
    raw:          body,
  };
}

/**
 * Deploy an existing Ploi Cloud application: POST /applications/{id}/deploy,
 * as Ploi Cloud documents it ("trigger a deployment using the deploy endpoint").
 * The rollout stores the id from the apply response, so no webhook is needed.
 */
export async function deployPloiApplication(opts: { token: string; applicationId: number }): Promise<ProvisionResult> {
  if (!opts.token) return { ok: false, message: "Ploi Cloud API token is not configured." };
  try {
    const res = await fetch(`${PLOI_API}/applications/${encodeURIComponent(String(opts.applicationId))}/deploy`, {
      method: "POST",
      headers: { Authorization: `Bearer ${opts.token}`, Accept: "application/json", "User-Agent": "mister-chameleon-provisioner" },
      cache: "no-store",
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({})) as { message?: string };
      return { ok: false, message: body.message ?? `Ploi Cloud returned HTTP ${res.status}.` };
    }
    return { ok: true, message: "Deployment started on Ploi Cloud." };
  } catch (err) {
    return { ok: false, message: `Network error reaching Ploi Cloud: ${err instanceof Error ? err.message : String(err)}` };
  }
}

// ── sites.yaml: point the primary site at the tenant's own domain ────────────────

/**
 * Best-effort update of `resources/sites.yaml` in a per-tenant repo so the
 * primary (nl) site URL points at the tenant's own public domain instead of the
 * template default (www.misterchameleon.nl). Uses the GitHub Contents API
 * (GET to read the sha + content, PUT to commit). Non-fatal: returns
 * `changed:false` if the file/pattern isn't found.
 */
export async function updateRepoSitesYaml(opts: {
  token: string;
  owner: string;
  repo: string;
  primarySiteUrl: string;   // e.g. "https://www.example.nl"
  branch?: string;
}): Promise<{ ok: boolean; message: string; changed?: boolean }> {
  const { token, owner, repo, primarySiteUrl, branch = "main" } = opts;
  if (!token) return { ok: false, message: "GitHub token is not configured." };

  const headers = {
    Authorization:          `Bearer ${token}`,
    Accept:                 "application/vnd.github+json",
    "Content-Type":         "application/json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent":           "mister-chameleon-provisioner",
  };
  const path = "resources/sites.yaml";
  const url  = `${GITHUB_API}/repos/${owner}/${repo}/contents/${path}?ref=${encodeURIComponent(branch)}`;

  const getRes = await fetch(url, { headers, cache: "no-store" });
  if (!getRes.ok) {
    return { ok: true, changed: false, message: `sites.yaml not read (HTTP ${getRes.status}); skipped.` };
  }
  const file = await getRes.json().catch(() => ({})) as { content?: string; sha?: string };
  if (!file.content || !file.sha) return { ok: true, changed: false, message: "sites.yaml empty; skipped." };

  const current = Buffer.from(file.content, "base64").toString("utf8");
  // Replace the template default URL wherever it appears as a site `url:`.
  const updated = current.replace(
    /url:\s*['"]?https?:\/\/(www\.)?misterchameleon\.nl['"]?/g,
    `url: '${primarySiteUrl}'`,
  );
  if (updated === current) {
    return { ok: true, changed: false, message: "sites.yaml already points elsewhere; no change." };
  }

  const putRes = await fetch(`${GITHUB_API}/repos/${owner}/${repo}/contents/${path}`, {
    method: "PUT",
    headers,
    cache: "no-store",
    body: JSON.stringify({
      message: `chore(sites): point primary site at ${primarySiteUrl}`,
      content: Buffer.from(updated, "utf8").toString("base64"),
      sha:     file.sha,
      branch,
    }),
  });
  if (!putRes.ok) {
    const b = await putRes.json().catch(() => ({})) as { message?: string };
    return { ok: false, message: b.message ?? `Failed to commit sites.yaml (HTTP ${putRes.status}).` };
  }
  return { ok: true, changed: true, message: `sites.yaml updated → ${primarySiteUrl}.` };
}

/** Strip protocol/path from a host string → bare hostname. */
export function bareHost(input: string): string {
  return input.trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "").replace(/\/$/, "");
}

// ── Helpers ──────────────────────────────────────────────────────────────────────

/** Slugify a tenant name/id into a safe repo/app suffix. */
export function provisioningSlug(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "tenant";
}

// ── Fase 1c: write-enabled deploy key for CP push-back ───────────────────────────

export interface DeployKeyResult {
  ok:         boolean;
  message:    string;
  /** OpenSSH private key — set ONLY when a key was just generated. */
  privateKey?: string;
  /** True when a key with this title was already on the repo and was reused. */
  reused?:    boolean;
}

/** Title used for the key we manage, so repeat runs can recognise it. */
export const DEPLOY_KEY_TITLE = "ploi-cms-content";

/**
 * Put a WRITE-enabled deploy key on a per-tenant repo, so Statamic's Git
 * integration can push CP content edits back.
 *
 * Without this, `STATAMIC_GIT_PUSH=true` commits into the container's ephemeral
 * filesystem and the edits are LOST on the next deploy — the failure mode that
 * made a CP site-URL edit silently diverge from the repo. It used to be a manual
 * checklist item at the end of provisioning; this closes it.
 *
 * ─── Idempotence, and its one real limitation ────────────────────────────────
 *
 * GitHub only ever returns a deploy key's PUBLIC half, so a key we created on an
 * earlier run cannot have its private half recovered. On a repeat run we
 * therefore REUSE the existing key (`reused: true`, no `privateKey`) and leave
 * the Ploi secret alone — which is correct, because that secret already holds
 * the matching private half. Rotating would mean deleting and recreating, and
 * that would break push-back for the window between the two calls.
 *
 * Never throws. A token without `admin:public_key`/repo-admin scope yields
 * `ok: false` with a readable message; the caller logs it and carries on, since
 * a demo without push-back is still a working demo.
 */
export async function ensureRepoDeployKey(opts: {
  token:  string;
  owner:  string;
  repo:   string;
  title?: string;
}): Promise<DeployKeyResult> {
  const { token, owner, repo } = opts;
  const title = opts.title ?? DEPLOY_KEY_TITLE;
  if (!token || !owner || !repo) return { ok: false, message: "owner/repo/token required" };

  const headers = {
    Authorization:          `Bearer ${token}`,
    Accept:                 "application/vnd.github+json",
    "Content-Type":         "application/json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent":           "mister-chameleon-provisioner",
  };
  const keysUrl = `${GITHUB_API}/repos/${owner}/${repo}/keys`;

  // ── Already there? ────────────────────────────────────────────────────────
  try {
    const listRes = await fetch(keysUrl, { headers, cache: "no-store" });
    if (listRes.ok) {
      const keys = await listRes.json() as Array<{ title?: string; read_only?: boolean }>;
      const existing = Array.isArray(keys) ? keys.find((k) => k.title === title) : undefined;
      if (existing) {
        return existing.read_only === true
          ? { ok: false, reused: true, message: `Deploy key "${title}" exists but is READ-ONLY — remove it in GitHub and re-run, or CP edits will not push back.` }
          : { ok: true,  reused: true, message: `Deploy key "${title}" already present (write) — reused; the Ploi secret already holds its private half.` };
      }
    }
  } catch { /* fall through to create */ }

  // ── Generate an ed25519 pair and register the public half ─────────────────
  let publicKey: string;
  let privateKey: string;
  try {
    ({ publicKey, privateKey } = generateOpenSshKeyPair(title));
  } catch (err) {
    return { ok: false, message: `Could not generate a deploy key: ${err instanceof Error ? err.message : String(err)}` };
  }

  try {
    const res = await fetch(keysUrl, {
      method: "POST",
      headers,
      cache:  "no-store",
      body: JSON.stringify({ title, key: publicKey, read_only: false }),
    });
    if (res.status === 201) {
      return { ok: true, message: `Deploy key "${title}" added with write access.`, privateKey };
    }
    const body = await res.json().catch(() => ({})) as { message?: string };
    return {
      ok: false,
      message: `GitHub refused the deploy key (HTTP ${res.status}${body.message ? `: ${body.message}` : ""}). `
        + "The token needs admin rights on the repo. CP edits will not push back until a write deploy key is added by hand.",
    };
  } catch (err) {
    return { ok: false, message: `Network error adding the deploy key: ${err instanceof Error ? err.message : String(err)}` };
  }
}

// ── Fase 2b: discover the host Ploi assigned ─────────────────────────────────────

export interface PloiHostResult {
  ok:      boolean;
  message: string;
  /** Bare hostname, e.g. "mc-cms-acme-ams1-t.preview.ploi.it". */
  host?:   string;
}

/**
 * Fields Ploi has been seen to carry the assigned hostname in, most specific
 * first. Kept broad on purpose: the exact shape is not contractual, a rename
 * would otherwise silently break the rollout, and the caller already has a
 * correct fallback for "host unknown" — so guessing wide costs nothing and a
 * miss costs one manual paste.
 */
const PLOI_HOST_FIELDS = [
  "default_domain", "domain", "hostname", "fqdn", "host", "url", "preview_url", "app_url",
] as const;

/** Pull the first usable hostname out of an application object. */
function readPloiHost(app: Record<string, unknown>): string | undefined {
  for (const field of PLOI_HOST_FIELDS) {
    const value = app[field];
    if (typeof value === "string" && value.trim()) {
      const host = bareHost(value);
      if (host.includes(".")) return host;
    }
  }
  // `domains` may be a list of strings or of objects.
  const domains = app["domains"];
  if (Array.isArray(domains)) {
    for (const entry of domains) {
      const raw = typeof entry === "string"
        ? entry
        : (entry && typeof entry === "object" ? (entry as Record<string, unknown>)["domain"] : undefined);
      if (typeof raw === "string" && raw.trim()) {
        const host = bareHost(raw);
        if (host.includes(".")) return host;
      }
    }
  }
  return undefined;
}

/** The application called `appName` in the Ploi Cloud listing, or why not. */
async function findPloiApplication(token: string, appName: string): Promise<{ app?: Record<string, unknown>; message: string }> {
  let body: unknown;
  try {
    const res = await fetch(`${PLOI_API}/applications`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "User-Agent": "mister-chameleon-provisioner" },
      cache: "no-store",
    });
    if (!res.ok) return { message: `Ploi returned HTTP ${res.status} listing applications.` };
    body = await res.json();
  } catch (err) {
    return { message: `Network error reaching Ploi: ${err instanceof Error ? err.message : String(err)}` };
  }
  // Ploi wraps collections in { data: [...] }; tolerate a bare array too.
  const list = Array.isArray(body)
    ? body
    : (body && typeof body === "object" && Array.isArray((body as { data?: unknown }).data)
        ? (body as { data: unknown[] }).data
        : []);
  const app = list.find((a): a is Record<string, unknown> =>
    Boolean(a) && typeof a === "object" && (a as Record<string, unknown>)["name"] === appName);
  return app ? { app, message: "found" } : { message: `Application '${appName}' not found in the Ploi listing yet.` };
}

/**
 * The Ploi Cloud id of the application called `appName`, for a tenant rolled
 * out before the rollout kept the id (frissel-test, 9 Dec 2026).
 */
export async function findPloiApplicationId(opts: { token: string; appName: string }): Promise<{ ok: boolean; message: string; applicationId?: number }> {
  if (!opts.token) return { ok: false, message: "Ploi Cloud API token is not configured." };
  const found = await findPloiApplication(opts.token, opts.appName);
  if (!found.app) return { ok: false, message: found.message };
  const id = found.app["id"];
  return typeof id === "number"
    ? { ok: true, message: "found", applicationId: id }
    : { ok: false, message: `Ploi listed '${opts.appName}' without a numeric id.` };
}

/**
 * Ask Ploi which host it gave an application.
 *
 * A freshly applied app has no host for the first minute or so, which is why
 * this is polled rather than read once — see `pollPloiApplicationHost`.
 *
 * Never throws: an unreachable API, an unexpected body, or an app that simply
 * isn't ready yet all come back as `ok:false` with a message.
 */
export async function fetchPloiApplicationHost(opts: {
  token:   string;
  appName: string;
}): Promise<PloiHostResult> {
  const { token, appName } = opts;
  if (!token)   return { ok: false, message: "Ploi Cloud API token is not configured." };
  if (!appName) return { ok: false, message: "appName is required." };

  const found = await findPloiApplication(token, appName);
  if (!found.app) return { ok: false, message: found.message };
  const app = found.app;

  const host = readPloiHost(app);
  if (!host) return { ok: false, message: `Application '${appName}' has no host assigned yet.` };
  return { ok: true, host, message: `Ploi assigned ${host}.` };
}

/**
 * Poll until Ploi reports a host, or the attempts run out.
 *
 * Returning `ok:false` is a normal outcome, not an error: the caller turns it
 * into a "host pending" result the operator can finish later, so a slow Ploi
 * never leaves a half-provisioned demo with no way forward.
 */
export async function pollPloiApplicationHost(opts: {
  token:      string;
  appName:    string;
  attempts?:  number;   // default 8
  intervalMs?: number;  // default 15_000
}): Promise<PloiHostResult> {
  const attempts   = opts.attempts   ?? 8;
  const intervalMs = opts.intervalMs ?? 15_000;
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  let last: PloiHostResult = { ok: false, message: "No attempt made." };
  for (let i = 0; i < attempts; i++) {
    last = await fetchPloiApplicationHost({ token: opts.token, appName: opts.appName });
    if (last.ok) return last;
    if (i < attempts - 1) await sleep(intervalMs);
  }
  return {
    ok: false,
    message: `Ploi did not report a host for '${opts.appName}' within ${attempts} attempt(s): ${last.message}`,
  };
}

// ── Demo rollout: names, credentials and env ─────────────────────────────────────

/** Everything a demo rollout needs to name consistently, derived from one slug. */
export interface DemoNaming {
  slug:     string;
  repoName: string;
  appName:  string;
  /** Public demo host, e.g. "acme.demo.misterchameleon.nl". */
  demoHost: string;
  cpEmail:  string;
}

/**
 * Parent zone for demo subdomains. There is NO wildcard (Strato does not support
 * one), so each demo gets its own `<slug>.demo.misterchameleon.nl` host with a
 * single CNAME set at the DNS provider — see lib/provisioning/demo-dns.ts.
 */
export const DEMO_DOMAIN_SUFFIX = "demo.misterchameleon.nl";

/** Derive every name a demo rollout uses from the tenant slug. */
export function demoNaming(tenantId: string, templateRepo: string): DemoNaming {
  const slug = provisioningSlug(tenantId);
  return {
    slug,
    repoName: `${templateRepo}-${slug}`,
    appName:  `mc-cms-${slug}`,
    demoHost: `${slug}.${DEMO_DOMAIN_SUFFIX}`,
    cpEmail:  `demo+${slug}@misterchameleon.nl`,
  };
}

/**
 * Whether Deploy CMS can go through the Ploi Cloud API for this tenant: the
 * rollout kept the application id, or the CMS host shows the app is the one
 * the rollout names (mc-cms-<slug>-…), so the id can be looked up by name. A
 * tenant rolled out before the id was kept (frissel-test) had the button
 * switched off and never got to the lookup. The live Mister Chameleon CMS
 * runs elsewhere and stays on its webhook.
 */
export function canDeployViaPloiApi(input: {
  tenantId:           string;
  ploiApplicationId?: number;
  statamicBaseUrl?:   string | null;
}): boolean {
  if (input.ploiApplicationId) return true;
  const url = input.statamicBaseUrl?.trim();
  if (!url) return false;
  return rolloutReuseConflict({ appName: demoNaming(input.tenantId, "").appName, statamicBaseUrl: url }) === null;
}

/**
 * Why rolling out again would hit something this button did not build, or null
 * when it is safe.
 *
 * The rollout finds its repo and Ploi app BY NAME (demoNaming). A tenant whose
 * CMS already runs somewhere else (the Mister Chameleon site itself: tenant
 * `statamic`, CMS at cms.misterchameleon.nl) would get a fresh template repo,
 * and the Ploi app called mc-cms-<slug> (for `statamic`, the live CMS app)
 * would be pointed at it. Ploi gives an app a host that starts with its name,
 * so a CMS URL that does not is not this button's environment.
 */
export function rolloutReuseConflict(input: {
  appName:          string;
  statamicBaseUrl?: string | null;
}): string | null {
  const raw = input.statamicBaseUrl?.trim();
  if (!raw) return null;
  const host = bareHost(raw);
  if (!host || host.startsWith(`${input.appName}-`)) return null;
  return `This tenant's CMS runs at ${host}, not on the Ploi app ${input.appName} this button builds. ` +
    `Running it would create a new repo from the template and point ${input.appName} at it. Refused.`;
}

/**
 * A password an operator can read out loud once and paste — no ambiguous
 * characters, and enough entropy that a public demo CP is not guessable
 * (4 groups × 5 chars from a 31-char alphabet ≈ 99 bits).
 */
export function generateDemoPassword(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789"; // no i/l/o/0/1
  const group = () => Array.from({ length: 5 }, () => alphabet[randomInt(alphabet.length)]).join("");
  return [group(), group(), group(), group()].join("-");
}

export interface DemoSecretsInput {
  /** The platform itself — where the CMS calls back to, and previews render. */
  platformUrl: string;
  /** The CP's own host. Unknown on the first apply; corrected in finalize. */
  appUrl:      string;
  appKey:      string;
  siteKey:     string;
  tenantId:    string;
  cpEmail:     string;
  cpPassword:  string;
  /** Private half of the write deploy key, when one could be created. */
  gitSshKey?:  string;
  /** Public site URL, e.g. "https://acme.demo.misterchameleon.nl". Sets
   *  STATAMIC_SITE_URL, which the build's sites.yaml rewrite uses so API
   *  permalinks point at the demo host instead of a stale template base. */
  siteUrl?:    string;
  /**
   * The platform's Statamic API key. Set as MISTER_CHAMELEON_CMS_WRITE_TOKEN,
   * which the template's write route (POST /api/collections/{col}/entries)
   * requires: without it every write answers 503 "Write route not configured",
   * and Initialize site created no page at all (owner, 6 Dec 2026, frissel).
   */
  cmsWriteToken?: string;
}

/**
 * The full Ploi secret set for a demo instance.
 *
 * Pure, so the composition is unit-testable — in particular the two things that
 * were previously hand-set and easy to get wrong:
 *
 *   APP_URL must be the CP's OWN host, not the platform. Pointing it at the
 *   platform makes the CP generate links and redirects to the wrong origin. It
 *   cannot be right on the first apply (Ploi hasn't assigned a host yet), so it
 *   starts at the platform URL and finalize re-applies with the real host.
 *
 *   MISTER_CHAMELEON_API_URL and MC_PREVIEW_FRONTEND_URL stay the platform —
 *   they are where the add-on and Live Preview talk TO, which is a different
 *   thing from where the CP lives.
 */
export function buildDemoSecrets(input: DemoSecretsInput): PloiSecret[] {
  const { platformUrl, appUrl, appKey, siteKey, tenantId, cpEmail, cpPassword, gitSshKey, siteUrl, cmsWriteToken } = input;
  return [
    { key: "APP_ENV",   value: "production" },
    { key: "APP_DEBUG", value: "false" },
    { key: "APP_KEY",   value: appKey },
    { key: "APP_URL",   value: appUrl },
    { key: "STATAMIC_API_ENABLED", value: "true" },
    // Pro is REQUIRED: navigations are a Statamic Pro feature. Without it the
    // /api/navs/{handle}/tree endpoint 404s and the site renders no nav.
    { key: "STATAMIC_PRO_ENABLED", value: "true" },
    { key: "MISTER_CHAMELEON_API_URL",    value: platformUrl },
    { key: "MISTER_CHAMELEON_TENANT_KEY", value: siteKey },
    { key: "MC_PREVIEW_FRONTEND_URL",     value: platformUrl },
    { key: "CP_ENABLED",            value: "true" },
    { key: "SESSION_DRIVER",        value: "file" },
    { key: "MISTER_CHAMELEON_MODE", value: "edge" },
    // Read by `php artisan mc:ensure-super-user` in the build commands — without
    // these a provisioned instance has no users at all and nobody can log in.
    { key: "CP_ADMIN_EMAIL",    value: cpEmail },
    { key: "CP_ADMIN_PASSWORD", value: cpPassword },
    // Statamic Git integration — persists CP content edits back to the repo.
    { key: "STATAMIC_GIT_ENABLED",        value: "true" },
    { key: "STATAMIC_GIT_AUTOMATIC",      value: "true" },
    { key: "STATAMIC_GIT_PUSH",           value: "true" },
    { key: "STATAMIC_GIT_DISPATCH_DELAY", value: "5" },
    { key: "STATAMIC_GIT_USER_NAME",      value: `Mister Chameleon CMS (${tenantId})` },
    { key: "STATAMIC_GIT_USER_EMAIL",     value: `cms+${tenantId}@misterchameleon.nl` },
    // The private half of the write deploy key. Without it STATAMIC_GIT_PUSH
    // commits into the ephemeral container and CP edits are lost on redeploy.
    ...(gitSshKey ? [{ key: "STATAMIC_GIT_SSH_KEY", value: gitSshKey }] : []),
    // Public site URL — the build's sites.yaml rewrite reads this so the CMS API
    // emits permalinks on the demo host, not the template's stale base.
    ...(siteUrl ? [{ key: "STATAMIC_SITE_URL", value: siteUrl }] : []),
    // The platform writes pages with its Statamic API key; the write route
    // compares it to this. Absent, Initialize site cannot write a page.
    ...(cmsWriteToken ? [{ key: "MISTER_CHAMELEON_CMS_WRITE_TOKEN", value: cmsWriteToken }] : []),
  ];
}

// ── Ploi Cloud build commands: the cms-content overlay ───────────────────────────

/**
 * Content paths the CP versions, and therefore the paths the overlay restores.
 *
 * MUST stay in step with `config/statamic/git.php`'s `paths` in the template
 * repo — that config decides what the CP commits to `cms-content`, and this
 * decides what a deploy reads back. A path in one and not the other is content
 * that is either saved and never restored, or restored and never saved.
 * Content-only on purpose: fieldsets, blueprints and addons are platform-managed
 * and must come from the image, not from a CP push.
 */
export const CMS_CONTENT_PATHS = [
  "content",
  "users",
  "resources/forms",
  "resources/users",
  "resources/preferences.yaml",
  "storage/forms",
  "public/assets",
] as const;

/**
 * The languages of a tenant on the Statamic template: Dutch only, as the
 * template's resources/sites.yaml has it (nl is the default site, en-gb and de
 * are staged but hidden). Written into a new tenant's settings so the platform
 * renders it as a Dutch site; without it the tenant fell back to English dates
 * and texts (Frissel demo, 6 Dec 2026). A tenant that already has languages
 * keeps them.
 */
export const TEMPLATE_DEFAULT_LANGUAGES = [
  { code: "nl", locale: "nl_NL", name: "Nederlands", isDefault: true, enabled: true },
] as const;

/** The tenant's own languages, or the template's when it has none. */
export function languagesOrTemplateDefault<T extends { languages?: readonly unknown[] }>(
  tenant: T,
): NonNullable<T["languages"]> | typeof TEMPLATE_DEFAULT_LANGUAGES {
  return tenant.languages && tenant.languages.length > 0
    ? tenant.languages as NonNullable<T["languages"]>
    : TEMPLATE_DEFAULT_LANGUAGES;
}

/** Branch the CP pushes its content snapshot to; also git.php's default. */
export const DEFAULT_CONTENT_BRANCH = "cms-content";

/**
 * Build commands that restore the CP's content snapshot onto a fresh Ploi Cloud
 * pod.
 *
 * ─── Why this has to exist at all ────────────────────────────────────────────
 *
 * Ploi Cloud does NOT run `deploy.sh`; only the commands in the IaC run. On a
 * classic Ploi server the deploy script fetches `cms-content` and overlays it,
 * which is what makes CP edits survive a redeploy. Without the same steps here,
 * a provisioned tenant pushes its edits to `cms-content` and then serves the
 * image's content on the next deploy — the edits look like they vanished.
 *
 * The commands mirror the block in the template's DEPLOY.md, which is the source
 * of truth, split into separate list items so a failure in one cannot take the
 * rest with it.
 *
 * ─── Two deliberate omissions vs. deploy.sh ──────────────────────────────────
 *
 *   `git reset --hard origin/main` — deploy.sh needs it because a long-lived
 *   server has a working tree that has drifted. A Cloud build starts from a
 *   fresh clone of the branch, so there is nothing to reset.
 *
 *   the sites.yaml URL rewrite + stache:refresh/cache:clear — those live in
 *   `buildIndexRefreshCommands()`, appended AFTER this overlay so the content is
 *   on disk before the index is warmed. (They are NOT fail-open, unlike here.)
 *
 * ─── Everything is fail-open ─────────────────────────────────────────────────
 *
 * Whether a Cloud build can run a second authenticated fetch is not something
 * this code can know — Ploi does the initial clone itself, with its own
 * credentials. So every command ends in `|| true`: if the fetch or a checkout
 * cannot run, the deploy carries on and serves the image's content, which is
 * exactly today's behaviour. The overlay can only ever improve on that, never
 * break a deploy.
 */
export function buildContentOverlayCommands(opts: {
  repoOwner:      string;
  repoName:       string;
  contentBranch?: string;
}): string[] {
  const { repoOwner, repoName } = opts;
  const branch = opts.contentBranch ?? DEFAULT_CONTENT_BRANCH;
  const sshUrl = `git@github.com:${repoOwner}/${repoName}.git`;

  return [
    // A build container often runs git as a different user than the checkout's
    // owner, which makes git refuse with "detected dubious ownership" and would
    // silently no-op every command below. Cheap insurance.
    `git config --global --add safe.directory "$(pwd)" || true`,

    // Install the deploy key. Guarded on the secret being present so an instance
    // without one simply skips the whole overlay rather than erroring per step.
    `if [ -n "\${STATAMIC_GIT_SSH_KEY:-}" ]; then mkdir -p ~/.ssh && chmod 700 ~/.ssh `
      + `&& printf '%s\\n' "$STATAMIC_GIT_SSH_KEY" > ~/.ssh/id_ed25519 && chmod 600 ~/.ssh/id_ed25519 `
      + `&& ssh-keyscan -t ed25519,rsa github.com >> ~/.ssh/known_hosts 2>/dev/null; fi || true`,

    // Switch to SSH ONLY when the key is there. Doing it unconditionally would
    // replace whatever working credentials Ploi cloned with, and break a fetch
    // that would otherwise have succeeded over HTTPS.
    `if [ -n "\${STATAMIC_GIT_SSH_KEY:-}" ]; then git remote set-url origin ${sshUrl}; fi || true`,

    // Full history when the build cloned shallow: the selective overlay below
    // needs the commit cms-content was based on. On a full clone --unshallow
    // fails and the plain fetch runs instead.
    `git fetch origin --prune --unshallow 2>/dev/null || git fetch origin --prune || true`,

    // Selective overlay: only what the CP itself changed.
    ...buildSelectiveOverlayCommands(branch),

    // Fallback, one checkout per path, each independent: a path that does not
    // exist yet (or a cms-content branch that has never been pushed) must not
    // stop the others. This is also what makes the very first deploy safe.
    // Skipped when the selective overlay ran.
    ...CMS_CONTENT_PATHS.map(
      (p) => `[ -f "${SELECTIVE_MARKER}" ] || git checkout origin/${branch} -- ${p} 2>/dev/null || true`,
    ),
  ];
}

/** Set inside .git (never committed) when the selective overlay ran. */
const SELECTIVE_MARKER = "$(git rev-parse --git-dir)/mc-overlay-selective";

/**
 * Restore only the files the CP changed, not its whole snapshot.
 *
 * The CP commits on top of the commit the container was deployed from and
 * force-pushes that to cms-content. So cms-content also holds every file the CP
 * never touched, as it was at the last save. Checking out whole paths from it
 * put that old state back over anything merged to main since: on the Frissel
 * demo (6 Dec 2026) one CP save on the template's content made every later
 * content commit to main lose to the template.
 *
 * Here the base is the commit cms-content and the deployed tree share
 * (`git merge-base`). Only files the CP changed or deleted since that base come
 * from cms-content; everything else stays as main has it. A file changed on
 * both sides keeps the CP's version, so an editor's work is never lost.
 *
 * Without a common base (no cms-content yet, unrelated or shallow history) the
 * marker is not set and the per-path fallback restores whole paths, as before.
 *
 * POSIX sh, no bash-isms: the build runner's shell is not known. Paths come one
 * per line with core.quotePath off, so only a name with a newline, tab, quote
 * or backslash in it would be skipped, and none of Statamic's are.
 */
export function buildSelectiveOverlayCommands(branch: string = DEFAULT_CONTENT_BRANCH): string[] {
  const ref   = `origin/${branch}`;
  const paths = CMS_CONTENT_PATHS.join(" ");
  const diff  = (filter: string) =>
    `git -c core.quotePath=false diff --no-renames --name-only --diff-filter=${filter} "$base" ${ref} -- ${paths}`;
  return [
    `rm -f "${SELECTIVE_MARKER}" || true`,
    `if base=$(git merge-base HEAD ${ref} 2>/dev/null); then `
      + `${diff("d")} | while IFS= read -r f; do git checkout ${ref} -- "$f" || true; done; `
      + `${diff("D")} | while IFS= read -r f; do git rm -q --ignore-unmatch -- "$f" || true; done; `
      + `touch "${SELECTIVE_MARKER}"; fi || true`,
  ];
}

// ── Ploi Cloud build commands: index refresh + permalink base ────────────────────

/**
 * Build commands that rebuild the Statamic index and fix the permalink base,
 * run LAST (after the content overlay + mc:ensure-super-user) so the content is
 * already on disk when the Stache is warmed.
 *
 * Why this has to exist: Ploi Cloud does NOT run deploy.sh; only the IaC build
 * commands run. On a classic Ploi server deploy.sh runs stache:refresh +
 * cache:clear so the content index is built at deploy time. Without the same
 * steps here, a fresh Cloud build never rebuilds the index and the
 * /api/collections/<handle>/entries route 500s on the first request -- the exact
 * bug this fixes.
 *
 * NOT fail-open: unlike the overlay (whose steps end in "|| true"), the refresh
 * MUST surface a failure -- a silently-failed refresh is precisely the 500 we are
 * removing, so hiding it would re-mask the bug. Only the sites.yaml rewrite is
 * guarded, by an "if [ -n ... ]" wrapper that no-ops (exit 0) when
 * STATAMIC_SITE_URL is unset, so it never fails the build either way.
 */
export function buildIndexRefreshCommands(): string[] {
  return [
    // Rewrite the primary site URL from STATAMIC_SITE_URL (as deploy.sh does), so
    // API permalinks / "Visit URL" use the demo host instead of a stale sites.yaml
    // base. Guarded on the env var; a no-op when unset. Runs BEFORE the refresh so
    // the warmed index reflects the corrected URL. The sed matches from "url:"
    // (not the leading spaces), so YAML indentation is preserved without a
    // backreference — only the first site's value changes. Double-quoted so the
    // shell "${…}" is passed through literally rather than interpolated in JS.
    "if [ -n \"${STATAMIC_SITE_URL:-}\" ]; then sed -i \"0,/url:/ s|url:.*|url: '${STATAMIC_SITE_URL}'|\" resources/sites.yaml; fi",
    // Rebuild the Stache index (clear + warm) and clear the app cache. Deliberately
    // NOT `|| true`: a failed refresh is the bug we are fixing, not something to hide.
    "php please stache:refresh",
    "php please cache:clear",
  ];
}
