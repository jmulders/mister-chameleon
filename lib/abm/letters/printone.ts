/**
 * ABM letters — Print.one client (print.one, Dutch print-and-mail API, v3).
 * Pure apart from fetch, which is injectable for the tests.
 *
 * How Print.one works (docs.print.one/v3): a campaign (made in the Print.one
 * app) holds designs; a design is handlebars HTML per page in a format such as
 * LETTER_A4. Each letter is an item of the campaign: a recipient address plus
 * merge variables. An item can be a draft first (free, with a PDF preview) and
 * be sent or cancelled later. Auth: header x-api-key.
 *
 * Our letter goes as one design (letterDesignHtml) whose texts and QR code
 * come in as merge variables per item, so a change of text never needs a new
 * design. The QR code travels as a PNG data URI: Print.one's renderer never
 * has to fetch it from our site (the Vercel firewall may challenge bots).
 */

import type { ResolvedLetterStyle } from "./letter-design";

export const PRINTONE_BASE = "https://api.print.one";

/** Bump when letterDesignHtml changes: the design in Print.one is then replaced. */
export const PRINTONE_DESIGN_VERSION = 3;

export type Fetch = typeof fetch;

export class PrintoneError extends Error {
  constructor(readonly status: number, message: string, readonly code: number | null = null) {
    super(message);
    this.name = "PrintoneError";
  }
}

