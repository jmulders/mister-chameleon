/**
 * Job alerts: the tables (migration 204). Server-only, service role.
 *
 * An address is stored encrypted (lib/email-crypto). email_hash is an HMAC of
 * the lowercase address, so a second sign-up finds the first without
 * decrypting. The unsubscribe token is random and carries no personal data.
 */
import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { getDb } from "@/data/db";
import { encryptSecret, decryptSecret } from "@/lib/email-crypto";
import { normaliseField, type JobAlertField } from "./core";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function db(): any { return getDb() as any; }

export function emailHash(email: string): string {
  const key = process.env.EMAIL_ENCRYPTION_KEY || "mc-job-alert-hash";
  return createHmac("sha256", key).update(email.trim().toLowerCase()).digest("hex");
}

export interface JobAlertSubscription {
  id:    string;
  email: string;
  field: JobAlertField;
  token: string;
}

/**
 * Sign an address up, or update its field when it is already signed up.
 * Returns false when the address is not usable or the write failed.
 */
export async function subscribeJobAlert(tenantId: string, email: string, field: unknown): Promise<boolean> {
  const address = email.trim().toLowerCase();
  if (!tenantId || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return false;
  const { error } = await db().from("job_alert_subscriptions").upsert({
    tenant_id:       tenantId,
    email_hash:      emailHash(address),
    email_encrypted: encryptSecret(address),
    field:           normaliseField(field),
    token:           randomBytes(24).toString("base64url"),
    updated_at:      new Date().toISOString(),
  }, { onConflict: "tenant_id,email_hash" });
  return !error;
}

/** Whether a token belongs to a subscription (for the unsubscribe page). */
export async function jobAlertTokenExists(token: string): Promise<boolean> {
  if (!token || token.length > 64) return false;
  const { data } = await db().from("job_alert_subscriptions").select("id").eq("token", token).maybeSingle();
  return !!data;
}

/** Unsubscribe: the row is deleted, and with it its sends. */
export async function unsubscribeJobAlert(token: string): Promise<boolean> {
  if (!token || token.length > 64) return false;
  const { data, error } = await db().from("job_alert_subscriptions").delete().eq("token", token).select("id");
  return !error && Array.isArray(data) && data.length > 0;
}

/** Tenants with at least one subscriber. */
export async function tenantsWithJobAlerts(): Promise<string[]> {
  const { data } = await db().from("job_alert_subscriptions").select("tenant_id").limit(5000);
  return [...new Set(((data ?? []) as { tenant_id: string }[]).map((r) => r.tenant_id))];
}

export async function listJobAlertSubscriptions(tenantId: string): Promise<JobAlertSubscription[]> {
  const { data } = await db().from("job_alert_subscriptions")
    .select("id, email_encrypted, field, token").eq("tenant_id", tenantId).limit(5000);
  const out: JobAlertSubscription[] = [];
  for (const r of (data ?? []) as { id: string; email_encrypted: string; field: string; token: string }[]) {
    try {
      out.push({ id: r.id, email: decryptSecret(r.email_encrypted), field: normaliseField(r.field), token: r.token });
    } catch { /* an address that no longer decrypts is skipped */ }
  }
  return out;
}

export interface TrackedVacancy { vacancy_id: string; baseline: boolean; done_at: string | null }

export async function listTrackedVacancies(tenantId: string): Promise<TrackedVacancy[]> {
  const { data } = await db().from("job_alert_vacancies")
    .select("vacancy_id, baseline, done_at").eq("tenant_id", tenantId).limit(5000);
  return (data ?? []) as TrackedVacancy[];
}

export async function trackVacancies(tenantId: string, rows: { id: string; title: string }[], baseline: boolean): Promise<void> {
  if (rows.length === 0) return;
  const now = new Date().toISOString();
  await db().from("job_alert_vacancies").upsert(
    rows.map((r) => ({ tenant_id: tenantId, vacancy_id: r.id, title: r.title, baseline, done_at: baseline ? now : null })),
    { onConflict: "tenant_id,vacancy_id", ignoreDuplicates: true },
  );
}

export async function markVacancyDone(tenantId: string, vacancyId: string): Promise<void> {
  await db().from("job_alert_vacancies").update({ done_at: new Date().toISOString() })
    .eq("tenant_id", tenantId).eq("vacancy_id", vacancyId);
}

export async function listSentSubscriptionIds(tenantId: string, vacancyId: string): Promise<Set<string>> {
  const { data } = await db().from("job_alert_sends").select("subscription_id")
    .eq("tenant_id", tenantId).eq("vacancy_id", vacancyId).limit(5000);
  return new Set(((data ?? []) as { subscription_id: string }[]).map((r) => r.subscription_id));
}

export async function recordSend(tenantId: string, vacancyId: string, subscriptionId: string): Promise<void> {
  await db().from("job_alert_sends").upsert(
    { tenant_id: tenantId, vacancy_id: vacancyId, subscription_id: subscriptionId },
    { onConflict: "tenant_id,vacancy_id,subscription_id", ignoreDuplicates: true },
  );
}
