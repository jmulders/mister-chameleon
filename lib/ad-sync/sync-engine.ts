/**
 * Ad-platform audience sync — orchestrator (incremental reconcile).
 *
 * For one tenant: resolve the segment once, then for each configured platform
 * DIFF the current segment against what we previously pushed (the audience
 * snapshot in ad_sync_audience_members) and apply only the delta:
 *   • additions  → add ops   (new/qualifying leads)
 *   • removals   → remove ops (leads that dropped below the threshold, changed
 *                              status, or were erased)
 * This is exactly what HubSpot's scheduled list sync does. Every push is logged
 * to ad_sync_runs. Fail-open — one platform's failure never blocks the others,
 * and nothing here ever throws.
 *
 * Diffs are keyed on the SHA-256 of the email (the common, stable identifier
 * across all three platforms). Members without an email (phone-only) can't be
 * diffed, so they are re-sent every run (add is idempotent) and are not tracked
 * for removal.
 *
 * See docs/lead-base-design.md.
 */

import "server-only";

import { logger } from "@/lib/logger";
import { hashEmail } from "./hash";
import { resolveAudienceMembers } from "./segment";
import { syncGoogleCustomerMatch, removeGoogleCustomerMatch } from "./google-ads-client";
import { syncMetaCustomAudience,  removeMetaCustomAudience }  from "./meta-client";
import { syncLinkedInDmpSegment,  removeLinkedInDmpSegment }  from "./linkedin-client";
import {
  getAdSyncSettings,
  getAudienceHashes,
  addAudienceHashes,
  removeAudienceHashes,
  logAdSyncRun,
  markAdSyncRan,
  listExtraAudiences,
} from "./ad-sync-store";
import { audienceTargets, MAIN_AUDIENCE } from "./audiences";
import type { AdPlatform, AdSyncSettings, AudienceMember, PlatformSyncResult } from "./types";

export interface TenantSyncSummary {
  tenantId:     string;
  membersTotal: number;
  results:      PlatformSyncResult[];
}

interface Diff {
  addMembers:   AudienceMember[];   // additions + phone-only (always re-sent)
  addHashes:    string[];           // email-hashes newly added (tracked)
  removeHashes: string[];           // email-hashes no longer in the segment
}

/** Diff the current member list against the previously-pushed hash snapshot. */
function computeDiff(members: AudienceMember[], previous: Set<string>): Diff {
  const currentHashes = new Set<string>();
  const emailless: AudienceMember[] = [];
  const addMembers: AudienceMember[] = [];
  const addHashes: string[] = [];

  for (const m of members) {
    const h = m.email ? hashEmail(m.email) : null;
    if (!h) { emailless.push(m); continue; }
    currentHashes.add(h);
    if (!previous.has(h)) { addHashes.push(h); addMembers.push(m); }
  }

  const removeHashes: string[] = [];
  for (const h of previous) if (!currentHashes.has(h)) removeHashes.push(h);

  return { addMembers: [...emailless, ...addMembers], addHashes, removeHashes };
}

type RemoveResult = { ok: boolean; removed: number; error?: string };

/** Merge an add result and a remove result into a single PlatformSyncResult. */
function combine(
  platform: AdPlatform,
  total: number,
  add: PlatformSyncResult | null,
  rem: RemoveResult,
): PlatformSyncResult {
  const addSkipped = add ? add.status === "skipped" : false;
  // A "skipped" add (platform not fully configured) is not an error.
  const addError = add ? !add.ok && !addSkipped : false;
  const ok = !addError && rem.ok;
  const status: PlatformSyncResult["status"] =
    !ok ? "error" : addSkipped && rem.removed === 0 && !rem.error ? "skipped" : "ok";
  const error = [add?.error, rem.error].filter(Boolean).join(" | ") || undefined;
  return {
    ok,
    platform,
    status,
    membersTotal: total,
    membersSent: add ? add.membersSent : 0,
    membersRemoved: rem.removed,
    ...(error ? { error } : {}),
  };
}

/**
 * Reconcile one platform list of one audience: diff against the snapshot, add
 * and remove, update the snapshot, log the run.
 */