async function call<T>(key: string, method: string, path: string, body: unknown, f: Fetch): Promise<T> {
  const res = await f(`${PRINTONE_BASE}${path}`, {
    method,
    headers: { "x-api-key": key, accept: "application/json", ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let json: unknown = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!res.ok) throw printoneErrorFrom(res.status, json);
  // v3 wraps payloads in { data }.
  return ((json as { data?: unknown } | null)?.data ?? json) as T;
}

/**
 * The error of a failed answer. A "combined" error (e.g. 10003 "Could not
 * create order") carries the real causes in `errors` ([{ message, code }]):
 * those go into the message, since "Could not create order" alone says nothing.
 */
export function printoneErrorFrom(status: number, json: unknown): PrintoneError {
  const j = (json ?? {}) as { message?: unknown; code?: unknown; errors?: unknown; error?: { message?: unknown; code?: unknown } };
  const top = typeof j.message === "string" ? j.message : typeof j.error?.message === "string" ? j.error.message
    : Array.isArray(j.message) ? (j.message as unknown[]).join(", ") : `HTTP ${status}`;
  const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : null);
  const causes = Array.isArray(j.errors)
    ? (j.errors as Record<string, unknown>[]).map((e) => {
        const m = typeof e?.message === "string" ? e.message : null;
        const field = typeof e?.property === "string" ? e.property : typeof e?.field === "string" ? e.field : null;
        return m ? (field && !m.includes(field) ? `${field}: ${m}` : m) : null;
      }).filter((m): m is string => !!m)
    : [];
  const msg = causes.length ? `${top}: ${[...new Set(causes)].slice(0, 4).join("; ")}` : top;
  return new PrintoneError(status, msg, num(j.code) ?? num(j.error?.code));
}

export interface PrintoneCampaign {
  id:     string;
  name:   string;
  status: string;
  /** The product for the Netherlands (e.g. LETTER_A4), or null when unknown. */
  nlProduct: string | null;
}

function campaignOf(c: Record<string, unknown>): PrintoneCampaign {
  const dests = Array.isArray(c.destinations) ? (c.destinations as Record<string, unknown>[]) : [];
  const nl = dests.find((d) => {
    const dest = d.destination;
    return Array.isArray(dest) ? dest.includes("NETHERLANDS") : dest === "NETHERLANDS";
  });
  return { id: String(c.id), name: String(c.name ?? c.id), status: String(c.status ?? ""), nlProduct: nl && typeof nl.product === "string" ? nl.product : null };
}

/** A campaign we can send our letters to: a letter for the Netherlands, not archived. */
export function printoneCampaignProblem(c: PrintoneCampaign): string | null {
  if (c.status === "archived" || c.status === "completed") return "This Print.one campaign is closed. Pick another one.";
  if (c.nlProduct && c.nlProduct !== "LETTER_A4") return `This Print.one campaign sends ${c.nlProduct} to the Netherlands. Pick a campaign with the product Letter A4.`;
  return null;
}

/** The account's campaigns (also proves the key works). */
export async function printoneListCampaigns(key: string, f: Fetch = fetch): Promise<PrintoneCampaign[]> {
  const data = await call<unknown>(key, "GET", "/v3/campaigns", undefined, f);
  const list = Array.isArray(data) ? data : Array.isArray((data as { data?: unknown })?.data) ? (data as { data: unknown[] }).data : [];
  return (list as Record<string, unknown>[]).map(campaignOf);
}

export async function printoneGetCampaign(key: string, campaignId: string, f: Fetch = fetch): Promise<PrintoneCampaign> {
  return campaignOf(await call<Record<string, unknown>>(key, "GET", `/v3/campaigns/${encodeURIComponent(campaignId)}`, undefined, f));
}

/** Add our letter design (LETTER_A4) to a campaign as its default; returns the design id. */
export async function printoneCreateLetterDesign(key: string, campaignId: string, f: Fetch = fetch): Promise<string> {
  const d = await call<Record<string, unknown>>(key, "POST", `/v3/campaigns/${encodeURIComponent(campaignId)}/designs/NETHERLANDS`, {
    name:    `Mister Chameleon brief v${PRINTONE_DESIGN_VERSION}`,
    format:  "LETTER_A4",
    labels:  ["mister-chameleon"],
    options: { doubleSided: false },
    pages:   [{ content: letterDesignHtml() }],
    default: true,
  }, f);
  return String(d.id ?? d.templateId ?? "");
}

export interface PrintoneRecipient {
  name:         string;
  address:      string;
  addressLine2?: string;
  postalCode:   string;
  city:         string;
  country:      string;
}

export interface PrintoneItem { id: string; status: string; friendlyStatus: string }

function itemOf(r: Record<string, unknown>): PrintoneItem {
  return { id: String(r.id), status: String(r.status ?? ""), friendlyStatus: String(r.friendlyStatus ?? "") };
}

/** One letter: an item of the campaign. `draft` = not printed, free, with a PDF preview. */
export async function printoneAddItem(
  key: string, campaignId: string, item: { recipient: PrintoneRecipient; mergeVariables: Record<string, string>; draft: boolean }, f: Fetch = fetch,
): Promise<PrintoneItem> {
  return itemOf(await call<Record<string, unknown>>(key, "POST", `/v3/campaigns/${encodeURIComponent(campaignId)}/items`, item, f));
}

export async function printoneGetItem(key: string, campaignId: string, itemId: string, f: Fetch = fetch): Promise<PrintoneItem> {
  return itemOf(await call<Record<string, unknown>>(key, "GET", `/v3/campaigns/${encodeURIComponent(campaignId)}/items/${encodeURIComponent(itemId)}`, undefined, f));
}

export async function printoneCancelItem(key: string, campaignId: string, itemId: string, f: Fetch = fetch): Promise<void> {
  await call<unknown>(key, "POST", `/v3/campaigns/${encodeURIComponent(campaignId)}/items/${encodeURIComponent(itemId)}/cancel`, {}, f);
}

/**
 * A PDF preview of the campaign's default design for one recipient and its
 * merge variables, without creating an item (POST /v3/campaigns/{id}/designs/preview
 * gives a link, GET on it gives the PDF). This is the free test letter: no
 * order, no draft. Returns Print.one's warnings too.
 */
export async function printoneDesignPreview(
  key: string, campaignId: string, input: { recipient: PrintoneRecipient; mergeVariables: Record<string, string> }, f: Fetch = fetch,
): Promise<{ pdf: Uint8Array; warnings: string[] }> {
  const d = await call<{ url?: string; warnings?: unknown }>(key, "POST", `/v3/campaigns/${encodeURIComponent(campaignId)}/designs/preview?asImages=false`, input, f);
  if (!d?.url) throw new PrintoneError(502, "Print.one gave no preview link");
  const warnings = Array.isArray(d.warnings) ? (d.warnings as unknown[]).map(String) : typeof d.warnings === "string" && d.warnings ? [d.warnings] : [];
  let last: PrintoneError | null = null;
  // The preview may need a moment to render.
  for (let i = 0; i < 5; i++) {
    const res = await f(d.url, { headers: { "x-api-key": key, accept: "application/pdf" } });
    if (res.ok && !(res.headers.get("content-type") ?? "").includes("application/json")) {
      return { pdf: new Uint8Array(await res.arrayBuffer()), warnings };
    }
    last = res.ok ? new PrintoneError(502, "Preview not ready yet") : printoneErrorFrom(res.status, await res.json().catch(() => null));
    if (res.status !== 202 && res.status !== 404 && res.ok === false && res.status !== 409) break;
    if (i < 4) await new Promise((r) => setTimeout(r, 1500));
  }
  throw last ?? new PrintoneError(502, "Preview not ready yet");
}

/** The PDF preview of an item (drafts too). */
export async function printoneItemPreview(key: string, campaignId: string, itemId: string, f: Fetch = fetch): Promise<Uint8Array> {
  const res = await f(`${PRINTONE_BASE}/v3/campaigns/${encodeURIComponent(campaignId)}/items/${encodeURIComponent(itemId)}/preview`, {
    headers: { "x-api-key": key, accept: "application/pdf" },
  });
  if (!res.ok) throw new PrintoneError(res.status, `Preview failed (HTTP ${res.status})`);
  const type = res.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    // Some APIs answer with a link to the file instead of the file.
    const j = await res.json() as { data?: { url?: string }; url?: string };
    const url = j.data?.url ?? j.url;
    if (!url) throw new PrintoneError(502, "Preview not ready yet");
    const file = await f(url);
    if (!file.ok) throw new PrintoneError(file.status, "Preview not ready yet");
    return new Uint8Array(await file.arrayBuffer());
  }
  return new Uint8Array(await res.arrayBuffer());
}

