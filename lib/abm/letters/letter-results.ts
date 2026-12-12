/**
 * ABM letters — closing the loop (fase 4): the first scan of a letter (and the
 * Slack alert it gives), the campaign results, and the follow-up of a scan
 * that did not convert.
 */

import "server-only";

import { getDb }  from "@/data/db";
import { logger } from "@/lib/logger";
import { getAbmNotifySettings, getAbmLeadById, listAbmAccountActivity } from "../abm-store";
import { normaliseCampaignCode } from "./letter-core";
import { orValue } from "@/data/postgrest-filter";
import { createAdminNotification } from "@/lib/notifications/admin-notifications";
import { campaignFunnel, dueForFollowUp, dueForNoScanFollowUp, followUpFromRow, DEFAULT_FOLLOW_UP, CONVERTED_STATUSES, parseNotifyEmails, scanAlertText, followUpAlertText, type CampaignFunnel, type FunnelRecipient, type FollowUpMode, type FollowUpSettings } from "./letter-funnel";

export { followUpFromRow, DEFAULT_FOLLOW_UP, type FollowUpMode, type FollowUpSettings } from "./letter-funnel";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function db(): any { return getDb() as any; }

function warn(what: string, err: unknown): void {
  logger.warn(`[abm-letters] ${what}`, { err: err instanceof Error ? err.message : String(err) });
}

async function postSlack(url: string, text: string): Promise<void> {
  try {
    const res = await fetch(url, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ text }), signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) logger.warn("[abm-letters] Slack non-2xx", { status: res.status });
  } catch (err) { warn("Slack failed", err); }
}

// ── The first scan ───────────────────────────────────────────────────────────

/** How long after a letter went out a visit without campaign code still counts for it. */
const TYPED_LINK_DAYS = 90;

/**
 * The campaign a visit without ?c= belongs to: someone typed the short link
 * from the letter. The newest campaign whose letter to this lead went out in
 * the last 90 days and was not scanned yet. Null when there is none.
 */
async function campaignForTypedLink(tenantId: string, leadId: string): Promise<{ id: string; name: string } | null> {
  const since = new Date(Date.now() - TYPED_LINK_DAYS * 86_400_000).toISOString();
  const { data } = await db().from("abm_campaign_recipients")
    .select("campaign_id, exported_at, sent_at")
    .eq("tenant_id", tenantId).eq("lead_id", leadId).is("first_scan_at", null)
    .or(`exported_at.gte.${orValue(since)},sent_at.gte.${orValue(since)}`);
  const rows = ((data ?? []) as { campaign_id: string; exported_at: string | null; sent_at: string | null }[])
    .map((r) => ({ id: r.campaign_id, at: Date.parse(r.sent_at ?? r.exported_at ?? "") }))
    .filter((r) => Number.isFinite(r.at))
    .sort((a, b) => b.at - a.at);
  if (!rows.length) return null;
  const { data: c } = await db().from("abm_campaigns").select("id, name").eq("tenant_id", tenantId).eq("id", rows[0].id).maybeSingle();
  return c ?? null;
}

/**
 * Called after every /go visit of a lead. With a campaign code (the QR code):
 * that campaign. Without one (the short link typed from the letter): the
 * newest campaign whose letter went out to this lead lately. Sets
 * first_scan_at on that letter, once (the update only matches while it is
 * still empty), and on that first time alerts sales (bell, email, Slack).
 * Never throws.
 */
