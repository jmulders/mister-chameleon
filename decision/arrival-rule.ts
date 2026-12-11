/**
 * Rules that rest only on facts of this visit.
 *
 * Confidence gating (decision/apply-confidence-gating.ts) holds the hero, the
 * proof and the CTA at their defaults until enough behaviour is known. That
 * guards against a rule that reads a weak behavioural signal, such as one page
 * view or an interest score, and rewrites the page on it.
 *
 * A rule on a fact of the visit is a different thing. "Arrived through the
 * LinkedIn campaign" is as certain on the first page view as on the tenth.
 * Found on 22 Nov 2026 on a live tenant: its rule "source is linkedin → the
 * LinkedIn hero" never showed that hero to a first visitor, because a first
 * visitor has no behaviour yet. Rules on the traffic source were let through.
 *
 * Found on 29 Nov 2026: the same held for every other fact. Leadinfo recognised
 * an advertising agency, the rule for agencies matched, and the agency still
 * got the default hero, because a recognised company is not behaviour either.
 * The same for the place, the time of day and the page someone landed on.
 * Scenario Control switches the gate off, so every demo looked right.
 *
 * So a rule whose whole condition is about facts is let through the gate:
 *
 *   - where the visitor came from (the traffic group: source, UTM, ad click
 *     ids, referrer, plus the ad campaign Google reports),
 *   - the time (hour, day, season, holiday) and the device and browser,
 *   - the page: the entry path and the current path, the tenant and page type,
 *   - the company (Leadinfo, company recognition, CRM, target accounts) and
 *     the place (country, region, city, the address, the neighbourhood
 *     statistics) and the weather,
 *   - what is derived from those (industry group, company type, work hours).
 *
 * Behaviour stays behind the gate: visit type, page views, CTA clicks, intent,
 * funnel stage, interest scores, earlier visits, lead scores, GA4 history and
 * audience segments (a segment can rest on anything). A field that is not on
 * the list below is treated as behaviour, so a new field stays gated until
 * someone decides it is a fact. Inside an "or" one behavioural part keeps the
 * whole rule gated, because the match may have come from that part.
 *
 * The theme is never let through (see apply-confidence-gating.ts).
 *
 * Pure: no I/O.
 */

import { FIELD_REGISTRY, type FieldDefinition } from "./rules/field-registry";
import type { RuleCondition, StoredRule } from "./rules/stored-rule";

/** The slots the confidence gate guards. The theme is not let through. */
export type ArrivalPlanKeys = {
  heroKey?:  string;
  proofKey?: string;
  ctaKey?:   string;
};

/** Every field of these registry groups is a fact of the visit. */
const FACT_GROUPS: ReadonlySet<string> = new Set(["traffic", "time", "client_device", "tenant_page"]);

/** Facts in groups that also hold behaviour. Named one by one on purpose. */
const FACT_FIELDS: ReadonlySet<string> = new Set([
  // device_session (visitType is behaviour: it says there were earlier visits)
  "device", "entryPath", "pathname",

  // enrichment: the network and the place
  "ipVersion", "isCloudProvider", "countryCode", "region", "city", "latitude", "longitude",
  "addressCountry", "addressRegion", "addressCity", "addressMunicipality", "addressPostcode", "addressFormatted", "addressSource",
  "currentCity", "currentRegion", "currentCountry", "currentLocationSource",
  "gaCurrentCity", "gaCurrentRegion", "gaCurrentCountry", "gaCurrentChannelGroup",
  // enrichment: the company
  "companyName", "companyDomain", "companyIndustry", "companySize", "companyMatchConfidence",
  "leadinfoMatched", "leadinfoCompanyName", "leadinfoCompanyDomain", "leadinfoCompanyCountry", "leadinfoCocNumber",
  "leadinfoBranchCode", "leadinfoBranchCodeSic87", "leadinfoSalesVolume", "leadinfoEmployees", "leadinfoEmployeesTotal",
  "targetAccountMatched", "targetAccountTier", "targetAccountList",
  // enrichment: the printed letter the known lead got (known on arrival, from the QR link)
  "letterCampaign", "letterScanned", "letterVariant", "daysSinceLetter",
  // enrichment: the CRM
  "crmMatched", "crmLifecycleStage", "crmSegment", "crmCompanyName", "crmCompanyDomain", "crmIndustry", "crmIsCustomer",
  "crmPlanTier", "crmDealStage", "crmCustomerSince", "crmContractValue", "crmContactId",
  "crm.lifecycleStage", "crm.customerMode", "crm.isCustomer", "crm.planTier", "crm.dealStage", "crm.customerAgeDays",
  "isCustomer", "isKnownLead",
  // enrichment: the ad that brought the visitor
  "adCampaign", "adAdGroup", "adKeyword",
  // enrichment: the weather
  "weatherCode", "temperatureNow", "precipitationProbability", "isRaining", "windSpeed", "cloudCover", "weatherSummary", "weatherSource",

  // derived from facts
  "daySegment", "isWorkHours", "isHoliday", "season", "isBadWeather", "temperatureBucket",
  "companyType", "industryGroup", "channelGroup", "aiAssistant", "campaignType", "isRetargetedUser",
]);

/** True when a field describes a fact of this visit, not behaviour. */
export function isFactField(field: string): boolean {
  const def = (FIELD_REGISTRY as Record<string, FieldDefinition | undefined>)[field];
  if (!def) return false;
  if (FACT_GROUPS.has(def.group)) return true;
  // The neighbourhood statistics: CBS, BAG and energy label, all about the place.
  if (def.group === "enrichment" && field.startsWith("location")) return true;
  return FACT_FIELDS.has(field);
}

/** True when every part of the condition is a check on a fact of the visit. */
export function restsOnFactsOnly(condition: RuleCondition | null | undefined): boolean {
  if (!condition || typeof condition !== "object") return false;
  if (condition.type === "field") return isFactField(condition.field);
  if (condition.type === "group") {
    const parts = Array.isArray(condition.conditions) ? condition.conditions : [];
    return parts.length > 0 && parts.every((part) => restsOnFactsOnly(part));
  }
  return false;
}

/** @deprecated The old name, from when only the traffic source counted. */
export const restsOnArrivalOnly = restsOnFactsOnly;

/**
 * The slots a matched rule may set past the confidence gate: its own hero,
 * proof and CTA when the rule rests on facts only, nothing otherwise.
 *
 * The keys are handed back so the gate can check that a slot still carries the
 * rule's own value. A slot that something else changed afterwards (AI, an
 * experiment) is gated as before.
 */
export function arrivalPlanOf(
  rule: Pick<StoredRule, "condition" | "plan"> | null | undefined,
): ArrivalPlanKeys | null {
  if (!rule || !restsOnFactsOnly(rule.condition)) return null;
  const plan = (rule.plan ?? {}) as ArrivalPlanKeys;
  return {
    ...(typeof plan.heroKey  === "string" ? { heroKey:  plan.heroKey }  : {}),
    ...(typeof plan.proofKey === "string" ? { proofKey: plan.proofKey } : {}),
    ...(typeof plan.ctaKey   === "string" ? { ctaKey:   plan.ctaKey }   : {}),
  };
}
