"use client";

/**
 * Ad Sync admin — client UI.
 *
 * Segment definition + per-platform credential forms + live test/preview/sync.
 * Secrets arrive from the server redacted as "__SET__"; the inputs render those
 * as a "saved" placeholder and only send fields the admin actually changes, so a
 * blank field never wipes a stored secret.
 */

import { useState, useTransition, type ReactNode } from "react";
import { ADMIN_TIME_ZONE } from "@/lib/admin-date";
import {
  saveAdSyncEnabledAction,
  saveAdSyncSegmentAction,
  savePlatformConfigAction,
  previewSegmentAction,
  testPlatformConnectionAction,
  syncNowAction,
  saveConversionConfigAction,
} from "../actions";
import type {
  AdPlatform,
  AdSyncRun,
  AdSyncSettings,
  AdSyncSegment,
  GoogleAdsConfig,
  LinkedInConfig,
  MetaConfig,
  PlatformSyncResult,
} from "@/lib/ad-sync/types";
import type { ConversionConfig } from "@/lib/ad-sync/conversion-types";
import { usePagination, PaginationControls } from "@/components/admin/Pagination";

const SET = "__SET__";
const isSet = (v: string | undefined) => v === SET;

const IDENTITY_LEVELS = ["anonymous", "recognised", "known", "customer"] as const;
const STATUSES = ["", "visitor", "engaged", "mql", "sql", "customer", "churned"] as const;

function Field({
  label, value, onChange, placeholder, type = "text", hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  hint?: string;
}) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-neutral-700">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="mt-1 w-full rounded-md border border-neutral-300 px-2.5 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
      />
      {hint ? <span className="mt-0.5 block text-[11px] text-neutral-400">{hint}</span> : null}
    </label>
  );
}

const EMPTY_CONVERSIONS: ConversionConfig = { enabled: false, eventName: "Lead", currency: "EUR" };

