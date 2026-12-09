/**
 * The rollout set no deploy webhook, so the platform could not deploy a CMS it
 * had just built (frissel-test, 9 Dec 2026). The rollout now keeps the Ploi
 * application id and Deploy CMS posts to Ploi Cloud's deploy endpoint.
 */
import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deployPloiApplication, findPloiApplicationId, applyPloiInfrastructure, canDeployViaPloiApi } from "../../lib/provisioning/cms-provisioner.ts";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("deployPloiApplication", () => {
  it("posts to /applications/{id}/deploy with the token", async () => {
    let seen: { url: string; method?: string; auth?: string } | null = null;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      seen = { url: String(input), method: init?.method, auth: (init?.headers as Record<string, string>)?.Authorization };
      return json({ message: "ok" });
    }) as typeof globalThis.fetch;
    const r = await deployPloiApplication({ token: "t", applicationId: 42 });
    assert.equal(r.ok, true);
    assert.match(seen!.url, /\/applications\/42\/deploy$/);
    assert.equal(seen!.method, "POST");
    assert.equal(seen!.auth, "Bearer t");
  });

  it("reports Ploi's message on a failure", async () => {
    globalThis.fetch = (async () => json({ message: "Not found" }, 404)) as typeof globalThis.fetch;
    assert.deepEqual(await deployPloiApplication({ token: "t", applicationId: 1 }), { ok: false, message: "Not found" });
  });

  it("needs a token", async () => {
    assert.equal((await deployPloiApplication({ token: "", applicationId: 1 })).ok, false);
  });
});

describe("findPloiApplicationId", () => {
  it("reads the id of the app with that name", async () => {
    globalThis.fetch = (async () => json({ data: [{ id: 7, name: "mc-cms-other" }, { id: 9, name: "mc-cms-acme" }] })) as typeof globalThis.fetch;
    assert.deepEqual(await findPloiApplicationId({ token: "t", appName: "mc-cms-acme" }), { ok: true, message: "found", applicationId: 9 });
  });

  it("says so when the app is missing", async () => {
    globalThis.fetch = (async () => json({ data: [] })) as typeof globalThis.fetch;
    const r = await findPloiApplicationId({ token: "t", appName: "mc-cms-acme" });
    assert.equal(r.ok, false);
    assert.equal(r.applicationId, undefined);
  });
});

describe("applyPloiInfrastructure keeps the application id", () => {
  it("returns application_id from the apply response", async () => {
    globalThis.fetch = (async () => json({ success: true, application_id: 123, deployment_id: 5, changes: [] })) as typeof globalThis.fetch;
    const r = await applyPloiInfrastructure({ token: "t", yaml: "x: 1", autoDeploy: true });
    assert.equal(r.applicationId, 123);
  });
});

describe("rollout and deploy wiring", () => {
  const actions = readFileSync("app/admin/tenants/[tenantId]/actions.ts", "utf8");
  it("stores the id with the CMS URL", () => {
    assert.match(actions, /statamicBaseUrl: cmsBaseUrl[\s\S]{0,600}ploiApplicationId: applied\.applicationId/);
  });
  it("deploys through the API when there is no webhook", () => {
    const start = actions.indexOf("export async function triggerTenantCmsDeployAction(");
    const src = actions.slice(start, actions.indexOf("\nexport async function ", start + 1));
    assert.match(src, /if \(!url && tenant\.cms\?\.provider === "statamic"\)[\s\S]{0,200}deployTenantViaPloiApi\(tenant\)/);
  });
  it("only looks up an app this platform rolled out", () => {
    const start = actions.indexOf("async function deployTenantViaPloiApi(");
    const src = actions.slice(start, actions.indexOf("\nexport async function ", start));
    assert.match(src, /if \(!canDeployViaPloiApi\(\{ tenantId: tenant\.tenantId, statamicBaseUrl: tenant\.cms\?\.statamicBaseUrl \}\)\) return null;[\s\S]{0,120}findPloiApplicationId/);
  });
});

describe("canDeployViaPloiApi (the Deploy CMS button)", () => {
  it("is on with a stored application id", () => {
    assert.equal(canDeployViaPloiApi({ tenantId: "acme", ploiApplicationId: 5 }), true);
  });
  it("is on for an older rollout whose CMS host is the platform's app", () => {
    assert.equal(canDeployViaPloiApi({ tenantId: "frissel-test", statamicBaseUrl: "https://mc-cms-frissel-test-2wg2edy9.ams1-t.preview.ploi.it" }), true);
  });
  it("stays off for a CMS that runs elsewhere, or without a CMS URL", () => {
    assert.equal(canDeployViaPloiApi({ tenantId: "statamic", statamicBaseUrl: "https://cms.misterchameleon.nl" }), false);
    assert.equal(canDeployViaPloiApi({ tenantId: "acme" }), false);
  });
  it("the setup page uses it for the button", () => {
    const page = readFileSync("app/admin/tenants/[tenantId]/setup/page.tsx", "utf8");
    assert.match(page, /viaPloiApi=\{canDeployViaPloiApi\(\{/);
  });
});
