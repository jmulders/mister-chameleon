/**
 * Write the session row for a visit to a CMS page (owner, 9 Dec 2026).
 *
 * The `sessions` row (entry page, source, device, referrer, UTM) was only
 * written on a platform-rendered homepage (app/(site)/page.tsx) and by some
 * /api/events calls. A visit to Statamic pages left none: on statamic there
 * were no new rows after 4 Dec 2026, and Journey could not show the device or
 * the source of most sessions.
 *
 * Same rules as the homepage: only with analytics and personalisation consent
 * (the persistent session id exists only then), never under a Scenario Control
 * preset (the context would be the preset's), never for a bot by User-Agent.
 * The upsert is ON CONFLICT DO NOTHING, so the first page of a visit stays its
 * entry page. Runs after the response; failures only log.
 */

import { upsertSession } from "@/data/repositories";
import { resolveSession } from "@/data/session";
import { resolveConsent } from "@/lib/consent/server-consent";
import { parseScenarioCookie } from "@/lib/scenario/server-scenario";
import { isBotUserAgent } from "@/decision/context/detect-bot";
import { detectDevice, detectSource, getUtmParams, getVisitType } from "@/decision/context/build-decision-context";
import type { TenantSettings } from "@/tenant/types";
import { logger } from "@/lib/logger";

export interface CmsPageSessionInput {
  url:          string;
  cookieHeader: string | null;
  userAgent:    string | null;
  referrer:     string | null;
  tenant:       Pick<TenantSettings, "privacy"> | null;
}

/** The row to write, or null when this request must not write one. Pure, for the tests. */
export function cmsPageSessionRow(input: CmsPageSessionInput): (Parameters<typeof upsertSession>[0]) | null {
  const consent = resolveConsent(input.cookieHeader, input.tenant?.privacy ?? null);
  if (!(consent.analytics && consent.personalization)) return null;
  if (parseScenarioCookie(input.cookieHeader)) return null;
  if (isBotUserAgent(input.userAgent)) return null;

  const { sessionId } = resolveSession(input.cookieHeader);
  if (!sessionId) return null;

  let pathname = "/";
  try { pathname = new URL(input.url).pathname; } catch { /* keep "/" */ }
  const utm = getUtmParams(input.url);

  return {
    id:          sessionId,
    source:      detectSource(utm.utmSource, input.referrer),
    device:      detectDevice(input.userAgent ?? ""),
    visitType:   getVisitType(input.cookieHeader),
    pathname,
    referrer:    input.referrer,
    utmSource:   utm.utmSource,
    utmMedium:   utm.utmMedium,
    utmCampaign: utm.utmCampaign,
  };
}

export async function recordCmsPageSession(input: CmsPageSessionInput): Promise<void> {
  const row = cmsPageSessionRow(input);
  if (!row) return;
  const res = await upsertSession(row);
  if (!res.ok) logger.warn("[cms-page] Session upsert failed", { error: res.error });
}
