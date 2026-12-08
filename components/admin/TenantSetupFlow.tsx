"use client";

/**
 * TenantSetupFlow — the guided route on a Statamic tenant's Setup page.
 *
 * Setting up a new site used to mean finding your way through fifteen cards in
 * no particular order, with three ways to stand up Statamic and two places to
 * set a domain (owner, 6 Dec 2026). This is the one route, in the order the
 * work has to happen, each step showing whether it is done and the next one
 * only opening when the step before it is:
 *
 *   1. Tenant created        name, package, theme and CMS (from onboarding)
 *   2. Statamic environment  one button: repo, deploy key, Ploi app, wait for
 *                            the host, wire the CMS, APP_URL, the demo domain
 *                            (rolloutTenantSiteAction, safe to run again)
 *   3. DNS                   the one CNAME at the DNS provider, and a check
 *   4. Initialize the site   the existing wizard (passed in as children)
 *   5. Open the site         the public site and the Statamic CP
 *
 * Everything else on the Setup page sits below it, folded away.
 */

import { useRef, useState, useTransition, type ReactNode } from "react";
import { copyText, selectText } from "@/lib/client/copy-text";
import { useRouter } from "next/navigation";
import { confirmDialog } from "@/components/admin/DialogHost";
import { rolloutTenantSiteAction, type RolloutResult } from "@/app/admin/tenants/[tenantId]/actions";
import { checkDomainDnsAction } from "@/app/admin/tenants/[tenantId]/domain-actions";

export interface SetupFlowDomain {
  id:       number;
  hostname: string;
  status:   string;
}

interface Props {
  tenantId:          string;
  tenantName:        string;
  packageLabel:      string;
  statamicBaseUrl:   string | null;
  siteInitializedAt: string | null;
  /**
   * Set when the CMS content was put there another way: a one-click rollout
   * (its seed) or Sync CMS. Such a site is set up; Initialize site would write
   * over its pages.
   */
  cmsProvisionedAt?: string | null;
  /** Why step 2 must not run for this tenant (its CMS runs elsewhere), or null. */
  rolloutBlocked?:   string | null;
  /** Whether this admin may run step 2 (the rollout is a platform admin action). */
  canRollout?:       boolean;
  /** The tenant's demo/primary domain row, once step 2 has made it. */
  domain:            SetupFlowDomain | null;
  /** The DNS of the domain points at the platform (checked by the page, not the row status). */
  dnsPoints:         boolean;
  /**
   * After Initialize site: the page slugs it should have written, those the
   * CMS does not serve, and whether the CMS could be read at all. Null before
   * the site is initialized.
   */
  pageCheck?:        { expected: string[]; missing: string[]; reachable: boolean } | null;
  /** Whether the CMS can take pages now (write route probe); null before step 2. */
  cmsWrite?:         "ready" | "no-token" | "down" | null;
  /** The host the tenant's domain will have, also before step 2 made the row. */
  expectedHost:      string;
  /** The CNAME target Vercel recommends for the domain, when known. */
  cnameTarget:       string | null;
  /** The Initialize site wizard. */
  children:          ReactNode;
}

type StepState = "done" | "current" | "locked";

