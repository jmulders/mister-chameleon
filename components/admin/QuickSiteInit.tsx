"use client";

/**
 * QuickSiteInit — step 4 of the guided setup in one choice and one button.
 *
 * The full Initialize site wizard asks for a starter, a page list, modules and
 * a content mode across four sections (owner, 6 Dec 2026: "die is vrij
 * uitgebreid ook. Kan dat makkelijker?"). This asks two things: what kind of
 * site, and whether pages start empty or with example text. Pages and modules
 * follow from the kind of site, as the wizard would pre-select them.
 *
 * It keeps the design chosen at onboarding: unlike a starter in the wizard, it
 * passes no theme. The full wizard stays available below it on the page.
 */

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createSiteAction, checkCmsWriteReadyAction } from "@/app/admin/tenants/[tenantId]/actions";
import type { CreateSiteResult, StarterContentMode } from "@/app/admin/tenants/[tenantId]/types";
import { QUICK_KINDS, quickPlan, type QuickKind } from "@/lib/site-builder/quick-plan";
import { applyBlueprint } from "@/blueprints/apply-blueprint";
import type { ApplyBlueprintResult } from "@/blueprints/blueprint-types";

/** A blueprint as Initialize site offers it: what it adds besides pages. */
export interface BlueprintChoice {
  key:          string;
  name:         string;
  industry:     string;
  ruleCount:    number;
  scoringCount: number;
  sequenceCount: number;
}

