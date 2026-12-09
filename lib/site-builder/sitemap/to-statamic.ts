/**
 * lib/site-builder/sitemap/to-statamic.ts
 *
 * Turns a Sitemap into the files of a Statamic tenant repo: one page entry per
 * page (with its blocks, in order), the page tree, and the main and footer
 * menus. A page's hero is a context slot; its content is an adaptive block
 * for the platform (`hero_page_<page>`), returned as an import bundle.
 *
 * The page tree decides the address (`{parent_uri}/{slug}`), so a page is
 * nested in it only when its address lies under its menu parent's
 * (/diensten/installatie). A page with a flat address (/installatie) stays at
 * the top of the page tree and is nested in the menu only.
 *
 * Pure: the caller commits the files and imports the bundle.
 */

import { createHash } from "node:crypto";
import { parse as parseYaml, stringify } from "yaml";
import { getBlockStarterContent } from "@/cms/seed/statamic-block-starter";
import type { Sitemap, SitemapBlock, SitemapPage } from "./types";
import { HERO_STYLES } from "./vocabulary";

export interface SitemapBuildOptions {
  /** "fill": blocks get starter copy; "none": empty blocks to fill in the CMS. */
  readonly content: "fill" | "none";
  /** The CMS site handle (default "nl"). */
  readonly site?: string;
  /** The tenant's CMS host, for media in the platform's hero blocks (https://…). */
  readonly cmsBaseUrl?: string;
}

export interface HeroBundleBlock {
  readonly key: string;
  readonly label: string;
  readonly isActive: true;
  readonly defaultVariant: Record<string, unknown>;
}

export interface SitemapBuild {
  /** Repo path → file contents. */
  readonly files: Readonly<Record<string, string>>;
  /** The platform's hero blocks, in the import bundle format (blocks only, no rules). */
  readonly heroBundle: { readonly blocks: readonly HeroBundleBlock[] };
}

const VIDEO = /\.(mp4|webm|mov)$/i;

