/**
 * The DNS step of the guided setup asks the DNS, not the domain row (owner,
 * 6 Dec 2026: step 3 showed Done for frissel.demo.misterchameleon.nl while no
 * record was set, because the rollout writes the row as "active" at once).
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { isVercelCnameTarget, isVercelAddress } from "../../lib/dns-points-at-vercel.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("what counts as pointing at Vercel", () => {
  it("accepts Vercel's CNAME targets, with or without the trailing dot", () => {
    assert.equal(isVercelCnameTarget("cname.vercel-dns.com"), true);
    assert.equal(isVercelCnameTarget("1a2b3c4d.vercel-dns-017.com."), true);
    assert.equal(isVercelCnameTarget("CNAME.VERCEL-DNS.COM"), true);
  });

  it("refuses other hosts, also look-alikes", () => {
    assert.equal(isVercelCnameTarget("mc-cms-frissel.ams1-t.preview.ploi.it"), false);
    assert.equal(isVercelCnameTarget("vercel-dns.com.evil.example"), false);
    assert.equal(isVercelCnameTarget("notvercel-dns.com"), false);
  });

  it("accepts addresses in Vercel's anycast range only", () => {
    assert.equal(isVercelAddress("76.76.21.21"), true);
    assert.equal(isVercelAddress("76.76.21.98"), true);
    assert.equal(isVercelAddress("85.214.0.1"), false);
  });
});

describe("the route and the page", () => {
  it("takes DNS as done only from the DNS check", () => {
    const flow = read("components/admin/TenantSetupFlow.tsx");
    assert.match(flow, /const dnsReady  = dnsPoints \|\| dns\?\.verified === true;/);
    assert.doesNotMatch(flow, /domain\?\.status === "active"/);
    assert.match(flow, /checkDomainDnsAction\(tenantId, domain\.hostname\)/);
    // A fallback target is always shown.
    assert.match(flow, /\?\? "cname\.vercel-dns\.com"/);
  });

  it("checks the DNS on the Setup page", () => {
    const page = read("app/admin/tenants/[tenantId]/setup/page.tsx");
    assert.match(page, /\(await dnsPointsAtVercel\(flowDomain\.hostname\)\)\.points/);
    assert.match(page, /dnsPoints=\{dnsPoints\}/);
  });

  it("only checks a domain of this tenant", () => {
    const actions = read("app/admin/tenants/[tenantId]/domain-actions.ts");
    assert.match(actions, /export async function checkDomainDnsAction\(/);
    assert.match(actions, /if \(!domains\.some\(\(d\) => d\.hostname === host\)\)/);
  });
});
