"use client";

/**
 * "Why 65?" for one lead: the advice, and the four parts the score is built
 * from (who, interest, recency, visits) with points out of their maximum.
 */

import type { AdviceTiming, LeadAdvice, LeadScoreBreakdown, ScoreBand } from "@/lib/lead-base/lead-scoring";
import { scoreBand } from "@/lib/lead-base/lead-scoring";
import { HelpLink } from "@/components/admin/help/HelpProvider";

const BAND: Record<ScoreBand, { label: string; text: string; bar: string }> = {
  hot:  { label: "Hot",  text: "text-red-700",     bar: "bg-red-500" },
  warm: { label: "Warm", text: "text-amber-700",   bar: "bg-amber-500" },
  cold: { label: "Cold", text: "text-neutral-500", bar: "bg-neutral-400" },
};

const TIMING_STYLE: Record<AdviceTiming, string> = {
  "this-week": "bg-red-50 text-red-700 ring-red-200",
  "follow-up": "bg-amber-50 text-amber-800 ring-amber-200",
  "keep-warm": "bg-sky-50 text-sky-700 ring-sky-200",
  "not-yet":   "bg-neutral-100 text-neutral-600 ring-neutral-200",
};

/** Small chip for the table: "Act this week", "Follow up", ... */
export function AdviceChip({ advice }: { advice: LeadAdvice }) {
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${TIMING_STYLE[advice.timing]}`}>
      {advice.label}
    </span>
  );
}

export function LeadScoreDetails({ breakdown, advice }: { breakdown: LeadScoreBreakdown; advice: LeadAdvice }) {
  const band = BAND[scoreBand(breakdown.total)];
  const cooled = breakdown.decayFactor < 1 ? Math.round((1 - breakdown.decayFactor) * 100) : 0;

  return (
    // The row spans the whole table, which scrolls sideways on a narrow screen.
    // Cap the width and stick to the left so points and bars stay in view.
    <div className="sticky left-6 grid w-[min(52rem,calc(100vw-5rem))] gap-5 md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-neutral-400">Why {breakdown.total}?</p>
        <p className="mt-1 flex items-baseline gap-2">
          <span className="text-2xl font-semibold tabular-nums text-neutral-900">{breakdown.total}</span>
          <span className={`text-sm font-medium ${band.text}`}>{band.label}</span>
        </p>
        <div className="mt-3 rounded-lg border border-neutral-200 bg-white p-3">
          <AdviceChip advice={advice} />
          <p className="mt-2 text-sm text-neutral-700">{advice.action}</p>
        </div>
        <div className="mt-2 flex items-center gap-1 text-xs text-neutral-500">
          How the score works
          <HelpLink section="leads" label="How the lead score works" className="size-6" />
        </div>
      </div>

      <div>
        <ul className="space-y-3">
          {breakdown.parts.map((part) => {
            const pct = part.max > 0 ? Math.min(100, (part.points / part.max) * 100) : 0;
            return (
              <li key={part.key}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="font-medium text-neutral-800">{part.label}</span>
                  <span className="tabular-nums text-neutral-500">{fmt(part.points)} / {fmt(part.max)}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-neutral-100" role="presentation">
                  <div className={`h-full rounded-full ${band.bar}`} style={{ width: `${pct}%` }} />
                </div>
                <p className="mt-1 text-xs text-neutral-500">{part.detail}</p>
              </li>
            );
          })}
        </ul>
        {cooled > 0 && (
          <p className="mt-3 text-xs text-neutral-500">
            Lowered by {cooled}% because the last visit was {Math.floor(breakdown.ageDays)} day{Math.floor(breakdown.ageDays) === 1 ? "" : "s"} ago.
          </p>
        )}
      </div>
    </div>
  );
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