export async function recordLetterScan(tenantId: string, leadId: string, rawCode: string | null): Promise<boolean> {
  const code = normaliseCampaignCode(rawCode);
  try {
    const campaign = code
      ? (await db().from("abm_campaigns").select("id, name").eq("tenant_id", tenantId).eq("code", code).maybeSingle()).data as { id: string; name: string } | null
      : await campaignForTypedLink(tenantId, leadId);
    if (!campaign) return false;
    const now = new Date().toISOString();
    const { data: rows } = await db().from("abm_campaign_recipients")
      .update({ first_scan_at: now, updated_at: now })
      .eq("tenant_id", tenantId).eq("campaign_id", campaign.id).eq("lead_id", leadId).is("first_scan_at", null)
      .select("id");
    if (!Array.isArray(rows) || rows.length === 0) return false;

    const lead = await getAbmLeadById(leadId);
    const p = lead?.profile ?? {};
    const href = `/admin/tenants/${encodeURIComponent(tenantId)}/content/letters/${encodeURIComponent(campaign.id)}`;
    const alert = scanAlertText(p, campaign.name);
    // Always under the bell in the admin; an email when an address is set; Slack when a webhook is set.
    await createAdminNotification(tenantId, { kind: "letter_scanned", title: alert.title, body: alert.body, href });
    await emailSalesAlert(tenantId, {
      subject: `Brief gescand: ${alert.title.replace(/ scande de brief$/, "")}`,
      body: alert.body, cta: "Dit is het moment om contact op te nemen.", href,
    });
    const { slackUrl } = await getAbmNotifySettings(tenantId);
    if (slackUrl) {
      const who = [p.name || p.firstName, p.role].filter(Boolean).join(", ");
      await postSlack(slackUrl,
        `📬 *Letter scanned* · ${p.company || "Unknown company"}${who ? ` · ${who}` : ""}\nCampaign: ${campaign.name}. They are on the site now.`);
    }
    return true;
  } catch (err) { warn("recordLetterScan failed", err); return false; }
}

// ── Scan alert by email (migration 215) ──────────────────────────────────────

/** The addresses that get an email on a first scan. */
export async function getScanAlertEmails(tenantId: string): Promise<string[]> {
  try {
    const { data } = await db().from("abm_settings").select("notify_email").eq("tenant_id", tenantId).maybeSingle();
    return parseNotifyEmails((data?.notify_email as string | null) ?? "");
  } catch { return []; }
}

/** Store the addresses (only valid ones; empty = no email). Returns what was stored. */
export async function saveScanAlertEmails(tenantId: string, raw: string): Promise<{ ok: boolean; emails: string[] }> {
  const emails = parseNotifyEmails(raw);
  try {
    const { error } = await db().from("abm_settings").upsert(
      { tenant_id: tenantId, notify_email: emails.join(", ") || null, updated_at: new Date().toISOString() }, { onConflict: "tenant_id" });
    return { ok: !error, emails };
  } catch (err) { warn("saveScanAlertEmails failed", err); return { ok: false, emails }; }
}

/** An email to sales (the addresses above): on a first scan and for the follow-up reminder. */
async function emailSalesAlert(tenantId: string, alert: { subject: string; body: string; cta: string; href: string }): Promise<void> {
  const to = await getScanAlertEmails(tenantId);
  if (to.length === 0) return;
  try {
    const { sendMail, resolveTransportConfig } = await import("@/forms/mail-transport");
    const { serverEnv }                        = await import("@/lib/env");
    const { getPlatformEmailSettings }         = await import("@/platform/platform-store");
    const { PLATFORM_FROM }                    = await import("@/lib/platform-contact");
    const { resolvePublicBaseUrl }             = await import("@/lib/base-url");
    const settings  = await getPlatformEmailSettings();
    const transport = resolveTransportConfig(null, settings.ok ? settings.data : null);
    const link = `${resolvePublicBaseUrl()}${alert.href}`;
    const res = await sendMail({
      from: serverEnv.email.fromAddress ?? PLATFORM_FROM, to, subject: alert.subject,
      text: [alert.body, "", alert.cta, "", `Bekijk de campagne: ${link}`].join("\n"),
    }, transport);
    if (!res.ok) warn("sales alert email failed", res.error ?? "send failed");
  } catch (err) { warn("sales alert email failed", err); }
}

/** Campaign id → name, for the words of a reminder. */
async function campaignNames(tenantId: string, ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  try {
    const { data } = await db().from("abm_campaigns").select("id, name").eq("tenant_id", tenantId).in("id", unique);
    return new Map(((data ?? []) as { id: string; name: string }[]).map((c) => [String(c.id), String(c.name)]));
  } catch { return new Map(); }
}

// ── Results ──────────────────────────────────────────────────────────────────

/** Leads (of this tenant) whose visitor profile reached mql, sql or customer. */
async function convertedLeads(tenantId: string): Promise<Set<string>> {
  const activity = await listAbmAccountActivity(tenantId);
  const out = new Set<string>();
  for (const [leadId, a] of Object.entries(activity)) {
    if ((CONVERTED_STATUSES as readonly string[]).includes(a.status)) out.add(leadId);
  }
  return out;
}

export interface ScanRow {
  leadId:      string;
  company:     string;
  name:        string;
  firstScanAt: string;
  converted:   boolean;
}