/**
 * Print.one's status in words to ours. The API documents status as free text,
 * so this reads keywords; anything unknown keeps the letter where it is.
 */
export function mapPrintoneStatus(status: string, friendlyStatus = ""): "queued" | "printing" | "dispatched" | "delivered" | "cancelled" | "failed" | null {
  const s = `${status} ${friendlyStatus}`.toLowerCase();
  if (/cancel/.test(s)) return "cancelled";
  if (/fail|error|reject|undeliver/.test(s)) return "failed";
  if (/deliver/.test(s)) return "delivered";
  if (/sent|shipped|dispatch|posted|verzonden|onderweg/.test(s)) return "dispatched";
  if (/print|produc/.test(s)) return "printing";
  if (/creat|schedul|process|queue|waiting|pending/.test(s)) return "queued";
  return null;
}

// ── The letter design ────────────────────────────────────────────────────────

/** The merge variables of one letter (all text; the renderer escapes them). */
export interface LetterMergeVariables {
  [k: string]: string;
  sender:     string;
  date:       string;
  headline:   string;
  salutation: string;
  body:       string;
  closing:    string;
  signature:  string;
  qrImage:    string;
  qrCaption:  string;
  privacy:    string;
  /** The look (letter-design.ts): "plain", "brand" or "letterhead", used as a class. */
  look:        string;
  logo:        string;
  background:  string;
  accent:      string;
  bodyFont:    string;
  headingFont: string;
  fontHref:    string;
  footer:      string;
  /** How far the QR code, footer and privacy line move up, in vw (a letterhead's own footer). */
  lift:        string;
}

/** A length in mm as a share of the page width (A4: 210 mm = 100vw), so the design scales to any render size. */
function mm(x: number): string { return `${+(x / 2.1).toFixed(3)}vw`; }
/** A font size in pt, the same way (1 pt = 0.3528 mm). */
function pt(x: number): string { return mm(x * 0.3528); }

/**
 * Our letter as a Print.one design: the same layout as the preview (DIN 5008
 * form B), without the address block: Print.one prints the recipient, the
 * return address and the franking itself, in the window area on the left
 * (about 52 to 76 mm from the top). Every text is a {{variable}} (escaped by
 * handlebars); line breaks stay through white-space: pre-line. The QR code is
 * an image from qrImage.
 *
 * Every size is in vw, a share of the page width: Print.one renders on a far
 * larger pixel grid than a browser, so mm and pt came out at about a third of
 * their size in the first real test (11 December 2026). The page is 100vw by
 * 141.43vw (A4).
 *
 * The look (letter-design.ts) is in the merge variables too, so one design
 * serves every tenant (also Mister Chameleon print): the class {{look}}, the
 * colour and fonts as CSS variables, the logo and letterhead as images (an
 * empty src is hidden), the footer (hidden when empty).
 */
