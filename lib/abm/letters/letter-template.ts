/**
 * ABM letters — the letter itself (fase 2), pure: which text variant a lead
 * gets, the merge fields, the article 14 GDPR line, and the A4 page as HTML.
 * The HTML is the source for the preview and for the PDF (fase 3 sends it).
 * Unit-tested in tests/abm/letters.test.ts.
 *
 * Layout follows NEN/DIN 5008 form B, so the address shows through the window
 * of a standard window envelope (EA5/6 or C5 with the window on the left):
 * address field 20 mm from the left, 45 mm from the top, 85 x 45 mm.
 */

import type { AbmLeadProfile } from "../abm-store";
import type { RuleCondition }  from "@/decision/rules/stored-rule";
import { fillLetterFields, type LeadLinks } from "./letter-core";
import { DEFAULT_LETTER_STYLE, resolveLetterStyle, type ResolvedLetterStyle } from "./letter-design";

export interface LetterVariant {
  id:          string;
  /** null = for every campaign of the tenant. */
  campaignId:  string | null;
  label:       string;
  priority:    number;
  /** null = matches every lead (a fallback). */
  condition:   RuleCondition | null;
  headline:    string;
  salutation:  string;
  body:        string;
  closing:     string;
  qrCaption:   string;
}

export interface LetterSettings {
  sender:     string;
  signature:  string;
  dataSource: string;
  optOut:     string;
}

/** The filled-in texts of one letter, as they go into the print file and the PDF. */
export interface LetterTexts {
  variant:    string;
  headline:   string;
  salutation: string;
  body:       string;
  closing:    string;
  qrCaption:  string;
}

/** Used when the tenant has no variant that matches. Dutch, formal "u". */
export const DEFAULT_LETTER: LetterVariant = {
  id:         "default",
  campaignId: null,
  label:      "Standaardbrief",
  priority:   1_000_000,
  condition:  null,
  headline:   "Een idee voor {company}",
  salutation: "Beste {firstName},",
  body:
    "We werken voor organisaties zoals {company}, en we denken dat we ook u kunnen helpen.\n\n" +
    "Daarom hebben we een pagina voor u klaargezet, met wat we voor {company} zouden doen. " +
    "Scan de QR-code hieronder met de camera van uw telefoon, dan opent hij vanzelf.\n\n" +
    "Heeft u liever eerst een gesprek? Bel of mail ons gerust.",
  closing:    "Met vriendelijke groet,",
  qrCaption:  "Scan de code, of ga naar {vanityLink}",
};

/**
 * The variant for one lead: variants of this campaign first, then the ones for
 * every campaign; within each, the lowest priority number first. The first
 * whose condition is empty or matches wins. `matches` is the rule evaluator
 * (evaluateCondition over the lead's decision context), injected for the tests.
 */
export function selectLetterVariant(
  variants:   readonly LetterVariant[],
  campaignId: string,
  matches:    (condition: RuleCondition) => boolean,
): LetterVariant {
  const usable = variants
    .filter((v) => v.campaignId === null || v.campaignId === campaignId)
    .sort((a, b) =>
      (a.campaignId ? 0 : 1) - (b.campaignId ? 0 : 1) || a.priority - b.priority || a.label.localeCompare(b.label));
  for (const v of usable) {
    if (!v.condition) return v;
    try {
      if (matches(v.condition)) return v;
    } catch { /* a broken condition never matches */ }
  }
  return DEFAULT_LETTER;
}

/** Under the QR code when the lead has no short link to print. */
export const QR_CAPTION_NO_LINK = "Scan de code met de camera van uw telefoon.";

/** The priority of the tenant's own standard letter: after every other variant for all campaigns. */
export const STANDARD_PRIORITY = 1_000_000;

/** A stored variant that stands in for the built-in standard letter. */
export function isStandardVariant(v: Pick<LetterVariant, "campaignId" | "condition" | "priority">): boolean {
  return v.campaignId === null && v.condition === null && v.priority >= STANDARD_PRIORITY;
}

/**
 * Fill a variant's texts for one lead. An empty text in the variant falls back
 * to the default's. A caption that points to {vanityLink} while the lead has
 * no short link becomes "scan the code" instead of a long /go/... address.
 */
