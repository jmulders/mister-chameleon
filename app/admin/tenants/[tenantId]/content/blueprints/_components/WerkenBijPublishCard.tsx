"use client";

/** Publishes the werken-bij motivation pages of misterchameleon.nl (platform admins only). */

import { useState, useTransition } from "react";
import { publishWerkenBijMotivationAction, type PublishWerkenBijResult } from "../werken-bij-actions";

export function WerkenBijPublishCard({ tenantId, pages }: { tenantId: string; pages: { slug: string; title: string }[] }) {
  const [result, setResult] = useState<PublishWerkenBijResult | null>(null);
  const [pending, start] = useTransition();

  return (
    <section className="mb-8 rounded-xl border border-indigo-200 bg-indigo-50/50 p-5">
      <h2 className="text-sm font-semibold text-neutral-900">Werken bij: pages per motivation</h2>
      <p className="mt-1 text-sm text-neutral-600">
        Publishes the overview, a page per motivation and /solliciteren with the application form on this site,
        with their illustrations, adds the buttons to the /werken-bij hero and the five motivation rules next to the
        existing rules. Running it again updates the same pages and keys.
      </p>
      <ul className="mt-3 flex flex-wrap gap-2 text-xs">
        {pages.map((p) => (
          <li key={p.slug} className="rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-neutral-700">
            {p.title} <span className="font-mono text-neutral-400">/{p.slug}</span>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={pending}
          onClick={() => start(async () => setResult(await publishWerkenBijMotivationAction(tenantId)))}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {pending ? "Publishing…" : "Publish werken-bij pages"}
        </button>
      </div>
      {result && (
        <div className="mt-3 text-sm" role="status">
          {result.ok
            ? <p className="text-emerald-700">Published {result.pagesWritten.length} pages, {result.blocksWritten} blocks, {result.rulesAdded} new rules, werken-bij buttons {result.heroButtons}.</p>
            : <p className="text-red-600">{result.error}</p>}
          {result.warnings.length > 0 && (
            <ul className="mt-1 list-disc pl-5 text-amber-800">{result.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
          )}
        </div>
      )}
    </section>
  );
}
