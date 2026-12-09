/**
 * A visit to a CMS page writes its session row (owner, 9 Dec 2026), under the
 * homepage's rules: consent, no Scenario preset, no bot.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cmsPageSessionRow } from "@/lib/analytics/cms-page-session";

const SID = "0d3b3eb5-f911-4658-a569-6049a36818a6";
const consent = (o: Record<string, boolean>) => `mc_consent=${encodeURIComponent(JSON.stringify({ v: 1, ...o }))}`;
const UA_MOBILE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
const base = {
  url: "https://www.misterchameleon.nl/contact?utm_source=linkedin&utm_campaign=najaar",
  userAgent: UA_MOBILE,
  referrer: "https://www.linkedin.com/",
  tenant: null,
};

test("with consent it writes entry page, source, device and UTM", () => {
  const row = cmsPageSessionRow({ ...base, cookieHeader: `mc_session_id=${SID}; ${consent({ a: true, p: true, e: true, ad: true })}` });
  assert.ok(row);
  assert.equal(row.id, SID);
  assert.equal(row.pathname, "/contact");
  assert.equal(row.device, "mobile");
  assert.equal(row.source, "linkedin");
  assert.equal(row.utmCampaign, "najaar");
});

test("no row without consent, under a Scenario preset, or for a bot", () => {
  assert.equal(cmsPageSessionRow({ ...base, cookieHeader: `mc_session_id=${SID}` }), null);
  const scenario = `mc_scenario=${encodeURIComponent(JSON.stringify({ funnelStage: "intent" }))}`;
  assert.equal(cmsPageSessionRow({ ...base, cookieHeader: `mc_session_id=${SID}; ${consent({ a: true, p: true })}; ${scenario}` }), null);
  assert.equal(
    cmsPageSessionRow({ ...base, userAgent: "Googlebot/2.1 (+http://www.google.com/bot.html)", cookieHeader: `mc_session_id=${SID}; ${consent({ a: true, p: true })}` }),
    null,
  );
});

test("the CMS page records it after the response, not for drafts or previews", () => {
  const src = readFileSync(new URL("../../app/(site)/[slug]/cms-page.tsx", import.meta.url), "utf8");
  assert.match(src, /if \(!preview && !sp\["_mc_draft"\] && tenant && isFeatureEnabled\(tenant, "analytics"\)\)/);
  assert.match(src, /after\(\(\) => recordCmsPageSession\(/);
});