/** A stable id for a menu item, so building again gives the same file. */
function stableId(seed: string): string {
  const h = createHash("sha1").update(seed).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/**
 * The adaptive block a slot shows: the page's hero block, or for another place
 * the block named with blok= (feature_page_home), else <slot>_page_<page>.
 */
export function adaptiveKeyFor(page: Pick<SitemapPage, "key">, block: Pick<SitemapBlock, "target" | "options">): string {
  const slot = block.target ?? "hero";
  if (slot === "hero") return heroKeyFor(page);
  const named = block.options["blok"] ?? block.options["block"];
  return named?.trim() || `${slot}_page_${page.key.replace(/-/g, "_")}`;
}

/** The hero block key of a page: hero_page_home, hero_page_werken_bij. */
export function heroKeyFor(page: Pick<SitemapPage, "key">): string {
  return `hero_page_${page.key.replace(/-/g, "_")}`;
}

function frontMatter(data: Record<string, unknown>): string {
  return `---\n${stringify(data, { lineWidth: 0 })}---\n`;
}

function blockEntry(page: SitemapPage, block: SitemapBlock, index: number, fill: boolean): Record<string, unknown> {
  if (block.type === "context_slot") {
    const slot = block.target ?? "hero";
    return {
      id: slot === "hero" ? `ctx-hero-${page.key}` : `ctx-${slot}-${page.key}-${index + 1}`, type: "context_slot",
      slot_type: slot, variant_key: adaptiveKeyFor(page, block), is_active: true, enabled: true,
    };
  }
  const starter = fill ? getBlockStarterContent(block.type, block.variant) : {};
  const entry: Record<string, unknown> = {
    id: `${page.key}-${index + 1}`, type: block.type, enabled: true,
    ...starter,
    ...(block.variant ? { variant: block.variant } : {}),
  };
  if (block.type === "collection_listing") {
    Object.assign(entry, {
      collection: block.target, variant: block.variant ?? "listing_cards",
      sort_by: "date", sort_direction: "desc", limit: 12,
    });
  }
  if (block.type === "form_section" && block.target) entry.form = [block.target];
  if (block.media && block.type === "image") Object.assign(entry, { media_type: "image", image: [block.media] });
  if (block.media && block.type === "video" && !VIDEO.test(block.media)) entry.video_url = block.media;
  for (const [k, v] of Object.entries(block.options)) {
    if (["heading", "kop", "titel"].includes(k)) entry.heading = v;
    else if (["body", "tekst"].includes(k)) entry.body = v;
    else if (k === "eyebrow") entry.eyebrow = v;
  }
  return entry;
}

function heroBlock(page: SitemapPage, block: SitemapBlock, cmsBaseUrl?: string): HeroBundleBlock {
  const style = block.variant ? HERO_STYLES[block.variant] : undefined;
  const layoutVariant = style ?? (page.path === "/" ? "hero_default" : "hero_page_banner");
  const url = block.media && cmsBaseUrl ? `${cmsBaseUrl.replace(/\/$/, "")}/assets/${block.media}` : undefined;
  const media = url
    ? VIDEO.test(block.media!)
      ? { kind: "video", video: { source: "upload", url, autoplay: true, muted: true, loop: true, controls: false } }
      : { kind: "image", url, alt: page.title, fit: "cover" }
    : undefined;
  return {
    key: heroKeyFor(page), label: `Pagina ${page.title}`, isActive: true,
    defaultVariant: {
      title: page.title,
      ...(page.seoDescription ? { subtitle: page.seoDescription } : {}),
      layoutVariant,
      ...(media ? { media } : {}),
    },
  };
}

interface TreeNode { entry: string; id?: string; children?: TreeNode[] }

/** The page tree: nested only where the address lies under the parent's. */
function pageTree(pages: readonly SitemapPage[]): TreeNode[] {
  const byKey = new Map(pages.map((p) => [p.key, p]));
  const nodes = new Map<string, TreeNode>();
  const roots: TreeNode[] = [];
  const ordered = [...pages].sort((a, b) => (a.path === "/" ? -1 : b.path === "/" ? 1 : 0));
  for (const p of ordered) {
    const node: TreeNode = { entry: p.key };
    nodes.set(p.key, node);
    const parent = p.parentKey ? byKey.get(p.parentKey) : undefined;
    const nested = parent && parent.path !== "/" && p.path.startsWith(`${parent.path}/`);
    const parentNode = nested ? nodes.get(parent.key) : undefined;
    if (parentNode) (parentNode.children ??= []).push(node);
    else roots.push(node);
  }
  return roots;
}

/** A menu tree: follows the indenting of the sitemap. The home page is left out (the logo links home). */
function menuTree(pages: readonly SitemapPage[], menu: "main" | "footer"): TreeNode[] {
  const nodes = new Map<string, TreeNode>();
  const roots: TreeNode[] = [];
  for (const p of pages) {
    if (p.menu !== menu || p.path === "/") continue;
    const node: TreeNode = { id: stableId(`${menu}:${p.key}`), entry: p.key };
    nodes.set(p.key, node);
    const parentNode = p.parentKey ? nodes.get(p.parentKey) : undefined;
    if (parentNode) (parentNode.children ??= []).push(node);
    else roots.push(node);
  }
  return roots;
}

export function sitemapToStatamic(sitemap: Sitemap, options: SitemapBuildOptions): SitemapBuild {
  const site = options.site ?? "nl";
  const fill = options.content === "fill";
  const files: Record<string, string> = {};
  const heroes: HeroBundleBlock[] = [];

  for (const page of sitemap.pages) {
    let heroSeen = false;
    const pageBlocks: Record<string, unknown>[] = [];
    page.blocks.forEach((block, i) => {
      if (block.type === "context_slot" && (block.target ?? "hero") === "hero") {
        if (heroSeen) return;
        heroSeen = true;
        heroes.push(heroBlock(page, block, options.cmsBaseUrl));
      }
      pageBlocks.push(blockEntry(page, block, i, fill));
    });
    files[`content/collections/pages/${site}/${page.key}.md`] = frontMatter({
      id: page.key, blueprint: "pages", site, title: page.title, template: "marketing_page", uri: page.path,
      ...(page.seoTitle ? { seo_title: page.seoTitle } : {}),
      ...(page.seoDescription ? { seo_description: page.seoDescription } : {}),
      robots_noindex: page.menu === "hidden" && /bedankt|thank/i.test(page.key),
      page_blocks: pageBlocks,
    });
  }

  files[`content/trees/collections/${site}/pages.yaml`] = stringify({ tree: pageTree(sitemap.pages) }, { lineWidth: 0 });
  files[`content/trees/navigation/${site}/main_nav.yaml`] = stringify({ tree: menuTree(sitemap.pages, "main") }, { lineWidth: 0 });
  files[`content/trees/navigation/${site}/footer_bottom.yaml`] = stringify({ tree: menuTree(sitemap.pages, "footer") }, { lineWidth: 0 });

  return { files, heroBundle: { blocks: heroes } };
}

/**
 * Keeps the pages the sitemap leaves out: every entry in the repo's current
 * page tree that the new tree lacks goes back in at the top level, so it keeps
 * an address. Nothing is deleted by the site builder.
 */
export function keepOtherPages(newTreeYaml: string, currentTreeYaml: string | null): { yaml: string; kept: string[] } {
  if (!currentTreeYaml) return { yaml: newTreeYaml, kept: [] };
  const entries = (nodes: unknown): string[] => Array.isArray(nodes)
    ? nodes.flatMap((n) => {
        const node = n as { entry?: unknown; children?: unknown };
        return [...(typeof node.entry === "string" ? [node.entry] : []), ...entries(node.children)];
      })
    : [];
  let current: unknown;
  try { current = (parseYaml(currentTreeYaml) as { tree?: unknown } | null)?.tree; } catch { return { yaml: newTreeYaml, kept: [] }; }
  const next = (parseYaml(newTreeYaml) as { tree: TreeNode[] }).tree;
  const have = new Set(entries(next));
  const kept = entries(current).filter((e) => !have.has(e));
  if (kept.length === 0) return { yaml: newTreeYaml, kept };
  return { yaml: stringify({ tree: [...next, ...kept.map((entry) => ({ entry }))] }, { lineWidth: 0 }), kept };
}
