/**
 * Content › Email › When: every automatic route that emails a visitor or lead,
 * in one list. Per route: when it goes out, whether it is on, which email it
 * sends, where it is set, and how many went out in the last 30 days.
 * Server component; the follow-up after a form is switched here.
 */

import Link from "next/link";
import { ADMIN_LOCALE, ADMIN_TIME_ZONE } from "@/lib/admin-date";
import type { EmailTriggers } from "@/lib/email/email-triggers";
import { pickStats, type TemplateSendStats } from "@/lib/email/email-sources";
import { FormFollowUpCard } from "./EmailPreviewClient";

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString(ADMIN_LOCALE, { timeZone: ADMIN_TIME_ZONE, day: "numeric", month: "short" });
}

function Numbers({ s }: { s: TemplateSendStats }) {
  if (s.sent + s.failed + s.skipped === 0) return <span className="text-neutral-400">None in the last 30 days</span>;
  return (
    <span>
      <strong className="font-semibold text-neutral-800">{s.sent}</strong> sent
      {s.failed > 0 && <span className="text-red-600"> · {s.failed} failed</span>}
      {s.skipped > 0 && <span> · {s.skipped} not sent</span>}
      {s.lastSent && <span className="text-neutral-400"> · last {fmtDate(s.lastSent)}</span>}
    </span>
  );
}

function State({ on, manual }: { on: boolean; manual?: boolean }) {
  const cls = manual ? "bg-indigo-50 text-indigo-700 ring-indigo-200"
    : on ? "bg-green-50 text-green-700 ring-green-200" : "bg-neutral-100 text-neutral-500 ring-neutral-200";
  return <span className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${cls}`}>{manual ? "By hand" : on ? "On" : "Off"}</span>;
}

function Row({ title, state, when, email, numbers, children }: {
  title: string; state: React.ReactNode; when: React.ReactNode; email: React.ReactNode; numbers: TemplateSendStats; children?: React.ReactNode;
}) {
  return (
    <li className="px-5 py-4">
      <div className="flex items-start justify-between gap-3">
        <h4 className="text-sm font-semibold text-neutral-900">{title}</h4>
        {state}
      </div>
      <p className="mt-1 text-sm text-neutral-600">{when}</p>
      <dl className="mt-2 grid gap-x-6 gap-y-1 text-xs text-neutral-500 sm:grid-cols-[auto_1fr]">
        <dt className="font-medium text-neutral-500">Email</dt><dd>{email}</dd>
        <dt className="font-medium text-neutral-500">Last 30 days</dt><dd><Numbers s={numbers} /></dd>
      </dl>
      {children}
    </li>
  );
}

export function EmailWhenTab({ tenantId, triggers, stats, templates }: {
  tenantId:  string;
  triggers:  EmailTriggers;
  stats:     Record<string, TemplateSendStats>;
  templates: { key: string; label: string }[];
}) {
  const base  = `/admin/tenants/${tenantId}`;
  const label = (k: string) => templates.find((t) => t.key === k)?.label ?? k;
  const tplLink = (k: string) => (
    <Link href={`?tab=templates&template=${encodeURIComponent(k)}`} className="font-medium text-indigo-600 hover:underline">{label(k)}</Link>
  );
  const anyConfirmation = triggers.confirmations.some((c) => c.on);

  return (
    <div className="space-y-4">
      <div data-tour="content-email-when" className="rounded-xl border border-neutral-200 bg-white shadow-sm">
        <div className="border-b border-neutral-100 p-5">
          <h3 className="text-base font-semibold text-neutral-900">When an email goes out</h3>
          <p className="mt-1 text-sm text-neutral-600">
            Every email the site sends to visitors and leads, and what makes it go out. Open an email to change its
            text under Templates; see who got what under Sent.
          </p>
        </div>
        <ul className="divide-y divide-neutral-100">
          {triggers.confirmations.map((c) => (
            <Row
              key={c.formKey}
              title={`Confirmation: ${c.formTitle}`}
              state={<State on={c.on} />}
              when={<>Right after someone submits the {c.formTitle} form. Switched on or off under{" "}
                <Link href={`${base}/content/forms/${encodeURIComponent(c.formKey)}`} className="font-medium text-indigo-600 hover:underline">Forms › {c.formTitle}</Link>.</>}
              email={c.adaptive
                ? <>{tplLink(`${c.formKey}_followup`)}, with your variants</>
                : <>The plain confirmation text of the form{templates.some((t) => t.key === `${c.formKey}_followup`) ? <> (add variants to {tplLink(`${c.formKey}_followup`)} to personalise it)</> : null}</>}
              numbers={pickStats(stats, "form_confirmation", c.logKeys)}
            />
          ))}

          <Row
            title="Follow-up after a form"
            state={<State on={triggers.formFollowUp.on} />}
            when="Once per lead, right after their first form submission on the site."
            email={triggers.formFollowUp.on && triggers.formFollowUp.templateKey ? tplLink(triggers.formFollowUp.templateKey) : "Choose one below"}
            numbers={pickStats(stats, "form_followup")}
          >
            {triggers.formFollowUp.on && anyConfirmation && (
              <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Someone who fills in a form with a confirmation gets two emails: the confirmation and this follow-up.
                Turn one of them off if one email is enough.
              </p>
            )}
            <div className="mt-3">
              <FormFollowUpCard tenantId={tenantId} templates={templates}
                formSubmit={{ enabled: triggers.formFollowUp.on, templateKey: triggers.formFollowUp.templateKey }} />
            </div>
          </Row>

          <Row
            title="Letter follow-up"
            state={<State on={triggers.letterFollowUp.on} />}
            when={<>{triggers.letterFollowUp.days} days after someone scanned a printed letter and did not fill in a form yet. Set under{" "}
              <Link href={`${base}/content/letters`} className="font-medium text-indigo-600 hover:underline">Letters</Link>{" "}
              (follow-up: send an email).</>}
            email={tplLink("letter_followup")}
            numbers={pickStats(stats, "letter_followup")}
          />

          <Row
            title="Campaign"
            state={<State on manual />}
            when={<>When you send it, to the leads you pick, from <Link href="?tab=send" className="font-medium text-indigo-600 hover:underline">Send</Link>.</>}
            email="The one you choose when sending"
            numbers={pickStats(stats, "campaign")}
          />
        </ul>
      </div>

      <p className="px-1 text-xs text-neutral-500">
        Emails to your own team, such as a new form submission or a sales alert after a scanned letter, are set under{" "}
        <Link href={`${base}/content/forms`} className="text-indigo-600 hover:underline">Forms</Link> (recipients) and{" "}
        <Link href={`${base}/content/letters`} className="text-indigo-600 hover:underline">Letters</Link>, and are not listed here.
      </p>
    </div>
  );
}
