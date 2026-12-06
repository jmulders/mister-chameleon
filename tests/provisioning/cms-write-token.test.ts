/**
 * A rolled-out Statamic gets the CMS write token, so Initialize site can write
 * pages (owner, 6 Dec 2026: on frissel no page was written; the template's
 * write route answered 503 "Write route not configured").
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { buildDemoSecrets } from "../../lib/provisioning/cms-provisioner.ts";

const base = {
  platformUrl: "https://www.misterchameleon.nl", appUrl: "https://cms.example", appKey: "base64:x",
  siteKey: "sk", tenantId: "frissel", cpEmail: "demo+frissel@misterchameleon.nl", cpPassword: "p",
};

describe("buildDemoSecrets", () => {
  it("sets MISTER_CHAMELEON_CMS_WRITE_TOKEN to the platform's Statamic key", () => {
    const secrets = buildDemoSecrets({ ...base, cmsWriteToken: "platform-key" });
    assert.equal(secrets.find((s) => s.key === "MISTER_CHAMELEON_CMS_WRITE_TOKEN")?.value, "platform-key");
  });

  it("leaves it out when there is no key", () => {
    assert.ok(!buildDemoSecrets(base).some((s) => s.key === "MISTER_CHAMELEON_CMS_WRITE_TOKEN"));
  });
});

describe("the rollout and the quick init", () => {
  const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

  it("passes the platform's Statamic key to both infra applies", () => {
    const actions = read("app/admin/tenants/[tenantId]/actions.ts");
    assert.match(actions, /const cmsWriteToken = statamicSettings\?\.ok \? \(statamicSettings\.data\.apiKey\?\.trim\(\) \|\| undefined\) : undefined;/);
    assert.equal((actions.match(/\.\.\.\(cmsWriteToken \? \{ cmsWriteToken \} : \{\}\),/g) ?? []).length, 2);
  });

  it("says when no page was written instead of 'set up'", () => {
    const quick = read("components/admin/QuickSiteInit.tsx");
    assert.match(quick, /No page was written to the CMS\./);
    assert.match(quick, /if \(pages === 0 \|\| cms\.status === "error"\)/);
  });
});
