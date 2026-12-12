/**
 * POST /api/forms/[formKey]
 *
 * Platform-owned form submission endpoint.
 *
 * Accepts a JSON body of { [fieldKey]: string } submitted by the
 * FormSectionBlock client component, validates it against the platform-side
 * FormDefinition, and (when valid) runs the configured post-submission actions:
 * optional storage, optional backoffice notification, optional submitter
 * confirmation.
 *
 * ─── Architecture position ───────────────────────────────────────────────────
 *
 *   FormSectionBlock (client) — collects FormData, POSTs JSON to this route
 *        ↓  POST /api/forms/[formKey]
 *   this route                — validates, dispatches actions
 *        ↓
 *   validateSubmission()      — checks rules from FormDefinition
 *   storeSubmission()         — writes to form_submissions table (when enabled)
 *   dispatchBackofficeNotification()   — email via Resend (when enabled)
 *   dispatchSubmitterConfirmation()    — email via Resend (when enabled)
 *
 * ─── Request / response contract ─────────────────────────────────────────────
 *
 *   Request
 *     Method:       POST
 *     Content-Type: application/json
 *     Body:         { [fieldKey: string]: string }
 *
 *   Success response  200
 *     { ok: true, message: string, redirect?: string }
 *
 *   Validation error  422
 *     { ok: false, errors: Record<string, string> }
 *
 *   Unknown form key  404
 *     { ok: false, error: "Form not found" }
 *
 *   Malformed body    400
 *     { ok: false, error: "Invalid request body" }
 *
 * ─── Session linkage ──────────────────────────────────────────────────────────
 *
 *   The handler reads the mc_session_id cookie from the incoming request
 *   (set by middleware) and attaches it to the stored submission row.
 *   This links each submission to the visitor's analytics session.
 *   Submissions without a session (direct API calls, etc.) store session_id = null.
 *
 * ─── Failure safety ───────────────────────────────────────────────────────────
 *
 *   Storage and email dispatch run inside Promise.allSettled() so one failing
 *   action cannot block the others. The webhook runs after the response
 *   (next/server after()), with a 10 s limit, only to an https public host.
 *   Settled rejections are logged but do NOT change the HTTP response: the
 *   submitter always sees success once validation passes.
 *
 * ─── Spam protection ──────────────────────────────────────────────────────────
 *
 *   A honeypot field (_hp), a rate limit per instance (forms/spam.ts), and
 *   Cloudflare Turnstile when the form has it switched on.
 */