export interface CampaignResults {
  funnel:   CampaignFunnel;
  scanners: ScanRow[];
  /** Scans per day, oldest first, for the last 30 days (first scans only). */
  perDay:   { day: string; scans: number }[];
}

export async function getCampaignResults(tenantId: string, campaignId: string): Promise<CampaignResults | null> {
  try {
    const { data, error } = await db().from("abm_campaign_recipients")
      .select("lead_id, status, exported_at, sent_at, delivered_at, first_scan_at, letter_variant")
      .eq("tenant_id", tenantId).eq("campaign_id", campaignId);
    if (error) return null;
    const rows: FunnelRecipient[] = ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      leadId:        String(r.lead_id),
      status:        String(r.status),
      exportedAt:    (r.exported_at as string | null) ?? null,
      sentAt:        (r.sent_at as string | null) ?? null,
      deliveredAt:   (r.delivered_at as string | null) ?? null,
      firstScanAt:   (r.first_scan_at as string | null) ?? null,
      letterVariant: (r.letter_variant as string | null) ?? null,
    }));
    const converted = await convertedLeads(tenantId);
    const scanned = rows.filter((r) => r.firstScanAt).sort((a, b) => Date.parse(b.firstScanAt!) - Date.parse(a.firstScanAt!));
    const scanners: ScanRow[] = [];
    for (const r of scanned.slice(0, 100)) {
      const lead = await getAbmLeadById(r.leadId);
      scanners.push({
        leadId: r.leadId, company: lead?.profile.company ?? "", name: lead?.profile.name || lead?.profile.firstName || "",
        firstScanAt: r.firstScanAt!, converted: converted.has(r.leadId),
      });
    }
    const days = new Map<string, number>();
    const today = new Date();
    for (let i = 29; i >= 0; i--) {
      const d = new Date(today.getTime() - i * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Europe/Amsterdam" });
      days.set(d, 0);
    }
    for (const r of scanned) {
      const d = new Date(r.firstScanAt!).toLocaleDateString("en-CA", { timeZone: "Europe/Amsterdam" });
      if (days.has(d)) days.set(d, (days.get(d) ?? 0) + 1);
    }
    return { funnel: campaignFunnel(rows, converted), scanners, perDay: [...days].map(([day, scans]) => ({ day, scans })) };
  } catch (err) { warn("getCampaignResults failed", err); return null; }
}

/** Remember which text variant each letter had (print file, send). */
export async function setLetterVariants(tenantId: string, variantByRecipient: Map<string, string>): Promise<void> {
  const byLabel = new Map<string, string[]>();
  for (const [rid, label] of variantByRecipient) {
    const ids = byLabel.get(label);
    if (ids) ids.push(rid); else byLabel.set(label, [rid]);
  }
  try {
    for (const [label, ids] of byLabel) {
      await db().from("abm_campaign_recipients").update({ letter_variant: label.slice(0, 120) }).eq("tenant_id", tenantId).in("id", ids);
    }
  } catch (err) { warn("setLetterVariants failed", err); }
}

// ── Follow-up ────────────────────────────────────────────────────────────────

const FOLLOW_UP_COLUMNS = "letter_followup_mode, letter_followup_days, letter_followup_campaign_id, letter_noscan_enabled, letter_noscan_days, letter_noscan_campaign_id";

export async function getFollowUpSettings(tenantId: string): Promise<FollowUpSettings> {
  try {
    const { data, error } = await db().from("abm_settings").select(FOLLOW_UP_COLUMNS).eq("tenant_id", tenantId).maybeSingle();
    if (error) {
      // Before migration 209: only mode and days exist.
      const { data: old } = await db().from("abm_settings").select("letter_followup_mode, letter_followup_days").eq("tenant_id", tenantId).maybeSingle();
      return followUpFromRow(old);
    }
    return followUpFromRow(data);
  } catch { return { ...DEFAULT_FOLLOW_UP }; }
}

