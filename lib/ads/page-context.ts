/**
 * Page reading for ads (owner, 12 Dec 2026: "bouw paginalezen en
 * frequentiebegrenzing voor de ads").
 *
 * An ad slot often sits on one page of a publisher site, so the visitor's
 * history says little. What the page itself is about does: the snippet sends
 * the title, description, headings, tags and the start of the main text
 * (snippet-source.ts, mcCollectPageSignals), and this module turns that into
 * the page's topics. Contextual: it describes the page, not the visitor, so it
 * needs no consent and costs no profiling fee.
 *
 * Pure, so the extraction is unit-tested. Everything from the browser is
 * untrusted: sizes are capped and only text survives.
 */

/** What the snippet sends about the page (context.page). */
export interface RawPageContext {
  title?:       unknown;
  description?: unknown;
  headings?:    unknown;
  tags?:        unknown;
  section?:     unknown;
  text?:        unknown;
  lang?:        unknown;
}

export interface PageContext {
  title:       string;
  description: string;
  headings:    string[];
  tags:        string[];
  section:     string;
  text:        string;
  lang:        string;
}

/** The page's topics: weighted terms, and the normalised text for phrase matches. */
export interface PageTopics {
  /** Most telling single words first (max 25). */
  terms:    string[];
  /** All page text, lowercased, accents stripped, single-spaced, for phrases. */
  haystack: string;
}

export const PAGE_LIMITS = {
  title: 200, description: 400, heading: 160, headings: 12, tag: 60, tags: 20, section: 80, text: 1500, lang: 12,
} as const;

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function list(v: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v) {
    const s = str(x, maxLen);
    if (s && !out.includes(s)) out.push(s);
    if (out.length >= maxItems) break;
  }
  return out;
}

/** Cap and clean what the browser sent. Null when there is nothing to read. */
export function sanitizePageContext(raw: unknown): PageContext | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as RawPageContext;
  const page: PageContext = {
    title:       str(r.title, PAGE_LIMITS.title),
    description: str(r.description, PAGE_LIMITS.description),
    headings:    list(r.headings, PAGE_LIMITS.headings, PAGE_LIMITS.heading),
    tags:        list(r.tags, PAGE_LIMITS.tags, PAGE_LIMITS.tag),
    section:     str(r.section, PAGE_LIMITS.section),
    text:        str(r.text, PAGE_LIMITS.text),
    lang:        str(r.lang, PAGE_LIMITS.lang).toLowerCase(),
  };
  const empty = !page.title && !page.description && !page.headings.length && !page.tags.length && !page.section && !page.text;
  return empty ? null : page;
}

/** Lowercase, strip accents, keep letters/digits, single spaces. */
export function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Common Dutch and English words that say nothing about a topic.
const STOPWORDS = new Set((
  "de het een en of maar want dus dat die dit deze van voor naar met op in uit aan bij door over onder tot om als " +
  "is zijn was waren wordt worden werd heeft hebben had kan kunnen zal zullen moet moeten wil willen ook nog niet " +
  "geen wel meer meest veel weinig alle alles iets niets wat wie waar wanneer hoe waarom ons onze jouw jij je u uw " +
  "we wij ze zij hij haar hem hun mijn mij ik er hier daar dan toen nu al zo zeer heel erg echt gewoon even " +
  "lees verder klik bekijk meer nieuws home menu zoeken inloggen account cookie cookies privacy " +
  "the a an and or but so that this these those of for to with on in out at by from about into over under up " +
  "is are was were be been being has have had can could will would should must may might do does did not no " +
  "yes all any some more most many much other such only own same than too very just also our your their its " +
  "his her him them they we you he she it who what where when how why which read more click here new news " +
  "login sign search menu home"
).split(" "));

function words(s: string): string[] {
  return normalizeText(s).split(" ").filter((w) => w.length >= 3 && !/^\d+$/.test(w) && !STOPWORDS.has(w));
}

/**
 * The page's topics. Title, tags, section and meta keywords weigh most, then
 * the description and headings, then the main text. Ties keep first-seen order.
 */
export function extractPageTopics(page: PageContext | null, metaKeywords: readonly string[] = []): PageTopics | null {
  if (!page && metaKeywords.length === 0) return null;
  const score = new Map<string, number>();
  const add = (s: string, w: number) => { for (const t of words(s)) score.set(t, (score.get(t) ?? 0) + w); };

  for (const k of metaKeywords) add(k, 3);
  if (page) {
    add(page.title, 3);
    for (const t of page.tags) add(t, 3);
    add(page.section, 3);
    add(page.description, 2);
    for (const h of page.headings) add(h, 2);
    add(page.text, 1);
  }

  const terms = [...score.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 25)
    .map(([t]) => t);

  const haystack = normalizeText([
    ...metaKeywords,
    ...(page ? [page.title, page.section, page.description, ...page.tags, ...page.headings, page.text] : []),
  ].join(" "));

  return terms.length || haystack ? { terms, haystack } : null;
}

/**
 * True when the page is about one of these topics. A topic matches as a whole
 * word or phrase anywhere in the page ("elektrische auto" matches the phrase,
 * "auto" does not match "automaat"). Case and accents are ignored.
 */
export function pageMatchesTopics(topics: PageTopics | null | undefined, wanted: readonly string[]): boolean {
  if (!topics || !topics.haystack) return false;
  const hay = ` ${topics.haystack} `;
  return wanted.some((w) => {
    const n = normalizeText(w);
    return n.length > 0 && hay.includes(` ${n} `);
  });
}
