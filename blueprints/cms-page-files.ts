/**
 * A blueprint's pages as files in the tenant's CMS repo (pure, for the tests).
 *
 * The starter used to POST its pages to the CMS write route. Statamic's git
 * automation saves such a write as a CP edit on the `cms-content` branch, and
 * the deploy overlay puts CP edits back over main on every build, keeping the
 * CP's side when both changed. So an empty starter page kept winning over the
 * copy that the sitemap and the copy upload later wrote on main (frissel-test,
 * 9 Dec 2026). It also checked the live CMS for existing pages, which lags
 * behind the repo until the next deploy.
 *
 * Now the pages go to main in one commit, like the sitemap, and "exists" means
 * the page file is in the repo.
 */

import { parse as parseYaml, stringify } from "yaml";
import { blockKeyToStatamicType, getBlockStarterContent } from "@/cms/seed/statamic-block-starter";
import type { BlueprintPage } from "./blueprint-types";

export const PAGES_SITE = "nl";
export const PAGES_TREE_PATH = `content/trees/collections/${PAGES_SITE}/pages.yaml`;

/** Core adaptive slots given to every scaffolded page, in canonical order. */
const CONTEXT_SLOTS = ["hero", "proof", "cta"] as const;

/** Blueprint slug ("/" → homepage) → entry key ("home" / "pricing"); the last segment for a nested slug. */
export function cmsPageKey(blueprintSlug: string): string {
  const parts = blueprintSlug.split("/").map((s) => s.trim()).filter(Boolean);
  return parts.length ? parts[parts.length - 1]! : "home";
}

export function cmsPagePath(key: string): string {
  return `content/collections/pages/${PAGES_SITE}/${key}.md`;
}

/** The page_blocks Replicator: context-slot anchors, then the content blocks with starter copy. */
export function buildBlueprintPageBlocks(page: BlueprintPage, key = cmsPageKey(page.slug)): Record<string, unknown>[] {
  const blocks: Record<string, unknown>[] = CONTEXT_SLOTS.map((slotId) => ({
    id:          `ctx_${slotId}`,
    type:        "context_slot",
    slot_type:   slotId,
    variant_key: `${slotId}_default`,
    is_active:   true,
  }));
  page.blocks.forEach((b, i) => {
    const statamicType = blockKeyToStatamicType(b.type);
    blocks.push({ id: `${key}-${i + 1}`, type: statamicType, enabled: true, ...getBlockStarterContent(statamicType) });
  });
  return blocks;
}

function idOf(text: string | undefined): string | null {
  const m = text?.match(/^---\n([\s\S]*?)\n---/);
  if (!m) return null;
  try {
    const id = (parseYaml(m[1]!) as { id?: unknown } | null)?.id;
    return typeof id === "string" && id ? id : null;
  } catch { return null; }
}

export interface BlueprintPageFilesInput {
  readonly pages: readonly BlueprintPage[];
  /** Every file path on main. */
  readonly repoPaths: ReadonlySet<string>;
  /** The current page tree, or null when there is none. */
  readonly currentTree: string | null;
  /** With force: the current text of the page files that will be replaced, so they keep their id. */
  readonly currentFiles?: Readonly<Record<string, string>>;
  readonly force: boolean;
}

export interface BlueprintPageFilesPlan {
  /** Repo path → new text. Empty when there is nothing to write. */
  readonly files: Record<string, string>;
  readonly created: string[];
  readonly replaced: string[];
  readonly skipped: string[];
}

/** The page files to write, and the page tree with the new pages added. */
export function planBlueprintPageFiles(input: BlueprintPageFilesInput): BlueprintPageFilesPlan {
  const files: Record<string, string> = {};
  const created: string[] = [], replaced: string[] = [], skipped: string[] = [];
  const newIds: string[] = [];

  for (const page of input.pages) {
    if (page.slug.includes("[")) continue; // a dynamic route template, not a page
    const key = cmsPageKey(page.slug);
    const path = cmsPagePath(key);
    if (path in files) continue;
    const exists = input.repoPaths.has(path);
    if (exists && !input.force) { skipped.push(key); continue; }

    const id = (exists ? idOf(input.currentFiles?.[path]) : null) ?? key;
    const data = {
      id,
      blueprint:   "pages",
      site:        PAGES_SITE,
      title:       page.title,
      template:    key === "home" ? "home" : "default",
      uri:         key === "home" ? "/" : `/${key}`,
      page_blocks: buildBlueprintPageBlocks(page, key),
    };
    files[path] = `---\n${stringify(data, { lineWidth: 0 })}---\n`;
    (exists ? replaced : created).push(key);
    newIds.push(id);
  }

  // The tree gives a page its address: a new page goes in at the top level,
  // the home page first. Pages already in the tree keep their place.
  let tree: unknown[] = [];
  try {
    const t = input.currentTree ? (parseYaml(input.currentTree) as { tree?: unknown } | null)?.tree : [];
    tree = Array.isArray(t) ? t : [];
  } catch { tree = []; }
  const inTree = new Set<string>();
  const walk = (nodes: unknown[]) => {
    for (const n of nodes) {
      if (!n || typeof n !== "object") continue;
      const node = n as { entry?: unknown; children?: unknown };
      if (typeof node.entry === "string") inTree.add(node.entry);
      if (Array.isArray(node.children)) walk(node.children);
    }
  };
  walk(tree);
  const missing = newIds.filter((id) => !inTree.has(id));
  if (missing.length) {
    const home = missing.filter((id) => id === "home");
    const rest = missing.filter((id) => id !== "home");
    files[PAGES_TREE_PATH] = stringify({ tree: [...home.map((entry) => ({ entry })), ...tree, ...rest.map((entry) => ({ entry }))] }, { lineWidth: 0 });
  }

  return { files, created, replaced, skipped };
}
