/**
 * Job alerts: the daily run. Called by /api/cron/job-alerts (part of the
 * daily cron).
 *
 * Per tenant with subscribers:
 *   1. read the vacancies from the tenant's Statamic CMS, past the cache;
 *   2. the first time, mark every vacancy that is already there as seen and
 *      send nothing for it (a sentinel row remembers that the baseline is done,
 *      also for a tenant without vacancies);
 *   3. track each new open vacancy and send it to the subscribers whose field
 *      matches, one send row per subscriber, so nobody gets it twice and a run
 *      that stops halfway goes on the next day;
 *   4. a vacancy is done when everyone it matches has it.
 *
 * Stops when its time or mail budget is spent; the next run continues.
 */
import "server-only";
import { StatamicClient } from "@/cms/providers/statamic-client";
import { getPlatformStatamicSettings } from "@/platform/platform-store";
import { getTenantById } from "@/tenant/server";
import { emailBrandForTenant } from "@/lib/email/layout";
import { resolveEmailConfig } from "@/lib/config";
import { sendMail, resolveTransportConfig } from "@/forms/mail-transport";
import { serverEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import type { TenantSettings } from "@/tenant/types";
import { vacancyFromEntry, isVacancyOpen, matchesField, buildJobAlertEmail, type AlertVacancy } from "./core";
import {
  tenantsWithJobAlerts, listJobAlertSubscriptions, listTrackedVacancies, trackVacancies,
  markVacancyDone, listSentSubscriptionIds, recordSend,
} from "./store";

/** Remembers that a tenant's baseline was taken, also when it had no vacancies. */
export const BASELINE_SENTINEL = "__baseline__";

export interface JobAlertRunResult {
  tenants:  number;
  newVacancies: number;
  sent:     number;
  failed:   number;
  stopped:  boolean;
  errors:   string[];
}

function siteBase(tenant: TenantSettings): string {
  const dom = tenant.primaryDomain?.trim();
  if (dom) return /^https?:\/\//.test(dom) ? dom.replace(/\/$/, "") : `https://${dom}`;
  return (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");
}

async function readVacancies(tenant: TenantSettings): Promise<AlertVacancy[] | null> {
  const platform = await getPlatformStatamicSettings();
  const baseUrl =
    (tenant.cms as { statamicBaseUrl?: string } | undefined)?.statamicBaseUrl?.trim() ||
    (platform.ok ? platform.data.baseUrl?.trim() : "") || "";
  if (!baseUrl) return null;
  const client = new StatamicClient(baseUrl, (platform.ok ? platform.data.apiKey?.trim() : undefined) || undefined);
  const entries = await client.fetchAll<Record<string, unknown>>("vacancies", 500, { fresh: true });
  return entries
    .map((e) => vacancyFromEntry(e as unknown as Record<string, unknown>))
    .filter((v): v is AlertVacancy => v !== null);
}

export async function runJobAlerts(opts: { budgetMs?: number; maxEmails?: number; now?: Date } = {}): Promise<JobAlertRunResult> {
  const started = Date.now();
  const budgetMs = opts.budgetMs ?? 20_000;
  const maxEmails = opts.maxEmails ?? 150;
  const now = opts.now ?? new Date();
  const result: JobAlertRunResult = { tenants: 0, newVacancies: 0, sent: 0, failed: 0, stopped: false, errors: [] };
  const outOfBudget = () => Date.now() - started > budgetMs || result.sent + result.failed >= maxEmails;

  for (const tenantId of await tenantsWithJobAlerts()) {
    if (outOfBudget()) { result.stopped = true; break; }
    result.tenants++;
    try {
      const tenant = await getTenantById(tenantId);
      if (!tenant) continue;
      const vacancies = await readVacancies(tenant);
      if (!vacancies) { result.errors.push(`${tenantId}: no CMS address`); continue; }
      const open = vacancies.filter((v) => isVacancyOpen(v, now));

      const tracked = await listTrackedVacancies(tenantId);
      if (!tracked.some((t) => t.vacancy_id === BASELINE_SENTINEL)) {
        await trackVacancies(tenantId, [{ id: BASELINE_SENTINEL, title: "" }, ...vacancies.map((v) => ({ id: v.id, title: v.title }))], true);
        continue;
      }

      const known = new Set(tracked.map((t) => t.vacancy_id));
      const fresh = open.filter((v) => !known.has(v.id));
      result.newVacancies += fresh.length;
      await trackVacancies(tenantId, fresh.map((v) => ({ id: v.id, title: v.title })), false);

      const pendingIds = new Set([
        ...fresh.map((v) => v.id),
        ...tracked.filter((t) => !t.baseline && !t.done_at).map((t) => t.vacancy_id),
      ]);
      const pending = open.filter((v) => pendingIds.has(v.id));
      if (pending.length === 0) continue;

      const subs = await listJobAlertSubscriptions(tenantId);
      const email = await resolveEmailConfig(tenantId);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const transport = resolveTransportConfig(email.layers.tenant as any ?? null, email.layers.platform as any ?? null);
      const { fromName, fromEmail } = email.config;
      const from = fromEmail
        ? (fromName?.trim() ? `${fromName} <${fromEmail}>` : fromEmail)
        : serverEnv.email.fromAddress ?? "noreply@example.com";
      const base = siteBase(tenant);
      const siteName = tenant.name?.trim() || fromName?.trim() || "ons";
      const brand = emailBrandForTenant(tenant);

      for (const v of pending) {
        if (outOfBudget()) { result.stopped = true; break; }
        const sent = await listSentSubscriptionIds(tenantId, v.id);
        const targets = subs.filter((s) => matchesField(s.field, v.field) && !sent.has(s.id));
        let complete = true;
        for (const s of targets) {
          if (outOfBudget()) { result.stopped = true; complete = false; break; }
          const mail = buildJobAlertEmail({
            siteName,
            vacancy:        v,
            vacancyUrl:     `${base}/vacancies/${encodeURIComponent(v.slug)}`,
            unsubscribeUrl: `${base}/api/job-alert/unsubscribe?token=${encodeURIComponent(s.token)}`,
          });
          const res = await sendMail({ from, to: [s.email], subject: mail.subject, text: mail.text, brand }, transport);
          if (res.ok) { await recordSend(tenantId, v.id, s.id); result.sent++; }
          else { result.failed++; complete = false; }
        }
        if (complete) await markVacancyDone(tenantId, v.id);
      }
    } catch (err) {
      result.errors.push(`${tenantId}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (result.errors.length) logger.warn("[job-alerts] run had errors", { errors: result.errors.slice(0, 5) });
  return result;
}