async function reconcilePlatform(
  tenantId: string, audienceId: string, platform: AdPlatform, members: AudienceMember[], trigger: "cron" | "manual",
  add: (m: AudienceMember[]) => Promise<PlatformSyncResult>,
  remove: (hashes: string[]) => Promise<RemoveResult>,
): Promise<PlatformSyncResult> {
  const total = members.length;
  const prev = await getAudienceHashes(tenantId, platform, audienceId);
  const { addMembers, addHashes, removeHashes } = computeDiff(members, prev);
  const added = addMembers.length ? await add(addMembers) : null;
  const rem = removeHashes.length ? await remove(removeHashes) : { ok: true, removed: 0 };
  if ((added ? added.ok && added.status !== "skipped" : false)) await addAudienceHashes(tenantId, platform, addHashes, audienceId);
  if (rem.ok) await removeAudienceHashes(tenantId, platform, removeHashes, audienceId);
  const r = combine(platform, total, added, rem);
  await logAdSyncRun(tenantId, { platform, status: r.status, membersTotal: total, membersSent: r.membersSent, membersRemoved: r.membersRemoved ?? 0, trigger, error: r.error ?? null }, audienceId);
  return r;
}

/**
 * Run the audience reconcile for a single tenant: the main audience and every
 * enabled extra audience (lib/ad-sync/audiences.ts), each into its own lists.
 *
 * @param settings  Pre-loaded config (pass to avoid a re-read); loaded when omitted.
 * @param trigger   "cron" | "manual" — recorded in the run log.
 */
export async function runTenantAdSync(
  tenantId: string,
  trigger: "cron" | "manual" = "cron",
  settings?: AdSyncSettings,
): Promise<TenantSyncSummary> {
  const cfg = settings ?? (await getAdSyncSettings(tenantId));
  const results: PlatformSyncResult[] = [];
  let mainTotal = 0;

  for (const t of audienceTargets(cfg, await listExtraAudiences(tenantId))) {
    // Resolve the segment once per audience: the same members go to every platform.
    const members = await resolveAudienceMembers(tenantId, t.segment);
    if (t.audienceId === MAIN_AUDIENCE) mainTotal = members.length;
    const tag = (r: PlatformSyncResult): PlatformSyncResult => (t.audienceId === MAIN_AUDIENCE ? r : { ...r, audience: t.name });
    if (t.google) {
      const g = t.google;
      results.push(tag(await reconcilePlatform(tenantId, t.audienceId, "google", members, trigger,
        (m) => syncGoogleCustomerMatch(g, m), (h) => removeGoogleCustomerMatch(g, h))));
    }
    if (t.meta) {
      const mc = t.meta;
      results.push(tag(await reconcilePlatform(tenantId, t.audienceId, "meta", members, trigger,
        (m) => syncMetaCustomAudience(mc, m), (h) => removeMetaCustomAudience(mc, h))));
    }
    if (t.linkedin) {
      const l = t.linkedin;
      results.push(tag(await reconcilePlatform(tenantId, t.audienceId, "linkedin", members, trigger,
        (m) => syncLinkedInDmpSegment(l, m), (h) => removeLinkedInDmpSegment(l, h))));
    }
  }

  await markAdSyncRan(tenantId);

  logger.info("[ad-sync] tenant sync complete", {
    tenantId,
    trigger,
    members: mainTotal,
    results: results.map((r) => `${r.audience ? `${r.audience}/` : ""}${r.platform}:${r.status}(+${r.membersSent}/-${r.membersRemoved ?? 0})`).join(", "),
  });

  return { tenantId, membersTotal: mainTotal, results };
}

/**
 * Erasure: remove specific people (by raw email) from every configured platform
 * list of every audience and forget them from the snapshot. Called from the
 * Lead Base GDPR delete path so a deleted lead is also purged from the ad
 * platforms. Fail-open.
 */
export async function removeLeadsFromAudiences(tenantId: string, emails: string[]): Promise<void> {
  const hashes = Array.from(new Set(emails.map((e) => hashEmail(e)).filter((h): h is string => Boolean(h))));
  if (hashes.length === 0) return;

  const cfg = await getAdSyncSettings(tenantId);
  // Disabled extra audiences too: people pushed there earlier must go as well.
  const extras = (await listExtraAudiences(tenantId)).map((a) => ({ ...a, enabled: true }));
  for (const t of audienceTargets(cfg, extras)) {
    try {
      if (t.google) {
        const r = await removeGoogleCustomerMatch(t.google, hashes);
        if (r.ok) await removeAudienceHashes(tenantId, "google", hashes, t.audienceId);
      }
      if (t.meta) {
        const r = await removeMetaCustomAudience(t.meta, hashes);
        if (r.ok) await removeAudienceHashes(tenantId, "meta", hashes, t.audienceId);
      }
      if (t.linkedin) {
        const r = await removeLinkedInDmpSegment(t.linkedin, hashes);
        if (r.ok) await removeAudienceHashes(tenantId, "linkedin", hashes, t.audienceId);
      }
    } catch (err) {
      logger.warn("[ad-sync] removeLeadsFromAudiences failed", {
        tenantId, audienceId: t.audienceId, err: err instanceof Error ? err.message : String(err),
      });
    }
  }
}
