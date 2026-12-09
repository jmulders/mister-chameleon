/**
 * Upload the site's copy in Setup (owner, 9 Dec 2026: rebuild a site through
 * the setup steps, "de content volgens de sitemap kunnen uploaden").
 *
 * The copy comes as YAML files, the format `tools/frissel/uitrol.py` writes
 * (and a copywriter can follow):
 *
 *   paginas/<nn>-<page>.yaml   title, uri, excerpt, overview_image, seo_title,
 *                              seo_description, page_blocks (the blocks of the
 *                              page in order, with their text)
 *   collecties/<collection>/<entry>.yaml   one entry (a case, a vacancy, …)
 *   taxonomieen/<taxonomy>/<term>.yaml     one taxonomy term (a location, an
 *                                          employment type, …) the entries use
 *   site_settings.yaml, footer.yaml, layout_settings.yaml   site-wide settings
 *
 * A page is matched by its address to the entry the sitemap made
 * (`/installatie` → pages/nl/installatie.md) and gets the uploaded fields; its
 * id, blueprint and place in the tree stay. A page the sitemap did not make is
 * created. A term is written as given: without it an entry shows the term's
 * slug ("midden-nederland") where the site means its title. Settings are merged key by key, except the logos and the favicon,
 * which the house style step owns. Pure, for the tests: the server action reads
 * the current files and commits what this returns.
 */

import { parse as parseYaml, stringify } from "yaml";

export interface ContentInputFile {
  /** The file's path as chosen (folder-relative when a folder was picked). */
  readonly name: string;
  readonly text: string;
}

export interface ContentPlan {
  /** Repo path → new file text. */
  readonly files: Record<string, string>;
  readonly pages: { path: string; uri: string; created: boolean }[];
  readonly entries: { path: string; collection: string }[];
  readonly settings: { path: string; keys: number }[];
  readonly terms:    { path: string; taxonomy: string }[];
  readonly skipped: { name: string; reason: string }[];
}

const SITE = "nl";
/** Keys the house style step writes; uploaded copy never overrides them. */
const HOUSE_STYLE_KEYS = new Set(["logo", "logo_dark", "logo_light", "favicon"]);
const GLOBALS = new Set(["site_settings", "footer", "layout_settings", "search_settings"]);
const BLUEPRINT_COLLECTION: Readonly<Record<string, string>> = {
  case_study: "case_studies", vacancy: "vacancies", vacancies: "vacancies", team_member: "team_members",
  testimonial: "testimonials", article: "blog", blog: "blog", faq_item: "faq_items",
};
const PAGE_FIELDS = ["title", "excerpt", "overview_image", "seo_title", "seo_description", "page_blocks"] as const;

/** Folder names that hold taxonomy terms: taxonomieen/<taxonomy>/<term>.yaml. */
const TAXONOMY_FOLDERS = new Set(["taxonomieen", "taxonomies"]);
/** A taxonomy or term handle as Statamic writes them. */
const HANDLE = /^[a-z0-9][a-z0-9_-]*$/;

/** The entry key of a page address, as the sitemap names it: "/" → home, "/a/b" → b. */
export function pageKeyForUri(uri: string): string {
  const parts = uri.split("?")[0]!.split("/").filter(Boolean);
  return parts.length ? parts[parts.length - 1]! : "home";
}

function frontMatterOf(text: string): Record<string, unknown> | null {
  const m = text.match(/^---\n([\s\S]*?)\n---/);
  if (!m) return null;
  try { return (parseYaml(m[1]!) as Record<string, unknown>) ?? {}; } catch { return null; }
}

function withFrontMatter(data: Record<string, unknown>, rest = ""): string {
  return `---\n${stringify(data, { lineWidth: 0 })}---\n${rest}`;
}

function baseName(name: string): string {
  return name.split(/[\\/]/).pop() ?? name;
}

/** The repo paths whose current text the plan needs (pages and settings). */
export function pathsToRead(inputs: readonly ContentInputFile[]): string[] {
  const out = new Set<string>();
  for (const f of inputs) {
    const kind = classify(f);
    if (kind?.kind === "page") out.add(`content/collections/pages/${SITE}/${pageKeyForUri(kind.uri)}.md`);
    if (kind?.kind === "global") out.add(`content/globals/${SITE}/${kind.handle}.yaml`);
  }
  return [...out];
}

type Classified =
  | { kind: "page"; data: Record<string, unknown>; uri: string }
  | { kind: "entry"; data: Record<string, unknown>; collection: string; slug: string }
  | { kind: "global"; data: Record<string, unknown>; handle: string }
  | { kind: "term"; data: Record<string, unknown>; taxonomy: string; slug: string }
  | { kind: "skip"; reason: string };

