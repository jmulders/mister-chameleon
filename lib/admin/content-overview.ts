/**
 * The numbers on the Content overview (admin, tenant, Content): how much of
 * each kind of content a tenant has, so the page says what is there instead
 * of only pointing elsewhere (owner, 8 Dec 2026).
 *
 * Every count is best-effort: a failed read gives null, and the card then
 * shows no number rather than a wrong zero.
 */

import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getDb } from "@/data/db";
import { listAdaptiveBlocks } from "@/lib/adaptive-blocks/adaptive-blocks-store";
import { listFormSubmissions } from "@/data/repositories/form-submissions-repository";
import { getAllFormDefinitions } from "@/forms";
import { EMAIL_TEMPLATES } from "@/lib/email/adaptive-email";

export interface ContentCounts {
  forms:          number;
  /** Submissions in the last `windowDays` days. */
  submissions:    number | null;
  emailTemplates: number;
  assets:         number | null;
  blocks:         number | null;
  variants:       number | null;
  windowDays:     number;
}

export async function getContentCounts(tenantId: string, windowDays = 30): Promise<ContentCounts> {
  const since = new Date(Date.now() - windowDays * 86_400_000).toISOString();
  const db = getDb() as unknown as SupabaseClient;

  const [submissions, assets, blocks] = await Promise.all([
    listFormSubmissions(db, { tenantId, from: since, limit: 1, offset: 0 })
      .then((r) => (r.ok ? r.data.total : null))
      .catch(() => null),
    Promise.resolve(db.from("tenant_assets").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId))
      .then((r) => (r.error ? null : r.count ?? 0))
      .catch(() => null),
    listAdaptiveBlocks(tenantId, false).catch(() => null),
  ]);

  return {
    forms:          getAllFormDefinitions().length,
    submissions,
    emailTemplates: Object.keys(EMAIL_TEMPLATES).length,
    assets,
    blocks:         blocks ? blocks.length : null,
    variants:       blocks ? blocks.reduce((n, b) => n + (b.adaptiveVariants?.length ?? 0), 0) : null,
    windowDays,
  };
}
