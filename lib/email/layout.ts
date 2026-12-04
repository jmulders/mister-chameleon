/**
 * lib/email/layout.ts
 *
 * One layout for every mail the platform sends.
 *
 * Until Dec 2026 each sender built its own body. Most mails were bare text
 * ("Hallo J.H. Mulders, Bedankt voor je bericht…"), a few had an HTML fragment
 * with their own button colour, and one had a full template of its own.
 * `sendMail` (forms/mail-transport.ts) now puts every mail that has no full
 * HTML document of its own into this layout: the sender's logo, the subject as
 * a heading, the body on a white card, and a short footer.
 *
 * Built for mail clients, not browsers: tables for layout, inline styles, no
 * CSS variables (Gmail and Outlook drop them), a PNG logo (most clients do not
 * show SVG), and system fonts behind Montserrat for clients that load web fonts.
 *
 * The logo is served from the CMS host. The marketing site sits behind a bot
 * check that answers an image proxy (Gmail's included) with a 429, so a logo
 * there would not show.
 */

import { escapeHtml } from "@/lib/html-escape";
import { PLATFORM_SITE_URL } from "@/lib/platform-contact";

export interface EmailBrand {
  /** Shown in the footer, and as text when there is no logo. */
  readonly name: string;
  /** Linked from the logo and the footer. */
  readonly siteUrl?: string;
  /** Absolute URL of a PNG, JPEG, GIF or WebP logo. */
  readonly logoUrl?: string;
  /** Display width of the logo in pixels. */
  readonly logoWidth?: number;
  /** Buttons. */
  readonly accent: string;
  /** Links in the text. */
  readonly link: string;
  /** The rule above the footer. */
  readonly rule: string;
}

/** Mister Chameleon's own house style (docs/website/huisstijl.md). */
export const PLATFORM_EMAIL_BRAND: EmailBrand = {
  name: "Mister Chameleon",
  siteUrl: PLATFORM_SITE_URL,
  logoUrl: "https://cms.misterchameleon.nl/email/mister-chameleon-logo.png",
  logoWidth: 132,
  accent: "#672180",
  link: "#00519e",
  rule: "#009ee0",
};

const INK = "#1a171b";
const MUTED = "#6b6470";
const PAPER = "#f7f3ec";
const CARD_BORDER = "#ebe4d8";
const FONT = "Montserrat, 'Helvetica Neue', Helvetica, Arial, sans-serif";

const HEX = /^#(?:[0-9a-f]{3}){1,2}$/i;
const RASTER_IMAGE = /^https:\/\/[^\s"'<>]+\.(?:png|jpe?g|gif|webp)(?:\?[^\s"'<>]*)?$/i;

/** The tenant fields a brand is made from. */
export interface EmailBrandSource {
  readonly name?: string;
  readonly primaryDomain?: string;
  readonly design?: { readonly theme?: string; readonly primaryColor?: string; readonly brandLayer?: string } | null;
  readonly branding?: { readonly logo?: { readonly url?: string } } | null;
}

/**
 * The brand for mails a tenant's site sends to its visitors (form
 * confirmations, job alerts). A site in the Mister Chameleon house style
 * (brand layer on a preset look) gets that style; any other site gets its own
 * name, logo and primary colour, never Mister Chameleon's.
 */
export function emailBrandForTenant(tenant: EmailBrandSource | null | undefined): EmailBrand | null {
  if (!tenant) return null;
  const siteUrl = tenant.primaryDomain ? `https://${tenant.primaryDomain.replace(/^https?:\/\//, "").replace(/\/$/, "")}` : undefined;
  if (tenant.design?.theme === "custom" && tenant.design.brandLayer === "mister-chameleon") {
    return { ...PLATFORM_EMAIL_BRAND, ...(siteUrl ? { siteUrl } : {}) };
  }
  const colour = tenant.design?.primaryColor && HEX.test(tenant.design.primaryColor) ? tenant.design.primaryColor : INK;
  const logo = tenant.branding?.logo?.url;
  return {
    name: tenant.name?.trim() || tenant.primaryDomain || "",
    ...(siteUrl ? { siteUrl } : {}),
    ...(logo && RASTER_IMAGE.test(logo) ? { logoUrl: logo, logoWidth: 140 } : {}),
    accent: colour,
    link: colour,
    rule: colour,
  };
}

/** True when the HTML is a whole document that brings its own layout. */
export function isFullEmailDocument(html: string): boolean {
  return /<html[\s>]/i.test(html) || /<!doctype/i.test(html);
}

const URL_IN_TEXT = /\bhttps?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]]/g;

/**
 * Plain mail text as HTML paragraphs. Blank lines separate paragraphs, single
 * line breaks stay, and web addresses become links. Everything is escaped: the
 * text can hold what a visitor typed.
 */
