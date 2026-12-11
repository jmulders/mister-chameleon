"use client";

/** Small pieces shared by the campaign list and the letters list. */

import { ADMIN_LOCALE, ADMIN_TIME_ZONE } from "@/lib/admin-date";

export const INPUT = "w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200";
export const LABEL = "block text-xs font-medium text-neutral-600 mb-1";
export const BTN   = "rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50";
export const BTN2  = "rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-50";
export const SELECT = "rounded-md border border-neutral-300 bg-white px-2 py-2 text-sm text-neutral-800 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200";

export function fmtWhen(iso: string | null): string {
  if (!iso) return "·";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "·";
  return d.toLocaleString(ADMIN_LOCALE, { timeZone: ADMIN_TIME_ZONE, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function fmtDay(iso: string | null): string {
  if (!iso) return "·";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "·";
  return d.toLocaleDateString(ADMIN_LOCALE, { timeZone: ADMIN_TIME_ZONE, day: "numeric", month: "short", year: "numeric" });
}

/**
 * A column header that sorts the list. A click on another column sorts on it
 * (numbers and dates newest or highest first), a second click flips it.
 */
export function SortTh<S extends string>({
  col, label, sort, dir, onSort, className = "", firstDir = "asc",
}: {
  col:       S;
  label:     string;
  sort:      S;
  dir:       "asc" | "desc";
  onSort:    (col: S, dir: "asc" | "desc") => void;
  className?: string;
  firstDir?: "asc" | "desc";
}) {
  const active = sort === col;
  return (
    <th className={`px-3 py-2 font-medium ${className}`} aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}>
      <button
        type="button"
        onClick={() => onSort(col, active ? (dir === "asc" ? "desc" : "asc") : firstDir)}
        className={`inline-flex items-center gap-1 whitespace-nowrap hover:text-neutral-900 ${active ? "text-neutral-900" : ""}`}
      >
        {label}
        <span aria-hidden="true" className={`text-[10px] ${active ? "" : "invisible"}`}>{dir === "asc" ? "▲" : "▼"}</span>
      </button>
    </th>
  );
}
