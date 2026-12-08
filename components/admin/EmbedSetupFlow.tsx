/**
 * EmbedSetupFlow
 *
 * Setup for a customer that keeps their own site and only adds adaptive blocks
 * (site mode "embed", lib/site-mode.ts). Three steps instead of the rollout
 * route: install the snippet or the Statamic add-on, name the site's domain,
 * make the first blocks. Each step says whether it is done.
 *
 * Server component: the domain editor inside is the Snippet page's own client
 * component, so both places save the same list.
 */

import Link from "next/link";
import { cn } from "@/lib/utils";
import { SnippetOriginsEditor } from "@/app/admin/tenants/[tenantId]/snippet/_components/SnippetOriginsEditor";

interface Props {
  tenantId:       string;
  siteKey:        string | null;
  snippetEnabled: boolean;
  allowedOrigins: readonly string[];
  /** Adaptive blocks of this tenant itself (platform-wide ones not counted). */
  ownBlockCount:  number;
}

function maskKey(key: string): string {
  return key.length <= 8 ? "••••" : `${key.slice(0, 3)}••••••••${key.slice(-4)}`;
}

function Step({ n, title, done, children }: { n: number; title: string; done: boolean; children: React.ReactNode }) {
  return (
    <li className="flex gap-3 rounded-xl border border-neutral-200 bg-white p-4 sm:p-5">
      <span
        aria-hidden="true"
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
          done ? "bg-emerald-100 text-emerald-700" : "bg-indigo-100 text-indigo-700",
        )}
      >
        {done ? "✓" : n}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-semibold text-neutral-900">
          {title}
          <span className={cn("ml-2 text-xs font-normal", done ? "text-emerald-700" : "text-neutral-500")}>
            {done ? "Done" : "To do"}
          </span>
        </h3>
        <div className="mt-2 text-sm text-neutral-600">{children}</div>
      </div>
    </li>
  );
}

export function EmbedSetupFlow({ tenantId, siteKey, snippetEnabled, allowedOrigins, ownBlockCount }: Props) {
  const base = `/admin/tenants/${tenantId}`;
  const installed = Boolean(siteKey) && snippetEnabled;

  return (
    <ol data-testid="embed-setup-flow" className="mb-6 space-y-3">
      <Step n={1} title="Install the snippet or the Statamic add-on" done={installed}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-neutral-200 p-3">
            <p className="text-sm font-medium text-neutral-800">Any site: the snippet</p>
            <p className="mt-1 text-xs text-neutral-500">
              One script tag in the head of the site. Blocks fill in where the page marks a place for them.
            </p>
            <Link href={`${base}/snippet`} className="mt-2 inline-block text-xs font-medium text-indigo-600 hover:underline">
              {siteKey ? "Open the snippet and copy the tag →" : "Create a site key and copy the tag →"}
            </Link>
          </div>
          <div className="rounded-lg border border-neutral-200 p-3">
            <p className="text-sm font-medium text-neutral-800">Statamic: the add-on</p>
            <p className="mt-1 text-xs text-neutral-500">Blocks become a choice in the page builder. In the Statamic project:</p>
            <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs text-neutral-600">
              <li><code className="rounded bg-neutral-100 px-1 font-mono">composer require mister-chameleon/statamic</code></li>
              <li>
                In the .env: <code className="rounded bg-neutral-100 px-1 font-mono">MISTER_CHAMELEON_TENANT_KEY</code>
                {siteKey ? <> = <code className="rounded bg-neutral-100 px-1 font-mono">{maskKey(siteKey)}</code> (copy it on the Snippet page)</> : " = the site key from the Snippet page"}
              </li>
              <li><code className="rounded bg-neutral-100 px-1 font-mono">php please mc:install</code></li>
            </ol>
          </div>
        </div>
        {siteKey && !snippetEnabled && (
          <p className="mt-2 text-xs text-amber-700">The site key exists, but the snippet is switched off. Switch it on on the Snippet page.</p>
        )}
      </Step>

      <Step n={2} title="The domain of your site" done={allowedOrigins.length > 0}>
        <p className="mb-2 text-xs text-neutral-500">
          Only these hosts may show this customer&apos;s blocks, so the public site key cannot be used elsewhere.
        </p>
        <SnippetOriginsEditor tenantId={tenantId} initialOrigins={allowedOrigins} />
      </Step>

      <Step n={3} title="Your first adaptive blocks" done={ownBlockCount > 0}>
        <p className="text-xs text-neutral-500">
          {ownBlockCount > 0
            ? `${ownBlockCount} block${ownBlockCount === 1 ? "" : "s"} made. Rules decide who sees which variant.`
            : "Make a block with a default text and a variant per audience. Rules decide who sees which variant."}
        </p>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium">
          <Link href={`${base}/personalization/blocks`} className="text-indigo-600 hover:underline">Adaptive blocks →</Link>
          <Link href={`${base}/rules`} className="text-indigo-600 hover:underline">Rules →</Link>
          <Link href={`${base}/design?tab=block-styles`} className="text-indigo-600 hover:underline">Block styles →</Link>
        </div>
      </Step>
    </ol>
  );
}
