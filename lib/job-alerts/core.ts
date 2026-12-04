/**
 * Job alerts: the rules, without I/O.
 *
 * Which vacancies count as open, which subscribers a vacancy goes to, and
 * the email itself. The store (./store.ts) and the run (./run.ts) do the I/O.
 */

import { vacancyPath } from "@/lib/page-path";

/** The fields of work of a werken-bij section; "all" is every field. */
export const JOB_ALERT_FIELDS = ["all", "product-development", "marketing-strategy", "customer-success"] as const;
export type JobAlertField = (typeof JOB_ALERT_FIELDS)[number];

/** A submitted or stored field value → a known field; anything else is "all". */
export function normaliseField(raw: unknown): JobAlertField {
  const v = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return (JOB_ALERT_FIELDS as readonly string[]).includes(v) ? (v as JobAlertField) : "all";
}

/** A vacancy as the alerts need it. */
export interface AlertVacancy {
  id:        string;
  slug:      string;
  /** Its address on the site (lib/page-path.ts vacancyPath). */
  path:      string;
  title:     string;
  location?: string;
  /** The vacancy's field of work; null when the vacancy does not say. */
  field:     JobAlertField | null;
  published: boolean;
  /** "YYYY-MM-DD…" or undefined. */
  date?:        string;
  closingDate?: string;
}

/** A Statamic vacancy entry → AlertVacancy, or null without an id or slug. */
export function vacancyFromEntry(e: Record<string, unknown>): AlertVacancy | null {
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  // A select arrives as a string from the file reader and as { value } over the API.
  const sel = (v: unknown) => str(v) ?? (v && typeof v === "object" ? str((v as { value?: unknown }).value) : undefined);
  const id = str(e.id); const slug = str(e.slug);
  if (!id || !slug) return null;
  const rawField = sel(e.field_of_work);
  return {
    id, slug,
    path:        vacancyPath(slug, e.uri),
    title:       str(e.title) ?? slug,
    location:    termTitle(e.location),
    field:       rawField && rawField !== "all" ? normaliseField(rawField) : null,
    published:   e.published !== false,
    date:        str(e.date),
    closingDate: str(e.closing_date),
  };
}

/** A terms field arrives as a string, a list of slugs or a list of { title }. */
function termTitle(v: unknown): string | undefined {
  const first = Array.isArray(v) ? v[0] : v;
  if (typeof first === "string") return first.trim() || undefined;
  if (first && typeof first === "object") {
    const t = (first as { title?: unknown }).title;
    return typeof t === "string" && t.trim() ? t.trim() : undefined;
  }
  return undefined;
}

const day = (s: string | undefined) => (s ? s.slice(0, 10) : undefined);

/** Open: published, not dated in the future, and not past its closing date. */
export function isVacancyOpen(v: AlertVacancy, now: Date): boolean {
  if (!v.published) return false;
  const today = now.toISOString().slice(0, 10);
  const from = day(v.date); const until = day(v.closingDate);
  if (from && from > today) return false;
  if (until && until < today) return false;
  return true;
}

/** Whether a subscriber with this field hears about this vacancy. */
export function matchesField(subscriberField: JobAlertField, vacancyField: JobAlertField | null): boolean {
  return subscriberField === "all" || vacancyField === null || subscriberField === vacancyField;
}

export interface JobAlertEmail { subject: string; text: string }

/** The alert email, in Dutch, plain text. */
export function buildJobAlertEmail(p: {
  siteName:       string;
  vacancy:        AlertVacancy;
  vacancyUrl:     string;
  unsubscribeUrl: string;
}): JobAlertEmail {
  const where = p.vacancy.location ? ` in ${p.vacancy.location}` : "";
  return {
    subject: `Nieuwe vacature: ${p.vacancy.title}`,
    text:
      `Hallo,\n\n` +
      `Er is een nieuwe vacature bij ${p.siteName}: ${p.vacancy.title}${where}.\n\n` +
      `Bekijk de vacature:\n${p.vacancyUrl}\n\n` +
      `Je krijgt deze mail omdat je een job alert hebt gezet. Wil je geen job alerts meer?\n` +
      `Meld je af: ${p.unsubscribeUrl}\n\n` +
      `Groet,\n${p.siteName}`,
  };
}
