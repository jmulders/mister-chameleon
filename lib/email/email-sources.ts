/**
 * Where a logged email came from, and the numbers per email on Content ›
 * Email (owner, 12 Dec 2026: "waar stel je in wanneer welke email wordt
 * verstuurd en waar zie je welke emails zijn verstuurd aan wie, wanneer").
 *
 * Pure: shared by the send log (email-log.ts), the page and the tests.
 * Migration 217 added email_sends.source. Older rows have none; for them the
 * source is read from the dedupe key each sender already used:
 *   batch:<campaign>          a campaign (send-adaptive-batch.ts)
 *   letter-followup:<id>      the letter follow-up (letter-results.ts)
 *   confirm:<id>              an adaptive form confirmation (forms route)
 *   <lead uuid>               the follow-up after a form (inbound-capture.ts)
 */

export const EMAIL_SOURCES = ["form_confirmation", "form_followup", "letter_followup", "campaign", "test"] as const;
export type EmailSource = (typeof EMAIL_SOURCES)[number];

export const EMAIL_SOURCE_LABELS: Record<EmailSource, string> = {
  form_confirmation: "Form confirmation",
  form_followup:     "Follow-up after a form",
  letter_followup:   "Letter follow-up",
  campaign:          "Campaign",
  test:              "Test",
};

export const EMAIL_STATUS_LABELS: Record<string, string> = {
  sent:    "Sent",
  failed:  "Failed",
  skipped: "Not sent",
  pending: "Sending",
};

/** Template key under which a plain (non-adaptive) form confirmation is logged. */
export function formConfirmationKey(formKey: string): string {
  return `${formKey}_confirmation`;
}

export function isEmailSource(v: unknown): v is EmailSource {
  return typeof v === "string" && (EMAIL_SOURCES as readonly string[]).includes(v);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SendRowLike {
  template_key: string;
  dedupe_key?:  string | null;
  source?:      string | null;
}

/** The source of a logged email, or null when an old row does not say. */
export function emailSourceOf(row: SendRowLike): EmailSource | null {
  if (isEmailSource(row.source)) return row.source;
  if (row.template_key.endsWith("_confirmation")) return "form_confirmation";
  const k = row.dedupe_key ?? "";
  if (k.startsWith("batch:"))           return "campaign";
  if (k.startsWith("letter-followup:")) return "letter_followup";
  if (k.startsWith("confirm:"))         return "form_confirmation";
  if (UUID_RE.test(k))                  return "form_followup";
  return null;
}

export interface SendStatsRow extends SendRowLike {
  status:     string;
  created_at: string;
}

export interface TemplateSendStats {
  sent:     number;
  failed:   number;
  skipped:  number;
  /** ISO time of the newest row with status sent, or null. */
  lastSent: string | null;
}

/** Group key of a log row: its source (or "unknown") and its template key. */
export function statsKey(source: EmailSource | null, templateKey: string): string {
  return `${source ?? "unknown"}|${templateKey}`;
}

/** Counts per source and template key (sent, failed, not sent) and when it last went out. */
export function summarizeSends(rows: readonly SendStatsRow[]): Record<string, TemplateSendStats> {
  const out: Record<string, TemplateSendStats> = {};
  for (const r of rows) {
    const s = (out[statsKey(emailSourceOf(r), r.template_key)] ??= { sent: 0, failed: 0, skipped: 0, lastSent: null });
    if (r.status === "sent") {
      s.sent++;
      if (!s.lastSent || r.created_at > s.lastSent) s.lastSent = r.created_at;
    } else if (r.status === "failed") s.failed++;
    else if (r.status === "skipped") s.skipped++;
  }
  return out;
}

/** The stats for one source, over the given template keys (all when omitted), added up. */
export function pickStats(
  stats: Readonly<Record<string, TemplateSendStats>>, source: EmailSource, templateKeys?: readonly string[],
): TemplateSendStats {
  const out: TemplateSendStats = { sent: 0, failed: 0, skipped: 0, lastSent: null };
  for (const [k, s] of Object.entries(stats)) {
    const [src, tpl] = [k.slice(0, k.indexOf("|")), k.slice(k.indexOf("|") + 1)];
    if (src !== source || (templateKeys && !templateKeys.includes(tpl))) continue;
    out.sent += s.sent; out.failed += s.failed; out.skipped += s.skipped;
    if (s.lastSent && (!out.lastSent || s.lastSent > out.lastSent)) out.lastSent = s.lastSent;
  }
  return out;
}