export function textToEmailHtml(text: string, brand: Pick<EmailBrand, "link" | "accent">): string {
  const link = (url: string) =>
    `<a href="${escapeHtml(url)}" style="color:${brand.link};text-decoration:underline;word-break:break-all;">${escapeHtml(url)}</a>`;
  const inline = (line: string) => {
    let out = "";
    let last = 0;
    for (const m of line.matchAll(URL_IN_TEXT)) {
      out += escapeHtml(line.slice(last, m.index)) + link(m[0]);
      last = (m.index ?? 0) + m[0].length;
    }
    return out + escapeHtml(line.slice(last));
  };
  return text
    .replace(/\r\n/g, "\n")
    .trim()
    .split(/\n\s*\n/)
    .map((para) => {
      // "Bekijk de vacature:" with only the address on the next line is a button.
      const lines = para.split("\n").map((l) => l.trim());
      const [label, url] = lines;
      if (lines.length === 2 && label && url && /:$/.test(label) && new RegExp(`^${URL_IN_TEXT.source}$`).test(url)) {
        return emailButton(label.replace(/:$/, ""), url, brand.accent);
      }
      const html = para.split("\n").map(inline).join("<br>");
      return html ? `<p style="margin:0 0 16px;">${html}</p>` : "";
    })
    .filter((p) => p.length > 0)
    .join("\n");
}

/** A button that holds up in Outlook too: a table cell with a link inside. */
export function emailButton(label: string, url: string, accent: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;"><tr>
<td style="background:${accent};border-radius:999px;">
<a href="${escapeHtml(url)}" style="display:inline-block;padding:13px 28px;font-family:${FONT};font-size:15px;font-weight:600;line-height:1.2;color:#ffffff;text-decoration:none;border-radius:999px;">${escapeHtml(label)}</a>
</td></tr></table>`;
}

export interface EmailLayoutInput {
  readonly brand: EmailBrand;
  /** The heading on the card; usually the subject. */
  readonly heading: string;
  /** Body HTML. Built by the caller or by textToEmailHtml; not escaped here. */
  readonly bodyHtml: string;
  /** Shown as the preview line in the inbox. */
  readonly preheader?: string;
}

/** The whole mail as an HTML document. */
export function renderEmailLayout({ brand, heading, bodyHtml, preheader }: EmailLayoutInput): string {
  const site = brand.siteUrl ? escapeHtml(brand.siteUrl) : null;
  const siteLabel = brand.siteUrl ? escapeHtml(brand.siteUrl.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "")) : null;
  const name = escapeHtml(brand.name);

  const mark = brand.logoUrl
    ? `<img src="${escapeHtml(brand.logoUrl)}" width="${brand.logoWidth ?? 140}" alt="${name}" style="display:block;border:0;outline:none;height:auto;max-width:100%;">`
    : `<span style="font-size:20px;font-weight:700;color:${INK};letter-spacing:-0.01em;">${name}</span>`;
  const logo = site ? `<a href="${site}" style="text-decoration:none;">${mark}</a>` : mark;

  const footer = [
    name ? `<strong style="color:${INK};font-weight:600;">${name}</strong>` : "",
    site && siteLabel ? `<a href="${site}" style="color:${MUTED};text-decoration:underline;">${siteLabel}</a>` : "",
  ].filter(Boolean).join("&nbsp;&nbsp;&middot;&nbsp;&nbsp;");

  // A button the caller built (an <a> with a background) takes the accent.
  const body = bodyHtml.replace(/(<a\b[^>]*style="[^"]*background(?:-color)?:\s*)#[0-9a-f]{3,6}/gi, `$1${brand.accent}`);

  return `<!DOCTYPE html>
<html lang="nl" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(heading)}</title>
<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;600;700&display=swap" rel="stylesheet">
</head>
<body style="margin:0;padding:0;background:${PAPER};-webkit-text-size-adjust:100%;">
${preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${PAPER};">${escapeHtml(preheader)}</div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${PAPER};">
  <tr><td align="center" style="padding:32px 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
      <tr><td style="padding:0 8px 24px;">${logo}</td></tr>
      <tr><td style="background:#ffffff;border:1px solid ${CARD_BORDER};border-radius:16px;padding:40px 40px 24px;font-family:${FONT};font-size:16px;line-height:1.6;color:${INK};">
        <h1 style="margin:0 0 20px;font-family:${FONT};font-size:24px;line-height:1.25;font-weight:700;color:${INK};">${escapeHtml(heading)}</h1>
        ${body}
      </td></tr>
      <tr><td style="padding:24px 8px 0;">
        <div style="height:3px;width:48px;background:${brand.rule};border-radius:2px;font-size:0;line-height:0;">&nbsp;</div>
      </td></tr>
      <tr><td style="padding:12px 8px 0;font-family:${FONT};font-size:13px;line-height:1.5;color:${MUTED};">${footer}</td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

/**
 * The HTML for a message: its own full document as it is, otherwise its HTML
 * fragment or its text inside the layout.
 */
export function emailHtmlFor(
  message: { readonly subject: string; readonly text: string; readonly html?: string },
  brand: EmailBrand,
): string {
  if (message.html && isFullEmailDocument(message.html)) return message.html;
  const bodyHtml = message.html?.trim() ? message.html : textToEmailHtml(message.text, brand);
  // The preview line skips a greeting ("Hallo Jan,"): the inbox shows the name already.
  const paras = message.text.trim().split(/\n\s*\n/);
  const rest = paras.length > 1 && /,\s*$/.test(paras[0] ?? "") ? paras.slice(1) : paras;
  const preheader = rest.join(" ").replace(/\s+/g, " ").trim().slice(0, 140);
  return renderEmailLayout({ brand, heading: message.subject, bodyHtml, preheader });
}
