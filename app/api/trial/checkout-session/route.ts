/**
 * POST /api/trial/checkout-session
 *
 * Starts a trial signup. Since 28 Nov 2026 that asks for no payment: the form
 * is stored, a confirmation link is mailed and the account is made when the
 * link is opened (step 5a, billing/trial-signup.ts). What follows describes
 * the older road, still there behind TRIAL_REQUIRES_PAYMENT=on:
 *
 *
 *   1. Validates inputs (same rules as /api/trial/start)
 *   2. Checks email is not already registered
 *   3. Hashes the password with bcrypt (12 rounds)
 *   4. Stores a pending_trial_signups row (hashed pw + plan info)
 *   5. Creates a Stripe Checkout Session (subscription, 14-day trial,
 *      card required upfront — payment_method_collection: "always")
 *   6. Updates the pending row with the Stripe session ID
 *   7. Returns { url } — the browser redirects to Stripe Checkout
 *
 * ─── After payment ────────────────────────────────────────────────────────────
 *
 *   Stripe fires checkout.session.completed → /api/webhooks/stripe
 *   The webhook handler reads the pending_trial_signups row and creates
 *   the admin_user + tenant_settings, then marks the row completed.
 *
 * ─── Request body ─────────────────────────────────────────────────────────────
 *
 *   {
 *     name:      string;
 *     email:     string;
 *     company:   string;
 *     password:  string;
 *     planId:    "starter" | "growth" | "pro";
 *   }
 *
 * ─── Response (success, 200) ──────────────────────────────────────────────────
 *
 *   { url: string }  — Stripe Checkout URL
 *
 * ─── Response (error, 4xx / 5xx) ─────────────────────────────────────────────
 *
 *   { error: string }
 */

import { getSiteLocale } from "@/lib/site-texts/server";
import { TRIAL_TEXTS }    from "@/lib/site-texts/trial";
import { NextRequest, NextResponse }             from "next/server";
import { getDb }                                 from "@/data/db";
import { hashPassword, validatePasswordStrength } from "@/lib/admin-auth/password";
import { findAdminUserByEmailForLogin }           from "@/data/admin-auth";
import Stripe                                     from "stripe";
import { STRIPE_API_VERSION }                     from "@/billing/stripe-config";
import { getResolvedPlanStripePriceId }          from "@/billing/plans";
import { resolveStripeCredentials }              from "@/platform/platform-store";
import { headers }                               from "next/headers";
import { getActiveTenant }                       from "@/tenant/server";
import { resolveSession }                        from "@/data/session";

