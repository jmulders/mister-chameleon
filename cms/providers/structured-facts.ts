/**
 * cms/providers/structured-facts.ts
 *
 * Turns raw Statamic fields into the facts the structured data needs: a
 * vacancy's JobPosting facts, and the opening hours and business type from the
 * site settings. Pure, so it can be tested without a CMS.
 */

import type { JobFacts, OpeningHoursRow } from "@/cms/types";
import { dateOnly } from "./listing-dates";

/** A Statamic select comes as a string or, from the API, as { value, label }. */
export function selectValue(raw: unknown): string | undefined {
  if (typeof raw === "string") return raw.trim() || undefined;
  if (raw && typeof raw === "object") {
    const o = raw as { value?: unknown; key?: unknown };
    if (typeof o.value === "string" && o.value.trim()) return o.value.trim();
    if (typeof o.key === "string" && o.key.trim()) return o.key.trim();
  }
  return undefined;
}

function text(raw: unknown): string | undefined {
  return typeof raw === "string" && raw.trim() ? raw.trim() : undefined;
}

/**
 * A text field or a Statamic terms field: the API gives terms as an array of
 * { title, slug }, the file reader as slugs. The first term's title, joined
 * when there are several (a vacancy in two places).
 */
function textOrTerms(raw: unknown): string | undefined {
  if (typeof raw === "string") return text(raw);
  const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? [raw] : [];
  const names = list
    .map((t) => typeof t === "string" ? t : t && typeof t === "object"
      ? (text((t as { title?: unknown }).title) ?? text((t as { slug?: unknown }).slug)) : undefined)
    .filter((n): n is string => Boolean(n));
  return names.length ? names.join(", ") : undefined;
}

function amount(raw: unknown): number | undefined {
  const n = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw.replace(",", ".")) : NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const DAYS: Record<string, string> = {
  monday: "Monday", tuesday: "Tuesday", wednesday: "Wednesday", thursday: "Thursday",
  friday: "Friday", saturday: "Saturday", sunday: "Sunday",
  maandag: "Monday", dinsdag: "Tuesday", woensdag: "Wednesday", donderdag: "Thursday",
  vrijdag: "Friday", zaterdag: "Saturday", zondag: "Sunday",
};
const TIME = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/;

function time(raw: unknown): string | undefined {
  const m = typeof raw === "string" ? raw.trim().match(TIME) : null;
  return m ? `${m[1]!.padStart(2, "0")}:${m[2]}` : undefined;
}

/** The opening_hours grid (days, opens, closes) as rows with schema.org day names. Bad rows are left out. */
export function mapOpeningHours(raw: unknown): OpeningHoursRow[] | null {
  if (!Array.isArray(raw)) return null;
  const rows: OpeningHoursRow[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const row = r as { days?: unknown; opens?: unknown; closes?: unknown };
    const list = Array.isArray(row.days) ? row.days : typeof row.days === "string" ? [row.days] : [];
    const days = list.map((d) => DAYS[String(selectValue(d) ?? "").toLowerCase()]).filter((d): d is string => Boolean(d));
    const opens = time(row.opens);
    const closes = time(row.closes);
    if (days.length && opens && closes) rows.push({ days, opens, closes });
  }
  return rows.length ? rows : null;
}

/**
 * A vacancy entry's facts. The description is the excerpt plus the text
 * blocks of the page, as HTML: what the vacancy page itself shows.
 */
export function vacancyJobFacts(entry: Record<string, unknown>): JobFacts {
  const parts: string[] = [];
  const excerpt = text(entry.excerpt);
  if (excerpt) parts.push(`<p>${escapeHtml(excerpt)}</p>`);
  const blocks = Array.isArray(entry.page_blocks) ? (entry.page_blocks as Record<string, unknown>[]) : [];
  for (const b of blocks) {
    if (!b || b.enabled === false) continue;
    if (b.type === "text_section" || b.type === "rich_text") {
      const heading = text(b.heading);
      const body = text(b.body);
      if (heading) parts.push(`<h3>${escapeHtml(heading)}</h3>`);
      if (body) parts.push(body.startsWith("<") ? body : `<p>${escapeHtml(body)}</p>`);
    } else if (b.type === "feature_grid" && Array.isArray(b.items)) {
      const heading = text(b.heading);
      const items = (b.items as Record<string, unknown>[])
        .map((it) => [text(it.title), text(it.body)].filter(Boolean).join(": "))
        .filter(Boolean);
      if (items.length) {
        if (heading) parts.push(`<h3>${escapeHtml(heading)}</h3>`);
        parts.push(`<ul>${items.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ul>`);
      }
    }
  }
  const period = selectValue(entry.salary_period)?.toUpperCase();
  return {
    ...(textOrTerms(entry.employment_type) ? { employmentType: textOrTerms(entry.employment_type) } : {}),
    ...(textOrTerms(entry.location) ? { location: textOrTerms(entry.location) } : {}),
    ...(textOrTerms(entry.education_level) ? { educationLevel: textOrTerms(entry.education_level) } : {}),
    ...(dateOnly(entry.closing_date) ? { closingDate: dateOnly(entry.closing_date) } : {}),
    ...(amount(entry.salary_min) ? { salaryMin: amount(entry.salary_min) } : {}),
    ...(amount(entry.salary_max) ? { salaryMax: amount(entry.salary_max) } : {}),
    ...(period && ["HOUR", "DAY", "WEEK", "MONTH", "YEAR"].includes(period) ? { salaryPeriod: period } : {}),
    descriptionHtml: parts.join(""),
  };
}

const euro = (n: number) => `€ ${new Intl.NumberFormat("nl-NL", { maximumFractionDigits: 0 }).format(n)}`;

/**
 * The chips on a vacancy card: employment type and salary, the two things a
 * candidate scans for. The location goes in the card's category.
 */
export function vacancyCardFacts(job: JobFacts): string[] {
  const facts: string[] = [];
  if (job.employmentType) facts.push(job.employmentType);
  if (job.salaryMin && job.salaryMax) facts.push(`${euro(job.salaryMin)} tot ${euro(job.salaryMax)}`);
  else if (job.salaryMin) facts.push(`vanaf ${euro(job.salaryMin)}`);
  else if (job.salaryMax) facts.push(`tot ${euro(job.salaryMax)}`);
  if (job.educationLevel) facts.push(job.educationLevel);
  return facts;
}
