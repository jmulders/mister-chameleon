/**
 * Nav hover colours stay readable on a dark header and a dark dropdown panel
 * (Frissel: navy header, blue hover; mega menu with photos, navy hover title).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readableNavHover, readableTint } from "@/tenant/resolve-theme";
import { contrastRatio } from "@/lib/color";

describe("readableNavHover", () => {
  it("lifts a blue hover on a navy header and a navy hover title in a navy panel", () => {
    const vars: Record<string, string> = {
      "--header-bg": "#1e3a8a", "--nav-link-hover": "#2563eb",
      "--nav-dropdown-bg": "#1e3a8a", "--nav-dropdown-link-hover-bg": "#f1f5f9",
      "--nav-dropdown-link-hover-text": "#1e3a8a",
    };
    readableNavHover(vars);
    assert.ok(contrastRatio(vars["--nav-link-hover"]!, "#1e3a8a")! >= 4.5);
    assert.notEqual(vars["--nav-dropdown-link-hover-bg"], "#f1f5f9");
    assert.ok(contrastRatio(vars["--nav-dropdown-link-hover-text"]!, "#1e3a8a")! >= 4.5);
    assert.ok(contrastRatio(vars["--nav-dropdown-link-hover-text"]!, vars["--nav-dropdown-link-hover-bg"]!)! >= 4.5);
    // The dropdown hover stays a light blue (from the top-level accent), not a grey.
    const [r, , b] = [1, 3, 5].map((i) => parseInt(vars["--nav-dropdown-link-hover-text"]!.slice(i, i + 2), 16));
    assert.ok(b! - r! >= 20, vars["--nav-dropdown-link-hover-text"]);
  });

  it("leaves a light header and panel as they are", () => {
    const vars: Record<string, string> = {
      "--header-bg": "#ffffff", "--nav-link-hover": "#1e3a8a",
      "--nav-dropdown-bg": "#ffffff", "--nav-dropdown-link-hover-bg": "#f1f5f9",
      "--nav-dropdown-link-hover-text": "#1e3a8a",
    };
    const before = { ...vars };
    readableNavHover(vars);
    assert.deepEqual(vars, before);
  });

  it("skips what it cannot measure", () => {
    assert.equal(readableTint("#2563eb", ["rgba(255,255,255,0.95)"]), "#2563eb");
    assert.equal(readableTint("var(--x)", ["#1e3a8a"]), "var(--x)");
  });
});