export function letterTextsFor(variant: LetterVariant, profile: AbmLeadProfile, links: Pick<LeadLinks, "purl" | "vanityUrl">): LetterTexts {
  const pick = (k: "headline" | "salutation" | "body" | "closing" | "qrCaption") => {
    const raw = (variant[k] || DEFAULT_LETTER[k]).trim();
    if (k === "qrCaption" && !links.vanityUrl && raw.includes("{vanityLink}")) return QR_CAPTION_NO_LINK;
    return fillLetterFields(raw, profile, links);
  };
  return {
    variant:    variant.label,
    headline:   pick("headline"),
    salutation: pick("salutation"),
    body:       pick("body"),
    closing:    pick("closing"),
    qrCaption:  pick("qrCaption"),
  };
}

/**
 * The article 14 GDPR line: why they get this, where the data came from, how to
 * stop. Printed small at the bottom of every letter. Returns "" only when both
 * the source and the opt-out are unknown (the admin warns about that).
 */
export function privacyLine(settings: LetterSettings, profile: AbmLeadProfile): string {
  const company = profile.company?.trim() || "uw organisatie";
  const parts: string[] = [`U ontvangt deze brief omdat wij denken dat ons aanbod relevant is voor ${company}.`];
  if (settings.dataSource.trim()) parts.push(`Uw zakelijke contactgegevens komen uit ${settings.dataSource.trim()}.`);
  if (settings.optOut.trim()) parts.push(`Geen post meer van ons? Laat het weten via ${settings.optOut.trim()}.`);
  return parts.length > 1 ? parts.join(" ") : "";
}

// ── HTML ─────────────────────────────────────────────────────────────────────

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}

/** Paragraphs from blank lines, line breaks from single newlines. */
function paragraphs(text: string): string {
  return text.split(/\n{2,}/).map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join("");
}

function lines(text: string): string {
  return text.split(/\n/).map((l) => escapeHtml(l)).join("<br>");
}

export interface LetterPage {
  addressLines: string[];
  texts:        LetterTexts;
  settings:     LetterSettings;
  privacy:      string;
  /** The QR code as an SVG string (from the qrcode library). */
  qrSvg:        string;
  /** Printed date, e.g. "10 december 2026". */
  date:         string;
  /** The look (letter-design.ts). Absent = plain. */
  style?:       ResolvedLetterStyle;
}

/** The plain look, for pages without a style. */
export const PLAIN_STYLE: ResolvedLetterStyle = resolveLetterStyle(DEFAULT_LETTER_STYLE, { logoUrl: "", color: "", bodyFont: "", headingFont: "" });

const LETTER_CSS = `
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: Helvetica, Arial, sans-serif; font-size: 10.5pt; line-height: 1.45; color: #1a1a1a; }
  /* The style's variables sit on .page, so the font is set here (body cannot see them). */
  .page { position: relative; width: 210mm; height: 297mm; overflow: hidden; background: #fff; font-family: var(--body-font, Helvetica, Arial, sans-serif); }
  .bg { position: absolute; inset: 0; width: 210mm; height: 297mm; object-fit: cover; }
  .logo { position: absolute; top: 15mm; left: 20mm; width: 60mm; height: 18mm; object-fit: contain; object-position: left center; }
  .page + .page { break-before: page; page-break-before: always; }
  .sender { position: absolute; top: 18mm; right: 20mm; width: 70mm; text-align: right; font-size: 8.5pt; color: #555; }
  .address { position: absolute; top: 45mm; left: 20mm; width: 85mm; height: 45mm; padding-top: 5mm; font-size: 10.5pt; }
  .date { position: absolute; top: 98mm; left: 25mm; font-size: 9.5pt; color: #555; }
  .content { position: absolute; top: 108mm; left: 25mm; right: 20mm; }
  h1 { font-family: var(--heading-font, inherit); color: var(--accent, #1a1a1a); font-size: 15pt; line-height: 1.25; margin: 0 0 6mm; }
  .brand h1::after { content: ""; display: block; width: 14mm; height: 0.8mm; margin-top: 3mm; background: var(--accent); }
  p { margin: 0 0 3.5mm; }
  .closing { margin-top: 5mm; }
  .qr { position: absolute; bottom: calc(30mm + var(--lift, 0mm)); right: 20mm; width: 42mm; text-align: center; font-size: 8pt; color: #333; }
  .qr svg { width: 32mm; height: 32mm; display: block; margin: 0 auto 2mm; }
  .brand .qr { border: 0.4mm solid var(--accent); border-radius: 3mm; padding: 2mm 2mm 2.5mm; }
  .footer { position: absolute; bottom: calc(21mm + var(--lift, 0mm)); left: 25mm; right: 20mm; padding-top: 1.5mm; border-top: 0.3mm solid var(--accent); font-size: 7.5pt; color: #555; }
  .privacy { position: absolute; bottom: calc(10mm + var(--lift, 0mm)); left: 25mm; right: 20mm; font-size: 7pt; color: #777; line-height: 1.35; }
  @media screen { body { background: #e5e5e5; } .page { margin: 10mm auto; box-shadow: 0 2px 12px rgba(0,0,0,.15); } }
`;

