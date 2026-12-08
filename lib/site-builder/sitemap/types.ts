/**
 * lib/site-builder/sitemap/types.ts
 *
 * The sitemap of a new site, as the agency delivers it after the functional
 * design (step 4 of the site process): the pages and their place in the menu,
 * the blocks on each page in order, the functionality modules, the images, and
 * the SEO title and description. It comes in as indented text or as a
 * spreadsheet (CSV); both parse to this shape, and the site builder writes it
 * to the tenant's CMS as pages, a page tree and menus.
 */

/** Which menu a page appears in. */
export type SitemapMenu = "main" | "footer" | "hidden";

/** One block on a page, as written: `[features:feature_grid_4up]`, `[text+image beeld=dak.jpg]`. */
export interface SitemapBlock {
  /** The name as written (`features`, `text+image`), for messages. */
  readonly written: string;
  /** The Statamic set handle (`feature_grid`, `image`, `context_slot`). */
  readonly type: string;
  /** Layout variant (`feature_grid_4up`), or for a hero its style (`banner`, `video`). */
  readonly variant?: string;
  /** For a hero: the slot (`hero`). For a listing: the collection handle. For a form: the form handle. */
  readonly target?: string;
  /** An image or video file name from the asset set. */
  readonly media?: string;
  /** Other key=value options as written. */
  readonly options: Readonly<Record<string, string>>;
}

export interface SitemapPage {
  readonly title: string;
  /** The page's address, always starting with "/" ("/" for the home page). */
  readonly path: string;
  /** The entry id and file name: "home" for "/", else the last path segment. */
  readonly key: string;
  /** Depth in its menu: 0 for a top item, 1 for a sub item, … */
  readonly depth: number;
  /** The key of the page above it in the menu, if any. */
  readonly parentKey?: string;
  readonly menu: SitemapMenu;
  readonly blocks: readonly SitemapBlock[];
  /** Functionality module keys used on this page (`vacancy_apply`). */
  readonly modules: readonly string[];
  readonly seoTitle?: string;
  readonly seoDescription?: string;
  /** Line (text) or row (CSV) it came from, for messages. */
  readonly line: number;
}

export interface SitemapIssue {
  readonly level: "error" | "warning";
  readonly line?: number;
  readonly message: string;
}

export interface Sitemap {
  readonly pages: readonly SitemapPage[];
  /** All modules named anywhere, without doubles. */
  readonly modules: readonly string[];
  /** All media file names named anywhere, without doubles. */
  readonly media: readonly string[];
  readonly issues: readonly SitemapIssue[];
}
