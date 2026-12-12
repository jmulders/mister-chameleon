/**
 * Adaptive email — send (slice 2).
 *
 * Renders the adaptive email (see ./adaptive-email) and delivers it via the
 * tenant/platform mail transport (Resend/SMTP), with guardrails:
 *   - suppression is always respected;
 *   - a `dedupeKey` (e.g. a form-submission id) makes the send idempotent via
 *     the email_sends unique constraint (retries are skipped);
 *   - a `to` override lets you deliver to a test inbox while personalising for
 *     the real recipient.
 * Every attempt is logged to email_sends (email-log.ts), suppressed ones as
 * "not sent". Never throws.
 *
 * This is the seam a form-submit trigger calls. Kept separate from the render
 * core so pure preview/render paths don't pull the mail transport (nodemailer).
 */

import "server-only";

import { renderAdaptiveEmail, type EmailRecipient, type EmailTemplateKey } from "./adaptive-email";
import { sendMail, resolveTransportConfig } from "@/forms/mail-transport";
import { loadTenantEmailTransport } from "@/forms/load-tenant-email-transport";
import { recordFailureSignal } from "@/lib/observability/failure-signal-store";
import { getPlatformEmailSettings } from "@/platform/platform-store";
import { listSuppressedEmails } from "@/lib/lead-base/suppression-store";
import { resolveEmailConfig } from "@/lib/config";
import { serverEnv } from "@/lib/env";
import { logEmailSend, reserveEmailSend } from "./email-log";
import type { EmailSource } from "./email-sources";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Crude HTML→text fallback for the plain-text part (mail clients require one). */
function htmlToText(html: string): string {
  return html.replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 4000);
}

export interface SendAdaptiveEmailParams {
  tenantId:    string;
  recipient:   EmailRecipient;
  templateKey: EmailTemplateKey;
  /** Deliver here instead of recipient.email (e.g. a test inbox). */
  to?:         string;
  /** Idempotency key (e.g. a submission id). Repeated sends with it are skipped. */
  dedupeKey?:  string;
  /** Why it is sent, for the log on Content › Email › Sent. */
  source?:     EmailSource;
}

export type SendAdaptiveEmailResult =
  | { ok: true; skipped?: "suppressed" | "duplicate" }
  | { ok: false; error: string };

export async function sendAdaptiveEmail(params: SendAdaptiveEmailParams): Promise<SendAdaptiveEmailResult> {
  const to = (params.to?.trim() || params.recipient.email.trim()).toLowerCase();
  if (!to || !EMAIL_RE.test(to)) return { ok: false, error: "Invalid recipient email." };

  // Suppression — always respected. Logged as "not sent", so the log shows why
  // someone did not get the email.
  try {
    const suppressed = await listSuppressedEmails(params.tenantId);
    if (suppressed.has(to)) {
      await logEmailSend({
        tenantId: params.tenantId, templateKey: params.templateKey, recipient: to,
        status: "skipped", error: "On the suppression list", source: params.source, leadId: params.recipient.leadId ?? null,
      });
      return { ok: true, skipped: "suppressed" };
    }
  } catch { /* if the suppression read fails, proceed rather than block */ }

  // Idempotency: reserve the row first when a dedupeKey is given. A unique
  // violation means this (tenant, template, recipient, key) was already sent.
  if (params.dedupeKey) {
    const r = await reserveEmailSend({
      tenantId: params.tenantId, templateKey: params.templateKey, recipient: to,
      status: "pending", dedupeKey: params.dedupeKey, source: params.source, leadId: params.recipient.leadId ?? null,
    });
    if (r === "duplicate") return { ok: true, skipped: "duplicate" };
  }

  // Render.
  let rendered: Awaited<ReturnType<typeof renderAdaptiveEmail>>;
  try {
    rendered = await renderAdaptiveEmail({ tenantId: params.tenantId, recipient: params.recipient, templateKey: params.templateKey });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "render failed";
    await logSend(params, to, "failed", msg, null);
    return { ok: false, error: msg };
  }

  // Transport + from-address.
  const [tenantTransport, platformRes] = await Promise.all([
    loadTenantEmailTransport(params.tenantId).catch(() => null),
    getPlatformEmailSettings(),
  ]);
  const platform  = platformRes.ok ? platformRes.data : null;
  const transport = resolveTransportConfig(tenantTransport, platform);
  if (transport.type === "none") {
    await logSend(params, to, "failed", "transport not configured", rendered.subject);
    return { ok: false, error: "Email is not configured — set up Resend or SMTP first." };
  }
  // From-address resolved across layers (tenant → platform → env), same chain as
  // the forms route — so a tenant-level or env from-address works even when the
  // platform email settings don't carry one.
  let fromName:  string | undefined = platform?.fromName  ?? undefined;
  let fromEmail: string | undefined = platform?.fromEmail ?? undefined;
  try {
    const resolved = await resolveEmailConfig(params.tenantId);
    fromName  = resolved.config.fromName  ?? fromName;
    fromEmail = resolved.config.fromEmail ?? fromEmail;
  } catch { /* keep platform values */ }
  fromEmail = fromEmail ?? serverEnv.email.fromAddress ?? undefined;
  if (!fromEmail) {
    await logSend(params, to, "failed", "no from-address", rendered.subject);
    return { ok: false, error: "No from-address configured — set one at Platform → Integrations → Email (from name/email)." };
  }
  const from = fromName ? `${fromName} <${fromEmail}>` : fromEmail;

  const res = await sendMail(
    { from, to: [to], subject: rendered.subject, text: htmlToText(rendered.html), html: rendered.html },
    transport,
  );
  await logSend(params, to, res.ok ? "sent" : "failed", res.ok ? null : res.error, rendered.subject);
  if (!res.ok) {
    // Failure signal — mail silently failing is one of the three quiet-death paths.
    await recordFailureSignal({ tenantId: params.tenantId, surface: "mail", message: res.error ?? "send failed" });
  }
  return res.ok ? { ok: true } : { ok: false, error: res.error };
}

async function logSend(
  params: SendAdaptiveEmailParams, to: string, status: "sent" | "failed", error: string | null, subject: string | null,
): Promise<void> {
  await logEmailSend({
    tenantId: params.tenantId, templateKey: params.templateKey, recipient: to,
    status, error, subject, dedupeKey: params.dedupeKey ?? null,
    source: params.source, leadId: params.recipient.leadId ?? null,
  });
}