import { NextRequest, NextResponse, after } from "next/server";
import { isSafeWebhookUrl } from "@/lib/webhooks/webhook-url";
import { headers }                      from "next/headers";
import { getFormDefinition, resolveFormKey } from "@/forms";
import { validateSubmission }           from "@/forms/validation";
import { addressFieldKeys, lookupDutchAddress } from "@/lib/forms/address-lookup";
import { buildSystemVars }              from "@/forms/validation";
import {
  dispatchBackofficeNotification,
  dispatchSubmitterConfirmation,
  dispatchCMSEmailActions,
  withSenderName,
}                                       from "@/forms/email";
import { storeSubmission }              from "@/forms/storage";
import { recordFailureSignal }          from "@/lib/observability/failure-signal-store";
import {
  checkHoneypot,
  checkRateLimit,
  resolveClientIp,
  verifyTurnstile,
}                                       from "@/forms/spam";
import { getDb }                        from "@/data/db";
import { decryptSecret }                from "@/lib/email-crypto";
import { resolveSession }               from "@/data/session";
import { logger }                       from "@/lib/logger";
import { getProfileClickIds, markProfileConverted } from "@/lib/lead-base/visitor-profiles-store";
import { resolveConsent }                from "@/lib/consent/server-consent";
import { captureInboundLead, extractSubmittedEmail } from "@/lib/lead-base/inbound-capture";
import {
  FORM_LOCATION_COOKIE, FORM_LOCATION_COOKIE_MAX_AGE,
  serializeFormLocation, formLocationFromValues,
} from "@/context/form-location-context";
import { sendConversion }                from "@/lib/ad-sync/conversion-engine";
import { sendAdaptiveEmail }             from "@/lib/email/send-adaptive-email";
import { randomUUID }                    from "node:crypto";
import { logEmailSend }                  from "@/lib/email/email-log";
import { formConfirmationKey }           from "@/lib/email/email-sources";
import { subscribeJobAlert }             from "@/lib/job-alerts/store";
import { EMAIL_TEMPLATE_KEYS, type EmailTemplateKey } from "@/lib/email/adaptive-email";
import { getAdaptiveBlockByKey }         from "@/lib/adaptive-blocks/adaptive-blocks-store";
import { getActiveTenant, getTenantBySiteKey } from "@/tenant/server";
import { emailBrandForTenant, type EmailBrand } from "@/lib/email/layout";
import { isSnippetOriginAllowed }       from "@/lib/snippet/origin-allowlist";
import { fetchCMSFormByName, toPlatformFields } from "@/forms/cms-form";
import { serverEnv }                    from "@/lib/env";
import {
  resolveEmailConfig,
  resolveFormsConfig,
}                                       from "@/lib/config";
import { loadTenantFormOverrides }      from "@/forms/load-tenant-form-overrides";
import { resolveContextualForm }         from "@/forms/context/load";
import { resolveSubmissionPageUrl }      from "@/forms/submission-page";
import { getSiteLocale }                 from "@/lib/site-texts/server";
import { FORM_TEXTS }                    from "@/lib/site-texts/forms";

// ── Types ─────────────────────────────────────────────────────────────────────

interface RouteParams {
  params: Promise<{ formKey: string }>;
}

// ── CORS (cross-origin embeds submit from external customer sites) ─────────────

const FORM_CORS: Record<string, string> = {
  "Access-Control-Allow-Origin":  "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, x-mc-site-key",
  "Access-Control-Max-Age":       "86400",
};

export function OPTIONS(): NextResponse {
  return new NextResponse(null, { status: 204, headers: FORM_CORS });
}

// ── Handler ───────────────────────────────────────────────────────────────────

/**
 * Public entry point. Runs the handler, then stamps CORS headers on whatever it
 * returns so cross-origin form submits (snippet/WP/Statamic) can read the
 * response (success message, 422 field errors, redirect). Same-origin callers
 * ignore the headers.
 */
export async function POST(
  request: NextRequest,
  ctx: RouteParams,
): Promise<NextResponse> {
  let res: NextResponse;
  try {
    res = await handlePost(request, ctx);
  } catch (err) {
    logger.error("[forms] Unhandled error", { err: err instanceof Error ? err.message : String(err) });
    // Shown to the visitor in the form's error banner. Same language rule as
    // in handlePost: the site language, English for a snippet submission.
    const locale = request.headers.get("x-mc-site-key")?.trim()
      ? "en"
      : await getSiteLocale().catch(() => "en" as const);
    res = NextResponse.json({ ok: false, error: FORM_TEXTS[locale].server.error }, { status: 500 });
  }
  for (const [k, v] of Object.entries(FORM_CORS)) res.headers.set(k, v);
  return res;
}

