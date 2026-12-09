/**
 * lib/site-builder/sitemap/parse.ts
 *
 * Reads a sitemap from indented text or from a spreadsheet (CSV). Both become
 * the same rows first, and the rows become a Sitemap with its issues. Pure:
 * no CMS, no network.
 *
 * ── The text format ──────────────────────────────────────────────────────────
 *
 *   # a comment
 *   Home /                     [hero:video beeld=hero.mp4] [features] [stats] [cta]
 *   Diensten /diensten         [hero:banner] [features:feature_grid_cards] [cta]
 *     Installatie /installatie [hero:banner beeld=installatie.jpg] [text+image] [faq]
 *   Werken bij /werken-bij     [hero:split] [listing:vacatures] [cta]   {vacatures}
 *   Contact                    [form:contact] [contact]   {contactformulier, kaart}
 *   -- footer
 *   Privacy /privacy           [text]   seo_title="Privacy" seo_description="Hoe we met gegevens omgaan."
 *
 *   Indenting (two spaces or a tab per level) puts a page under the one above
 *   it in the menu. The path is optional: without one it comes from the title.
 *   Blocks go between [ ], in page order: a word or a Statamic set handle, an
 *   optional `:variant` (for a hero its style, for a listing its collection,
 *   for a form the form), and options as key=value. `beeld=` names an image or
 *   video from the asset set. Modules go between { }. A line "-- footer" or
 *   "-- verborgen" starts the pages of the footer menu, or pages in no menu.
 *
 * ── The spreadsheet ──────────────────────────────────────────────────────────
 *
 *   One row per page, a header row with (Dutch or English) column names:
 *   niveau/level, titel/title, adres/path, menu, blokken/blocks, modules,
 *   seo_titel/seo_title, seo_omschrijving/seo_description. Blocks are written
 *   as in the text format, with or without [ ]; without, separate them with a
 *   comma or a semicolon. Level 0 (or empty) is a top item, 1 a sub item.
 */

import type { Sitemap, SitemapBlock, SitemapIssue, SitemapMenu, SitemapPage } from "./types";
import {
  BLOCK_WORDS, COLLECTION_WORDS, FORM_WORDS, HERO_STYLES, MEDIA_KEYS, MENU_WORDS,
  MODULE_FOR_BLOCK, MODULE_WORDS, SLOT_WORDS, STATAMIC_SETS,
} from "./vocabulary";

/** A page as read, before it is checked. */
export interface SitemapRow {
  readonly line: number;
  readonly depth: number;
  readonly title: string;
  readonly path?: string;
  readonly menu?: string;
  readonly blocks: string;
  readonly modules: string;
  readonly seoTitle?: string;
  readonly seoDescription?: string;
}

// ── Small helpers ─────────────────────────────────────────────────────────────

export function slugify(text: string): string {
  return text
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " en ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** key=value and key="value with spaces" pairs, and what is left. */
function takeOptions(text: string): { options: Record<string, string>; rest: string } {
  const options: Record<string, string> = {};
  const rest = text.replace(/([A-Za-z_][\w-]*)=(?:"([^"]*)"|'([^']*)'|(\S+))/g, (_m, k: string, a?: string, b?: string, c?: string) => {
    options[k.toLowerCase()] = (a ?? b ?? c ?? "").trim();
    return " ";
  });
  return { options, rest: rest.replace(/\s+/g, " ").trim() };
}