function StepCard({ n, title, state, summary, children }: {
  n:        number;
  title:    string;
  state:    StepState;
  summary?: ReactNode;
  children?: ReactNode;
}) {
  const badge = state === "done"
    ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200">Done</span>
    : state === "current"
      ? <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 ring-1 ring-indigo-200">Next</span>
      : <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-500 ring-1 ring-neutral-200">Waiting</span>;
  return (
    <li className={`rounded-xl border bg-white ${state === "current" ? "border-indigo-300 shadow-sm" : "border-neutral-200"} ${state === "locked" ? "opacity-60" : ""}`}>
      <div className="flex items-start gap-3 px-5 py-4">
        <span className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
          state === "done" ? "bg-emerald-500 text-white" : state === "current" ? "bg-indigo-600 text-white" : "bg-neutral-200 text-neutral-600"
        }`}>
          {state === "done" ? "✓" : n}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-neutral-900">{title}</h3>
            {badge}
          </div>
          {summary && <div className="mt-1 text-xs text-neutral-500">{summary}</div>}
          {state !== "locked" && children && <div className="mt-3">{children}</div>}
        </div>
      </div>
    </li>
  );
}

function Copyable({ value }: { value: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const codeRef = useRef<HTMLElement | null>(null);
  async function copy() {
    const ok = await copyText(value);
    if (!ok) selectText(codeRef.current); // copying refused: select it for Cmd+C
    setState(ok ? "copied" : "failed");
    setTimeout(() => setState("idle"), ok ? 1500 : 4000);
  }
  return (
    <span className="inline-flex items-center gap-2">
      <code
        ref={codeRef}
        onClick={() => selectText(codeRef.current)}
        className="cursor-text select-all rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-xs text-neutral-800"
      >
        {value}
      </code>
      <button type="button" onClick={() => { void copy(); }} className="text-[11px] font-medium text-indigo-600 hover:text-indigo-700">
        {state === "copied" ? "Copied" : "Copy"}
      </button>
      {state === "failed" && <span className="text-[11px] text-amber-700">Selected: press ⌘C</span>}
    </span>
  );
}

export function TenantSetupFlow({
  tenantId, tenantName, packageLabel, statamicBaseUrl, siteInitializedAt, cmsProvisionedAt = null, rolloutBlocked = null, canRollout = true, domain, dnsPoints, pageCheck = null, cmsWrite = null, expectedHost, cnameTarget, children,
}: Props) {
  const router = useRouter();
  const [rollout, setRollout] = useState<RolloutResult | null>(null);
  const [rolling, startRollout] = useTransition();
  const [dns, setDns] = useState<{ verified: boolean; found?: string[]; error?: string } | null>(null);
  const [checking, startCheck] = useTransition();

  // The environment exists once it has an address; it is READY once the CMS can
  // take pages. Right after a (re)deploy it answers a 503 page for a while.
  const envExists = Boolean(statamicBaseUrl) || rollout?.status === "ready";
  const cmsReady  = cmsWrite === null ? envExists : cmsWrite === "ready";
  const envReady  = envExists && cmsReady;
  // Only what the DNS says counts: the rollout marks the domain row active at once.
  const dnsReady  = dnsPoints || dns?.verified === true;
  // Done only when the chosen pages are in the CMS. When the CMS cannot be read
  // the run counts, with a note; when pages are missing it does not.
  const pagesMissing = pageCheck?.reachable ? pageCheck.missing : [];
  // Content set up before this route existed, or by the rollout's own seed.
  const setUpElsewhere = !siteInitializedAt && Boolean(cmsProvisionedAt);
  const siteReady = (Boolean(siteInitializedAt) && pagesMissing.length === 0) || setUpElsewhere;

  const host       = domain?.hostname ?? expectedHost;
  const dnsName    = rollout?.dnsHost ?? host.replace(/\.misterchameleon\.nl$/, "");
  // The legacy target always works when Vercel gives no project-specific one.
  const dnsValue   = rollout?.dnsCnameValue ?? cnameTarget ?? "cname.vercel-dns.com";
  const vercelRefused = (rollout?.warnings ?? []).some((w) => /Vercel domain add failed/i.test(w));
  const cpUrl      = rollout?.cpUrl ?? (statamicBaseUrl ? `${statamicBaseUrl.replace(/\/$/, "")}/cp` : null);
  const publicUrl  = `https://${host}`;

  const state = (done: boolean, open: boolean): StepState => (done ? "done" : open ? "current" : "locked");

  async function runRollout() {
    // Run again on a live site is not harmless: a new CP password, a new app
    // key (editors are logged out) and two redeploys (the CMS is briefly down).
    if (envExists && !(await confirmDialog(
      "Run the rollout again? This sets a new CP password and a new app key (editors are logged out), and redeploys the CMS twice: it is briefly unavailable.",
      { confirmLabel: "Run again", danger: true },
    ))) return;
    setRollout(null);
    startRollout(async () => {
      const r = await rolloutTenantSiteAction(tenantId);
      setRollout(r);
      router.refresh();
    });
  }

  function runDnsCheck() {
    if (!domain) return;
    setDns(null);
    startCheck(async () => {
      const r = await checkDomainDnsAction(tenantId, domain.hostname);
      setDns(r.ok ? { verified: r.points, found: r.found } : { verified: false, error: r.error });
      if (r.ok && r.points) router.refresh();
    });
  }

  return (
    <section aria-labelledby="setup-flow-h" className="mb-10">
      <div className="mb-4">
        <h2 id="setup-flow-h" className="text-base font-semibold text-neutral-900">Set up the site</h2>
        <p className="mt-0.5 text-sm text-neutral-500">Five steps, in this order. Each one opens when the one before it is done.</p>
      </div>

      <ol className="space-y-3">
        <StepCard
          n={1}
          title="Tenant created"
          state="done"
          summary={<><span className="font-medium text-neutral-700">{tenantName}</span> · {packageLabel} · Statamic</>}
        />

        <StepCard
          n={2}
          title="Statamic environment"
          state={state(envReady, true)}
          summary={envReady
            ? <>Running at <a href={statamicBaseUrl ?? rollout?.cpUrl ?? "#"} className="text-indigo-600 hover:underline">{(statamicBaseUrl ?? "").replace(/^https?:\/\//, "") || "its Ploi host"}</a>.</>
            : envExists && cmsWrite === "down"
              ? <span className="text-amber-700">Statamic is starting up. After a deploy this takes a few minutes. Check again shortly.</span>
              : envExists && cmsWrite === "no-token"
                ? <span className="text-amber-700">Statamic runs, but cannot take pages yet: its write token is missing. Run again sets it.</span>
                : "Creates the site's own repo with the Mister Chameleon add-on, its app on Ploi Cloud, and connects both to this tenant. Takes a few minutes."}
        >
          {rolloutBlocked ? (
            <p className="max-w-xl rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              {rolloutBlocked}
            </p>
          ) : !canRollout ? (
            <p className="text-xs text-neutral-500">A platform admin sets up the environment.</p>
          ) : (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => { void runRollout(); }}
              disabled={rolling}
              className={envExists
                ? "rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
                : "rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"}
            >
              {rolling ? "Setting up… (a few minutes)" : envExists ? "Run again" : rollout?.status === "host-pending" ? "Check again" : "Set up the environment"}
            </button>
            {envExists && !envReady && cmsWrite === "down" && !rolling && (
              <button
                type="button"
                onClick={() => router.refresh()}
                className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
              >
                Check again
              </button>
            )}
            {envExists && !rolling && <span className="text-[11px] text-neutral-400">Reuses the repo and the app. Gives a new CP password.</span>}
          </div>
          )}

          {rollout && !rollout.ok && (
            <p className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{rollout.error}</p>
          )}
          {rollout?.status === "host-pending" && (
            <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Ploi is still giving the app its address. Wait a minute and press Check again: what is already built is reused.
            </p>
          )}
          {rollout?.ok && rollout.cpPassword && (
            <div className="mt-3 space-y-1 rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-700">
              <p className="font-medium text-neutral-800">Statamic login. The password is shown only now.</p>
              {cpUrl && <p>CP: <a href={cpUrl} className="text-indigo-600 hover:underline">{cpUrl}</a></p>}
              {rollout.cpEmail && <p>Email: <Copyable value={rollout.cpEmail} /></p>}
              <p>Password: <Copyable value={rollout.cpPassword} /></p>
            </div>
          )}
          {rollout?.steps && rollout.steps.length > 0 && (
            <details className="mt-3 text-xs text-neutral-500">
              <summary className="cursor-pointer select-none font-medium text-neutral-600">What was done ({rollout.steps.length} steps)</summary>
              <ul className="mt-2 space-y-0.5">
                {rollout.steps.map((s, i) => (
                  <li key={i}><span className={s.ok ? "text-emerald-600" : "text-amber-600"}>{s.ok ? "✓" : "!"}</span> {s.label}: <span className="text-neutral-400">{s.note}</span></li>
                ))}
              </ul>
              {rollout.warnings && rollout.warnings.length > 0 && (
                <ul className="mt-2 space-y-0.5 text-amber-700">{rollout.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
              )}
            </details>
          )}
        </StepCard>

        <StepCard
          n={3}
          title="DNS"
          state={state(dnsReady, envExists)}
          summary={dnsReady
            ? <><a href={publicUrl} className="text-indigo-600 hover:underline">{host}</a> points at the platform.</>
            : <>Set one record at your DNS provider (Strato) so <span className="font-mono">{host}</span> reaches the site.</>}
        >
          {!dnsReady && (
            <div className="space-y-3">
              <div className="grid max-w-xl grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs">
                <span className="text-neutral-500">Type</span><span className="font-mono text-neutral-800">CNAME</span>
                <span className="text-neutral-500">Name</span><span><Copyable value={dnsName} /></span>
                <span className="text-neutral-500">Points to</span>
                <span><Copyable value={dnsValue} /></span>
              </div>
              <p className="max-w-xl text-[11px] text-neutral-500">
                The domain also has to be on the platform&apos;s Vercel project (Settings → Domains). Step 2 adds it when the Vercel token allows it.
              </p>
              {vercelRefused && (
                <p className="max-w-xl rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Vercel refused to add <span className="font-mono">{host}</span> (not authorized). Add it to the Vercel project yourself, or give the platform&apos;s Vercel token access to domains.
                </p>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={runDnsCheck}
                  disabled={checking || !domain}
                  className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {checking ? "Checking…" : "Check DNS"}
                </button>
                {dns && !dns.verified && !dns.error && (
                  <span className="text-xs text-amber-700">
                    Not there yet{dns.found && dns.found.length > 0 ? <> (it points to {dns.found.join(", ")})</> : null}. A new record can take a few minutes up to an hour.
                  </span>
                )}
                {dns?.error && <span className="text-xs text-red-700">{dns.error}</span>}
              </div>
            </div>
          )}
        </StepCard>

        <StepCard
          n={4}
          title="Initialize the site"
          state={state(siteReady, envReady)}
          summary={pagesMissing.length > 0
            ? <span className="text-amber-700">
                Initialize site ran, but {pagesMissing.length} of {pageCheck?.expected.length ?? pagesMissing.length} pages are not in Statamic: {pagesMissing.join(", ")}. Run it again below.
              </span>
            : setUpElsewhere
              ? <span className="text-amber-700">The content is already in Statamic (set up by the rollout or Sync CMS). Initialize site below writes over its pages.</span>
            : siteReady
              ? (pageCheck && !pageCheck.reachable
                  ? "Initialize site ran. Statamic could not be read just now to check the pages."
                  : pageCheck
                    ? `All ${pageCheck.expected.length} pages are in Statamic. You can run it again below.`
                    : "Pages, modules and adaptive blocks are in place. You can run it again below.")
              : "Pick the kind of site and whether pages start empty. Can already be done while DNS is on its way."}
        >
          {children}
        </StepCard>

        <StepCard
          n={5}
          title="Open the site"
          state={state(envReady && dnsReady && siteReady, envReady && siteReady)}
          summary="Check the site, and edit its content in Statamic."
        >
          <div className="flex flex-wrap gap-3 text-sm">
            <a href={publicUrl} target="_blank" rel="noreferrer" className="rounded-md bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700">Open {host}</a>
            {cpUrl && <a href={cpUrl} target="_blank" rel="noreferrer" className="rounded-md border border-neutral-300 bg-white px-4 py-2 font-medium text-neutral-700 hover:bg-neutral-50">Open Statamic</a>}
          </div>
        </StepCard>
      </ol>
    </section>
  );
}