/** The style as CSS variables on a page, plus the brand/letterhead class. */
function styleAttrs(st: ResolvedLetterStyle): string {
  const vars = `--accent: ${st.accent}; --body-font: ${st.bodyFont}; --heading-font: ${st.headingFont}; --lift: ${st.liftMm}mm;`;
  return `class="page${st.mode === "brand" ? " brand" : ""}" style="${escapeHtml(vars)}"`;
}

/** The web fonts of a style, as a stylesheet link (or nothing). */
function fontLink(st: ResolvedLetterStyle): string {
  return st.fontHref ? `<link rel="stylesheet" href="${escapeHtml(st.fontHref)}">` : "";
}

/** One A4 page (the .page element) of a letter. */
function letterPageHtml(page: LetterPage): string {
  const t = page.texts;
  const st = page.style ?? PLAIN_STYLE;
  return `<div ${styleAttrs(st)}>
  ${st.background ? `<img class="bg" src="${escapeHtml(st.background)}" alt="">` : ""}
  ${st.logo ? `<img class="logo" src="${escapeHtml(st.logo)}" alt="">` : ""}
  ${page.settings.sender.trim() ? `<div class="sender">${lines(page.settings.sender.trim())}</div>` : ""}
  <div class="address">${page.addressLines.map(escapeHtml).join("<br>")}</div>
  <div class="date">${escapeHtml(page.date)}</div>
  <div class="content">
    <h1>${escapeHtml(t.headline)}</h1>
    <p>${escapeHtml(t.salutation)}</p>
    ${paragraphs(t.body)}
    <p class="closing">${escapeHtml(t.closing)}${page.settings.signature.trim() ? `<br><br>${lines(page.settings.signature.trim())}` : ""}</p>
  </div>
  <div class="qr">${page.qrSvg}${escapeHtml(t.qrCaption)}</div>
  ${st.footer ? `<div class="footer">${escapeHtml(st.footer)}</div>` : ""}
  ${page.privacy ? `<div class="privacy">${escapeHtml(page.privacy)}</div>` : ""}
</div>`;
}

/** One A4 letter as a full HTML document, print-ready (also the PDF source). */
export function renderLetterHtml(page: LetterPage): string {
  return `<!doctype html>
<html lang="nl"><head><meta charset="utf-8"><title>${escapeHtml(page.texts.headline)}</title>
${fontLink(page.style ?? PLAIN_STYLE)}<style>${LETTER_CSS}</style></head>
<body>${letterPageHtml(page)}</body></html>`;
}

/**
 * Many letters as one document, one A4 page each: the source of the
 * print-ready PDF for a print shop. Same layout as a single letter.
 */
export function renderLetterBatchHtml(pages: readonly LetterPage[], title: string): string {
  return `<!doctype html>
<html lang="nl"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
${fontLink(pages[0]?.style ?? PLAIN_STYLE)}<style>${LETTER_CSS}</style></head>
<body>${pages.map(letterPageHtml).join("\n")}</body></html>`;
}

/** "10 december 2026" in Dutch, in Amsterdam time. */
export function letterDate(d = new Date()): string {
  return d.toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Amsterdam" });
}