import type { SupabaseClient } from "@supabase/supabase-js";
import { mollieTrialSignupEnabled, startMollieTrialSignup } from "@/billing/mollie-trial";
import { trialNeedsPayment, trialNeedsApproval, signTrialConfirmation, confirmationUrl, confirmationMail, sendConfirmationMail } from "@/billing/trial-signup";
import { cleanBillingDetails } from "@/billing/billing-details";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  // The form shows these answers to the visitor, so they follow the site language.
  const t = TRIAL_TEXTS[await getSiteLocale().catch(() => "en" as const)];


  // ── 1. Parse body ────────────────────────────────────────────────────────────

  let body: { name?: string; email?: string; company?: string; password?: string; planId?: string; country?: string; vatNumber?: string };
  try {
    body = await request.json() as typeof body;
  } catch {
    return NextResponse.json({ error: t.invalidRequest }, { status: 400 });
  }

  const name     = (body.name    ?? "").trim();
  const email    = (body.email   ?? "").trim().toLowerCase();
  const company  = (body.company ?? "").trim();
  const password = body.password ?? "";
  const planId   = (body.planId  ?? "starter").toLowerCase();

  // ── 2. Validate ──────────────────────────────────────────────────────────────

  if (!name)                        return NextResponse.json({ error: t.nameRequired }, { status: 400 });
  if (!email || !isValidEmail(email)) return NextResponse.json({ error: t.emailRequired }, { status: 400 });
  if (!company)                     return NextResponse.json({ error: t.companyRequired }, { status: 400 });

  const passwordError = validatePasswordStrength(password);
  if (passwordError) return NextResponse.json({ error: passwordError }, { status: 400 });

  if (!["starter", "growth", "pro"].includes(planId)) {
    return NextResponse.json({ error: t.invalidPlan }, { status: 400 });
  }

  // The country and the VAT number decide the VAT on what is charged after the
  // trial. A number that is none, or of another country, is refused here: it
  // would otherwise quietly change what the tenant pays.
  const billing = cleanBillingDetails("pending", { country: body.country, vat_number: body.vatNumber });
  if (!billing.ok) {
    const aboutCountry = typeof body.country === "string" && body.country.trim() !== "" && !/^[A-Za-z]{2}$/.test(body.country.trim());
    return NextResponse.json({ error: aboutCountry ? t.countryInvalid : t.vatNumberInvalid }, { status: 400 });
  }

  // ── 3. Check email uniqueness ────────────────────────────────────────────────

  try {
    const existing = await findAdminUserByEmailForLogin(email);
    if (existing) {
      return NextResponse.json(
        { error: t.accountExists },
        { status: 409 },
      );
    }
  } catch (err) {
    console.error("[trial/checkout-session] email lookup error:", err);
    return NextResponse.json({ error: t.tryAgain }, { status: 500 });
  }

  // ── 4. Hash password ─────────────────────────────────────────────────────────

  let passwordHash: string;
  try {
    passwordHash = await hashPassword(password);
  } catch (err) {
    console.error("[trial/checkout-session] bcrypt error:", err);
    return NextResponse.json({ error: t.tryAgain }, { status: 500 });
  }

  // ── 5. Store pending signup ──────────────────────────────────────────────────

  const db = getDb();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: pending, error: pendingError } = await (db as any)
    .from("pending_trial_signups")
    .insert({
      name, email, company, password_hash: passwordHash, plan_id: planId,
      country: billing.details.country, vat_number: billing.details.vat_number,
    })
    .select("id")
    .single();

  if (pendingError || !pending?.id) {
    console.error("[trial/checkout-session] pending insert error:", pendingError?.message);
    return NextResponse.json({ error: t.tryAgain }, { status: 500 });
  }

  const pendingId = pending.id as string;

  // ── 5a. No payment ─────────────────────────────────────────────────────────
  //
  // The default since 28 Nov 2026: a trial asks for no payment details. The
  // visitor's e-mail address stands in for the payment. A link goes to it and
  // the account is made when the link is opened (billing/trial-signup.ts).
  // TRIAL_REQUIRES_PAYMENT=on brings back the two roads below.

  if (!trialNeedsPayment()) {
    const origin = request.headers.get("origin") ?? process.env["NEXT_PUBLIC_APP_URL"] ?? "http://localhost:3000";
    try {
      const token = await signTrialConfirmation(pendingId, process.env["ADMIN_SESSION_SECRET"] ?? "");
      const url   = confirmationUrl(origin, token);
      const approval = trialNeedsApproval();
      const sent  = await sendConfirmationMail(email, confirmationMail(await getSiteLocale().catch(() => "en" as const), { name, url, approval }));
      if (!sent && process.env["NODE_ENV"] === "production") {
        // No mail, no way on. Remove the row so the visitor can try again.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (db as any).from("pending_trial_signups").delete().eq("id", pendingId);
        return NextResponse.json({ error: t.mailDown }, { status: 502 });
      }
      console.log(`[trial/checkout-session] confirmation mail ${sent ? "sent" : "not sent (no transport)"} for pending=${pendingId}`);
      // Outside production there is often no mail transport: hand the link
      // back so the signup can be followed through by hand.
      return NextResponse.json({ confirm: true, approval, ...(sent || process.env["NODE_ENV"] === "production" ? {} : { devConfirmUrl: url }) });
    } catch (err) {
      console.error("[trial/checkout-session] confirmation error:", err instanceof Error ? err.message : err);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (db as any).from("pending_trial_signups").delete().eq("id", pendingId);
      return NextResponse.json({ error: t.tryAgain }, { status: 500 });
    }
  }

  // ── 5b. Mollie ───────────────────────────────────────────────────────────────
  //
  // With Mollie as the provider (and its trial switch on) the visitor pays a
  // small verification amount instead of putting a card on file. Paying it
  // gives the mandate the plan is charged on after the trial. The account is
  // created when that payment is paid (billing/mollie-trial.ts).

  if (mollieTrialSignupEnabled()) {
    const publicBaseUrl = process.env["NEXT_PUBLIC_APP_URL"] ?? null;
    const origin        = request.headers.get("origin") ?? publicBaseUrl ?? "http://localhost:3000";
    try {
      const { url, paymentId } = await startMollieTrialSignup(
        db as unknown as SupabaseClient,
        { pendingId, company, email, planId, origin, publicBaseUrl },
      );
      console.log(`[trial/checkout-session] Mollie verification payment created: ${paymentId}`);
      return NextResponse.json({ url });
    } catch (err) {
      console.error("[trial/checkout-session] Mollie error:", err instanceof Error ? err.message : err);
      // Clean up the pending row so the visitor can try again.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (db as any).from("pending_trial_signups").delete().eq("id", pendingId);
      return NextResponse.json({ error: t.paymentError }, { status: 500 });
    }
  }

  // ── 6. Resolve Stripe credentials + price ID ────────────────────────────────
  // Credentials are resolved first so mode can be passed to price ID lookup —
  // test mode uses stripe_test_monthly_price_id, live mode uses stripe_monthly_price_id.

  const stripeCredentials = await resolveStripeCredentials();

  console.log(
    `[trial/checkout-session] Stripe mode=${stripeCredentials.mode} ` +
    `key=${stripeCredentials.secretKey ? "set" : "(none)"} ` +
    `webhookSecret=${stripeCredentials.webhookSecret ? "set" : "(none)"}`,
  );

  const priceId = await getResolvedPlanStripePriceId(planId, "monthly", stripeCredentials.mode) ?? null;

  console.log(`[trial/checkout-session] Resolved price ID for plan="${planId}" mode="${stripeCredentials.mode}": ${priceId ?? "(none)"}`);

  if (!priceId) {
    console.error(`[trial/checkout-session] No Stripe price ID for plan "${planId}" (mode=${stripeCredentials.mode}). Configure it at /admin/platform/billing/plans.`);
    return NextResponse.json(
      { error: `Stripe price not configured for the ${planId} plan. Contact support.` },
      { status: 500 },
    );
  }

  // ── 7. Create Stripe Checkout session ────────────────────────────────────────

  const origin = request.headers.get("origin") ?? "http://localhost:3000";

  // Resolve the marketing-site tenant + visitor session so the purchase
  // conversion fired from the Stripe webhook can be attributed to the right
  // ad account (the site the buyer came from, not the new customer tenant).
  let siteTenantId = "";
  let mcSessionId  = "";
  try { siteTenantId = (await getActiveTenant()).tenantId; } catch { /* fail-open */ }
  try { mcSessionId  = resolveSession((await headers()).get("cookie")).sessionId ?? ""; } catch { /* fail-open */ }

  let checkoutUrl: string;
  try {
    const { secretKey } = stripeCredentials;
    if (!secretKey) {
      console.error("[trial/checkout-session] No Stripe secret key configured.");
      return NextResponse.json({ error: t.paymentDown }, { status: 500 });
    }
    const stripe = new Stripe(secretKey, {
      apiVersion: STRIPE_API_VERSION,
      typescript: true,
    });
    const session = await stripe.checkout.sessions.create({
      mode:        "subscription",
      line_items:  [{ price: priceId, quantity: 1 }],
      // Always collect a payment method even during the trial period.
      payment_method_collection: "always",
      subscription_data: {
        trial_period_days: 14,
        metadata: { type: "trial_signup", pending_signup_id: pendingId, plan_id: planId },
      },
      // ── Trial anchor: kept at 14 days here, realigned on conversion ─────────
      //
      // Stripe forbids combining a trial with billing_cycle_anchor in Checkout, so
      // the anchor here follows trial_end = signup + 14 days (an arbitrary day of
      // the month). Left as-is on purpose: we keep the trial exactly 14 days.
      //
      // The realignment to the 1st (so the invoice period matches the UTC-month
      // session-cap window) happens when the trial CONVERTS — see
      // trialConversionRealign() in billing/stripe.ts, called from the
      // customer.subscription.updated webhook. That is option (b): keep 14 days,
      // then on trialing→active set trial_end = next 1st with proration_behavior
      // "none" (a few free days), with a loop guard so it only fires once.
      customer_email: email,
      metadata: {
        type:              "trial_signup",
        pending_signup_id: pendingId,
        plan_id:           planId,
        ...(siteTenantId ? { mc_site_tenant: siteTenantId } : {}),
        ...(mcSessionId  ? { mc_session_id:  mcSessionId  } : {}),
      },
      success_url: `${origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url:  `${origin}/checkout`,
    });

    if (!session.url) throw new Error("Stripe session URL is null");
    checkoutUrl = session.url;

    // ── 8. Persist stripe_session_id on the pending row ──────────────────────
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (db as any)
      .from("pending_trial_signups")
      .update({ stripe_session_id: session.id })
      .eq("id", pendingId);

  } catch (err) {
    console.error("[trial/checkout-session] Stripe error:", err instanceof Error ? err.message : err);
    // Clean up the pending row so the user can retry without hitting an email conflict
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (db as any).from("pending_trial_signups").delete().eq("id", pendingId);
    return NextResponse.json({ error: t.paymentError }, { status: 500 });
  }

  return NextResponse.json({ url: checkoutUrl });
}
