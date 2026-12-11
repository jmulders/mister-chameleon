"use client";

/**
 * SnippetTabs
 *
 * Tab shell for the Snippet Integration page.
 *
 * Tabs:
 *   Install       — site key, script tag, markup guide (SnippetPageClient)
 *   How it works  — end-to-end flow explainer (HowItWorksContent)
 *
 * State is local — no URL change needed; the sub-page
 * /snippet/how-it-works now redirects here instead.
 */

import { useState } from "react";
import { SnippetPageClient } from "./SnippetPageClient";
import { SnippetSelectorsEditor } from "./SnippetSelectorsEditor";
import { SnippetOriginsEditor } from "./SnippetOriginsEditor";
import { SnippetTimingEditor } from "./SnippetTimingEditor";
import { SnippetConsentEditor } from "./SnippetConsentEditor";
import { HowItWorksContent } from "./HowItWorksContent";
import { HelpLink } from "@/components/admin/help/HelpProvider";
import { SNIPPET_TAB_SECTIONS } from "@/lib/help/help-sections";

type Tab = "install" | "selectors" | "security" | "timing" | "consent" | "how-it-works";

const TABS: { id: Tab; label: string }[] = [
  { id: "install",       label: "Install"       },
  { id: "selectors",     label: "Selectors"     },
  { id: "security",      label: "Security"      },
  { id: "timing",        label: "Timing"        },
  { id: "consent",       label: "Consent"       },
  { id: "how-it-works",  label: "How it works"  },
];

interface SnippetTabsProps {
  tenantId:    string;
  siteKey:     string | null;
  enabled:     boolean;
  generatedAt: string | null;
  snippetSrc:  string;
  selectorMap: Record<string, string>;
  allowedOrigins: readonly string[];
  revealMs:    number | null;
  callMs:      number | null;
  consentMs:   number | null;
  consentSource: "auto" | "always";
  slotSuggestions: readonly string[];
  initialTab?: Tab;
}

export function SnippetTabs({
  tenantId,
  siteKey,
  enabled,
  generatedAt,
  snippetSrc,
  selectorMap,
  allowedOrigins,
  revealMs,
  callMs,
  consentMs,
  consentSource,
  slotSuggestions,
  initialTab = "install",
}: SnippetTabsProps) {
  const [activeTab, setActiveTab] = useState<Tab>(initialTab);

  return (
    <div>
      {/* ── Tab bar ──────────────────────────────────────────────────────────── */}
      <div className="mb-6 flex items-center border-b border-neutral-200">
        <nav data-tour="snippet-tabs" className="mc-scroll-fade -mb-px flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none]" aria-label="Snippet tabs">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`
                  shrink-0 whitespace-nowrap px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap
                  ${isActive
                    ? "border-indigo-600 text-indigo-600"
                    : "border-transparent text-neutral-500 hover:text-neutral-800 hover:border-neutral-300"
                  }
                `}
                aria-current={isActive ? "page" : undefined}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
        <HelpLink section={SNIPPET_TAB_SECTIONS[activeTab] ?? "snippet"} label={`Uitleg bij ${TABS.find((t) => t.id === activeTab)?.label ?? "dit tabblad"}`} />
      </div>

      {/* ── Tab panels ───────────────────────────────────────────────────────── */}
      {activeTab === "install" && (
        <SnippetPageClient
          tenantId={tenantId}
          siteKey={siteKey}
          enabled={enabled}
          generatedAt={generatedAt}
          snippetSrc={snippetSrc}
          revealMs={revealMs}
          callMs={callMs}
          consentMs={consentMs}
        />
      )}

      {activeTab === "selectors" && (
        <SnippetSelectorsEditor
          tenantId={tenantId}
          initialMap={selectorMap}
          slotSuggestions={slotSuggestions}
        />
      )}

      {activeTab === "security" && (
        <SnippetOriginsEditor
          tenantId={tenantId}
          initialOrigins={allowedOrigins}
        />
      )}

      {activeTab === "timing" && (
        <SnippetTimingEditor
          tenantId={tenantId}
          initialRevealMs={revealMs}
          initialCallMs={callMs}
          initialConsentMs={consentMs}
        />
      )}

      {activeTab === "consent" && (
        <SnippetConsentEditor
          tenantId={tenantId}
          initialSource={consentSource}
        />
      )}

      {activeTab === "how-it-works" && (
        <HowItWorksContent />
      )}
    </div>
  );
}