/** Saves the follow-up. A campaign id must be one of this tenant's; "letter" without a campaign is "off". */
export async function saveFollowUpSettings(tenantId: string, s: FollowUpSettings): Promise<boolean> {
  try {
    const ids = [s.letterCampaignId, s.noScanCampaignId].filter((x): x is string => !!x);
    const { data: own } = ids.length
      ? await db().from("abm_campaigns").select("id").eq("tenant_id", tenantId).in("id", ids)
      : { data: [] };
    const owned = new Set(((own ?? []) as { id: string }[]).map((r) => String(r.id)));
    const letterCampaignId = s.letterCampaignId && owned.has(s.letterCampaignId) ? s.letterCampaignId : null;
    const noScanCampaignId = s.noScanCampaignId && owned.has(s.noScanCampaignId) ? s.noScanCampaignId : null;
    let mode: FollowUpMode = ["off", "slack", "email", "letter"].includes(s.mode) ? s.mode : "off";
    if (mode === "letter" && !letterCampaignId) mode = "off";
    const { error } = await db().from("abm_settings").upsert({
      tenant_id: tenantId,
      letter_followup_mode:        mode,
      letter_followup_days:        Math.max(1, Math.min(60, Math.round(s.days))),
      letter_followup_campaign_id: letterCampaignId,
      letter_noscan_enabled:       s.noScanEnabled && !!noScanCampaignId,
      letter_noscan_days:          Math.max(3, Math.min(120, Math.round(s.noScanDays))),
      letter_noscan_campaign_id:   noScanCampaignId,
      updated_at: new Date().toISOString(),
    }, { onConflict: "tenant_id" });
    return !error;
  } catch (err) { warn("saveFollowUpSettings failed", err); return false; }
}

/**
 * Put a lead on the follow-up campaign as an automatic letter. The nightly
 * send (sendAutoLetters) posts it when Stannp is connected; otherwise it waits
 * in that campaign's print file. True when the lead is on it now (also when it
 * already was).
 */
async function queueFollowUpLetter(tenantId: string, campaignId: string, leadId: string): Promise<boolean> {
  const { error } = await db().from("abm_campaign_recipients").upsert(
    { tenant_id: tenantId, campaign_id: campaignId, lead_id: leadId, auto: true },
    { onConflict: "campaign_id,lead_id", ignoreDuplicates: true },
  );
  return !error;
}

/**
 * Nightly, for every tenant with a follow-up on:
 * - a scan of at least N days ago that did not convert: one reminder to sales
 *   in Slack, the letter_followup adaptive email (suppression respected, one
 *   per letter by its dedupe key), or a second letter from a chosen campaign;
 * - a letter nobody scanned within N days: a second letter from a chosen
 *   campaign.
 * Each letter is followed up once (followed_up_at).
 */
