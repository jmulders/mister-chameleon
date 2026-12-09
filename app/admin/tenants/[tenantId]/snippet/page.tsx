/**
 * Admin — Tenant Workspace › Snippet
 *
 * Installation hub for the JavaScript snippet integration.
 *
 * Accessible at /admin/tenants/[tenantId]/snippet.
 *
 * ─── What this page does ─────────────────────────────────────────────────────
 *
 *   1. Displays the site key (or a "Generate" prompt if none exists yet).
 *   2. Shows a copy-ready `<script>` tag for the operator to paste into their
 *      site's `<head>`.
 *   3. Allows the operator to enable/disable the snippet integration.
 *   4. Explains the `data-mc-slot` markup convention with examples.
 *   5. Allows key regeneration (invalidates the previous key immediately).
 */

import { notFound }          from "next/navigation";
import { getTenantById }     from "@/tenant/server";
import { resolveSiteMode }   from "@/lib/site-mode";
import { SnippetTabs }       from "./_components/SnippetTabs";
import { resolveRequestBaseUrl } from "@/lib/base-url";

export const metadata = {
  title: "Snippet Integration",
};

export default async function SnippetPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;

  const tenant = await getTenantById(tenantId);
  if (!tenant) notFound();

  // Resolve the origin the snippet is loaded from. Without an explicit setting
  // it is the host this admin is being served on, which also serves
  // /api/snippet.js. The fallback used to be a fixed domain that is not ours:
  // a customer copying the tag would have loaded a script from a stranger.
  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL ??
    process.env.NEXTAUTH_URL ??
    (await resolveRequestBaseUrl());

  const snippetSrc   = `${appUrl}/api/snippet.js`;
  const siteKey      = tenant.snippet?.siteKey ?? null;
  const enabled      = tenant.snippet?.enabled ?? false;
  const generatedAt  = tenant.snippet?.siteKeyGeneratedAt ?? null;
  const selectorMap  = tenant.snippet?.selectorMap ?? {};
  const allowedOrigins = tenant.snippet?.allowedSnippetOrigins ?? [];
  const revealMs     = tenant.snippet?.revealMs ?? null;
  const callMs       = tenant.snippet?.callMs ?? null;
  const consentMs    = tenant.snippet?.consentMs ?? null;
  const consentSource = tenant.snippet?.consentSource ?? "auto";

  return (
    <div className="p-4 sm:p-8">
      <div className="mb-8">
        <h1 className="text-xl font-semibold text-neutral-900">Snippet Integration</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Add one script tag to your site&apos;s <code className="font-mono text-xs bg-neutral-100 px-1 py-0.5 rounded">&lt;head&gt;</code>.
          The snippet personalises your existing pages in real-time, with no server-side changes required.
        </p>
        <p className="mt-2 text-xs text-neutral-500">
          To match rules on page attributes, declare them under{" "}
          <a href={`/admin/tenants/${tenantId}/rules/attributes`} className="font-medium text-indigo-600 hover:underline">
            Personalization &rarr; Custom attributes
          </a>{" "}
          and supply them on the page with{" "}
          <code className="font-mono text-xs bg-neutral-100 px-1 py-0.5 rounded">data-mc-attr-&lt;name&gt;</code>.
        </p>
      </div>

      {/* A site the platform serves itself does not use the snippet: "Off"
          there is right, not a fault (owner asked, 9 Dec 2026). */}
      {resolveSiteMode(tenant) !== "embed" && (
        <div className="mb-6 rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-xs text-blue-800" data-testid="snippet-not-needed">
          <strong>This site does not need the snippet.</strong> The platform serves it and personalises it on the server,
          so the adaptive blocks already work there. Use the snippet only to show adaptive blocks on another site, such as
          a separate shop or landing pages.
        </div>
      )}

      <SnippetTabs
        tenantId={tenantId}
        siteKey={siteKey}
        enabled={enabled}
        generatedAt={generatedAt}
        snippetSrc={snippetSrc}
        selectorMap={selectorMap}
        allowedOrigins={allowedOrigins}
        revealMs={revealMs}
        callMs={callMs}
        consentMs={consentMs}
        consentSource={consentSource}
        slotSuggestions={SLOT_SUGGESTIONS}
      />
    </div>
  );
}

// Common slot names, surfaced as autocomplete hints in the selector editor.
const SLOT_SUGGESTIONS = [
  "hero-title", "hero-subtitle", "hero-tag",
  "hero-cta-label", "hero-cta-href", "hero-cta2-label", "hero-cta2-href",
  "proof-title",
  "cta-title", "cta-text", "cta-cta-label", "cta-cta-href",
  "feature-title", "feature-subtitle",
  "conversion-title", "conversion-text",
  "notification-message",
] as const;
