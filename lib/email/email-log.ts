/**
 * The email send log (email_sends): writing a row for every email the
 * platform sends to a tenant's contacts, and reading it back for Content ›
 * Email (the "Sent" tab and the numbers on "When").
 *
 * source and lead_id came with migration 217. Until that has run on a
 * database, an insert that names them fails on the missing column; it is then
 * retried without them, so sending never depends on the migration.
 */

import "server-only";

import { getDb } from "@/data/db";
import { logger } from "@/lib/logger";
import { summarizeSends, type EmailSource, type SendStatsRow, type TemplateSendStats } from "./email-sources";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function db(): any { return getDb() as any; }

export interface EmailSendRow {
  tenantId:    string;
  templateKey: string;
  recipient:   string;
  status:      "pending" | "sent" | "failed" | "skipped";
  subject?:    string | null;
  error?:      string | null;
  dedupeKey?:  string | null;
  source?:     EmailSource;
  leadId?:     string | null;
}

/** Postgres "undefined column" or PostgREST "column not in schema cache". */
function missingColumn(error: { code?: string; message?: string } | null | undefined): boolean {
  return !!error && (error.code === "42703" || error.code === "PGRST204" || /column .* (does not exist|schema cache)/i.test(error.message ?? ""));
}

function toDb(r: EmailSendRow, withNew: boolean): Record<string, unknown> {
  const row: Record<string, unknown> = {
    tenant_id: r.tenantId, template_key: r.templateKey, recipient_email: r.recipient,
    status: r.status, subject: r.subject ?? null, error: r.error ?? null,
  };
  if (r.dedupeKey) row.dedupe_key = r.dedupeKey;
  if (withNew) { row.source = r.source ?? null; row.lead_id = r.leadId ?? null; }
  return row;
}

async function insertRow(r: EmailSendRow): Promise<{ code?: string; message?: string } | null> {
  const first = await db().from("email_sends").insert(toDb(r, true));
  if (!missingColumn(first.error)) return first.error ?? null;
  const retry = await db().from("email_sends").insert(toDb(r, false));
  return retry.error ?? null;
}

/**
 * Reserve a send by its dedupe key before sending. "duplicate" when this
 * (tenant, template, recipient, key) was already reserved: the caller skips.
 */
export async function reserveEmailSend(r: EmailSendRow & { dedupeKey: string }): Promise<"reserved" | "duplicate"> {
  try {
    const error = await insertRow({ ...r, status: "pending" });
    // Any failure skips, as before: a send that cannot be reserved must not go out twice.
    return error ? "duplicate" : "reserved";
  } catch {
    return "duplicate";
  }
}

/** Write the outcome of a send. With a dedupe key, the reserved row is updated. Never throws. */
export async function logEmailSend(r: EmailSendRow): Promise<void> {
  try {
    if (r.dedupeKey) {
      await db().from("email_sends")
        .update({ status: r.status, error: r.error ?? null, subject: r.subject ?? null })
        .eq("tenant_id", r.tenantId).eq("template_key", r.templateKey)
        .eq("recipient_email", r.recipient).eq("dedupe_key", r.dedupeKey);
      return;
    }
    const error = await insertRow(r);
    if (error) logger.debug("[email] log insert failed", { error: error.message });
  } catch (e) {
    logger.debug("[email] logEmailSend failed", { error: String(e) });
  }
}

// ── Reading ──────────────────────────────────────────────────────────────────

export interface LoggedEmail {
  id:          string;
  createdAt:   string;
  templateKey: string;
  recipient:   string;
  subject:     string | null;
  status:      string;
  error:       string | null;
  dedupeKey:   string | null;
  source:      string | null;
}

export interface EmailLogFilter {
  templateKey?: string;
  status?:      string;
  /** Part of the recipient address. */
  q?:           string;
  page?:        number;
  pageSize?:    number;
}

export interface EmailLogPage {
  rows:     LoggedEmail[];
  total:    number;
  page:     number;
  pageSize: number;
}

/** One page of the log, newest first. */
export async function listEmailSends(tenantId: string, f: EmailLogFilter = {}): Promise<EmailLogPage> {
  const pageSize = Math.min(Math.max(f.pageSize ?? 25, 1), 100);
  const page     = Math.max(f.page ?? 0, 0);
  const run = async (withSource: boolean) => {
    let q = db().from("email_sends")
      .select(`id, created_at, template_key, recipient_email, subject, status, error, dedupe_key${withSource ? ", source" : ""}`, { count: "exact" })
      .eq("tenant_id", tenantId);
    if (f.templateKey) q = q.eq("template_key", f.templateKey);
    if (f.status)      q = q.eq("status", f.status);
    const needle = (f.q ?? "").trim().toLowerCase().replace(/[%_,()]/g, "");
    if (needle)        q = q.ilike("recipient_email", `%${needle}%`);
    return q.order("created_at", { ascending: false }).range(page * pageSize, page * pageSize + pageSize - 1);
  };
  let res = await run(true);
  if (missingColumn(res.error)) res = await run(false);
  if (res.error) throw new Error(res.error.message ?? "Could not read the email log.");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows: LoggedEmail[] = (res.data ?? []).map((r: any) => ({
    id: r.id, createdAt: r.created_at, templateKey: r.template_key, recipient: r.recipient_email,
    subject: r.subject ?? null, status: r.status, error: r.error ?? null,
    dedupeKey: r.dedupe_key ?? null, source: r.source ?? null,
  }));
  return { rows, total: res.count ?? rows.length, page, pageSize };
}

/** Sent, failed and not sent per source and template key (statsKey) over the last `days` days. Best-effort: {} on failure. */
export async function emailSendStats(tenantId: string, days = 30): Promise<Record<string, TemplateSendStats>> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  try {
    const { data, error } = await db().from("email_sends")
      .select("template_key, dedupe_key, status, created_at, source")
      .eq("tenant_id", tenantId).gte("created_at", since)
      .order("created_at", { ascending: false }).limit(5000);
    if (error) {
      // Before migration 217 there is no source column: derive it from dedupe_key.
      const old = await db().from("email_sends").select("template_key, dedupe_key, status, created_at")
        .eq("tenant_id", tenantId).gte("created_at", since).order("created_at", { ascending: false }).limit(5000);
      return old.error ? {} : summarizeSends((old.data ?? []) as SendStatsRow[]);
    }
    return summarizeSends((data ?? []) as SendStatsRow[]);
  } catch {
    return {};
  }
}
