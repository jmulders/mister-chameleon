/**
 * Every tenant can name the built-in token sets from the CMS without defining
 * them; a tenant set with the same key wins.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolveBlockTokens, blockTokensToStyle, BUILTIN_BLOCK_TOKEN_SETS } from "@/design-system/theme/block-token-set";

describe("built-in block token sets", () => {
  it("resolve for a tenant without sets", () => {
    const dark = resolveBlockTokens({ tokenSet: "dark-section" }, undefined)!;
    assert.equal(dark.background, "var(--hero-bg)");
    assert.equal(dark.text, "#ffffff");
    assert.ok(resolveBlockTokens({ tokenSet: "soft-cards" }, [])!.background!.includes("var(--primary)"));
    assert.ok(resolveBlockTokens({ tokenSet: "brand-cta" }, [])!.background === "var(--primary)");
  });

  it("give way to a tenant set with the same key", () => {
    const own = [{ id: "x", key: "dark-section", name: "Own", tokens: { background: "#0B2545" } }];
    assert.equal(resolveBlockTokens({ tokenSet: "dark-section" }, own)!.background, "#0B2545");
  });

  it("never let a variable refer to itself", () => {
    for (const set of BUILTIN_BLOCK_TOKEN_SETS) {
      const style = blockTokensToStyle(set.tokens) as Record<string, string>;
      for (const [name, value] of Object.entries(style)) {
        if (name.startsWith("--")) assert.ok(!value.includes(`var(${name})`) && !value.includes(`var(${name},`), `${set.key}: ${name}`);
      }
    }
  });

  it("stay unknown for a key nobody defines", () => {
    assert.equal(resolveBlockTokens({ tokenSet: "nope" }, undefined), undefined);
  });
});