function classify(f: ContentInputFile): Classified | null {
  const file = baseName(f.name);
  if (!/\.ya?ml$/i.test(file)) return { kind: "skip", reason: "not a YAML file" };
  let data: unknown;
  try { data = parseYaml(f.text); } catch (e) { return { kind: "skip", reason: `not valid YAML (${e instanceof Error ? e.message.split("\n")[0] : "parse error"})` }; }
  if (!data || typeof data !== "object" || Array.isArray(data)) return { kind: "skip", reason: "empty or not a set of fields" };
  const d = data as Record<string, unknown>;
  const stem = file.replace(/\.ya?ml$/i, "");
  if (GLOBALS.has(stem)) return { kind: "global", data: d, handle: stem };
  // A taxonomy term: its folder is the taxonomy, the file name the term.
  const segs = f.name.split(/[\\/]/);
  if (segs.length >= 3 && TAXONOMY_FOLDERS.has(segs[segs.length - 3]!)) {
    const taxonomy = segs[segs.length - 2]!;
    if (!HANDLE.test(taxonomy) || !HANDLE.test(stem)) return { kind: "skip", reason: "a taxonomy term needs a lowercase taxonomy folder and file name" };
    return { kind: "term", data: d, taxonomy, slug: stem };
  }
  // A collection entry first: cases and vacancies carry page_blocks too.
  const parts = f.name.split(/[\\/]/);
  const folder = parts.length >= 2 ? parts[parts.length - 2] : undefined;
  const inCollections = parts.length >= 3 && parts[parts.length - 3] === "collecties";
  const byBlueprint = BLUEPRINT_COLLECTION[String(d.blueprint ?? "")];
  if ((inCollections && folder) || byBlueprint) {
    return { kind: "entry", data: d, collection: (inCollections && folder) ? folder : byBlueprint!, slug: String(d.slug ?? stem) };
  }
  if (typeof d.uri === "string" || Array.isArray(d.page_blocks)) {
    const uri = typeof d.uri === "string" ? d.uri : "/" + stem.replace(/^\d+-/, "").replace(/^home$/, "");
    return { kind: "page", data: d, uri: uri.startsWith("/") ? uri : `/${uri}` };
  }
  return { kind: "skip", reason: "not a page (uri/page_blocks), a collection entry or site settings" };
}

export function planContentWrite(
  inputs: readonly ContentInputFile[],
  current: Readonly<Record<string, string | null>>,
): ContentPlan {
  const files: Record<string, string> = {};
  const plan: ContentPlan = { files, pages: [], entries: [], settings: [], terms: [], skipped: [] };

  for (const f of inputs) {
    const c = classify(f);
    if (!c) continue;
    if (c.kind === "skip") { plan.skipped.push({ name: f.name, reason: c.reason }); continue; }

    if (c.kind === "page") {
      const key = pageKeyForUri(c.uri);
      const path = `content/collections/pages/${SITE}/${key}.md`;
      const existing = current[path] ? frontMatterOf(current[path]!) : null;
      const base: Record<string, unknown> = existing ?? {
        id: key, blueprint: "pages", site: SITE, title: c.data.title ?? key, template: "marketing_page", uri: c.uri,
      };
      const next = { ...base };
      for (const k of PAGE_FIELDS) if (c.data[k] !== undefined) next[k] = c.data[k];
      files[path] = withFrontMatter(next);
      plan.pages.push({ path, uri: c.uri, created: !existing });
      continue;
    }

    if (c.kind === "entry") {
      const path = `content/collections/${c.collection}/${SITE}/${c.slug}.md`;
      files[path] = withFrontMatter({ site: SITE, ...c.data });
      plan.entries.push({ path, collection: c.collection });
      continue;
    }

    if (c.kind === "term") {
      const path = `content/taxonomies/${c.taxonomy}/${c.slug}.yaml`;
      files[path] = stringify(c.data, { lineWidth: 0 });
      plan.terms.push({ path, taxonomy: c.taxonomy });
      continue;
    }

    // Settings: merge key by key; the house style keeps its logos and favicon.
    const path = `content/globals/${SITE}/${c.handle}.yaml`;
    let have: Record<string, unknown> = {};
    try { have = (current[path] ? parseYaml(current[path]!) as Record<string, unknown> : {}) ?? {}; } catch { have = {}; }
    const merged = { ...have };
    let keys = 0;
    for (const [k, v] of Object.entries(c.data)) {
      if (HOUSE_STYLE_KEYS.has(k)) continue;
      merged[k] = v;
      keys++;
    }
    files[path] = stringify(merged, { lineWidth: 0 });
    plan.settings.push({ path, keys });
  }
  return plan;
}

/**
 * Terms the uploaded entries use that the site does not have: neither in the
 * repo nor in this upload. A missing term shows as its slug on the site
 * ("midden-nederland" for "Midden-Nederland"), and only someone looking at the
 * page notices, so the upload says which ones. A field counts when a taxonomy
 * with its name exists (content/taxonomies/<field>.yaml). Terms are not made
 * up: the platform cannot know a term's real spelling from its slug.
 */
export function missingTerms(plan: ContentPlan, repoPaths: ReadonlySet<string> | null): string[] {
  if (!repoPaths) return [];
  const taxonomies = new Set<string>();
  for (const p of repoPaths) {
    const m = p.match(/^content\/taxonomies\/([^/]+)\.yaml$/);
    if (m) taxonomies.add(m[1]!);
  }
  const missing = new Set<string>();
  for (const { path } of plan.entries) {
    const fm = frontMatterOf(plan.files[path] ?? "") ?? {};
    for (const [field, value] of Object.entries(fm)) {
      if (!taxonomies.has(field)) continue;
      for (const term of Array.isArray(value) ? value : [value]) {
        if (typeof term !== "string" || !term) continue;
        const termPath = `content/taxonomies/${field}/${term}.yaml`;
        if (!repoPaths.has(termPath) && !(termPath in plan.files)) missing.add(`${field}: ${term}`);
      }
    }
  }
  return [...missing].sort();
}