export function letterDesignHtml(): string {
  return `<link rel="stylesheet" href="{{fontHref}}">
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  .mc { position: relative; width: 100vw; height: ${mm(297)}; overflow: hidden; font-family: var(--body-font, Helvetica, Arial, sans-serif); font-size: ${pt(10.5)}; line-height: 1.45; color: #1a1a1a; }
  .mc img[src=""] { display: none; }
  .mc .bg { position: absolute; top: 0; left: 0; width: 100vw; height: ${mm(297)}; object-fit: cover; }
  .mc .logo { position: absolute; top: ${mm(15)}; left: ${mm(20)}; width: ${mm(60)}; height: ${mm(18)}; object-fit: contain; object-position: left center; }
  .mc .pre { white-space: pre-line; }
  .mc .sender { position: absolute; top: ${mm(18)}; right: ${mm(20)}; width: ${mm(70)}; text-align: right; font-size: ${pt(8.5)}; color: #555; }
  .mc .date { position: absolute; top: ${mm(98)}; left: ${mm(25)}; font-size: ${pt(9.5)}; color: #555; }
  .mc .content { position: absolute; top: ${mm(108)}; left: ${mm(25)}; right: ${mm(20)}; }
  .mc h1 { font-family: var(--heading-font, inherit); color: var(--accent, #1a1a1a); font-size: ${pt(15)}; line-height: 1.25; margin: 0 0 ${mm(6)}; }
  .mc.brand h1::after { content: ""; display: block; width: ${mm(14)}; height: ${mm(0.8)}; margin-top: ${mm(3)}; background: var(--accent); }
  .mc p { margin: 0 0 ${mm(3.5)}; }
  .mc .closing { margin-top: ${mm(5)}; }
  .mc .qr { position: absolute; bottom: calc(${mm(30)} + var(--lift, 0vw)); right: ${mm(20)}; width: ${mm(42)}; text-align: center; font-size: ${pt(8)}; color: #333; }
  .mc .qr img { width: ${mm(32)}; height: ${mm(32)}; display: block; margin: 0 auto ${mm(2)}; }
  .mc.brand .qr { border: ${mm(0.4)} solid var(--accent); border-radius: ${mm(3)}; padding: ${mm(2)} ${mm(2)} ${mm(2.5)}; }
  .mc .footer { position: absolute; bottom: calc(${mm(21)} + var(--lift, 0vw)); left: ${mm(25)}; right: ${mm(20)}; padding-top: ${mm(1.5)}; border-top: ${mm(0.3)} solid var(--accent); font-size: ${pt(7.5)}; color: #555; }
  .mc .footer:empty { display: none; }
  .mc .privacy { position: absolute; bottom: calc(${mm(10)} + var(--lift, 0vw)); left: ${mm(25)}; right: ${mm(20)}; font-size: ${pt(7)}; color: #777; line-height: 1.35; }
</style>
<div class="mc {{look}}" style="--accent: {{accent}}; --body-font: {{bodyFont}}; --heading-font: {{headingFont}}; --lift: {{lift}};">
  <img class="bg" src="{{background}}" alt="">
  <img class="logo" src="{{logo}}" alt="">
  <div class="sender pre">{{sender}}</div>
  <div class="date">{{date}}</div>
  <div class="content">
    <h1>{{headline}}</h1>
    <p>{{salutation}}</p>
    <p class="pre">{{body}}</p>
    <p class="closing pre">{{closing}}

{{signature}}</p>
  </div>
  <div class="qr"><img src="{{qrImage}}" alt="QR">{{qrCaption}}</div>
  <div class="footer">{{footer}}</div>
  <div class="privacy">{{privacy}}</div>
</div>`;
}

/** The merge variables of one letter. Pure. */
export function letterMergeVariables(args: {
  texts:    { headline: string; salutation: string; body: string; closing: string; qrCaption: string };
  sender:   string;
  signature: string;
  privacy:  string;
  date:     string;
  qrImage:  string;
  style:    ResolvedLetterStyle;
}): LetterMergeVariables {
  return {
    sender:     args.sender.trim(),
    date:       args.date,
    headline:   args.texts.headline,
    salutation: args.texts.salutation,
    body:       args.texts.body,
    closing:    args.texts.closing,
    signature:  args.signature.trim(),
    qrImage:    args.qrImage,
    qrCaption:  args.texts.qrCaption,
    privacy:    args.privacy,
    look:        args.style.mode,
    logo:        args.style.logo,
    background:  args.style.background,
    accent:      args.style.accent,
    bodyFont:    args.style.bodyFont,
    headingFont: args.style.headingFont,
    fontHref:    args.style.fontHref,
    footer:      args.style.footer,
    lift:        mm(args.style.liftMm),
  };
}

/**
 * The recipient for Print.one from a lead and its address. Dutch business
 * style: the company on the name line, the person as "t.a.v." below it.
 */
export function printoneRecipientOf(
  profile: { company?: string | null; name?: string | null; firstName?: string | null },
  address: { street: string; postalCode: string; city: string; country: string },
): PrintoneRecipient {
  const person  = (profile.name || profile.firstName || "").trim();
  const company = (profile.company ?? "").trim();
  return {
    name:       company || person,
    ...(company && person ? { addressLine2: `t.a.v. ${person}` } : {}),
    address:    address.street,
    postalCode: address.postalCode,
    city:       address.city,
    country:    address.country || "NL",
  };
}