/** Split on a separator outside quotes. */
function splitOutsideQuotes(text: string, sep: RegExp): string[] {
  const parts: string[] = [];
  let cur = "", quote = "";
  for (const ch of text) {
    if (quote) { cur += ch; if (ch === quote) quote = ""; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (sep.test(ch)) { parts.push(cur); cur = ""; continue; }
    cur += ch;
  }
  parts.push(cur);
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** The block tokens of a blocks field: `[a] [b:c x=y]`, or `a, b:c x=y` without brackets. */
export function blockTokens(text: string): string[] {
  const bracketed = [...text.matchAll(/\[([^\]]*)\]/g)].map((m) => m[1]!.trim()).filter(Boolean);
  if (bracketed.length) return bracketed;
  return splitOutsideQuotes(text, /[,;]/);
}

// ── Blocks ────────────────────────────────────────────────────────────────────

export function parseBlock(token: string, line: number, issues: SitemapIssue[]): SitemapBlock | null {
  const { options, rest } = takeOptions(token);
  const [nameRaw = "", variantRaw] = rest.split(":", 2).map((s) => s.trim());
  const name = nameRaw.toLowerCase();
  if (!name) return null;
  const word = BLOCK_WORDS[name] ?? (STATAMIC_SETS.includes(name) ? { type: name } : undefined);
  if (!word) {
    issues.push({ level: "error", line, message: `Unknown block "${nameRaw}".` });
    return null;
  }
  const media = MEDIA_KEYS.map((k) => options[k]).find(Boolean);
  for (const k of MEDIA_KEYS) delete options[k];
  const variant = variantRaw?.toLowerCase() || undefined;
  const base = { written: nameRaw, type: word.type, options, ...(media ? { media } : {}) };

  if (word.type === "context_slot" && word.target === "adaptive") {
    const slot = SLOT_WORDS[variant ?? ""];
    if (!slot) {
      issues.push({ level: "error", line, message: `An adaptive block needs its place, e.g. [adaptief:cta], [adaptief:features] or [adaptief:testimonials].` });
      return null;
    }
    return { ...base, target: slot };
  }
  if (word.type === "context_slot") {
    const style = variant ?? "";
    if (style && !HERO_STYLES[style]) {
      issues.push({ level: "warning", line, message: `Unknown hero style "${variantRaw}". Use banner, video, split or default.` });
    }
    return { ...base, target: word.target ?? "hero", ...(style ? { variant: style } : {}) };
  }
  if (word.type === "collection_listing") {
    const collection = variant ? COLLECTION_WORDS[variant] : undefined;
    if (!collection) {
      issues.push({ level: "error", line, message: `A listing needs a known collection, e.g. [listing:vacatures], [listing:cases] or [listing:blog].` });
      return null;
    }
    return { ...base, target: collection, ...(options.variant ? { variant: options.variant } : {}) };
  }
  if (word.type === "form_section") {
    const form = FORM_WORDS[variant ?? "contact"];
    if (!form) issues.push({ level: "warning", line, message: `Unknown form "${variantRaw}", the contact form is used.` });
    return { ...base, target: form ?? "contact", ...(options.variant ? { variant: options.variant } : {}) };
  }
  return { ...base, ...(variant ? { variant } : {}) };
}

// ── Rows from text ────────────────────────────────────────────────────────────

const SECTION = /^--+\s*(\S+)/;

export function rowsFromText(text: string): { rows: SitemapRow[]; issues: SitemapIssue[] } {
  const rows: SitemapRow[] = [];
  const issues: SitemapIssue[] = [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  // The indent unit: the smallest indent of any line (two spaces when none).
  const indents = lines.filter((l) => l.trim() && !l.trim().startsWith("#")).map((l) => l.match(/^[ \t]*/)![0].replace(/\t/g, "  ").length).filter((n) => n > 0);
  const unit = indents.length ? Math.min(...indents) : 2;
  let menu: string | undefined;

  lines.forEach((raw, i) => {
    const line = i + 1;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith("#")) return;
    const section = SECTION.exec(trimmed);
    if (section) { menu = section[1]; return; }

    const depth = Math.round(raw.match(/^[ \t]*/)![0].replace(/\t/g, "  ").length / unit);
    let rest = trimmed;
    const modules = [...rest.matchAll(/\{([^}]*)\}/g)].map((m) => m[1]).join(",");
    rest = rest.replace(/\{[^}]*\}/g, " ");
    const blocks = [...rest.matchAll(/\[[^\]]*\]/g)].map((m) => m[0]).join(" ");
    rest = rest.replace(/\[[^\]]*\]/g, " ");
    const { options, rest: head } = takeOptions(rest);
    const pathMatch = /(?:^|\s)(\/\S*)\s*$/.exec(head);
    const title = (pathMatch ? head.slice(0, pathMatch.index) : head).trim();
    rows.push({
      line, depth, title,
      ...(pathMatch ? { path: pathMatch[1] } : {}),
      menu: options.menu ?? menu,
      blocks, modules,
      ...(options.seo_title ? { seoTitle: options.seo_title } : {}),
      ...(options.seo_description ? { seoDescription: options.seo_description } : {}),
    });
  });
  return { rows, issues };
}

