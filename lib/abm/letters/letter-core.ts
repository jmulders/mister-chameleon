/**
 * ABM letters — pure helpers (no I/O), shared by the admin, the /go route, the
 * QR endpoint and the print file. Unit-tested in tests/abm/letters.test.ts.
 *
 * A letter carries a QR code that opens the lead's personal link with the
 * campaign code attached: https://<site>/go/<identifier>?c=<code>. The /go
 * route records the code with the visit, so a scan counts for the campaign.
 */

import type { AbmLead, AbmLeadProfile } from "../abm-store";
import type { AbmCampaign, AbmCampaignRecipient } from "./campaign-store";

// ── Campaign codes ───────────────────────────────────────────────────────────

const CODE_MAX = 48;

/**
 * Normalise a campaign code from a URL or a form: lowercase letters, digits and
 * single dashes, at most 48 characters. Anything else gives null, so a hand-
 * edited or garbage ?c= value is simply not recorded.
 */
export function normaliseCampaignCode(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.trim().toLowerCase();
  if (!code || code.length > CODE_MAX) return null;
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(code) ? code : null;
}

/** Suggest a campaign code from a campaign name ("Brief Q1 2027" → "brief-q1-2027"). */
export function campaignCodeFromName(name: string): string {
  return name
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, CODE_MAX)
    .replace(/-+$/g, "");
}

// ── Links ────────────────────────────────────────────────────────────────────

export interface LeadLinks {
  /** The personal link the QR opens, with the campaign code. */
  purl:      string;
  /** The vanity address for people who type instead of scan, or "" when the lead has none. */
  vanityUrl: string;
  /** Image URLs of the QR code (SVG for print, PNG for tools that need a bitmap). */
  qrSvgUrl:  string;
  qrPngUrl:  string;
}

/** "acme.nl" / "https://acme.nl/" → "https://acme.nl". Empty stays empty. */
export function normaliseBaseUrl(base: string | null | undefined): string {
  const b = (base ?? "").trim().replace(/\/+$/, "");
  if (!b) return "";
  return /^https?:\/\//i.test(b) ? b : `https://${b}`;
}

export function buildLeadLinks(args: {
  baseUrl:       string;
  identifier:    string;
  vanityPath?:   string | null;
  campaignCode?: string | null;
}): LeadLinks {
  const base = normaliseBaseUrl(args.baseUrl);
  const id   = encodeURIComponent(args.identifier);
  const code = normaliseCampaignCode(args.campaignCode ?? null);
  const q    = code ? `?c=${code}` : "";
  const vanity = args.vanityPath?.trim()
    ? (args.vanityPath.trim().startsWith("/") ? args.vanityPath.trim() : `/${args.vanityPath.trim()}`)
    : "";
  return {
    purl:      `${base}/go/${id}${q}`,
    vanityUrl: vanity ? `${base}${vanity}` : "",
    qrSvgUrl:  `${base}/api/abm/qr/${id}${q}`,
    qrPngUrl:  `${base}/api/abm/qr/${id}${q}${q ? "&" : "?"}format=png`,
  };
}

// ── Postal address ───────────────────────────────────────────────────────────

export interface PostalAddress {
  street:     string;
  postalCode: string;
  city:       string;
  /** ISO 3166-1 alpha-2, upper case. Defaults to NL. */
  country:    string;
}

/** Country names people type in a CSV, mapped to ISO codes. Two-letter codes pass through. */
const COUNTRY_NAMES: Record<string, string> = {
  nederland: "NL", netherlands: "NL", "the netherlands": "NL", holland: "NL",
  belgie: "BE", "belgië": "BE", belgium: "BE", duitsland: "DE", germany: "DE", deutschland: "DE",
  frankrijk: "FR", france: "FR", luxemburg: "LU", luxembourg: "LU",
  "verenigd koninkrijk": "GB", "united kingdom": "GB", uk: "GB", engeland: "GB",
};

export function normaliseCountry(raw: string | null | undefined): string {
  const v = (raw ?? "").trim();
  if (!v) return "NL";
  if (/^[a-z]{2}$/i.test(v)) return v.toUpperCase();
  return COUNTRY_NAMES[v.toLowerCase()] ?? v.toUpperCase().slice(0, 2);
}

/** Dutch postcodes are written "1234 AB"; everything else is left as typed. */
export function normalisePostalCode(raw: string | null | undefined, country = "NL"): string {
  const v = (raw ?? "").trim();
  if (country === "NL") {
    const m = v.replace(/\s+/g, "").match(/^(\d{4})([a-z]{2})$/i);
    if (m) return `${m[1]} ${m[2].toUpperCase()}`;
  }
  return v;
}

/** The lead's postal address, or null when street, postcode or city is missing. */
export function postalAddressOf(profile: AbmLeadProfile): PostalAddress | null {
  const street = (profile.street ?? "").trim();
  const city   = (profile.city ?? "").trim();
  const country = normaliseCountry(profile.country);
  const postalCode = normalisePostalCode(profile.postalCode, country);
  if (!street || !postalCode || !city) return null;
  return { street, postalCode, city, country };
}

/**
 * The lines of the address block, Dutch business style: company, "t.a.v." the
 * person and role, street, postcode + city, and the country when not NL.
 */
export function addressLines(profile: AbmLeadProfile, address: PostalAddress): string[] {
  const name = (profile.name || [profile.firstName].filter(Boolean).join(" ")).trim();
  const lines: string[] = [];
  if (profile.company?.trim()) lines.push(profile.company.trim());
  if (name) lines.push(`t.a.v. ${name}${profile.role?.trim() ? `, ${profile.role.trim()}` : ""}`);
  lines.push(address.street);
  lines.push(`${address.postalCode}  ${address.city.toUpperCase()}`);
  if (address.country !== "NL") lines.push(address.country);
  return lines;
}

