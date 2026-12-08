/**
 * Lead Base — erasure of leads (GDPR right to erasure) from the Leads page.
 *
 * Removing only the visitor profile left the person behind elsewhere: the page
 * visits (visitor_events), the webhook payloads with name and email
 * (webhook_deliveries), and the linked ABM lead with its PII and visits. The
 * next ad sync then uploaded them again through that ABM lead. This removes
 * all of it and puts the email on the suppression list, so no later sync,
 * form capture or import markets to them again.
 */

import "server-only";

import { getDb }  from "@/data/db";
import { logger } from "@/lib/logger";
import { addSuppression } from "./suppression-store";
import type { AbmLeadProfile } from "@/lib/abm/abm-store";

export interface EraseTargets {
  visitorKeys: string[];
  abmLeadIds:  string[];
  emails:      string[];
}

/** What belongs to these profiles, read before anything is deleted. */
export async function collectEraseTargets(tenantId: string, profileIds: string[]): Promise<EraseTargets> {
  const out: EraseTargets = { visitorKeys: [], abmLeadIds: [], emails: [] };
  if (profileIds.length === 0) return out;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = getDb() as any;
  const { data } = await db
    .from("visitor_profiles")
    .select("visitor_key, abm_lead_id")
    .eq("tenant_id", tenantId)
    .in("id", profileIds);
  const rows = (data ?? []) as Array<{ visitor_key: string | null; abm_lead_id: string | null }>;
  out.visitorKeys = [...new Set(rows.map((r) => r.visitor_key).filter((v): v is string => Boolean(v)))];
  out.abmLeadIds  = [...new Set(rows.map((r) => r.abm_lead_id).filter((v): v is string => Boolean(v)))];
  if (out.abmLeadIds.length > 0) {
    const { data: leads } = await db
      .from("abm_leads")
      .select("profile")
      .eq("tenant_id", tenantId)
      .in("id", out.abmLeadIds);
    out.emails = [...new Set(((leads ?? []) as Array<{ profile: AbmLeadProfile | null }>)
      .map((l) => l.profile?.email?.trim().toLowerCase())
      .filter((e): e is string => Boolean(e)))];
  }
  return out;
}

/**
 * Delete what the profiles left behind and suppress their emails. Call after
 * the profiles themselves are deleted. Best-effort per table; returns what
 * could not be removed so the caller can say so.
 */
export async function eraseLeadTraces(tenantId: string, t: EraseTargets): Promise<{ failed: string[] }> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = getDb() as any;
  const failed: string[] = [];
  const step = async (label: string, run: () => Promise<{ error: unknown }>) => {
    try {
      const { error } = await run();
      if (error) failed.push(label);
    } catch (err) {
      failed.push(label);
      logger.warn("[lead-base] erase step failed", { tenantId, label, err: err instanceof Error ? err.message : String(err) });
    }
  };

  if (t.visitorKeys.length > 0) {
    await step("page visits", () => db.from("visitor_events").delete().eq("tenant_id", tenantId).in("visitor_key", t.visitorKeys));
    await step("webhook deliveries", () => db.from("webhook_deliveries").delete().eq("tenant_id", tenantId).in("payload->profile->>visitorKey", t.visitorKeys));
  }
  if (t.abmLeadIds.length > 0) {
    await step("webhook deliveries", () => db.from("webhook_deliveries").delete().eq("tenant_id", tenantId).in("payload->profile->>abmLeadId", t.abmLeadIds));
    // Cascades to abm_lead_visits; other profiles linked to the lead lose the link.
    await step("named lead", () => db.from("abm_leads").delete().eq("tenant_id", tenantId).in("id", t.abmLeadIds));
  }
  for (const email of t.emails) {
    if (!(await addSuppression(tenantId, email, "erased", "admin"))) failed.push("suppression");
  }
  return { failed: [...new Set(failed)] };
}