export async function runFollowUps(deadline: number): Promise<{ reminded: number; emailed: number; lettered: number }> {
  let reminded = 0, emailed = 0, lettered = 0;
  let { data: tenants, error } = await db().from("abm_settings").select(`tenant_id, ${FOLLOW_UP_COLUMNS}`)
    .or("letter_followup_mode.in.(slack,email,letter),letter_noscan_enabled.eq.true");
  if (error) {
    // Before migration 209 the new columns do not exist: keep the Slack and email follow-up going.
    ({ data: tenants, error } = await db().from("abm_settings").select("tenant_id, letter_followup_mode, letter_followup_days")
      .in("letter_followup_mode", ["slack", "email"]));
    if (error) { warn("runFollowUps: settings", error); return { reminded, emailed, lettered }; }
  }
  for (const raw of (tenants ?? []) as Record<string, unknown>[]) {
    if (Date.now() > deadline) break;
    const tenantId = String(raw.tenant_id);
    const t = followUpFromRow(raw);
    let converted: Set<string> | null = null;
    const markDone = async (ids: string[]) => {
      if (ids.length) await db().from("abm_campaign_recipients").update({ followed_up_at: new Date().toISOString() }).eq("tenant_id", tenantId).in("id", ids);
    };

    // ── Scanned, not converted ──────────────────────────────────────────────
    if (t.mode !== "off" && !(t.mode === "letter" && !t.letterCampaignId)) {
      const { data } = await db().from("abm_campaign_recipients")
        .select("id, lead_id, campaign_id, first_scan_at, followed_up_at")
        .eq("tenant_id", tenantId).not("first_scan_at", "is", null).is("followed_up_at", null).limit(200);
      const rows = ((data ?? []) as Record<string, unknown>[]).map((r) => ({
        id: String(r.id), leadId: String(r.lead_id), campaignId: String(r.campaign_id),
        firstScanAt: (r.first_scan_at as string | null) ?? null, followedUpAt: null as string | null,
      }));
      if (rows.length) {
        converted ??= await convertedLeads(tenantId);
        // Converted ones need no follow-up, nor does a scan of the follow-up letter itself.
        await markDone(rows.filter((r) => converted!.has(r.leadId) || (t.mode === "letter" && r.campaignId === t.letterCampaignId)).map((r) => r.id));
        const due = dueForFollowUp(rows, converted, t.days)
          .filter((r) => !(t.mode === "letter" && r.campaignId === t.letterCampaignId));
        // Mode "slack" (the stored value, kept for old rows) is "Remind sales": under the
        // bell, by email to the alert addresses, and to Slack only when a webhook is set.
        const slackUrl = t.mode === "slack" ? (await getAbmNotifySettings(tenantId)).slackUrl : null;
        const names = t.mode === "slack" ? await campaignNames(tenantId, due.slice(0, 25).map((r) => r.campaignId)) : new Map<string, string>();
        for (const r of due.slice(0, 25)) {
          if (Date.now() > deadline) break;
          const lead = await getAbmLeadById(r.leadId);
          if (!lead || lead.tenantId !== tenantId) continue;
          let ok = false;
          if (t.mode === "slack") {
            const p = lead.profile;
            const ago = r.firstScanAt ? Math.max(t.days, Math.floor((Date.now() - Date.parse(r.firstScanAt)) / 86_400_000)) : t.days;
            const alert = followUpAlertText({ ...p, email: p.email || lead.contactEmail }, names.get(r.campaignId) ?? "?", ago);
            const href = `/admin/tenants/${encodeURIComponent(tenantId)}/content/letters/${encodeURIComponent(r.campaignId)}`;
            await createAdminNotification(tenantId, { kind: "letter_followup", title: alert.title, body: alert.body, href });
            await emailSalesAlert(tenantId, { subject: `Opvolgen: ${alert.title.replace(/: tijd om op te volgen$/, "")}`, body: alert.body, cta: "Een persoonlijk telefoontje of mailtje werkt nu het best.", href });
            if (slackUrl) {
              await postSlack(slackUrl, `📞 *Follow up* · ${p.company || "Unknown company"}${p.name ? ` · ${p.name}` : ""}\nScanned the letter ${ago} days ago and has not converted yet.`);
            }
            ok = true; reminded++;
          } else if (t.mode === "email") {
            const email = (lead.profile.email || lead.contactEmail || "").trim();
            if (email) {
              const { sendAdaptiveEmail } = await import("@/lib/email/send-adaptive-email");
              const res = await sendAdaptiveEmail({
                tenantId, recipient: { email, leadId: lead.id }, templateKey: "letter_followup",
                dedupeKey: `letter-followup:${r.id}`, source: "letter_followup",
              });
              ok = res.ok;
              if (res.ok && !res.skipped) emailed++;
            } else ok = true; // nobody to email: nothing more will happen for this letter
          } else if (t.mode === "letter" && t.letterCampaignId) {
            ok = await queueFollowUpLetter(tenantId, t.letterCampaignId, lead.id);
            if (ok) lettered++;
          }
          if (ok) await markDone([r.id]);
        }
      }
    }

    // ── Never scanned ───────────────────────────────────────────────────────
    if (t.noScanEnabled && t.noScanCampaignId && Date.now() < deadline) {
      const { data } = await db().from("abm_campaign_recipients")
        .select("id, lead_id, campaign_id, status, exported_at, sent_at, first_scan_at, followed_up_at")
        .eq("tenant_id", tenantId).is("first_scan_at", null).is("followed_up_at", null)
        .neq("campaign_id", t.noScanCampaignId)
        .in("status", ["exported", "queued", "printing", "dispatched", "delivered"]).limit(500);
      const rows = ((data ?? []) as Record<string, unknown>[]).map((r) => ({
        id: String(r.id), leadId: String(r.lead_id), campaignId: String(r.campaign_id), status: String(r.status),
        exportedAt: (r.exported_at as string | null) ?? null, sentAt: (r.sent_at as string | null) ?? null,
        firstScanAt: null as string | null, followedUpAt: null as string | null,
      }));
      if (rows.length) {
        converted ??= await convertedLeads(tenantId);
        await markDone(rows.filter((r) => converted!.has(r.leadId)).map((r) => r.id));
        for (const r of dueForNoScanFollowUp(rows, converted, t.noScanDays, t.noScanCampaignId).slice(0, 50)) {
          if (Date.now() > deadline) break;
          if (await queueFollowUpLetter(tenantId, t.noScanCampaignId, r.leadId)) { lettered++; await markDone([r.id]); }
        }
      }
    }
  }
  return { reminded, emailed, lettered };
}