// ── Merge fields ─────────────────────────────────────────────────────────────

/** The {placeholders} a letter text may use, with what they become. */
export const LETTER_MERGE_FIELDS = ["firstName", "name", "company", "role", "industry", "link", "vanityLink"] as const;

/** "https://www.acme.nl/acme" → "www.acme.nl/acme": how a link reads on paper. */
export function printedUrl(url: string): string {
  return url.replace(/^https?:\/\//i, "");
}

/**
 * Fill {firstName}, {company}, ... in a letter text. A missing value becomes a
 * neutral fallback, never "{company}" on paper.
 */
export function fillLetterFields(text: string, profile: AbmLeadProfile, links: Pick<LeadLinks, "purl" | "vanityUrl">): string {
  const values: Record<string, string> = {
    firstName:  profile.firstName?.trim() || profile.name?.trim().split(/\s+/)[0] || "",
    name:       profile.name?.trim() || profile.firstName?.trim() || "",
    company:    profile.company?.trim() || "uw organisatie",
    role:       profile.role?.trim() || "",
    industry:   profile.industry?.trim() || "uw branche",
    // On paper without "https://": shorter to read and to type.
    link:       printedUrl(links.purl),
    vanityLink: printedUrl(links.vanityUrl || links.purl),  // a caption without a short link is replaced earlier (letterTextsFor)
  };
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? values[key] : whole))
    // "Beste ," when the first name is unknown → "Beste,"
    .replace(/ +,/g, ",").replace(/[ \t]{2,}/g, " ");
}

// ── CSV ──────────────────────────────────────────────────────────────────────

export type CsvDelimiter = "," | ";";

function csvCell(v: string, delim: CsvDelimiter): string {
  const s = v ?? "";
  // Spreadsheet formula injection: a cell starting with = + - @ runs as a formula.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /["\n\r]/.test(safe) || safe.includes(delim) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** A CSV with a header row, UTF-8 BOM (so Excel shows é and ë) and CRLF line ends. */
export function toCsv(header: readonly string[], rows: readonly (readonly string[])[], delim: CsvDelimiter = ","): string {
  const lines = [header, ...rows].map((r) => r.map((c) => csvCell(c, delim)).join(delim));
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

// ── Who may get a letter ─────────────────────────────────────────────────────

export type SkipReason = "no-address" | "inactive" | "suppressed" | "lead-gone";

export const SKIP_LABELS: Record<SkipReason, string> = {
  "no-address": "no postal address (street, postcode and city)",
  inactive:     "lead is paused or expired",
  suppressed:   "the person unsubscribed",
  "lead-gone":  "lead was deleted",
};

export interface CampaignLetter {
  recipient:  AbmCampaignRecipient;
  lead:       AbmLead | null;
  address:    PostalAddress | null;
  links:      LeadLinks | null;
  /** Why no letter may go to this recipient, or null when it may. */
  skip:       SkipReason | null;
}

export interface CampaignLetters {
  campaign: AbmCampaign;
  baseUrl:  string;
  letters:  CampaignLetter[];
}

/** The lead's email for the suppression check (profile first, then the synced contact). */
export function leadEmail(lead: AbmLead): string {
  return (lead.profile.email || lead.contactEmail || "").trim().toLowerCase();
}

/** Pure: may a letter go to this lead? Exported for the tests. */
export function skipReasonFor(lead: AbmLead | null, suppressed: boolean, now = Date.now()): SkipReason | null {
  if (!lead) return "lead-gone";
  const expired = lead.expiresAt ? new Date(lead.expiresAt).getTime() < now : false;
  if (lead.status !== "active" || expired) return "inactive";
  if (suppressed) return "suppressed";
  if (!postalAddressOf(lead.profile)) return "no-address";
  return null;
}


// ── Before you print ─────────────────────────────────────────────────────────

/** What is still missing before the letters of a campaign can be printed (the admin checklist). */
export function readiness(
  settings: { sender: string; dataSource: string; optOut: string }, ready: number, total: number,
): { sender: boolean; privacy: boolean; letters: boolean; allReady: boolean } {
  return {
    sender:   settings.sender.trim().length > 0,
    privacy:  settings.dataSource.trim().length > 0 && settings.optOut.trim().length > 0,
    letters:  ready > 0,
    allReady: total > 0 && ready === total,
  };
}

// ── Print-ready PDF for a print shop ─────────────────────────────────────────

/** Letters per PDF: keeps one render well within the 60 seconds of a request. */
export const PDF_PART_SIZE = 100;

/**
 * The letters a print shop prints: may go out, not handed to Stannp and not
 * posted yet (to print, or already in a print file). In list order.
 */
export function printableLetters(letters: readonly CampaignLetter[]): CampaignLetter[] {
  return letters.filter((l) =>
    !l.skip && !l.recipient.provider && (l.recipient.status === "selected" || l.recipient.status === "exported"));
}

/** Part `part` (1-based) of the printable letters, and how many parts there are. */
export function pdfPart(letters: readonly CampaignLetter[], part: number, size = PDF_PART_SIZE): {
  letters: CampaignLetter[]; parts: number; total: number; part: number;
} {
  const all = printableLetters(letters);
  const parts = Math.max(1, Math.ceil(all.length / size));
  const p = Math.min(Math.max(1, Math.floor(part) || 1), parts);
  return { letters: all.slice((p - 1) * size, p * size), parts, total: all.length, part: p };
}
