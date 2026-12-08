/**
 * Activating a blueprint on Content → Blueprints: the page sends only the key,
 * the server looks the blueprint up. The page used to send a summary (rules
 * without condition or plan), so every activation failed validation.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ALL_BLUEPRINTS, findBlueprintByKey } from "../../blueprints/blueprint-registry.ts";
import { buildBlueprintRulesConfig } from "../../blueprints/build-rules-config.ts";

describe("blueprint activation", () => {
  it("every registered blueprint's rules pass validation when built from the full blueprint", () => {
    for (const bp of ALL_BLUEPRINTS) {
      const built = buildBlueprintRulesConfig(null, findBlueprintByKey(bp.key)!, false, "2026-12-08T00:00:00.000Z");
      assert.deepEqual(built.errors, [], bp.key);
    }
  });
  it("sends the key from the page and looks the blueprint up on the server", () => {
    const client = readFileSync("app/admin/tenants/[tenantId]/content/blueprints/_components/BlueprintsClient.tsx", "utf8");
    assert.match(client, /blueprintKey: preview\.key/);
    assert.doesNotMatch(client, /as never/);
    const action = readFileSync("blueprints/apply-blueprint.ts", "utf8");
    assert.match(action, /const blueprint = findBlueprintByKey\(blueprintKey\);/);
    assert.match(action, /await saveTenant\(/);
  });
});
