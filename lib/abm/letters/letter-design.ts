/**
 * ABM letters — the look of the letter (migration 216), pure. Three styles:
 *
 * - plain:      black text, no logo, no colour (the letter as it was).
 * - brand:      the tenant's house style: logo top left, the brand colour on the
 *               headline, a short line under it and the QR frame, the site's
 *               fonts, and an optional footer (KvK, phone, website).
 * - letterhead: the tenant's own letterhead as a full A4 background image; the
 *               texts and the QR code go on top.
 *
 * Logo, colour and fonts come from the Design settings unless the letter sets
 * its own. The same resolved style feeds the preview/PDF (letter-template.ts)
 * and the Print.one merge variables (printone.ts). Unit-tested in
 * tests/abm/letter-design.test.ts.
 */

export type LetterStyleMode = "plain" | "brand" | "letterhead";
export type LetterFont = "site" | "sans" | "serif";

/** What the tenant stores (abm_settings.letter_style). Empty = from the Design settings. */
export interface LetterStyle {
  mode:          LetterStyleMode;
  showLogo:      boolean;
  /** Own logo for the letter; "" = the logo under Design › Branding. */
  logoUrl:       string;
  /** Own colour (#rrggbb); "" = the brand colour under Design. */
  color:         string;
  font:          LetterFont;
  /** Small line at the bottom, e.g. "KvK 12345678 · 020 123 45 67 · acme.nl". */
  footer:        string;
  /** The letterhead image (A4 portrait), for mode letterhead. */
  letterheadUrl: string;
  /** How many mm the letterhead uses at the bottom (its own footer): the QR code and the privacy line move up by that much. */
  letterheadBottom: number;
}

export const DEFAULT_LETTER_STYLE: LetterStyle = {
  mode: "plain", showLogo: true, logoUrl: "", color: "", font: "site", footer: "", letterheadUrl: "", letterheadBottom: 15,
};

/** The most a letterhead may use at the bottom: more leaves no room for the letter. */
export const MAX_LETTERHEAD_BOTTOM = 60;

/** The house style from the Design settings, as far as the letter uses it. */
export interface TenantBrand {
  logoUrl:     string;
  color:       string;
  bodyFont:    string;
  headingFont: string;
}

/** Everything the page needs, resolved. Empty strings mean "none". */
export interface ResolvedLetterStyle {
  mode:        LetterStyleMode;
  logo:        string;
  background:  string;
  accent:      string;
  bodyFont:    string;
  headingFont: string;
  /** A Google Fonts stylesheet for the site fonts, or "". */
  fontHref:    string;
  footer:      string;
  /** mm the QR code, footer and privacy line move up (a letterhead's own footer). */
  liftMm:      number;
}

const SANS  = "Helvetica, Arial, sans-serif";
const SERIF = "Georgia, 'Times New Roman', serif";
const INK   = "#1a1a1a";

