/**
 * Stannp — print-and-post API client for ABM letters (fase 3). No platform
 * imports, `fetch` injectable: unit-tested in tests/abm/letters.test.ts.
 *
 * From the Stannp docs (api-eu1.stannp.com/v1):
 *   - auth: HTTP basic, the API key as user name, empty password;
 *   - POST letters/create with `file` (a URL to our PDF), `recipient[...]`,
 *     `test` (a sample PDF, nothing posted, no charge), `tags`, `clearzone`;
 *     header X-Idempotency-Key: a repeat returns the first answer with 409;
 *   - GET letters/get/{id}, POST letters/cancel (id), GET accounts/balance;
 *   - answers are {"success": true, "data": ...} or {"success": false, "error": "..."};
 *   - mailpiece statuses: printing, dispatched, local_delivery, delivered,
 *     returned, cancelled (and "test" for a test letter);
 *   - webhooks carry X-Stannp-Signature, an HMAC-SHA256 of the raw body.
 * The docs name the town field both recipient[city] and recipient[town]; both
 * are sent.
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import type { RecipientStatus } from "./campaign-store";

export const STANNP_BASE = "https://api-eu1.stannp.com/v1";

type Fetch = typeof fetch;

export interface StannpRecipient {
  firstName:  string;
  lastName:   string;
  company:    string;
  address1:   string;
  address2?:  string;
  city:       string;
  postcode:   string;
  /** ISO 3166-1 alpha-2. */
  country:    string;
}

export interface StannpLetter {
  id:      string;
  status:  string;
  /** Cost in cents of the account currency, null when not given. */
  costCents: number | null;
  /** Stannp's rendering of the letter (a test letter's sample PDF). */
  pdfUrl:  string | null;
}

export class StannpError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

function auth(apiKey: string): string {
  return "Basic " + Buffer.from(`${apiKey}:`).toString("base64");
}

/** "0.81" → 81; anything unreadable → null. */
export function costToCents(cost: unknown): number | null {
  const n = typeof cost === "number" ? cost : typeof cost === "string" ? Number(cost) : NaN;
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

async function call(
  f: Fetch, apiKey: string, method: "GET" | "POST", path: string,
  form?: URLSearchParams, extraHeaders: Record<string, string> = {},
): Promise<Record<string, unknown>> {
  const res = await f(`${STANNP_BASE}/${path}`, {
    method,
    headers: {
      authorization: auth(apiKey),
      accept:        "application/json",
      ...(form ? { "content-type": "application/x-www-form-urlencoded" } : {}),
      ...extraHeaders,
    },
    body: form?.toString(),
    signal: AbortSignal.timeout(30_000),
  });
  let body: Record<string, unknown> = {};
  try { body = (await res.json()) as Record<string, unknown>; } catch { /* not JSON */ }
  // 409 with the original body = an idempotent repeat: treat as the first answer.
  if ((res.ok || res.status === 409) && body.success !== false) return body;
  const msg = typeof body.error === "string" ? body.error : `Stannp answered HTTP ${res.status}`;
  throw new StannpError(msg, res.status);
}

function toLetter(data: unknown): StannpLetter {
  const d = (data ?? {}) as Record<string, unknown>;
  return {
    id:        String(d.id ?? ""),
    status:    String(d.status ?? ""),
    costCents: costToCents(d.cost),
    pdfUrl:    typeof d.pdf === "string" ? d.pdf : typeof d.pdf_file === "string" ? d.pdf_file : null,
  };
}

export async function stannpCreateLetter(args: {
  apiKey:         string;
  fileUrl:        string;
  recipient:      StannpRecipient;
  test:           boolean;
  tags?:          string[];
  idempotencyKey: string;
}, f: Fetch = fetch): Promise<StannpLetter> {
  const r = args.recipient;
  const form = new URLSearchParams();
  form.set("test", args.test ? "true" : "false");
  form.set("file", args.fileUrl);
  form.set("size", "A4");
  form.set("duplex", "false");
  // Stannp prints the address in the window itself; our PDF has it in the same place.
  form.set("clearzone", "true");
  form.set("recipient[firstname]", r.firstName);
  form.set("recipient[lastname]", r.lastName);
  form.set("recipient[company]", r.company);
  form.set("recipient[address1]", r.address1);
  if (r.address2) form.set("recipient[address2]", r.address2);
  form.set("recipient[city]", r.city);
  form.set("recipient[town]", r.city);
  form.set("recipient[postcode]", r.postcode);
  form.set("recipient[country]", r.country);
  if (args.tags?.length) form.set("tags", args.tags.map((t) => t.replace(/,/g, " ")).join(","));
  const body = await call(f, args.apiKey, "POST", "letters/create", form, { "x-idempotency-key": args.idempotencyKey });
  const letter = toLetter(body.data);
  if (!letter.id && !args.test) throw new StannpError("Stannp gave no letter id", 502);
  return letter;
}

export async function stannpGetLetter(apiKey: string, id: string, f: Fetch = fetch): Promise<StannpLetter> {
  const body = await call(f, apiKey, "GET", `letters/get/${encodeURIComponent(id)}`);
  return toLetter(body.data);
}

export async function stannpCancelLetter(apiKey: string, id: string, f: Fetch = fetch): Promise<boolean> {
  const form = new URLSearchParams({ id });
  const body = await call(f, apiKey, "POST", "letters/cancel", form);
  return body.data === 1 || body.data === true || body.success === true;
}

/** The balance as Stannp gives it, e.g. "100.00" (account currency). */
export async function stannpBalance(apiKey: string, f: Fetch = fetch): Promise<string> {
  const body = await call(f, apiKey, "GET", "accounts/balance");
  const d = (body.data ?? {}) as Record<string, unknown>;
  return String(d.balance ?? "");
}

/** Stannp's mailpiece status → our recipient status. Unknown → null (keep what we have). */
export function mapStannpStatus(status: string): RecipientStatus | null {
  switch (status.toLowerCase()) {
    case "received":
    case "accepted":
    case "pending":
    case "queued":         return "queued";
    case "printing":
    case "producing":      return "printing";
    case "dispatched":
    case "handed_over":
    case "local_delivery": return "dispatched";
    case "delivered":      return "delivered";
    case "returned":       return "returned";
    case "cancelled":      return "cancelled";
    default:               return null;
  }
}

/**
 * Check X-Stannp-Signature (HMAC-SHA256 of the raw body with the webhook
 * secret). The docs do not say hex or base64, so both are accepted. Constant-
 * time compare; a missing secret or header is a fail.
 */
export function verifyStannpSignature(rawBody: string, header: string | null, secret: string | null): boolean {
  if (!header || !secret) return false;
  const mac = createHmac("sha256", secret).update(rawBody, "utf8").digest();
  const given = header.trim().replace(/^sha256=/i, "");
  for (const expected of [mac.toString("hex"), mac.toString("base64")]) {
    const a = Buffer.from(given);
    const b = Buffer.from(expected);
    if (a.length === b.length && timingSafeEqual(a, b)) return true;
  }
  return false;
}