async function handlePost(
  request: NextRequest,
  { params }: RouteParams,
): Promise<NextResponse> {
  const { formKey } = await params;

  // ── 1. Resolve form definition ────────────────────────────────────────────
  //
  //   Resolution order:
  //     a) Platform-registered FormKey (code registry)
  //     b) CMS-managed formDefinition document (Sanity GROQ lookup)
  //
  //   Tenant context is loaded first so the CMS lookup is properly scoped.

  // ── 1a. Load tenant context ──────────────────────────────────────────────
  //
  //   Cross-origin embeds (snippet / WP plugin / Statamic add-on) identify the
  //   tenant by a `x-mc-site-key` header, since the request hits the platform
  //   host and cannot be scoped by domain. When a siteKey resolves a tenant, we
  //   enforce that tenant's snippet origin allowlist (opt-in). Same-origin,
  //   platform-rendered forms send no siteKey and fall back to host resolution.
  let tenantId: string | undefined;
  // The site's look for the mails this submission sends.
  let emailBrand: EmailBrand | null = null;
  const siteKey = request.headers.get("x-mc-site-key")?.trim();
  if (siteKey) {
    const skTenant = await getTenantBySiteKey(siteKey).catch(() => null);
    if (skTenant) {
      if (!isSnippetOriginAllowed(
            request.headers.get("origin"),
            request.headers.get("referer"),
            skTenant.snippet?.allowedSnippetOrigins,
          )) {
        return NextResponse.json({ ok: false, error: "Origin not allowed" }, { status: 403 });
      }
      tenantId = skTenant.tenantId;
      emailBrand = emailBrandForTenant(skTenant);
    }
  } else {
    try {
      const tenant = await getActiveTenant();
      tenantId = tenant.tenantId;
      emailBrand = emailBrandForTenant(tenant);
    } catch {
      // Non-fatal: proceed without tenant scoping.
    }
  }

  // ── 1b. Resolve tenant settings + email config via layered resolvers ──────
  //
  //   Both resolvers implement the standard four-layer model:
  //     tenant → platform → env → system
  //
  //   `resolveFormsConfig` surfaces `effectiveRecipients` and `recipientSource`
  //   so the dispatch layer doesn't need to re-implement the fallback chain.
  //
  //   `resolveEmailConfig` surfaces the merged transport config (type, credentials,
  //   fromName/fromEmail) and the primary `source` for diagnostics.
  //
  //   The email dispatch functions still accept the raw layer objects
  //   (TenantEmailTransport / PlatformEmailSettings) — extract them from
  //   `resolution.layers` so no dispatch-layer refactor is required.
  const [emailResolution, formsResolution] = await Promise.all([
    resolveEmailConfig(tenantId ?? ""),
    resolveFormsConfig(tenantId ?? ""),
  ]);

  const tenantFormSettings  = formsResolution.config;

  // ── 1b-ii. Load per-form override (highest-priority config layer) ─────────
  //
  //   Loaded AFTER the form key is known (we need formKey for the DB lookup).
  //   Applied BEFORE the action dispatch in step 6.  When overrideEnabled is
  //   false, this object has no effect and all tenant defaults apply unchanged.
  //
  //   This lookup runs in parallel with the form-def resolution below but is
  //   declared here so it is available throughout the rest of the handler.
  const formOverridePromise = loadTenantFormOverrides(tenantId ?? "", formKey);
  // Extract raw layers for existing dispatch functions that expect the old types.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tenantTransport     = emailResolution.layers.tenant   as any ?? null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const platformEmailConfig = emailResolution.layers.platform as any ?? null;

  // ── 1c. Try platform registry first ─────────────────────────────────────
  // Tolerate a snake_case CMS handle (Statamic) vs the kebab-case FormKey.
  const resolvedKey = resolveFormKey(formKey);
  const formDef = resolvedKey ? getFormDefinition(resolvedKey) : null;

  // What the submitter reads back (field errors, the thank-you text, the
  // confirmation mail) follows the site language. `formDef` itself stays the
  // English definition: it drives the notification to the tenant's own inbox.
  // A snippet submission (site key) comes from a form the snippet rendered in
  // English on someone else's site, so that one stays English.
  const siteLocale     = siteKey ? "en" : await getSiteLocale();
  const t              = FORM_TEXTS[siteLocale];
  const visitorFormDef = resolvedKey ? getFormDefinition(resolvedKey, siteLocale) : null;

  // ── 1d. Fall back to CMS-managed form definition ─────────────────────────
  const cmsForm = !formDef
    ? await fetchCMSFormByName(formKey, tenantId)
    : null;

  if (!formDef && !cmsForm) {
    return NextResponse.json(
      { ok: false, error: "Form not found" },
      { status: 404 },
    );
  }

  // Await the per-form override now that we know the form exists.
  const formOverride = await formOverridePromise;

  // Derive fields for validation — FormField[] (platform) or converted CMS fields.
  const fieldsForValidation = visitorFormDef
    ? visitorFormDef.fields
    : toPlatformFields(cmsForm!.fields);

  // ── 2. Parse request body ─────────────────────────────────────────────────
  let body: Record<string, string>;
  try {
    const raw = await request.json() as unknown;
    if (!isStringRecord(raw)) {
      return NextResponse.json(
        { ok: false, error: "Invalid request body" },
        { status: 400 },
      );
    }
    body = raw;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid request body" },
      { status: 400 },
    );
  }

  // ── 3. Spam protection ───────────────────────────────────────────────────

  // Resolve headers once here; reused for rate limiting and session (step 5).
  const reqHeaders = await headers();

  // The page the form was submitted from (path + query). The snippet sends it as
  // `_mc_page` because a cross-origin Referer only carries the origin; validated
  // as a root-relative path, else the Referer is used.
  const pageUrl = resolveSubmissionPageUrl(body["_mc_page"], reqHeaders.get("referer"));

  // 3a. Honeypot check — detect bots that blindly fill every input.
  //     Return a fake success so the bot cannot detect it was blocked.
  if (checkHoneypot(body)) {
    const fakeMessage =
      visitorFormDef?.action.successMessage ??
      cmsForm?.successMessage ??
      t.server.received;
    return NextResponse.json({ ok: true, message: fakeMessage }, { status: 200 });
  }

  // 3b. Rate limit — at most RATE_LIMIT_MAX submissions per (IP × formKey)
  //     per RATE_LIMIT_WINDOW_MS.  Returns 429 with a Retry-After header.
  const clientIp   = resolveClientIp(reqHeaders);
  const rateResult = checkRateLimit(clientIp, formKey);
  if (!rateResult.allowed) {
    return NextResponse.json(
      { ok: false, error: t.server.tooManySubmissions },
      {
        status:  429,
        headers: { "Retry-After": String(rateResult.retryAfterSeconds) },
      },
    );
  }

  // 3b-bis. Cloudflare Turnstile (CAPTCHA) — enforced when the per-form
  //   `turnstileEnabled` flag is on (honoured independently of the master
  //   override). Fails OPEN when the tenant has no secret configured (the toggle
  //   is a no-op without keys); rejects when the token is missing or invalid.
  if (formOverride.turnstileEnabled) {
    const secret = await loadTurnstileSecret(tenantId);
    if (secret) {
      const passed = await verifyTurnstile(body["cf-turnstile-response"] ?? "", secret, clientIp);
      if (!passed) {
        return NextResponse.json(
          { ok: false, error: t.server.captchaFailed },
          { status: 403 },
        );
      }
    }
  }

  // ── 3c. Contextual overlay (rules → segment → field set / thank-you) ──────
  //
  //   Re-resolve the same segment the render used, from the submitting page
  //   (path + query, see pageUrl) and the geo header, so validation runs against the
  //   segment's field set (contextual forms can add/drop fields) and the
  //   success message matches. Platform forms only; falls back to the base
  //   definition fields on any error.
  let effectiveFields = fieldsForValidation;
  let contextualSuccess: string | undefined;
  if (formDef) {
    try {
      const refUrl = pageUrl;
      const ctxQuery: Record<string, string> = {};
      refUrl?.searchParams.forEach((v, k) => { ctxQuery[k.toLowerCase()] = v; });
      const country =
        reqHeaders.get("x-vercel-ip-country") || reqHeaders.get("cf-ipcountry") || null;
      const resolved = await resolveContextualForm(tenantId, formKey, {
        path:  refUrl?.pathname,
        query: ctxQuery,
        country,
      }, siteLocale);
      if (resolved) {
        effectiveFields  = resolved.fields;
        contextualSuccess = resolved.successMessage;
      }
    } catch {
      /* keep base fields */
    }
  }

  // ── 4. Validate against the (possibly segment-specific) field set ─────────
  const validation = validateSubmission(effectiveFields, body, siteLocale);

  if (!validation.ok) {
    return NextResponse.json(
      { ok: false, errors: validation.errors },
      { status: 422 },
    );
  }

  // ── 4b. A postcode with a house number has to be a real address ───────────
  //
  //   The form checks this while the visitor types (useAddressAutofill). This
  //   is the same check for a submission that did not come through that hook.
  //   Only a definite "no such address" stops the form. A postcode that is not
  //   Dutch, or an address register that does not answer, lets it through.
  const addressKeys = addressFieldKeys(effectiveFields.map((f) => f.key));
  if (addressKeys) {
    const found = await lookupDutchAddress(
      validation.values[addressKeys.postcode],
      validation.values[addressKeys.houseNumber],
    );
    if (found.status === "not_found") {
      return NextResponse.json(
        { ok: false, errors: { [addressKeys.houseNumber]: t.address.notFound } },
        { status: 422 },
      );
    }
    if (found.status === "ok") {
      // Street and town left empty are filled in, so the stored submission and
      // the notification carry the whole address.
      if (addressKeys.street && !validation.values[addressKeys.street]) validation.values[addressKeys.street] = found.street;
      if (addressKeys.city   && !validation.values[addressKeys.city])   validation.values[addressKeys.city]   = found.city;
    }
  }

  // ── 5. Resolve session from cookie ────────────────────────────────────────
  //
  //   Reads the httpOnly mc_session_id cookie set by middleware.  Used to link
  //   the stored submission to the visitor's analytics session.
  //   Non-fatal: proceeds with sessionId = null when the cookie is absent.
  let sessionId: string | null = null;
  try {
    const resolved = resolveSession(reqHeaders.get("cookie"));
    sessionId = resolved.sessionId;
  } catch {
    // Ignore — submission proceeds without a session link.
  }

  // The page the form was submitted from — stored as the lead's target path.
  const submissionPath = pageUrl?.pathname || "/";

  // ── 6. Derive action flags and dispatch ──────────────────────────────────
  //
  //   All actions run inside Promise.allSettled() — one failure cannot block
  //   the others or change the HTTP response.

  // ── Apply per-form override (highest-priority config layer) ──────────────
  //
  //   Resolution order for each flag (highest → lowest):
  //     form-level override (when overrideEnabled)
  //       → tenant default (tenantFormSettings)
  //       → form definition default (formDef.action.*)
  //
  const isFormOverride = formOverride.overrideEnabled;

  // Effective flags depend on source (platform formDef vs CMS form), then override.
  const shouldStore  = cmsForm
    ? cmsForm.storeSubmissions
    : isFormOverride
      ? formOverride.storeEnabled
      : tenantFormSettings.storeSubmissions;

  const webhookUrl   = tenantFormSettings.webhookUrl ?? formDef?.action.webhookUrl;
  const effectiveKey = formDef?.key ?? cmsForm!.name.current;

  // Per-form recipient override: use form-level custom recipients when set,
  // otherwise fall through to the tenant-level resolved recipients.
  const effectiveOverrideRecipients =
    isFormOverride && formOverride.customRecipients.length > 0
      ? formOverride.customRecipients
      : formsResolution.config.effectiveRecipients.length > 0
        ? formsResolution.config.effectiveRecipients
        : undefined;

  // Per-form notify/confirm flag overrides.
  const effectiveNotify   = isFormOverride
    ? formOverride.notifyEnabled
    : (formDef?.action.notifyBackoffice ?? true);
  const effectiveConfirm  = isFormOverride
    ? formOverride.confirmEnabled
    : tenantFormSettings.sendConfirmationEmails;

  logger.debug("[forms] Resolved config", {
    formKey:        effectiveKey,
    configSource:   isFormOverride ? "form-override" : "tenant",
    notify:         effectiveNotify,
    confirm:        effectiveConfirm,
    store:          shouldStore,
    recipientCount: effectiveOverrideRecipients?.length ?? 0,
    transport:      emailResolution.source,
  });

  // System variables for CMS template interpolation.
  const sysVars = buildSystemVars({
    formName:   effectiveKey,
    tenantName: tenantId ?? "",
  });
  const allTemplateVars = { ...validation.values, ...sysVars };

  // From address for CMS email actions.
  // `emailResolution.config` already merges all layers (tenant → platform → env → system)
  // so we read from it directly instead of re-implementing the fallback chain.
  const { fromName, fromEmail } = emailResolution.config;
  // Per-form subject and sender name (Forms → <form> → Email Customisation).
  const subjectOverride = isFormOverride ? formOverride.customSubject : undefined;
  const senderName      = isFormOverride ? formOverride.customSenderName : undefined;
  const fromAddress = withSenderName(
    fromEmail
      ? (fromName?.trim() ? `${fromName} <${fromEmail}>` : fromEmail)
      : serverEnv.email.fromAddress ?? "noreply@example.com",
    senderName,
  );

  // 6e. Webhook: after the response, so a slow endpoint never keeps the
  //     visitor waiting, with a time limit, and only to an https address on a
  //     public host (the URL is tenant input; the server checks it again here).
  if (webhookUrl) {
    if (!isSafeWebhookUrl(webhookUrl)) {
      logger.warn("[forms] Webhook skipped: not an https address on a public host", { formKey: effectiveKey });
    } else {
      const payload = JSON.stringify({ formKey: effectiveKey, values: validation.values, tenantId: tenantId ?? null });
      after(() =>
        fetch(webhookUrl, {
          method:  "POST",
          headers: { "Content-Type": "application/json" },
          body:    payload,
          signal:  AbortSignal.timeout(10_000),
        })
          .then((res) => {
            if (!res.ok) logger.warn("[forms] Webhook returned non-2xx", { formKey: effectiveKey, status: res.status, url: webhookUrl });
          })
          .catch((err: unknown) => {
            logger.error("[forms] Webhook dispatch failed", { formKey: effectiveKey, error: String(err), url: webhookUrl });
          }),
      );
    }
  }

  await Promise.allSettled([

    // 6a. Storage ─────────────────────────────────────────────────────────
    shouldStore
      ? storeSubmission({
          formKey:   effectiveKey,
          values:    validation.values,
          sessionId,
          tenantId:  tenantId ?? null,
          pathname:  submissionPath,
        }).then((result) => {
          if (!result.ok) {
            logger.warn("[forms] Submission storage failed", {
              formKey: effectiveKey,
              error:   result.error,
            });
            // Failure signal — silent submission loss is the worst quiet death.
            if (tenantId) {
              void recordFailureSignal({ tenantId, surface: "storage", message: result.error ?? "storage failed" });
            }
          }
        })
      : Promise.resolve(),

    // 6a-job. A job alert sign-up becomes a subscription (lib/job-alerts).
    (tenantId && resolvedKey === "job-alert")
      ? subscribeJobAlert(tenantId, String(validation.values["email"] ?? ""), validation.values["field"])
          .then((ok) => { if (!ok) logger.warn("[forms] Job alert subscription failed", { tenantId }); })
      : Promise.resolve(),

    // 6a-bis. Personalization performance — mark the visitor's profile as
    // converted (form submission = conversion), linked by mc_session_id. Fail-open.
    (tenantId && sessionId)
      ? markProfileConverted(tenantId, sessionId)
      : Promise.resolve(),

    // 6a-ter. Inbound lead capture — a submitted email becomes a named lead in the
    // Lead Base (deduped by email) and the visitor profile is upgraded to "known".
    // Voluntary first-party contact, so not consent-gated. Fail-open.
    tenantId
      ? captureInboundLead({
          tenantId,
          visitorKey: sessionId,
          values:     validation.values,
          targetPath: submissionPath,
        })
      : Promise.resolve(),

    // 6a-quater. Conversion feedback — report the form-submit conversion back to
    // the configured ad platforms (Google/Meta/LinkedIn) so bidding optimizes on
    // real leads. No-op unless conversion feedback is configured + enabled. The
    // first-touch gclid/fbclid is attached ONLY under advertising/marketing
    // consent (docs/design/advertising-consent-capi.md).
    tenantId
      ? (async () => {
          const email = extractSubmittedEmail(validation.values);
          if (!email) return;
          const advertisingConsent = resolveConsent(reqHeaders.get("cookie")).advertising;
          const clickIds = (advertisingConsent && sessionId)
            ? await getProfileClickIds(tenantId, sessionId)
            : { gclid: null, fbclid: null };
          await sendConversion(
            tenantId,
            {
              email,
              eventName: "Lead",
              ...(clickIds.gclid  ? { gclid:  clickIds.gclid }  : {}),
              ...(clickIds.fbclid ? { fbclid: clickIds.fbclid } : {}),
            },
            "conversion",
          );
        })()
      : Promise.resolve(),

    // 6b–c. Platform form: backoffice + confirmation ───────────────────────
    ...(formDef ? [
      effectiveNotify
        ? dispatchBackofficeNotification({
            formDef,
            values: validation.values,
            // Use per-form custom recipients when set (form override),
            // otherwise use the tenant → platform → env resolved recipients.
            overrideRecipients: effectiveOverrideRecipients,
            tenantTransport,
            platformEmailConfig,
            brand: emailBrand,
            subjectOverride,
            senderName,
          }).then((result) => {
            if (!result.ok) logger.warn("[forms] Backoffice notification failed", { formKey: effectiveKey, error: result.error });
          })
        : Promise.resolve(),

      (effectiveConfirm && formDef.action.sendConfirmation)
        ? (async () => {
            const staticSend = () => dispatchSubmitterConfirmation({
              formDef: visitorFormDef ?? formDef,
              values: validation.values, tenantTransport, platformEmailConfig, brand: emailBrand,
              senderName,
              ...(tenantFormSettings.replyTo ? { replyTo: tenantFormSettings.replyTo } : {}),
            });
            // The plain confirmation goes in the email log too (Content › Email ›
            // Sent), under "<form>_confirmation", so a tenant sees every email a
            // submitter got.
            const loggedStaticSend = async () => {
              const r = await staticSend();
              const to = r.ok ? r.sentTo : extractSubmittedEmail(validation.values);
              if (tenantId && to && !(r.ok && r.skipped)) {
                await logEmailSend({
                  tenantId, templateKey: formConfirmationKey(formDef.key), recipient: to.trim().toLowerCase(),
                  status: r.ok ? "sent" : "failed", error: r.ok ? null : r.error,
                  subject: r.ok ? (r.subject ?? null) : null, source: "form_confirmation",
                });
              }
              return r;
            };
            // Adaptive confirmation: when the form type maps to an adaptive email
            // template (contact -> contact_followup, etc.) AND the tenant has
            // authored variants for it, send the confirmation through the adaptive
            // pipeline so a rule can pick a subject/variant per recipient. This is
            // opt-in by authoring variants; otherwise the static template is used.
            const templateKey = `${formDef.key}_followup`;
            let result: { ok: boolean; error?: string } = { ok: true };
            if (tenantId && (EMAIL_TEMPLATE_KEYS as readonly string[]).includes(templateKey)) {
              const [block, submitterEmail] = [
                await getAdaptiveBlockByKey(`email:${templateKey}`, tenantId).catch(() => null),
                extractSubmittedEmail(validation.values),
              ];
              if (block?.adaptiveVariants?.length && submitterEmail) {
                const res = await sendAdaptiveEmail({
                  tenantId, recipient: { email: submitterEmail }, templateKey: templateKey as EmailTemplateKey,
                  dedupeKey: `confirm:${randomUUID()}`, source: "form_confirmation",
                });
                result = res.ok ? { ok: true } : await loggedStaticSend();
              } else {
                result = await loggedStaticSend();
              }
            } else {
              result = await loggedStaticSend();
            }
            if (!result.ok) logger.warn("[forms] Confirmation failed", { formKey: effectiveKey, error: result.error });
          })()
        : Promise.resolve(),
    ] : []),

    // 6d. CMS form: dispatch all CMS-defined email actions ────────────────
    ...(cmsForm?.emailActions?.length
      ? [
          dispatchCMSEmailActions({
            actions:         cmsForm.emailActions,
            allVars:         allTemplateVars,
            fromAddress,
            tenantTransport,
            platformEmailConfig,
            brand: emailBrand,
          }).then((results) => {
            results.forEach((r, i) => {
              if (!r.ok) {
                logger.warn("[forms] CMS email action failed", {
                  formKey: effectiveKey,
                  index:   i,
                  error:   (r as { ok: false; error: string }).error,
                });
              }
            });
          }),
        ]
      : []),


  ]);

  // ── 7. Return success ─────────────────────────────────────────────────────
  const message =
    contextualSuccess ??
    tenantFormSettings.successMessage ??
    cmsForm?.successMessage ??
    visitorFormDef?.action.successMessage ??
    t.server.received;

  // The tenant's default redirect after a submission (form settings). The page
  // follows it when the block and the definition name no redirect of their own.
  const redirect = tenantFormSettings.successRedirectUrl;
  const success = NextResponse.json({ ok: true, message, ...(redirect ? { redirect } : {}) }, { status: 200 });

  // First-party form-provided location → mc_loc cookie, so the next server render
  // is location-enriched (CBS) without a DB write. Postcode primary, place coarse.
  // Consumed only under enrichment consent (the CBS stage runs then).
  const formLoc = formLocationFromValues(validation.values);
  if (formLoc) {
    const isSecure =
      request.headers.get("x-forwarded-proto") === "https" ||
      request.nextUrl.protocol === "https:";
    success.cookies.set(FORM_LOCATION_COOKIE, serializeFormLocation(formLoc), {
      maxAge:   FORM_LOCATION_COOKIE_MAX_AGE,
      path:     "/",
      httpOnly: true,
      // None (prod) so a cross-site snippet form still sets it first-party to the
      // platform domain; Lax in local dev where Secure is unavailable.
      sameSite: isSecure ? "none" : "lax",
      secure:   isSecure,
    });
  }

  return success;
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Type guard: returns true when the value is a non-null object whose values
 * are all strings.  Used to validate the parsed JSON body before trusting it
 * as the field-value map.
 */
function isStringRecord(value: unknown): value is Record<string, string> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  return Object.values(value).every((v) => typeof v === "string");
}

/**
 * Read + decrypt the tenant's Turnstile secret key from tenant_form_settings.
 * Returns null when the tenant is unknown, no secret is configured, or on error
 * (callers then fail-open for the Turnstile step). SERVER ONLY.
 */
async function loadTurnstileSecret(tenantId: string | undefined): Promise<string | null> {
  if (!tenantId) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res = (await (getDb() as any)
      .from("tenant_form_settings")
      .select("settings")
      .eq("tenant_id", tenantId)
      .maybeSingle()) as { data: { settings: Record<string, unknown> } | null };
    const stored = res.data?.settings?.turnstileSecretKey;
    if (typeof stored !== "string" || stored === "") return null;
    return decryptSecret(stored);
  } catch {
    return null;
  }
}