export function QuickSiteInit({ tenantId, cmsReady = true, blueprints = [] }: { tenantId: string; cmsReady?: boolean; blueprints?: BlueprintChoice[] }) {
  const router = useRouter();
  const [kind, setKind] = useState<QuickKind>("company");
  // The industry setup: a blueprint's rules, scoring and sequences on top of the
  // pages (moved here from Content › Blueprints, owner 9 Dec 2026). Defaults to
  // the starter that belongs to the kind of site; "" = none.
  const [blueprintKey, setBlueprintKey] = useState<string>(QUICK_KINDS.company.blueprint ?? "");
  const [blueprintResult, setBlueprintResult] = useState<ApplyBlueprintResult | null>(null);
  const [withCareers, setWithCareers] = useState(true);
  const [content, setContent] = useState<StarterContentMode>("none");
  const [result, setResult] = useState<CreateSiteResult | null>(null);
  const [notReady, setNotReady] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // One run at a time, also on a quick double click before the button is
  // disabled: concurrent runs each created the same new page (frissel, 6 Dec
  // 2026: about, news and jobs three times). The CMS write route now locks per
  // entry too; this keeps a second run from starting at all.
  const running = useRef(false);

  function run() {
    if (running.current) return;
    running.current = true;
    setResult(null);
    setBlueprintResult(null);
    setNotReady(null);
    const plan = quickPlan(kind, withCareers);
    start(async () => {
      try {
        // Ask the CMS first: right after a deploy it answers a 503 page for every
        // page, and the run would write nothing.
        const ready = await checkCmsWriteReadyAction(tenantId);
        if (!ready.ok || ready.state !== "ready") {
          setNotReady(!ready.ok
            ? ready.error
            : ready.state === "no-token"
              ? "Statamic cannot take pages yet: its write token is missing. Use Run again in step 2."
              : "Statamic is still starting up after a deploy. Try again in a minute.");
          return;
        }
        const res = await createSiteAction(
          tenantId,
          plan.siteType,
          plan.pages,
          true,          // pages get their block structure
          content,
          false,         // no showcase page
          undefined,     // keep the design chosen at onboarding
          plan.blueprint,
          undefined,
          undefined,
          plan.modules,
        );
        setResult(res);
        // The blueprint's personalisation (rules, scoring, sequences). The run
        // above passed the key too, but without intake data the server skipped
        // it, so a quick Initialize site never added them.
        if (res.ok && blueprintKey) {
          setBlueprintResult(await applyBlueprint({ tenantId, blueprintKey, applyTheme: false, skipPages: true }));
        }
        if (res.ok) router.refresh();
      } finally {
        running.current = false;
      }
    });
  }

  const option = (active: boolean) =>
    `flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors ${
      active ? "border-indigo-400 bg-indigo-50/60" : "border-neutral-200 bg-white hover:border-neutral-300"
    }`;

  return (
    <div className="space-y-4">
      <fieldset className="space-y-2">
        <legend className="mb-1 text-xs font-semibold text-neutral-700">What kind of site?</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {(Object.keys(QUICK_KINDS) as QuickKind[]).map((k) => (
            <label key={k} className={option(kind === k)}>
              <input type="radio" name="quick-kind" className="mt-0.5" checked={kind === k} onChange={() => { setKind(k); setBlueprintKey(QUICK_KINDS[k].blueprint ?? ""); }} />
              <span>
                <span className="block text-sm font-medium text-neutral-900">{QUICK_KINDS[k].label}</span>
                <span className="block text-[11px] text-neutral-500">{QUICK_KINDS[k].description}</span>
              </span>
            </label>
          ))}
        </div>
        {kind === "company" && (
          <label className="mt-1 inline-flex items-center gap-2 text-xs text-neutral-700">
            <input type="checkbox" checked={withCareers} onChange={(e) => setWithCareers(e.target.checked)} />
            Also a careers section with vacancies
          </label>
        )}
      </fieldset>

      {blueprints.length > 0 && (
        <fieldset className="space-y-1.5" data-testid="quick-init-blueprint">
          <legend className="mb-1 text-xs font-semibold text-neutral-700">Industry setup</legend>
          <select
            value={blueprintKey}
            onChange={(e) => setBlueprintKey(e.target.value)}
            className="w-full rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-sm"
          >
            <option value="">None: pages only</option>
            {blueprints.map((b) => (
              <option key={b.key} value={b.key}>
                {b.name} ({b.industry}) · {b.ruleCount} rules, {b.scoringCount} scoring, {b.sequenceCount} sequences
              </option>
            ))}
          </select>
          <p className="text-[11px] text-neutral-500">
            Adds the blueprint&apos;s personalisation rules, scoring and sequences. The pages come from the choice above.{" "}
            <a href={`/admin/tenants/${tenantId}/content/blueprints`} className="text-indigo-600 hover:underline">Compare the blueprints →</a>
          </p>
        </fieldset>
      )}

      <fieldset className="space-y-2">
        <legend className="mb-1 text-xs font-semibold text-neutral-700">Starter text</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className={option(content === "none")}>
            <input type="radio" name="quick-content" className="mt-0.5" checked={content === "none"} onChange={() => setContent("none")} />
            <span>
              <span className="block text-sm font-medium text-neutral-900">Empty blocks</span>
              <span className="block text-[11px] text-neutral-500">The page structure without text. You write everything.</span>
            </span>
          </label>
          <label className={option(content === "fill")}>
            <input type="radio" name="quick-content" className="mt-0.5" checked={content === "fill"} onChange={() => setContent("fill")} />
            <span>
              <span className="block text-sm font-medium text-neutral-900">Example text</span>
              <span className="block text-[11px] text-neutral-500">Placeholder copy to replace. Existing pages are left alone.</span>
            </span>
          </label>
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={run}
          disabled={pending || !cmsReady}
          className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {pending ? "Setting up the site…" : "Initialize site"}
        </button>
        <span className="text-[11px] text-neutral-400">
          {cmsReady ? "Keeps the design you chose." : "Waits until Statamic can take pages (step 2)."}
        </span>
      </div>

      {notReady && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">{notReady}</p>
      )}

      {blueprintResult && (
        <p className={`rounded-md border px-3 py-2 text-xs ${blueprintResult.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"}`} data-testid="quick-init-blueprint-result">
          {blueprintResult.ok
            ? `Industry setup: ${[
                `${blueprintResult.rulesCreated} rules`,
                `${blueprintResult.scoringRulesCreated} scoring rules`,
                `${blueprintResult.sequencesCreated} sequences`,
                ...(blueprintResult.adaptiveBlocksCreated ? [`${blueprintResult.adaptiveBlocksCreated} adaptive blocks`] : []),
                ...(blueprintResult.segmentsCreated ? [`${blueprintResult.segmentsCreated} segments`] : []),
                ...(blueprintResult.interestsCreated ? [`${blueprintResult.interestsCreated} interests`] : []),
              ].join(", ")} added${blueprintResult.rulesSkipped ? ` (${blueprintResult.rulesSkipped} rules you already had were kept)` : ""}.`
            : `Industry setup failed: ${blueprintResult.error}`}
        </p>
      )}

      {result && !result.ok && (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{result.error}</p>
      )}
      {result?.ok && (() => {
        // A page that could not be written is a warning in the report, not a
        // failure: say so instead of "set up" (owner, 6 Dec 2026: no page was
        // written on frissel while this said the site was set up).
        const cms = result.report.cmsContent;
        const pages = cms.pagesCreated ?? 0;
        const problems = cms.status === "error" || cms.status === "warn"
          ? [...(cms.message ? [cms.message] : []), ...result.warnings.filter((w) => !cms.message || !w.includes(cms.message))]
          : result.warnings;
        if (pages === 0 || cms.status === "error") {
          return (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <p className="font-medium">No page was written to the CMS.</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">{problems.slice(0, 6).map((w, i) => <li key={i}>{w}</li>)}</ul>
            </div>
          );
        }
        return (
          <div className={`rounded-md border px-3 py-2 text-xs ${problems.length ? "border-amber-200 bg-amber-50 text-amber-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>
            <p>{pages} page{pages === 1 ? "" : "s"} set up. Edit them in Statamic, or open the site in step 5.</p>
            {problems.length > 0 && <ul className="mt-1 list-disc space-y-0.5 pl-4">{problems.slice(0, 6).map((w, i) => <li key={i}>{w}</li>)}</ul>}
          </div>
        );
      })()}
    </div>
  );
}
