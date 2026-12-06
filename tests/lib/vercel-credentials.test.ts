/**
 * The Vercel domain helpers use the token saved under Platform → Integrations
 * → Domains, and fall back to the env token when Vercel refuses it (owner,
 * 6 Dec 2026: the rollout's domain step said "Not authorized"; the stored
 * token was never read).
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { buildCredentialCandidates, isVercelTeamId } from "../../lib/vercel-domains.ts";

describe("buildCredentialCandidates", () => {
  it("tries the stored token first, then the env token", () => {
    const list = buildCredentialCandidates({ apiToken: "stored", teamId: "team_a" }, { token: "env", teamId: "team_b" });
    assert.deepEqual(list.map((c) => [c.source, c.token, c.teamId]), [["settings", "stored", "team_a"], ["env", "env", "team_b"]]);
  });

  it("gives a stored token without a team the env team", () => {
    const [first] = buildCredentialCandidates({ apiToken: "stored" }, { token: "env", teamId: "team_b" });
    assert.equal(first.teamId, "team_b");
  });

  it("does not try the same token and team twice", () => {
    const list = buildCredentialCandidates({ apiToken: "same", teamId: "t" }, { token: "same", teamId: "t" });
    assert.equal(list.length, 1);
  });

  it("works with only one of the two, or none", () => {
    assert.deepEqual(buildCredentialCandidates(null, { token: "env" }).map((c) => c.source), ["env"]);
    assert.deepEqual(buildCredentialCandidates({ apiToken: "s" }, {}).map((c) => c.source), ["settings"]);
    assert.deepEqual(buildCredentialCandidates({ apiToken: "" }, {}), []);
  });
});

describe("the requests", () => {
  const src = readFileSync(new URL("../../lib/vercel-domains.ts", import.meta.url), "utf8");

  it("move on to the next token on 401 or 403 only", () => {
    assert.match(src, /if \(resp\.status !== 401 && resp\.status !== 403\) return last;/);
  });

  it("all go through vercelRequest", () => {
    assert.doesNotMatch(src, /Authorization: `Bearer \$\{token\}`/);
    const calls = src.match(/await vercelRequest\(/g) ?? [];
    assert.ok(calls.length >= 5, `add, check, cname, remove and the test use it (found ${calls.length})`);
  });

  it("saving the settings makes the new token count at once", () => {
    const actions = readFileSync(new URL("../../app/admin/platform/settings/actions.ts", import.meta.url), "utf8");
    assert.match(actions, /forgetVercelCredentials\(\);/);
    assert.match(actions, /export async function testVercelConnectionAction\(/);
  });
});

describe("team ids (owner, 6 Dec 2026: a prj_ id sat in the Team ID field)", () => {
  it("accepts only team_ ids", () => {
    assert.equal(isVercelTeamId("team_abc123"), true);
    assert.equal(isVercelTeamId("prj_Vq8lKWKyv9pqaRE1l7TXelgxFtiV"), false);
    assert.equal(isVercelTeamId(""), false);
    assert.equal(isVercelTeamId(undefined), false);
  });

  it("never sends a project id as the team, stored or env", () => {
    const [stored, env] = buildCredentialCandidates({ apiToken: "s", teamId: "prj_x" }, { token: "e", teamId: "prj_y" });
    assert.equal(stored.teamId, undefined);
    assert.equal(env.teamId, undefined);
  });

  it("falls back to a good env team when the stored one is a project id", () => {
    const [stored] = buildCredentialCandidates({ apiToken: "s", teamId: "prj_x" }, { token: "e", teamId: "team_ok" });
    assert.equal(stored.teamId, "team_ok");
  });

  it("refuses to save a project id, and warns in the form", () => {
    const actions = readFileSync(new URL("../../app/admin/platform/settings/actions.ts", import.meta.url), "utf8");
    assert.match(actions, /if \(teamId && !\/\^team_\[A-Za-z0-9\]\+\$\/\.test\(teamId\)\)/);
    const form = readFileSync(new URL("../../app/admin/platform/integrations/domains/_components/DomainsPlatformClient.tsx", import.meta.url), "utf8");
    assert.match(form, /This is a project id \(prj_…\), not a team id\./);
  });
});
