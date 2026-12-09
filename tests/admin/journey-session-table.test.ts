/**
 * Journey opens on a list of sessions you can recognise (owner, 9 Dec 2026):
 * date and time, entry page, source, device, location or company; a click
 * opens the journey, with the live monitor on for a recent session.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const client = read("app/admin/tenants/[tenantId]/audience/journey/_components/JourneyInsightClient.tsx");
const actions = read("app/admin/tenants/[tenantId]/audience/journey/actions.ts");

test("the list is a table with the recognisable columns", () => {
  assert.match(client, /data-testid="journey-session-table"/);
  for (const col of ["Date &amp; time", "Entry page", "Source", "Device", "Location / company", "Pages", "Stage"]) {
    assert.ok(client.includes(`>${col}</th>`), col);
  }
  assert.match(client, /onClick=\{\(\) => onSelect\(s\.sessionId\)\}/);
});

test("the summaries carry entry page, referrer, campaign, location and company", () => {
  assert.match(actions, /select\("id, source, device, pathname, referrer, utm_campaign"\)/);
  assert.match(actions, /from\("visitor_profiles"\)[\s\S]*?\.eq\("tenant_id", tenantId\)/);
  for (const f of ["entryPage:", "referrer:", "campaign:", "location:", "company:"]) assert.ok(actions.includes(f), f);
});

test("the page opens on the list, not on the admin's own session", () => {
  assert.doesNotMatch(client, /if \(data\?\.sessionId\) handleSelectSession\(data\.sessionId, true\)/);
  assert.match(client, /setMySessionId\(data\.sessionId\)/, "own session stays one click away");
});

test("a recent session opens with the live monitor, and the list refreshes itself", () => {
  assert.match(client, /handleSelectSession\(id, recent\)/);
  assert.match(client, /LIVE_RECENT_MS = 30 \* 60 \* 1000/);
  assert.match(client, /setInterval\(\(\) => \{\s*void fetchRecentJourneySessionsAction\(tenantId, 50\)/);
});

test("entry page and source fall back to the events and the behaviour row", () => {
  assert.match(actions, /from\("visitor_journey_events"\)[\s\S]*?\.select\("session_id, page_path, occurred_at"\)/);
  assert.match(actions, /entryPage:\s+meta\?\.pathname \?\? firstPage\.get\(String\(row\.session_id\)\) \?\? null/);
  assert.match(actions, /source:\s+meta\?\.source \?\? row\.last_source \?\? null/);
});

test("the entry-page lookup reads newest first, so one long session cannot crowd out today's", () => {
  const ev = actions.slice(actions.indexOf('from("visitor_journey_events")'), actions.indexOf("Visitor profile: location"));
  assert.match(ev, /\.order\("occurred_at", \{ ascending: false \}\)/);
  assert.match(ev, /if \(e\.page_path\) firstPage\.set\(String\(e\.session_id\), e\.page_path\);/);
});