export function AdSyncClient({
  tenantId,
  initialSettings,
  initialRuns,
  initialConversions,
  audienceNames = {},
}: {
  tenantId: string;
  initialSettings: AdSyncSettings;
  initialRuns: AdSyncRun[];
  initialConversions?: ConversionConfig | null;
  /** Extra audience id → name, to label their runs. */
  audienceNames?: Record<string, string>;
}) {
  const [enabled, setEnabled] = useState(initialSettings.enabled);
  const [segment, setSegment] = useState<AdSyncSegment>(initialSettings.segment ?? { requireConsent: true });
  const [google, setGoogle] = useState<GoogleAdsConfig>(initialSettings.google ?? {});
  const [meta, setMeta] = useState<MetaConfig>(initialSettings.meta ?? {});
  const [linkedin, setLinkedin] = useState<LinkedInConfig>(initialSettings.linkedin ?? {});
  const [runs] = useState<AdSyncRun[]>(initialRuns);
  const runsPager = usePagination(runs, 25);
  const [conv, setConv] = useState<ConversionConfig>(initialConversions ?? EMPTY_CONVERSIONS);

  const [preview, setPreview] = useState<number | null>(null);
  const [syncResults, setSyncResults] = useState<PlatformSyncResult[] | null>(null);
  const [msg, setMsg] = useState<string>("");
  const [pending, startTransition] = useTransition();

  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(""), 7000); };

  const toggleEnabled = (val: boolean) => {
    setEnabled(val);
    startTransition(async () => {
      const r = await saveAdSyncEnabledAction(tenantId, val);
      flash(r.ok ? (val ? "Sync enabled." : "Sync disabled.") : `Error: ${r.error}`);
    });
  };

  const saveSegment = () => startTransition(async () => {
    const r = await saveAdSyncSegmentAction(tenantId, segment);
    flash(r.ok ? "Segment saved." : `Error: ${r.error}`);
  });

  const savePlatform = (platform: AdPlatform, config: GoogleAdsConfig | MetaConfig | LinkedInConfig) =>
    startTransition(async () => {
      const r = await savePlatformConfigAction(tenantId, platform, config);
      flash(r.ok ? `${platform} saved.` : `Error: ${r.error}`);
    });

  const clearPlatform = (platform: AdPlatform) => startTransition(async () => {
    const r = await savePlatformConfigAction(tenantId, platform, {}, true);
    if (r.ok) {
      if (platform === "google") setGoogle({});
      if (platform === "meta") setMeta({});
      if (platform === "linkedin") setLinkedin({});
    }
    flash(r.ok ? `${platform} disconnected.` : `Error: ${r.error}`);
  });

  const testConn = (platform: AdPlatform) => startTransition(async () => {
    const r = await testPlatformConnectionAction(tenantId, platform);
    flash(r.ok ? `${platform}: connection OK.` : `${platform}: ${r.error}`);
  });

  const runPreview = () => startTransition(async () => {
    const r = await previewSegmentAction(tenantId);
    setPreview(r.count);
  });

  const syncNow = () => startTransition(async () => {
    setSyncResults(null);
    const r = await syncNowAction(tenantId);
    if (r.ok) { setSyncResults(r.results); flash(`Sync complete: ${r.membersTotal} leads processed.`); }
    else flash(`Error: ${r.error}`);
  });

  const saveConv = () => startTransition(async () => {
    const r = await saveConversionConfigAction(tenantId, conv);
    flash(r.ok ? "Conversion feedback saved." : `Error: ${r.error}`);
  });

  return (
    <div className="space-y-6">
      {msg ? (
        <div
          role="status"
          onClick={() => setMsg("")}
          className="fixed bottom-6 right-6 z-50 max-w-sm cursor-pointer rounded-lg border border-neutral-700 bg-neutral-900 px-4 py-3 text-sm text-white shadow-xl"
        >
          {msg}
        </div>
      ) : null}

      {/* Master toggle + run now */}
      <section data-tour="retargeting-sync" className="rounded-lg border border-neutral-200 bg-white p-4">
        <div className="flex items-center justify-between">
          <div>
            <label className="flex items-center gap-2 text-sm font-medium text-neutral-900">
              <input type="checkbox" checked={enabled} onChange={(e) => toggleEnabled(e.target.checked)} />
              Daily audience sync enabled
            </label>
            <p className="mt-1 text-xs text-neutral-500">Runs nightly (03:30). Pushes the segment to every connected platform.</p>
          </div>
          <div className="flex gap-2">
            <button onClick={runPreview} disabled={pending}
              className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-50">
              Preview segment{preview !== null ? `: ${preview}` : ""}
            </button>
            <button onClick={syncNow} disabled={pending}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
              Sync now
            </button>
          </div>
        </div>
        {syncResults ? (
          <div className="mt-3 space-y-1 text-xs">
            {syncResults.map((r) => (
              <div key={`${r.audience ?? ""}:${r.platform}`} className={r.status === "ok" ? "text-green-700" : r.status === "skipped" ? "text-neutral-400" : "text-red-700"}>
                <strong className="capitalize">{r.platform}</strong>{r.audience ? ` · ${r.audience}` : ""}: {r.status}, +{r.membersSent} added, −{r.membersRemoved ?? 0} removed (segment: {r.membersTotal}){r.error ? ` (${r.error})` : ""}
              </div>
            ))}
          </div>
        ) : null}
      </section>

      {/* Segment definition */}
      <section data-tour="retargeting-segment" className="rounded-lg border border-neutral-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-neutral-900">Segment: which leads</h2>
        <p className="mt-1 text-xs text-neutral-500">Only leads with an email address (from your lead base) are included.</p>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs font-medium text-neutral-700">Min. lead level</span>
            <select value={segment.minIdentityLevel ?? ""} onChange={(e) => setSegment({ ...segment, minIdentityLevel: (e.target.value || undefined) as AdSyncSegment["minIdentityLevel"] })}
              className="mt-1 w-full rounded-md border border-neutral-300 px-2.5 py-1.5 text-sm">
              <option value="">· no minimum ·</option>
              {IDENTITY_LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-neutral-700">Status</span>
            <select value={segment.status ?? ""} onChange={(e) => setSegment({ ...segment, status: (e.target.value || undefined) as AdSyncSegment["status"] })}
              className="mt-1 w-full rounded-md border border-neutral-300 px-2.5 py-1.5 text-sm">
              {STATUSES.map((s) => <option key={s} value={s}>{s || "· any status ·"}</option>)}
            </select>
          </label>
          <Field label="Min. intent score" type="number" value={segment.minIntent?.toString() ?? ""}
            onChange={(v) => setSegment({ ...segment, minIntent: v ? Number(v) : undefined })} />
          <Field label="Min. hot score (0-100)" type="number" value={segment.minScore?.toString() ?? ""}
            onChange={(v) => setSegment({ ...segment, minScore: v ? Number(v) : undefined })} />
        </div>
        <label className="mt-3 flex items-center gap-2 text-xs text-neutral-700">
          <input type="checkbox" checked={segment.requireConsent !== false}
            onChange={(e) => setSegment({ ...segment, requireConsent: e.target.checked })} />
          Only leads with consent or target accounts (recommended). Form submitters join only with cookie consent.
        </label>
        <button onClick={saveSegment} disabled={pending}
          className="mt-3 rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-50">
          Save segment
        </button>
      </section>

      {/* Google Ads */}
      <PlatformCard title="Google: Customer Match (Data Manager API)" tourTarget="retargeting-platforms"
        onSave={() => savePlatform("google", google)} onTest={() => testConn("google")} onClear={() => clearPlatform("google")} pending={pending}>
        <Field label="Customer id (target account)" value={google.customerId ?? ""} onChange={(v) => setGoogle({ ...google, customerId: v })} hint="Digits, no dashes" />
        <Field label="Login customer id (MCC)" value={google.loginCustomerId ?? ""} onChange={(v) => setGoogle({ ...google, loginCustomerId: v })} hint="Optional, only for a manager account" />
        <Field label="User list id" value={google.userListId ?? ""} onChange={(v) => setGoogle({ ...google, userListId: v })} hint="The Customer Match list" />
        <Field label="OAuth client id" value={google.clientId ?? ""} onChange={(v) => setGoogle({ ...google, clientId: v })} />
        <Field label="OAuth client secret" type="password" value={isSet(google.clientSecret) ? "" : (google.clientSecret ?? "")} placeholder={isSet(google.clientSecret) ? "•••• saved" : ""} onChange={(v) => setGoogle({ ...google, clientSecret: v })} />
        <Field label="Refresh token" type="password" value={isSet(google.refreshToken) ? "" : (google.refreshToken ?? "")} placeholder={isSet(google.refreshToken) ? "•••• saved" : ""} onChange={(v) => setGoogle({ ...google, refreshToken: v })} hint="Scope: .../auth/datamanager" />
      </PlatformCard>

      {/* Meta */}
      <PlatformCard title="Meta: Custom Audience"
        onSave={() => savePlatform("meta", meta)} onTest={() => testConn("meta")} onClear={() => clearPlatform("meta")} pending={pending}>
        <Field label="Access token (system user)" type="password" value={isSet(meta.accessToken) ? "" : (meta.accessToken ?? "")} placeholder={isSet(meta.accessToken) ? "•••• saved" : ""} onChange={(v) => setMeta({ ...meta, accessToken: v })} />
        <Field label="Ad account id" value={meta.adAccountId ?? ""} onChange={(v) => setMeta({ ...meta, adAccountId: v })} hint="act_… or just the digits" />
        <Field label="Custom Audience id" value={meta.audienceId ?? ""} onChange={(v) => setMeta({ ...meta, audienceId: v })} />
      </PlatformCard>

      {/* LinkedIn */}
      <PlatformCard title="LinkedIn: Matched Audience (DMP Segment)"
        onSave={() => savePlatform("linkedin", linkedin)} onTest={() => testConn("linkedin")} onClear={() => clearPlatform("linkedin")} pending={pending}>
        <Field label="Access token" type="password" value={isSet(linkedin.accessToken) ? "" : (linkedin.accessToken ?? "")} placeholder={isSet(linkedin.accessToken) ? "•••• saved" : ""} onChange={(v) => setLinkedin({ ...linkedin, accessToken: v })} />
        <Field label="Ad account id" value={linkedin.adAccountId ?? ""} onChange={(v) => setLinkedin({ ...linkedin, adAccountId: v })} hint="Digits" />
        <Field label="DMP segment id" value={linkedin.dmpSegmentId ?? ""} onChange={(v) => setLinkedin({ ...linkedin, dmpSegmentId: v })} />
      </PlatformCard>

      {/* Conversion feedback */}
      <section data-tour="retargeting-conversions" className="rounded-lg border border-neutral-200 bg-white p-4">
        <label className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
          <input type="checkbox" checked={conv.enabled} onChange={(e) => setConv({ ...conv, enabled: e.target.checked })} />
          Conversion feedback to ad platforms
        </label>
        <p className="mt-1 text-xs text-neutral-500">
          On a form conversion, sends a server-side event back (hashed email) so bidding optimises on real leads. The click id (gclid/fbclid) is only added with advertising consent; suppressed emails are never sent. Reuses the credentials above; fill in the conversion target per platform.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Field label="Event name" value={conv.eventName ?? ""} onChange={(v) => setConv({ ...conv, eventName: v })} hint="E.g. Lead" />
          <Field label="Default value" type="number" value={conv.defaultValue?.toString() ?? ""} onChange={(v) => setConv({ ...conv, defaultValue: v ? Number(v) : undefined })} hint="Optional, per conversion" />
          <Field label="Currency" value={conv.currency ?? ""} onChange={(v) => setConv({ ...conv, currency: v })} hint="E.g. EUR" />
          <Field label="Google conversion action id" value={conv.google?.conversionActionId ?? ""} onChange={(v) => setConv({ ...conv, google: { conversionActionId: v } })} hint="UPLOAD_CLICKS action" />
          <Field label="Meta pixel id" value={conv.meta?.pixelId ?? ""} onChange={(v) => setConv({ ...conv, meta: { pixelId: v } })} />
          <Field label="LinkedIn conversion id" value={conv.linkedin?.conversionId ?? ""} onChange={(v) => setConv({ ...conv, linkedin: { conversionId: v } })} hint="Digits" />
        </div>
        <button onClick={saveConv} disabled={pending}
          className="mt-3 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
          Save conversion feedback
        </button>
      </section>

      {/* Run history */}
      <section data-tour="retargeting-runs" className="rounded-lg border border-neutral-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-neutral-900">Recent syncs</h2>
        {runs.length === 0 ? (
          <p className="mt-2 text-xs text-neutral-400">No syncs run yet.</p>
        ) : (
          <>
          <div className="mt-2 overflow-x-auto">
          <table className="mc-stack w-full text-xs">
            <thead>
              <tr className="text-left text-neutral-400">
                <th className="py-1">Time</th><th>Platform</th><th>Status</th><th>Added</th><th>Removed</th><th>Segment</th><th>Trigger</th>
              </tr>
            </thead>
            <tbody>
              {runsPager.pageItems.map((r) => (
                <tr key={r.id} className="border-t border-neutral-100">
                  <td className="py-1">{new Date(r.createdAt).toLocaleString("en-GB", { timeZone: ADMIN_TIME_ZONE })}</td>
                  <td><span className="capitalize">{r.platform}</span>{r.audienceId ? <span className="text-neutral-500"> · {audienceNames[r.audienceId] ?? "Removed audience"}</span> : null}</td>
                  <td className={r.status === "ok" ? "text-green-700" : r.status === "skipped" ? "text-neutral-400" : "text-red-700"}>{r.status}</td>
                  <td>+{r.membersSent}</td>
                  <td>−{r.membersRemoved}</td>
                  <td>{r.membersTotal}</td>
                  <td>{r.trigger}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <PaginationControls {...runsPager} label="syncs" />
          </>
        )}
      </section>
    </div>
  );
}

function PlatformCard({
  title, onSave, onTest, onClear, pending, children, tourTarget,
}: {
  title: string;
  onSave: () => void;
  onTest: () => void;
  onClear: () => void;
  pending: boolean;
  children: ReactNode;
  /** data-tour marker for the guided tour (only set on the first card). */
  tourTarget?: string;
}) {
  return (
    <section data-tour={tourTarget} className="rounded-lg border border-neutral-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-neutral-900">{title}</h2>
      <div className="mt-3 grid grid-cols-2 gap-3">{children}</div>
      <div className="mt-3 flex gap-2">
        <button onClick={onSave} disabled={pending}
          className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50">Save</button>
        <button onClick={onTest} disabled={pending}
          className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-50">Test connection</button>
        <button onClick={onClear} disabled={pending}
          className="rounded-md border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50">Disconnect</button>
      </div>
    </section>
  );
}
