/**
 * A short titled fact for platform page intros. Several facts in a grid use
 * the full width of the page instead of one long paragraph.
 */

import type { ReactNode } from "react";

export function PlatformFact({ title, tone = "plain", children }: { title: string; tone?: "plain" | "warn"; children: ReactNode }) {
  const warn = tone === "warn";
  return (
    <div className={`rounded-lg border px-4 py-3 ${warn ? "border-amber-200 bg-amber-50" : "border-neutral-200 bg-white"}`}>
      <dt className={`text-xs font-semibold ${warn ? "text-amber-900" : "text-neutral-900"}`}>{title}</dt>
      <dd className={`mt-1 text-xs leading-relaxed ${warn ? "text-amber-800" : "text-neutral-600"}`}>{children}</dd>
    </div>
  );
}
