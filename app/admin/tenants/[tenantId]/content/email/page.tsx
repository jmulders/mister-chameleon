/**
 * Admin — Content › Email.
 *
 * The emails the site sends to visitors and leads, in four tabs (owner,
 * 12 Dec 2026: "waar stel je in wanneer welke email wordt verstuurd en waar
 * zie je welke emails zijn verstuurd aan wie, wanneer"):
 *
 *   When       every automatic route, on or off, where it is set, numbers
 *   Templates  one email at a time: content, variants, preview and test
 *   Send       a campaign to known leads
 *   Sent       the log: when, to whom, which email, why, and the outcome
 *
 * Personalised with the same decision engine and blocks as the website. See
 * docs/design/adaptive-email.md. Auth via the tenant workspace layout.
 */

import Link from "next/link";
import { notFound } from "next/navigation";
import { getTenantById } from "@/tenant/server";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { cn } from "@/lib/utils";
import { EMAIL_TEMPLATES, EMAIL_BLOCK_KEYS } from "@/lib/email/adaptive-email";
import { listEmailSends, emailSendStats } from "@/lib/email/email-log";
import { loadEmailTriggers } from "@/lib/email/email-triggers";
import { formConfirmationKey } from "@/lib/email/email-sources";
import { getAllFormDefinitions } from "@/forms";
import { getEmailTemplatesAction } from "./actions";
import { listEmailVariantsAction } from "./email-variants-actions";
import { BatchCampaignCard, PreviewCard } from "./_components/EmailPreviewClient";
import { EmailTemplatesClient } from "./_components/EmailTemplatesClient";
import { EmailVariantsEditor, type EmailTemplateMeta } from "./_components/EmailVariantsEditor";
import { EmailWhenTab } from "./_components/EmailWhenTab";
import { EmailLogClient } from "./_components/EmailLogClient";

export const dynamic = "force-dynamic";

const TABS = [
  ["when",      "When"],
  ["templates", "Templates"],
  ["send",      "Send"],
  ["sent",      "Sent"],
] as const;
type Tab = (typeof TABS)[number][0];

/** What each template is used for, shown next to it on the Templates tab. */
const TEMPLATE_USE: Record<string, string> = {
  abm_intro:            "For a campaign to your leads.",
  contact_followup:     "The contact form confirmation, once it has variants. Or the follow-up after a form.",
  application_followup: "The application form confirmation, once it has variants. Or the follow-up after a form.",
  appointment_followup: "The appointment form confirmation, once it has variants. Or the follow-up after a form.",
  letter_followup:      "Sent a few days after a scanned letter, when Letters is set to follow up by email.",
};

export default async function EmailPage({
  params, searchParams,
}: {
  params:       Promise<{ tenantId: string }>;
  searchParams: Promise<{ tab?: string; template?: string }>;
}) {
  const { tenantId } = await params;
  const sp = await searchParams;
  const tenant = await getTenantById(tenantId);
  if (!tenant) return notFound();

  const tab: Tab = (TABS.some(([id]) => id === sp.tab) ? sp.tab : "when") as Tab;
  const templates = Object.entries(EMAIL_TEMPLATES).map(([key, t]) => ({ key, label: t.label }));
  const selected  = templates.some((t) => t.key === sp.template) ? sp.template! : templates[0]?.key ?? "";
  const base      = `/admin/tenants/${tenantId}/content/email`;

  // Names for the log, the plain form confirmations included.
  const templateLabels: Record<string, string> = Object.fromEntries(templates.map((t) => [t.key, t.label]));
  for (const f of getAllFormDefinitions()) {
    if (f.action.sendConfirmation) templateLabels[formConfirmationKey(f.key)] = `${f.title} confirmation`;
  }

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <AdminPageHeader
        eyebrow="Content"
        title="Email"
        description="The emails your site sends to visitors and leads: when each one goes out, what it says, and who got it. Each email is personalised with the same rules and blocks as the website."
      />

      <nav aria-label="Email" data-tour="content-email-tabs"
        className="mc-scroll-fade -mx-1 flex gap-1 overflow-x-auto border-b border-neutral-200 px-1 [scrollbar-width:none]">
        {TABS.map(([id, label]) => (
          <Link
            key={id}
            href={`${base}?tab=${id}`}
            aria-current={tab === id ? "page" : undefined}
            className={cn(
              "-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors",
              tab === id ? "border-indigo-600 text-indigo-700" : "border-transparent text-neutral-500 hover:text-neutral-800",
            )}
          >
            {label}
          </Link>
        ))}
      </nav>

      {tab === "when" && (
        <EmailWhenTab
          tenantId={tenantId}
          triggers={await loadEmailTriggers(tenantId, tenant as Parameters<typeof loadEmailTriggers>[1])}
          stats={await emailSendStats(tenantId, 30)}
          templates={templates}
        />
      )}

      {tab === "templates" && await (async () => {
        const overview = await getEmailTemplatesAction(tenantId);
        const meta: EmailTemplateMeta[] = Object.entries(EMAIL_TEMPLATES).map(([key, t]) => ({
          key, label: t.label, defaultSubject: t.subject,
          defaultBlocks: t.blocks.filter((b): b is string => typeof b === "string"),
        }));
        const variants = await listEmailVariantsAction(tenantId, selected);
        return (
          <div className="space-y-4">
            <div data-tour="content-email-pick" className="flex flex-wrap gap-2">
              {templates.map((t) => (
                <Link
                  key={t.key}
                  href={`${base}?tab=templates&template=${encodeURIComponent(t.key)}`}
                  aria-current={t.key === selected ? "page" : undefined}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-sm transition-colors",
                    t.key === selected ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-700" : "border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300",
                  )}
                >
                  {t.label}
                </Link>
              ))}
            </div>
            {TEMPLATE_USE[selected] && <p className="text-sm text-neutral-600"><strong className="font-medium text-neutral-800">Used for:</strong> {TEMPLATE_USE[selected]}</p>}
            {/* key: a fresh editor per template, so a switch never shows another's draft. */}
            <EmailTemplatesClient key={`c-${selected}`} tenantId={tenantId} overview={overview} only={selected} />
            <EmailVariantsEditor key={`v-${selected}`} tenantId={tenantId} blockKeys={[...EMAIL_BLOCK_KEYS]}
              templates={meta} initialVariants={{ [selected]: variants }} only={selected} />
            <PreviewCard key={`p-${selected}`} tenantId={tenantId} templates={templates.filter((t) => t.key === selected)} initialTemplate={selected} />
          </div>
        );
      })()}

      {tab === "send" && <BatchCampaignCard tenantId={tenantId} templates={templates} />}

      {tab === "sent" && (
        <EmailLogClient
          tenantId={tenantId}
          initial={await listEmailSends(tenantId, { page: 0, pageSize: 25 }).catch(() => null)}
          templateLabels={templateLabels}
        />
      )}
    </div>
  );
}
