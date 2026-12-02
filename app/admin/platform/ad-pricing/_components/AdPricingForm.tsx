"use client";

/**
 * Ad rate-card form. Rates are entered in euros (stored as cents), the
 * publisher share as a percentage, and a live example shows what one
 * impression block and one click cost the advertiser and how that is split.
 */

import { ADMIN_LOCALE, ADMIN_TIME_ZONE } from "@/lib/admin-date";
import { useId, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { saveAdPricingAction, type AdPricing } from "../actions";
import { centsToEuroInput, parseEuroToCents, parsePercent, splitRevenue } from "./rate-card-math";

const money = new Intl.NumberFormat(ADMIN_LOCALE, {
  style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 3,
});
const fmt = (cents: number) => money.format(cents / 100);

export function AdPricingForm({ initial }: { initial: AdPricing }) {
  const router = useRouter();
  const [cpm, setCpm] = useState(centsToEuroInput(initial.cpmCents));
  const [cpc, setCpc] = useState(centsToEuroInput(initial.cpcCents));
  const [rev, setRev] = useState(String(initial.revsharePct));
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const cpmCents = parseEuroToCents(cpm);
  const cpcCents = parseEuroToCents(cpc);
  const revPct = parsePercent(rev);
  const valid = cpmCents !== null && cpcCents !== null && revPct !== null;
  const dirty = cpmCents !== initial.cpmCents || cpcCents !== initial.cpcCents || revPct !== initial.revsharePct;

  const reset = () => {
    setCpm(centsToEuroInput(initial.cpmCents));
    setCpc(centsToEuroInput(initial.cpcCents));
    setRev(String(initial.revsharePct));
    setMsg(null);
  };

  const save = () => {
    if (!valid) return;
    setMsg(null);
    start(async () => {
      const res = await saveAdPricingAction({ cpmCents, cpcCents, revsharePct: revPct });
      if (res.ok) { setMsg({ ok: true, text: "Rate card saved." }); router.refresh(); }
      else setMsg({ ok: false, text: res.error });
    });
  };

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); save(); }}
      className="max-w-2xl overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm"
    >
      <Section title="Advertiser rates" note="What a new ad costs unless the advertiser sets its own rate.">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <MoneyField label="CPM" unit="per 1,000 impressions" value={cpm} onChange={setCpm} invalid={cpmCents === null} />
          <MoneyField label="CPC" unit="per click" value={cpc} onChange={setCpc} invalid={cpcCents === null} />
        </div>
      </Section>

      <Section title="Publisher share" note="The default part of ad revenue that goes to the site showing the ad. Set a different share per publisher on the Publishers page.">
        <div className="max-w-[14rem]">
          <Field label="Revenue share" invalid={revPct === null} error="Enter a percentage from 0 to 100.">
            {(id, describedBy) => (
              <div className="relative">
                <input
                  id={id} inputMode="decimal" value={rev} onChange={(e) => setRev(e.target.value)}
                  aria-invalid={revPct === null} aria-describedby={describedBy}
                  className={inputCls(revPct === null) + " pr-9"}
                />
                <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-neutral-400">%</span>
              </div>
            )}
          </Field>
        </div>
      </Section>

      <Section title="What this means" note="Based on the values above.">
        {valid ? (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-neutral-500">
                <th className="pb-2 font-medium" />
                <th className="pb-2 text-right font-medium">Advertiser pays</th>
                <th className="pb-2 text-right font-medium">Publisher gets</th>
                <th className="pb-2 text-right font-medium">Platform keeps</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 tabular-nums">
              <SplitRow label="1,000 impressions" cents={cpmCents} pct={revPct} />
              <SplitRow label="1 click" cents={cpcCents} pct={revPct} />
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-neutral-400">Fix the highlighted fields to see the example.</p>
        )}
      </Section>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 bg-neutral-50 px-5 py-3">
        <p className="text-xs text-neutral-500" role="status">
          {msg ? (
            <span className={msg.ok ? "text-emerald-700" : "text-red-600"}>{msg.text}</span>
          ) : dirty ? (
            <span className="text-amber-700">Unsaved changes</span>
          ) : initial.updatedAt ? (
            <>Last updated {new Date(initial.updatedAt).toLocaleString(ADMIN_LOCALE, {
              timeZone: ADMIN_TIME_ZONE, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
            })}</>
          ) : (
            "Using the platform defaults"
          )}
        </p>
        <div className="flex items-center gap-2">
          {dirty && (
            <button type="button" onClick={reset} disabled={pending}
              className="rounded-lg px-3 py-2 text-sm font-medium text-neutral-600 hover:bg-neutral-100 disabled:opacity-50">
              Reset
            </button>
          )}
          <button type="submit" disabled={pending || !dirty || !valid}
            className="inline-flex rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50">
            {pending ? "Saving…" : "Save rate card"}
          </button>
        </div>
      </div>
    </form>
  );
}

function inputCls(invalid: boolean) {
  return "w-full rounded-md border px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 " +
    (invalid
      ? "border-red-300 focus:border-red-500 focus:ring-red-100"
      : "border-neutral-300 focus:border-indigo-500 focus:ring-indigo-100");
}

function Section({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section className="border-b border-neutral-100 px-5 py-5 last-of-type:border-b-0">
      <h2 className="text-sm font-semibold text-neutral-900">{title}</h2>
      <p className="mt-0.5 mb-4 text-xs text-neutral-500">{note}</p>
      {children}
    </section>
  );
}

function Field({ label, invalid, error, hint, children }: {
  label: string; invalid: boolean; error: string; hint?: string;
  children: (id: string, describedBy: string | undefined) => ReactNode;
}) {
  const id = useId();
  const msgId = `${id}-msg`;
  const text = invalid ? error : hint;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-semibold text-neutral-700">{label}</label>
      {children(id, text ? msgId : undefined)}
      {text && <p id={msgId} className={"mt-1 text-xs " + (invalid ? "text-red-600" : "text-neutral-400")}>{text}</p>}
    </div>
  );
}

function MoneyField({ label, unit, value, onChange, invalid }: {
  label: string; unit: string; value: string; onChange: (v: string) => void; invalid: boolean;
}) {
  return (
    <Field label={label} invalid={invalid} error="Enter an amount like 0.50." hint={unit}>
      {(id, describedBy) => (
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-neutral-400">€</span>
          <input
            id={id} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)}
            aria-invalid={invalid} aria-describedby={describedBy}
            className={inputCls(invalid) + " pl-7"}
          />
        </div>
      )}
    </Field>
  );
}

function SplitRow({ label, cents, pct }: { label: string; cents: number; pct: number }) {
  const s = splitRevenue(cents, pct);
  return (
    <tr>
      <td className="py-2 text-neutral-600">{label}</td>
      <td className="py-2 text-right font-medium text-neutral-900">{fmt(s.advertiserCents)}</td>
      <td className="py-2 text-right text-neutral-700">{fmt(s.publisherCents)}</td>
      <td className="py-2 text-right text-neutral-700">{fmt(s.platformCents)}</td>
    </tr>
  );
}
