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
import { campaignFunnel, dueForFollowUp, CONVERTED_STATUSES, type CampaignFunnel, type FunnelRecipient } from "./letter-funnel";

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
 * still empty), and on that first time posts a Slack alert. Never throws.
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

    const { slackUrl } = await getAbmNotifySettings(tenantId);
    if (slackUrl) {
      const lead = await getAbmLeadById(leadId);
      const p = lead?.profile ?? {};
      const who = [p.name || p.firstName, p.role].filter(Boolean).join(", ");
      await postSlack(slackUrl,
        `📬 *Letter scanned* · ${p.company || "Unknown company"}${who ? ` · ${who}` : ""}\nCampaign: ${campaign.name}. They are on the site now.`);
    }
    return true;
  } catch (err) { warn("recordLetterScan failed", err); return false; }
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

export type FollowUpMode = "off" | "slack" | "email";

export interface FollowUpSettings { mode: FollowUpMode; days: number }

export async function getFollowUpSettings(tenantId: string): Promise<FollowUpSettings> {
  try {
    const { data } = await db().from("abm_settings").select("letter_followup_mode, letter_followup_days").eq("tenant_id", tenantId).maybeSingle();
    const mode = data?.letter_followup_mode;
    return {
      mode: mode === "slack" || mode === "email" ? mode : "off",
      days: typeof data?.letter_followup_days === "number" ? data.letter_followup_days : 3,
    };
  } catch { return { mode: "off", days: 3 }; }
}

export async function saveFollowUpSettings(tenantId: string, s: FollowUpSettings): Promise<boolean> {
  try {
    const { error } = await db().from("abm_settings").upsert({
      tenant_id: tenantId,
      letter_followup_mode: ["off", "slack", "email"].includes(s.mode) ? s.mode : "off",
      letter_followup_days: Math.max(1, Math.min(60, Math.round(s.days))),
      updated_at: new Date().toISOString(),
    }, { onConflict: "tenant_id" });
    return !error;
  } catch (err) { warn("saveFollowUpSettings failed", err); return false; }
}

/**
 * Nightly: for every tenant with follow-up on, the scans of at least N days
 * ago that did not convert. Slack: one reminder to sales per lead. Email: the
 * letter_followup adaptive email (suppression respected, one per letter by its
 * dedupe key). Each letter is followed up once.
 */
export async function runFollowUps(deadline: number): Promise<{ reminded: number; emailed: number }> {
  let reminded = 0, emailed = 0;
  const { data: tenants } = await db().from("abm_settings").select("tenant_id, letter_followup_mode, letter_followup_days")
    .in("letter_followup_mode", ["slack", "email"]);
  for (const t of (tenants ?? []) as { tenant_id: string; letter_followup_mode: FollowUpMode; letter_followup_days: number }[]) {
    if (Date.now() > deadline) break;
    const { data } = await db().from("abm_campaign_recipients")
      .select("id, lead_id, campaign_id, first_scan_at, followed_up_at")
      .eq("tenant_id", t.tenant_id).not("first_scan_at", "is", null).is("followed_up_at", null).limit(200);
    const rows = ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      id: String(r.id), leadId: String(r.lead_id), campaignId: String(r.campaign_id),
      firstScanAt: (r.first_scan_at as string | null) ?? null, followedUpAt: null as string | null,
    }));
    if (rows.length === 0) continue;
    const converted = await convertedLeads(t.tenant_id);
    const now = new Date().toISOString();
    // Converted ones need no follow-up: mark them, so they are not looked at again.
    const done = rows.filter((r) => converted.has(r.leadId)).map((r) => r.id);
    if (done.length) await db().from("abm_campaign_recipients").update({ followed_up_at: now }).eq("tenant_id", t.tenant_id).in("id", done);

    const due = dueForFollowUp(rows, converted, t.letter_followup_days ?? 3);
    const slackUrl = t.letter_followup_mode === "slack" ? (await getAbmNotifySettings(t.tenant_id)).slackUrl : null;
    for (const r of due.slice(0, 25)) {
      if (Date.now() > deadline) break;
      const lead = await getAbmLeadById(r.leadId);
      if (!lead || lead.tenantId !== t.tenant_id) continue;
      let ok = false;
      if (t.letter_followup_mode === "slack" && slackUrl) {
        const p = lead.profile;
        await postSlack(slackUrl, `📞 *Follow up* · ${p.company || "Unknown company"}${p.name ? ` · ${p.name}` : ""}\nScanned the letter ${t.letter_followup_days} days ago and has not converted yet.`);
        ok = true; reminded++;
      } else if (t.letter_followup_mode === "email") {
        const email = (lead.profile.email || lead.contactEmail || "").trim();
        if (email) {
          const { sendAdaptiveEmail } = await import("@/lib/email/send-adaptive-email");
          const res = await sendAdaptiveEmail({
            tenantId: t.tenant_id, recipient: { email, leadId: lead.id }, templateKey: "letter_followup",
            dedupeKey: `letter-followup:${r.id}`,
          });
          ok = res.ok;
          if (res.ok && !res.skipped) emailed++;
        } else ok = true; // nobody to email: nothing more will happen for this letter
      }
      if (ok) await db().from("abm_campaign_recipients").update({ followed_up_at: new Date().toISOString() }).eq("tenant_id", t.tenant_id).eq("id", r.id);
    }
  }
  return { reminded, emailed };
}