/** A hex colour (#rgb or #rrggbb), lower case, or "". */
export function cleanColor(raw: string | null | undefined): string {
  const v = (raw ?? "").trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  if (/^#[0-9a-f]{3}$/.test(v)) return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
  return "";
}

/** An http(s) URL without quotes or spaces (it goes into src="" and Print.one), or "". */
export function cleanImageUrl(raw: string | null | undefined): string {
  const v = (raw ?? "").trim();
  return /^https:\/\/[^\s"'<>()\\]+$/i.test(v) && v.length <= 1000 ? v : "";
}

/**
 * How dark a colour is enough to read as text on white: WCAG contrast of at
 * least 3 (large text). A light brand colour (a pastel) would vanish on paper.
 */
export function readableOnWhite(hex: string): boolean {
  const c = cleanColor(hex);
  if (!c) return false;
  const ch = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const lum = 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  return 1.05 / (lum + 0.05) >= 3;
}

/** The first family of a CSS font stack, when it is a plain name (a likely Google font). */
export function firstFamily(stack: string | null | undefined): string {
  const first = (stack ?? "").split(",")[0]?.trim().replace(/^['"]|['"]$/g, "") ?? "";
  if (!/^[A-Za-z][A-Za-z0-9 ]{1,40}$/.test(first)) return "";
  if (/^(system-ui|sans-serif|serif|monospace|helvetica|arial|georgia|times new roman|inherit)$/i.test(first)) return "";
  return first;
}

/** A Google Fonts stylesheet for these families (regular and bold), or "". */
export function googleFontsHref(families: readonly string[]): string {
  const unique = [...new Set(families.filter(Boolean))];
  if (unique.length === 0) return "";
  return `https://fonts.googleapis.com/css2?${unique.map((f) => `family=${f.replace(/ /g, "+")}:wght@400;700`).join("&")}&display=swap`;
}

/** The brand from the tenant's Design settings (token overrides first, then the legacy fields). */
export function tenantBrandOf(tenant: {
  design?: { primaryColor?: string; primaryFont?: string; tokenOverrides?: { color?: Readonly<Record<string, string>>; typography?: Readonly<Record<string, string>> } } | null;
  branding?: { logo?: { url?: string } } | null;
} | null | undefined): TenantBrand {
  const d = tenant?.design ?? {};
  const color = d.tokenOverrides?.color ?? {};
  const type  = d.tokenOverrides?.typography ?? {};
  const body  = type.fontBody || type.fontSans || d.primaryFont || "";
  return {
    logoUrl:     cleanImageUrl(tenant?.branding?.logo?.url),
    color:       cleanColor(color.primary || d.primaryColor),
    bodyFont:    body,
    headingFont: type.fontHeading || body,
  };
}

/** A stored style, made safe (unknown values fall back to the default). */
export function letterStyleFromRow(raw: unknown): LetterStyle {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const s = (k: string) => (typeof r[k] === "string" ? (r[k] as string) : "");
  return {
    mode:          r.mode === "brand" || r.mode === "letterhead" ? r.mode : "plain",
    showLogo:      r.showLogo !== false,
    logoUrl:       cleanImageUrl(s("logoUrl")),
    color:         cleanColor(s("color")),
    font:          r.font === "sans" || r.font === "serif" ? r.font : "site",
    footer:        s("footer").trim().slice(0, 300),
    letterheadUrl: cleanImageUrl(s("letterheadUrl")),
    letterheadBottom: typeof r.letterheadBottom === "number" && Number.isFinite(r.letterheadBottom)
      ? Math.max(0, Math.min(MAX_LETTERHEAD_BOTTOM, Math.round(r.letterheadBottom))) : DEFAULT_LETTER_STYLE.letterheadBottom,
  };
}

function fontStack(family: string, fallback: string): string {
  return family ? `'${family}', ${fallback}` : fallback;
}

/** The style the page is drawn with. */
export function resolveLetterStyle(style: LetterStyle, brand: TenantBrand): ResolvedLetterStyle {
  if (style.mode === "plain") {
    return { mode: "plain", logo: "", background: "", accent: INK, bodyFont: SANS, headingFont: SANS, fontHref: "", footer: "", liftMm: 0 };
  }
  const own = cleanColor(style.color);
  const accent = own || (style.mode === "brand" && readableOnWhite(brand.color) ? brand.color : INK);
  const site = style.font === "site";
  const body = site ? firstFamily(brand.bodyFont) : "";
  const head = site ? firstFamily(brand.headingFont) || body : "";
  const fallback = style.font === "serif" ? SERIF : SANS;
  const letterhead = style.mode === "letterhead";
  return {
    mode:        style.mode,
    logo:        !letterhead && style.showLogo ? cleanImageUrl(style.logoUrl) || brand.logoUrl : "",
    background:  letterhead ? cleanImageUrl(style.letterheadUrl) : "",
    accent,
    bodyFont:    fontStack(body, fallback),
    headingFont: fontStack(head, fallback),
    fontHref:    googleFontsHref([body, head]),
    footer:      letterhead ? "" : style.footer.trim(),
    liftMm:      letterhead ? Math.max(0, Math.min(MAX_LETTERHEAD_BOTTOM, style.letterheadBottom)) : 0,
  };
}

// ── Letterhead check ─────────────────────────────────────────────────────────

/**
 * The part of an A4 page that must stay empty on a letterhead, in mm from the
 * top left: the envelope window (DIN 5008 form B: 20 to 105 mm across, 45 to
 * 90 mm down), where Print.one also prints the address and the franking.
 */
export const ADDRESS_ZONE_MM = { left: 20, top: 45, right: 105, bottom: 90 } as const;

/**
 * Is the address zone of a letterhead empty? `pixel(x, y)` gives the RGB of the
 * image at a fraction of its width and height (0..1). A zone counts as empty
 * when at most 2% of the samples are clearly not white.
 */
export function addressZoneIsEmpty(pixel: (fx: number, fy: number) => [number, number, number]): boolean {
  const z = ADDRESS_ZONE_MM;
  let total = 0, inked = 0;
  for (let y = z.top; y <= z.bottom; y += 1.5) {
    for (let x = z.left; x <= z.right; x += 1.5) {
      const [r, g, b] = pixel(x / 210, y / 297);
      total++;
      if (Math.min(r, g, b) < 225) inked++;
    }
  }
  return inked / total <= 0.02;
}

/** Warnings about a letterhead image from its size (pixels). */
export function letterheadWarnings(width: number | null, height: number | null): string[] {
  const out: string[] = [];
  if (!width || !height) return out;
  const ratio = height / width;
  if (Math.abs(ratio - 297 / 210) > 0.03) out.push("The image is not A4 portrait (210 × 297 mm), so it is stretched or cut off.");
  if (width < 1240) out.push(`The image is ${width} pixels wide. For sharp print use at least 1240, better 2480 (A4 at 300 dpi).`);
  return out;
}
