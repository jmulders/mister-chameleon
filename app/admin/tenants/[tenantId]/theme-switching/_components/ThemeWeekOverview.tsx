/**
 * Theme switching: the week at a glance (owner, 12 Dec 2026: "een overzicht
 * van wanneer welke stijl actief is"). Server component, no state: every hour
 * of an ordinary week coloured by the style a visitor gets, the hours per
 * style, and the rules that take over on dates, campaigns or devices.
 * The numbers come from lib/design/theme-schedule.ts (the real resolver).
 */

import type { ThemeWeekSchedule } from "@/lib/design/theme-schedule";
import { WEEK_DAYS } from "@/lib/design/theme-schedule";

const DAY_SHORT: Record<string, string> = {
  monday: "Mon", tuesday: "Tue", wednesday: "Wed", thursday: "Thu", friday: "Fri", saturday: "Sat", sunday: "Sun",
};
const DAY_LONG: Record<string, string> = {
  monday: "Monday", tuesday: "Tuesday", wednesday: "Wednesday", thursday: "Thursday", friday: "Friday", saturday: "Saturday", sunday: "Sunday",
};

const pad = (h: number) => `${String(h).padStart(2, "0")}:00`;

export function ThemeWeekOverview({ schedule, timezone }: { schedule: ThemeWeekSchedule; timezone: string }) {
  const { cells, legend, ownHours, others, rulesOn, now } = schedule;
  const ownShare = Math.round((ownHours / 168) * 100);

  return (
    <section data-tour="theme-week" className="mb-6 rounded-xl border border-neutral-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
        <h2 className="text-sm font-semibold text-neutral-900">When which style shows</h2>
        <p className="text-xs text-neutral-500">An ordinary week, {timezone} time</p>
      </div>
      <p className="mt-1 text-sm text-neutral-600">
        {!rulesOn
          ? "Rules are switched off, so visitors always see your own style."
          : <>Your own style shows <strong>{ownHours} of 168 hours</strong> ({ownShare}%) in an ordinary week.</>}
      </p>
      {rulesOn && ownHours === 0 && (
        <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Your own style never shows: the rules below cover every hour. Switch one or more off in the list further down
          to see your own style more often.
        </p>
      )}

      {/* Week grid: one row per day, one cell per hour. */}
      <div className="mt-4" role="img" aria-label="Week overview of which style shows each hour">
        <div className="grid grid-cols-[2.25rem_repeat(24,minmax(0,1fr))] gap-px text-[10px] text-neutral-400">
          <span />
          {Array.from({ length: 24 }, (_, h) => (
            <span key={h} className="text-left" aria-hidden="true">{h % 6 === 0 ? h : ""}</span>
          ))}
          {WEEK_DAYS.map((day, d) => (
            <div key={day} className="contents">
              <span className={"pr-1 text-[11px] leading-5 " + (day === now.day ? "font-semibold text-neutral-800" : "text-neutral-500")}>
                {DAY_SHORT[day]}
              </span>
              {cells[d].map((c, h) => {
                const isNow = day === now.day && h === now.hour;
                return (
                  <span
                    key={h}
                    title={`${DAY_LONG[day]} ${pad(h)}–${pad((h + 1) % 24)}: ${c.label}${c.rule ? ` (rule "${c.rule}")` : ""}${isNow ? " · now" : ""}`}
                    className={"h-5 rounded-[2px] " + (isNow ? "ring-2 ring-neutral-900 ring-offset-1" : "")}
                    style={{ background: c.swatch }}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Legend: style, rule, hours per week. */}
      <ul className="mt-4 grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
        {legend.map((e) => (
          <li key={e.key} className="flex items-center gap-2 text-xs text-neutral-700">
            <span className="h-3 w-3 shrink-0 rounded-sm ring-1 ring-black/10" style={{ background: e.swatch }} />
            <span className="min-w-0 flex-1 truncate">
              <span className="font-medium">{e.label}</span>
              {e.rule && <span className="text-neutral-500"> · rule &ldquo;{e.rule}&rdquo;</span>}
            </span>
            <span className="shrink-0 tabular-nums text-neutral-500">{e.hours} h</span>
          </li>
        ))}
      </ul>

      {others.length > 0 && (
        <div className="mt-5 border-t border-neutral-100 pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Also, on top of the week</h3>
          <ul className="mt-2 space-y-2">
            {others.map((o) => (
              <li key={o.ruleId} className="flex items-start gap-2 text-xs text-neutral-700">
                <span className="mt-0.5 h-3 w-3 shrink-0 rounded-sm ring-1 ring-black/10" style={{ background: o.style.swatch }} />
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{o.style.label}</span>
                  <span className="text-neutral-500"> · rule &ldquo;{o.rule}&rdquo;</span>
                  <span className="block text-neutral-500">
                    {o.when}.{" "}
                    {o.winsHours === 168
                      ? "When it applies, it takes over from the week above."
                      : o.winsHours === 0
                        ? "Never shows: a rule of the week above always comes first."
                        : `When it applies, it takes over in ${o.winsHours} of the 168 hours of the week.`}
                  </span>
                </span>
                {o.activeNow && (
                  <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200">on today</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-4 text-[11px] text-neutral-400">
        For an ordinary visitor: desktop, no campaign link, no audience profile. Once a style is chosen, a visitor keeps
        it for up to four hours. Hover a cell for the hour and the rule.
      </p>
    </section>
  );
}