// ── Rows from a spreadsheet ───────────────────────────────────────────────────

/** RFC 4180 CSV with a comma or a semicolon (Excel in Dutch writes semicolons). */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
      continue;
    }
    if (ch === '"') { quoted = true; continue; }
    if (ch === sep) { row.push(cell); cell = ""; continue; }
    if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
      continue;
    }
    cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

const COLUMNS: Readonly<Record<string, keyof Omit<SitemapRow, "line">>> = {
  niveau: "depth", level: "depth", diepte: "depth",
  titel: "title", title: "title", pagina: "title", page: "title", naam: "title",
  adres: "path", path: "path", url: "path", slug: "path",
  menu: "menu", navigatie: "menu",
  blokken: "blocks", blocks: "blocks", blok: "blocks",
  modules: "modules", module: "modules", functionaliteit: "modules",
  seo_titel: "seoTitle", seo_title: "seoTitle", "seo titel": "seoTitle", "seo title": "seoTitle",
  seo_omschrijving: "seoDescription", seo_description: "seoDescription", "seo omschrijving": "seoDescription", "seo description": "seoDescription",
};

export function rowsFromCsv(text: string): { rows: SitemapRow[]; issues: SitemapIssue[] } {
  const issues: SitemapIssue[] = [];
  const table = parseCsv(text);
  if (table.length === 0) return { rows: [], issues: [{ level: "error", message: "The file is empty." }] };
  const header = table[0]!.map((h) => COLUMNS[h.trim().toLowerCase()]);
  if (!header.includes("title")) {
    return { rows: [], issues: [{ level: "error", line: 1, message: "No title (or titel) column in the first row." }] };
  }
  const rows: SitemapRow[] = [];
  table.slice(1).forEach((cells, i) => {
    const line = i + 2;
    const get = (k: keyof Omit<SitemapRow, "line">) => {
      const idx = header.indexOf(k);
      return idx >= 0 ? (cells[idx] ?? "").trim() : "";
    };
    const title = get("title");
    if (!title) return;
    const depthText = get("depth");
    const depth = depthText ? Number.parseInt(depthText, 10) : 0;
    if (!Number.isFinite(depth) || depth < 0) issues.push({ level: "error", line, message: `Level "${depthText}" is not a number.` });
    rows.push({
      line, depth: Number.isFinite(depth) && depth > 0 ? depth : 0, title,
      ...(get("path") ? { path: get("path") } : {}),
      ...(get("menu") ? { menu: get("menu") } : {}),
      blocks: get("blocks"), modules: get("modules"),
      ...(get("seoTitle") ? { seoTitle: get("seoTitle") } : {}),
      ...(get("seoDescription") ? { seoDescription: get("seoDescription") } : {}),
    });
  });
  return { rows, issues };
}

// ── Rows to a sitemap ─────────────────────────────────────────────────────────

function normalisePath(path: string | undefined, title: string): string {
  if (path) {
    const p = "/" + path.trim().replace(/^\/+|\/+$/g, "").split("/").map(slugify).filter(Boolean).join("/");
    return p;
  }
  return /^(home|homepage|start|voorpagina)$/i.test(title.trim()) ? "/" : `/${slugify(title)}`;
}

