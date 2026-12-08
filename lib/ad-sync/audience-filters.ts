/**
 * Who may join a retargeting audience (pure, used by the segment resolver).
 *
 * A target account (a lead you uploaded and approach yourself) is first-party:
 * legitimate interest. A form submitter (inbound lead, identifier `form_…`,
 * see lib/lead-base/inbound-capture.ts) gave an email to be contacted, not to
 * be advertised to, so with "requireConsent" they need cookie consent.
 */

import type { AdSyncSegment } from "./types";

/** An inbound form submission's lead (see inbound-capture), not a target account. */
export function isInboundLeadIdentifier(identifier: string | null | undefined): boolean {
  return typeof identifier === "string" && identifier.startsWith("form_");
}

/** Whether a visitor profile linked to an ABM lead passes the consent gate. */
export function passesAudienceConsent(
  segment:        Pick<AdSyncSegment, "requireConsent">,
  consentState:   string | null,
  leadIdentifier: string | null | undefined,
): boolean {
  if (segment.requireConsent === false) return true;
  if (consentState === "granted") return true;
  // A target account is first-party (legitimate interest); a form submitter is not.
  return !isInboundLeadIdentifier(leadIdentifier);
}

/**
 * Whether a target account that has not (yet) qualified through a visit joins
 * the audience. Only target accounts, never inbound form leads; and not when
 * the segment asks for behaviour such an account cannot show without a visit
 * (status, intent, score) or for customers only.
 */
export function targetAccountJoins(
  segment: AdSyncSegment,
  lead:    { identifier: string | null; segment_hint: string | null },
): boolean {
  if (isInboundLeadIdentifier(lead.identifier)) return false;
  if (segment.minIdentityLevel === "customer") return false;
  if (segment.status || typeof segment.minIntent === "number" || typeof segment.minScore === "number") return false;
  if (segment.segmentKey && lead.segment_hint !== segment.segmentKey) return false;
  return true;
}
