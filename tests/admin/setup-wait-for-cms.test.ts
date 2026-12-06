/**
 * Step 2 is done, and Initialize site runs, only when the CMS can take pages
 * (owner, 6 Dec 2026: Initialize site started during the redeploy after
 * "Run again" and every page hit Ploi's "503 Service unavailable" page).
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { classifyWriteProbe } from "../../lib/statamic/cms-write-ready.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("classifyWriteProbe", () => {
  it("reads the write route's answers to a request without a token", () => {
    assert.equal(classifyWriteProbe(401, '{"error":"Unauthorized"}'), "ready");
    assert.equal(classifyWriteProbe(503, '{"error":"Write route not configured"}'), "no-token");
  });

  it("calls everything else down: Ploi's HTML 503, other errors, nonsense", () => {
    assert.equal(classifyWriteProbe(503, "<!DOCTYPE html><title>503 - Service unavailable</title>"), "down");
    assert.equal(classifyWriteProbe(500, '{"error":"Unauthorized"}'), "down");
    assert.equal(classifyWriteProbe(200, "{}"), "down");
    assert.equal(classifyWriteProbe(401, "Unauthorized"), "down");
  });
});

describe("the route", () => {
  it("is ready only when the CMS can take pages, and offers Check again while it starts", () => {
    const flow = read("components/admin/TenantSetupFlow.tsx");
    assert.match(flow, /const cmsReady  = cmsWrite === null \? envExists : cmsWrite === "ready";/);
    assert.match(flow, /const envReady  = envExists && cmsReady;/);
    assert.match(flow, /Statamic is starting up\./);
    assert.match(flow, /title="Initialize the site"\s+state=\{state\(siteReady, envReady\)\}/);
  });

  it("probes on the Setup page and before Initialize site writes", () => {
    const page = read("app/admin/tenants/[tenantId]/setup/page.tsx");
    assert.match(page, /await probeCmsWrite\(tenant\.cms\.statamicBaseUrl\)/);
    assert.match(page, /<QuickSiteInit tenantId=\{tenantId\} cmsReady=\{cmsWrite === "ready"\} \/>/);
    const quick = read("components/admin/QuickSiteInit.tsx");
    assert.match(quick, /const ready = await checkCmsWriteReadyAction\(tenantId\);/);
    assert.match(quick, /if \(!ready\.ok \|\| ready\.state !== "ready"\) \{/);
  });

  it("probes without a token, so nothing is written", () => {
    const lib = read("lib/statamic/cms-write-ready.ts");
    assert.doesNotMatch(lib, /Authorization/);
    assert.match(lib, /body:    "\{\}"/);
  });
});
