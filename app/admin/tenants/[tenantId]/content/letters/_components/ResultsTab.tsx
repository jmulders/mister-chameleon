"use client";

import { ADMIN_LOCALE, ADMIN_TIME_ZONE } from "@/lib/admin-date";
import { useEffect, useState, useTransition } from "react";
import type { CampaignResults, FollowUpMode, FollowUpSettings } from "@/lib/abm/letters/letter-results";
import type { FunnelNumbers } from "@/lib/abm/letters/letter-funnel";
import { getCampaignResultsAction, saveFollowUpSettingsAction, getScanAlertSettingsAction, saveScanAlertEmailsAction } from "../actions";

const INPUT = "w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200";
const BTN2  = "rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-50";

function pct(x: number | null): string {
  return x === null ? "·" : `${Math.round(x * 100)}%`;
}

function hours(h: number | null): string {
  if (h === null) return "·";
  if (h < 48) return `${Math.round(h)} h`;
  return `${Math.round(h / 24)} days`;
}

function when(iso: string): string {
  return new Date(iso).toLocaleString(ADMIN_LOCALE, { timeZone: ADMIN_TIME_ZONE, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function Tile({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-white px-4 py-3">
      <div className="text-xs text-neutral-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums text-neutral-900">{value}</div>
      {sub && <div className="text-xs text-neutral-400">{sub}</div>}
    </div>
  );
}

function row(n: FunnelNumbers) {
  return [n.letters, n.out, n.scanned, pct(n.scanRate), n.converted, hours(n.medianHoursToScan)];
}

export function ResultsTab({
  tenantId, campaignId, initialFollowUp, slackConfigured, campaigns,
}: {
  tenantId:        string;
  campaignId:      string;
  initialFollowUp: FollowUpSettings;
  slackConfigured: boolean;
  /** Every campaign of the tenant, to pick the one a follow-up letter comes from. */
  campaigns:       { id: string; name: string }[];
}) {
  const [results, setResults]   = useState<CampaignResults | null | undefined>(undefined);
  const [follow, setFollow]     = useState(initialFollowUp);
  const [msg, setMsg]           = useState<string | null>(null);
  const [pending, start]        = useTransition();

  useEffect(() => {
    let live = true;
    getCampaignResultsAction(tenantId, campaignId).then((r) => { if (live) setResults(r); });
    return () => { live = false; };
  }, [tenantId, campaignId]);

  function saveFollow() {
    start(async () => {
      const res = await saveFollowUpSettingsAction(tenantId, follow);
      setMsg(res.ok ? "Saved." : "Save failed.");
    });
  }

  if (results === undefined) return <p className="text-sm text-neutral-400">Loading…</p>;
  if (results === null) return <p className="text-sm text-red-600">Could not load the results.</p>;

  const f = results.funnel;
  const max = Math.max(1, ...results.perDay.map((d) => d.scans));

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Tile label="Letters" value={f.letters} />
        <Tile label="Printed or posted" value={f.out} sub="in a print file or sent" />
        <Tile label="Delivered" value={f.delivered} sub="by Stannp" />
        <Tile label="Scanned" value={f.scanned} sub={f.scanRate === null ? "nothing out yet" : `${pct(f.scanRate)} of the letters out`} />
        <Tile label="Converted" value={f.converted} sub="MQL or further" />
        <Tile label="To first scan" value={hours(f.medianHoursToScan)} sub="median" />
      </div>

      <section className="space-y-2">
        <p className="text-sm font-semibold text-neutral-800">First scans, last 30 days</p>
        <div className="flex h-24 items-end gap-0.5" role="img" aria-label="First scans per day">
          {results.perDay.map((d) => (
            <div key={d.day} title={`${d.day}: ${d.scans}`} className="flex-1 rounded-t bg-brand-500/80" style={{ height: `${d.scans ? Math.max(6, (d.scans / max) * 100) : 2}%`, opacity: d.scans ? 1 : 0.25 }} />
          ))}
        </div>
      </section>

      {f.byVariant.length > 0 && (
        <section className="space-y-2">
          <p className="text-sm font-semibold text-neutral-800">Per text variant</p>
          <div className="overflow-x-auto rounded-lg border border-neutral-200">
            <table className="mc-stack w-full text-sm">
              <thead className="bg-neutral-50 text-left text-xs text-neutral-500">
                <tr>{["Variant", "Letters", "Printed or posted", "Scanned", "Scan rate", "Converted", "To first scan"].map((h) => <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {f.byVariant.map((v) => (
                  <tr key={v.variant}>
                    <td className="px-3 py-2 font-medium">{v.variant}</td>
                    {row(v).map((c, i) => <td key={i} className="px-3 py-2 tabular-nums">{c}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-neutral-500">Small numbers say little: compare variants once each has a few dozen letters out.</p>
        </section>
      )}

      <section className="space-y-2">
        <p className="text-sm font-semibold text-neutral-800">Who scanned</p>
        {results.scanners.length === 0 ? (
          <p className="text-sm text-neutral-500">No scans yet.</p>
        ) : (
          <ul className="divide-y divide-neutral-100 rounded-lg border border-neutral-200">
            {results.scanners.map((s) => (
              <li key={s.leadId} className="flex items-center gap-3 px-4 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate">{s.company || "·"}{s.name && <span className="text-neutral-400"> · {s.name}</span>}</span>
                {s.converted && <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-xs text-emerald-700">converted</span>}
                <span className="shrink-0 text-xs text-neutral-500">{when(s.firstScanAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ScanAlerts tenantId={tenantId} slackConfigured={slackConfigured} />

      <section className="space-y-3">
        <p className="text-sm font-semibold text-neutral-800">Follow-up of a scan without conversion <span className="text-xs font-normal text-neutral-400">(all campaigns)</span></p>
        <p className="text-xs text-neutral-500">
          What happens when someone scanned but did not convert after a number of days. Each letter is followed up once, by the nightly job.
        </p>
        <div className="space-y-2 text-sm">
          {([
            ["off", "Nothing"],
            ["slack", "Remind sales, so someone calls or writes personally"],
            ["email", "Send the \"Letter follow-up\" email to the lead"],
            ["letter", "Send a second letter"],
          ] as [FollowUpMode, string][]).map(([mode, label]) => (
            <label key={mode} className="flex items-start gap-2">
              <input type="radio" name="followup" checked={follow.mode === mode} onChange={() => setFollow({ ...follow, mode })} className="mt-0.5" />
              <span>{label}</span>
            </label>
          ))}
        </div>
        {follow.mode === "email" && (
          <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Only switch this on when you may email these people. In the Netherlands an email to a person&apos;s work address (jan@acme.nl) usually needs their
            prior consent, unless they are already a customer. People who unsubscribed are always skipped. Edit the email under Content › Email › Letter follow-up.
          </p>
        )}
        {follow.mode === "slack" && (
          <p className="text-xs text-neutral-500">
            The reminder goes under the bell and by email to the addresses under Alerts to sales{slackConfigured ? ", and to Slack" : ""}.
          </p>
        )}
        {follow.mode === "letter" && (
          <CampaignPick
            label="The second letter comes from campaign"
            value={follow.letterCampaignId}
            onChange={(id) => setFollow({ ...follow, letterCampaignId: id })}
            campaigns={campaigns}
          />
        )}
        <div className="w-40"><label className="mb-1 block text-xs font-medium text-neutral-600">After (days)</label><input type="number" min={1} max={60} className={INPUT} value={follow.days} onChange={(e) => setFollow({ ...follow, days: Number(e.target.value) || 1 })} /></div>
      </section>

      <section className="space-y-3" data-testid="letters-noscan">
        <p className="text-sm font-semibold text-neutral-800">Follow-up of a letter nobody scanned <span className="text-xs font-normal text-neutral-400">(all campaigns)</span></p>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={follow.noScanEnabled} onChange={(e) => setFollow({ ...follow, noScanEnabled: e.target.checked })} className="mt-0.5" />
          <span>Send a second letter when nobody scanned the first one</span>
        </label>
        {follow.noScanEnabled && (
          <div className="flex flex-wrap items-end gap-3">
            <CampaignPick
              label="The second letter comes from campaign"
              value={follow.noScanCampaignId}
              onChange={(id) => setFollow({ ...follow, noScanCampaignId: id })}
              campaigns={campaigns}
            />
            <div className="w-40"><label className="mb-1 block text-xs font-medium text-neutral-600">After (days)</label><input type="number" min={3} max={120} className={INPUT} value={follow.noScanDays} onChange={(e) => setFollow({ ...follow, noScanDays: Number(e.target.value) || 21 })} /></div>
          </div>
        )}
      </section>

      {(follow.mode === "letter" || follow.noScanEnabled) && (
        <p className="rounded-md bg-neutral-50 px-3 py-2 text-xs text-neutral-600">
          A second letter puts the lead on that campaign. With Stannp connected (Sending) it goes out the same night, within the monthly limit.
          Without Stannp it waits there as &quot;To print&quot; for your next print file. In the campaign&apos;s Letter text, a variant with the condition
          &quot;Letter scanned&quot; is true or false lets the second letter respond to the first. Converted leads and letters that came back get no second letter.
        </p>
      )}
      {((follow.mode === "letter" && !follow.letterCampaignId) || (follow.noScanEnabled && !follow.noScanCampaignId)) && (
        <p className="text-xs text-amber-700">Pick the campaign the second letter comes from, or it stays off.</p>
      )}
      <div className="flex items-center gap-3">
        <button type="button" onClick={saveFollow} disabled={pending} className={BTN2}>Save follow-up</button>
        {msg && <span className="text-xs text-neutral-500">{msg}</span>}
      </div>
    </div>
  );
}

function CampaignPick({ label, value, onChange, campaigns }: {
  label:     string;
  value:     string | null;
  onChange:  (id: string | null) => void;
  campaigns: { id: string; name: string }[];
}) {
  return (
    <div className="min-w-0 sm:w-72">
      <label className="mb-1 block text-xs font-medium text-neutral-600">{label}</label>
      <select className={INPUT} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">Choose a campaign…</option>
        {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </div>
  );
}

/**
 * Alerts to sales (all campaigns), on a first scan and for the follow-up
 * reminder: always under the bell in the admin,
 * an email to the addresses set here, and Slack when a webhook is set up.
 */
function ScanAlerts({ tenantId, slackConfigured }: { tenantId: string; slackConfigured: boolean }) {
  const [value, setValue]   = useState<string | null>(null);
  const [saved, setSaved]   = useState<string[]>([]);
  const [suggest, setSuggest] = useState<string | null>(null);
  const [msg, setMsg]       = useState<string | null>(null);
  const [pending, start]    = useTransition();

  useEffect(() => {
    let live = true;
    getScanAlertSettingsAction(tenantId).then((r) => {
      if (!live) return;
      setSaved(r.emails); setSuggest(r.suggestion); setValue(r.emails.join(", "));
    }).catch(() => setValue(""));
    return () => { live = false; };
  }, [tenantId]);

  function save(raw: string) {
    start(async () => {
      const res = await saveScanAlertEmailsAction(tenantId, raw);
      if (res.ok) { setSaved(res.emails); setValue(res.emails.join(", ")); }
      setMsg(!res.ok ? "Save failed." : res.emails.length ? `Saved: alerts go to ${res.emails.join(", ")}.` : "Saved: no alerts by email.");
    });
  }

  return (
    <section className="space-y-3" data-testid="letters-scan-alerts">
      <p className="text-sm font-semibold text-neutral-800">Alerts to sales <span className="text-xs font-normal text-neutral-400">(all campaigns)</span></p>
      <p className="text-xs text-neutral-500">On a first scan, and for the follow-up reminder below when you choose &quot;Remind sales&quot;.</p>
      <ul className="space-y-1 text-xs text-neutral-600">
        <li><strong className="text-neutral-800">In the admin:</strong> always, under the bell at the top right.</li>
        <li><strong className="text-neutral-800">By email:</strong> {saved.length ? `to ${saved.join(", ")}.` : "fill in an address below."}</li>
        <li><strong className="text-neutral-800">In Slack:</strong> {slackConfigured ? "on." : "only when a Slack webhook is set up under Audience › Leads."}</li>
      </ul>
      {value === null ? null : (
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 sm:w-96">
            <label className="mb-1 block text-xs font-medium text-neutral-600">Email to sales (more addresses: separate with a comma)</label>
            <input className={INPUT} value={value} onChange={(e) => setValue(e.target.value)} placeholder={suggest ?? "sales@yourcompany.nl"} inputMode="email" />
          </div>
          <button type="button" onClick={() => save(value)} disabled={pending} className={BTN2}>Save</button>
          {!value.trim() && suggest && (
            <button type="button" onClick={() => save(suggest)} disabled={pending} className="pb-2 text-xs text-brand-700 hover:text-brand-900">Use {suggest}</button>
          )}
        </div>
      )}
      {msg && <p className="text-xs text-neutral-500">{msg}</p>}
    </section>
  );
}