export function sitemapFromRows(rows: readonly SitemapRow[], initial: readonly SitemapIssue[] = []): Sitemap {
  const issues: SitemapIssue[] = [...initial];
  const pages: SitemapPage[] = [];
  const byPath = new Map<string, number>();
  const byKey = new Map<string, number>();
  // The last page seen per depth, per menu: the parent of the next deeper page.
  const lastAt: Record<SitemapMenu, string[]> = { main: [], footer: [], hidden: [] };

  for (const row of rows) {
    const menuWord = (row.menu ?? "main").toLowerCase();
    const menu = MENU_WORDS[menuWord];
    if (!menu) issues.push({ level: "warning", line: row.line, message: `Unknown menu "${row.menu}", the page goes in the main menu.` });
    const theMenu: SitemapMenu = menu ?? "main";

    if (!row.title) { issues.push({ level: "error", line: row.line, message: "A page without a title." }); continue; }
    const path = normalisePath(row.path, row.title);
    const key = path === "/" ? "home" : path.split("/").pop()!;
    if (!key) { issues.push({ level: "error", line: row.line, message: `No valid address for "${row.title}".` }); continue; }
    if (byPath.has(path)) { issues.push({ level: "error", line: row.line, message: `The address ${path} appears twice (also on line ${byPath.get(path)}).` }); continue; }
    if (byKey.has(key)) {
      issues.push({ level: "error", line: row.line, message: `Two pages end in "${key}" (also on line ${byKey.get(key)}). Each page needs its own last address segment.` });
      continue;
    }

    const stack = lastAt[theMenu];
    let depth = row.depth;
    if (depth > stack.length) {
      issues.push({ level: "error", line: row.line, message: `"${row.title}" is indented deeper than the page above allows.` });
      depth = stack.length;
    }
    const parentKey = depth > 0 ? stack[depth - 1] : undefined;
    stack.length = depth;
    stack.push(key);

    const blockIssues: SitemapIssue[] = [];
    const blocks = blockTokens(row.blocks).map((t) => parseBlock(t, row.line, blockIssues)).filter((b): b is SitemapBlock => b !== null);
    issues.push(...blockIssues);
    const heroes = blocks.filter((b) => b.type === "context_slot" && b.target === "hero");
    if (heroes.length > 1) issues.push({ level: "warning", line: row.line, message: `"${row.title}" has more than one hero; only the first counts.` });
    if (blocks.length === 0) issues.push({ level: "warning", line: row.line, message: `"${row.title}" has no blocks.` });

    const modules: string[] = [];
    for (const w of row.modules.split(/[,;]/).map((s) => s.trim().toLowerCase()).filter(Boolean)) {
      const m = MODULE_WORDS[w];
      if (!m) issues.push({ level: "warning", line: row.line, message: `Unknown module "${w}".` });
      else if (!modules.includes(m)) modules.push(m);
    }
    for (const b of blocks) {
      const implied = MODULE_FOR_BLOCK[`${b.type}:${b.target ?? ""}`];
      if (implied && !modules.includes(implied)) {
        issues.push({ level: "warning", line: row.line, message: `"${row.title}" uses ${b.written} (${b.target}), so the module ${implied} was added.` });
        modules.push(implied);
      }
    }

    byPath.set(path, row.line);
    byKey.set(key, row.line);
    pages.push({
      title: row.title, path, key, depth, menu: theMenu, blocks, modules, line: row.line,
      ...(parentKey ? { parentKey } : {}),
      ...(row.seoTitle ? { seoTitle: row.seoTitle } : {}),
      ...(row.seoDescription ? { seoDescription: row.seoDescription } : {}),
    });
  }

  if (pages.length && !pages.some((p) => p.path === "/")) {
    issues.push({ level: "error", message: "There is no home page (address /)." });
  }
  for (const p of pages) {
    if (p.seoDescription && p.seoDescription.length > 160) {
      issues.push({ level: "warning", line: p.line, message: `The SEO description of "${p.title}" is longer than 160 characters.` });
    }
  }
  const modules = [...new Set(pages.flatMap((p) => p.modules))];
  const media = [...new Set(pages.flatMap((p) => p.blocks.map((b) => b.media).filter((m): m is string => Boolean(m))))];
  return { pages, modules, media, issues };
}

/** Reads a sitemap from text or CSV. A file name ending in .csv, or a first line with a title column, reads as CSV. */
export function parseSitemap(source: string, fileName?: string): Sitemap {
  const first = source.replace(/^﻿/, "").split(/\r?\n/, 1)[0]?.toLowerCase() ?? "";
  const looksCsv = /\.csv$/i.test(fileName ?? "") || (/(^|[;,])\s*(titel|title)\s*([;,]|$)/.test(first) && /[;,]/.test(first));
  const { rows, issues } = looksCsv ? rowsFromCsv(source) : rowsFromText(source);
  return sitemapFromRows(rows, issues);
}
