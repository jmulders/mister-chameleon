/**
 * contains / not_contains ignore case.
 *
 * A search term arrives as typed ("Storing koelcel" or "storing koelcel"). A
 * rule on the word "storing" must match both, without listing every spelling.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";

import type { RuleEvaluationContext } from "@/decision/rules/field-registry";
import { evaluateCondition }          from "@/decision/rules/stored-rule";
import type { RuleCondition }         from "@/decision/rules/stored-rule";

const ctx = (utmTerm: string | null) => ({ utmTerm }) as unknown as RuleEvaluationContext;
const cond = (operator: string, value: string) =>
  ({ type: "field", field: "utmTerm", operator, value }) as unknown as RuleCondition;

describe("rules: contains ignores case", () => {
  it("matches the word in any spelling", () => {
    for (const term of ["storing koelcel", "Storing koelcel", "STORING KOELCEL", "koelcel StOrInG"]) {
      assert.equal(evaluateCondition(cond("contains", "storing"), ctx(term)), true, term);
    }
    assert.equal(evaluateCondition(cond("contains", "Storing"), ctx("storing koelcel")), true);
  });

  it("still needs the word", () => {
    assert.equal(evaluateCondition(cond("contains", "storing"), ctx("onderhoud koelcel")), false);
    assert.equal(evaluateCondition(cond("contains", "storing"), ctx(null)), false);
  });

  it("not_contains ignores case too, and a missing value contains nothing", () => {
    assert.equal(evaluateCondition(cond("not_contains", "storing"), ctx("Storing koelcel")), false);
    assert.equal(evaluateCondition(cond("not_contains", "storing"), ctx("onderhoud")), true);
    assert.equal(evaluateCondition(cond("not_contains", "storing"), ctx(null)), true);
  });
});
