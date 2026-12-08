/**
 * An experiment edit may change only its own fields: the patch went straight
 * into .update(), so a direct call could set tenant_id or id and move the
 * experiment to another tenant. (Admin walkthrough, 8 Dec 2026.)
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync("app/admin/tenants/[tenantId]/personalization/experiments/actions.ts", "utf8");

describe("experiment update patch", () => {
  it("is sanitised before it reaches the repository", () => {
    assert.match(src, /const clean = sanitizeExperimentPatch\(patch\);/);
    assert.match(src, /\.\.\.clean\.patch,/);
    assert.doesNotMatch(src, /\.\.\.patch,\n/);
  });
  it("keeps only name, rule, status, traffic and challenger plan, with checks", () => {
    const fn = src.slice(src.indexOf("function sanitizeExperimentPatch("));
    for (const f of ["out.name", "out.rule_id", "out.status", "out.traffic_fraction", "out.challenger_plan"]) assert.ok(fn.includes(f), f);
    assert.doesNotMatch(fn, /tenant_id|out\.id\b/);
    assert.match(fn, /t <= 0 \|\| t > 1/);
  });
});
