"use server";

/**
 * Tenant Workspace › Lead Base — Server Actions
 *
 * List + filter the unified visitor/lead profiles, and bulk-delete (right to
 * erasure). Export is done client-side from the filtered rows. PII is never held
 * here (it lives in abm_leads), so the export is pseudonymous + firmographic.
 * See docs/lead-base-design.md.
 */

import { revalidatePath } from "next/cache";
import { logger } from "@/lib/logger";
import { getRequiredAdminSession } from "@/lib/admin-auth/authorization";
import {
  listVisitorProfiles,
  deleteVisitorProfiles,
  getHubspotContactIdsForProfiles,
  getPersonalizationPerformance,
  getChannelAttribution,
  type VisitorProfile,
  type VisitorProfileFilter,
  type PersonalizationPerformance,
  type ChannelStat,
} from "@/lib/lead-base/visitor-profiles-store";
import { archiveContact } from "@/lib/lead-base/hubspot-sync";
import { getAbmHubspotToken } from "@/lib/abm/abm-store";
import { collectEraseTargets, eraseLeadTraces } from "@/lib/lead-base/erase-leads";
import { removeLeadsFromAudiences } from "@/lib/ad-sync/sync-engine";
import { addSuppression, removeSuppression, listSuppressions, type SuppressionRow } from "@/lib/lead-base/suppression-store";
import { listVisitorEvents, type VisitorEvent } from "@/lib/lead-base/visitor-events-store";
import {
  listWebhookDeliveries,
  getWebhookDelivery,
  type WebhookDelivery,
} from "@/lib/lead-base/webhook-deliveries-store";
import { deliverAndLog } from "@/lib/lead-base/profile-webhook";
import { getAbmWebhookUrl } from "@/lib/abm/abm-store";
import { requireTenantAction } from "@/lib/admin-auth/action-guard";

export async function listLeadProfilesAction(
  tenantId: string,
  filter:   VisitorProfileFilter = {},
): Promise<VisitorProfile[]> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  return listVisitorProfiles(tenantId, filter);
}

/** First-touch channel → visitors / leads / conversions for the funnel report. */
export async function getChannelAttributionAction(tenantId: string): Promise<ChannelStat[]> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  return getChannelAttribution(tenantId);
}

// ── Suppression list (unsubscribe / opt-out) ────────────────────────────────────

export async function listSuppressionsAction(tenantId: string): Promise<SuppressionRow[]> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  return listSuppressions(tenantId);
}

/** Add a suppression + pull the email from all ad-platform audiences. */
export async function addSuppressionAction(tenantId: string, formData: FormData): Promise<void> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) return;
  await addSuppression(tenantId, email, "manual", "admin");
  await removeLeadsFromAudiences(tenantId, [email]);
  revalidatePath(`/admin/tenants/${tenantId}/audience/leads/suppression`);
}

/** Lift a suppression (re-opt-in). */
export async function removeSuppressionAction(tenantId: string, formData: FormData): Promise<void> {
  await requireTenantAction(tenantId);

  const session = await getRequiredAdminSession();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (email && await removeSuppression(tenantId, email)) {
    // Who lifted an opt-out, for the record (the row itself is gone).
    logger.info("[lead-base] suppression lifted", { tenantId, by: session.email || session.sub });
  }
  revalidatePath(`/admin/tenants/${tenantId}/audience/leads/suppression`);
}

export async function deleteLeadProfilesAction(
  tenantId: string,
  ids:      string[],
): Promise<{ ok: boolean; deleted: number; crmArchived: number; failed: string[] }> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();

  // Everything that belongs to these people, read before the profiles go.
  const targets = await collectEraseTargets(tenantId, ids);

  // GDPR erasure: archive the linked HubSpot contacts (the PII) before removing
  // the profiles. Best-effort; the company (firmographic) is left in place.
  let crmArchived = 0;
  const token = await getAbmHubspotToken(tenantId);
  if (token) {
    const contactIds = Array.from(new Set(await getHubspotContactIdsForProfiles(tenantId, ids)));
    for (const cid of contactIds) {
      const r = await archiveContact(token, cid);
      if (r.ok) crmArchived++;
    }
  }

  const deleted = await deleteVisitorProfiles(tenantId, ids);
  if (deleted === 0) return { ok: false, deleted: 0, crmArchived, failed: ["profiles"] };

  // Page visits, webhook payloads and the named lead go too, and the emails
  // are suppressed so no later sync or import brings the person back.
  const { failed } = await eraseLeadTraces(tenantId, targets);

  // Purge them from the ad-platform retargeting audiences.
  if (targets.emails.length > 0) await removeLeadsFromAudiences(tenantId, targets.emails);
  revalidatePath(`/admin/tenants/${tenantId}/audience/leads`);
  return { ok: true, deleted, crmArchived, failed };
}

/** The page-visit timeline for one visitor (lazy-loaded when a row is expanded). */
export async function listVisitorEventsAction(tenantId: string, visitorKey: string): Promise<VisitorEvent[]> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  return listVisitorEvents(tenantId, visitorKey, 50);
}

// ── Personalization performance ──────────────────────────────────────────────────

export async function getPersonalizationPerformanceAction(tenantId: string): Promise<PersonalizationPerformance> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  return getPersonalizationPerformance(tenantId);
}

// ── Webhook deliveries ──────────────────────────────────────────────────────────

export async function listWebhookDeliveriesAction(tenantId: string): Promise<WebhookDelivery[]> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  return listWebhookDeliveries(tenantId, 25);
}

/** Re-send a past delivery's payload to the currently configured webhook URL. */
export async function replayWebhookDeliveryAction(
  tenantId: string,
  id:       string,
): Promise<{ ok: true; status: number | null } | { ok: false; error: string }> {
  await requireTenantAction(tenantId);

  await getRequiredAdminSession();
  const delivery = await getWebhookDelivery(tenantId, id);
  if (!delivery) return { ok: false, error: "Delivery not found." };
  if (delivery.payload == null) return { ok: false, error: "No stored payload to replay." };
  const url = await getAbmWebhookUrl(tenantId);
  if (!url) return { ok: false, error: "No webhook URL configured." };
  const result = await deliverAndLog(tenantId, url, delivery.event, delivery.payload);
  return result.ok ? { ok: true, status: result.statusCode } : { ok: false, error: result.error ?? "Delivery failed." };
}
