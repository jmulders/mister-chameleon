/**
 * The "Initialize site" wizard shows no em dashes (owner, 6 Dec 2026: the step
 * headings read "1 — Choose a starter" and so on). Comments may keep them.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

describe("CreateSitePanel", () => {
  it("has no em dash outside comments", () => {
    const src = readFileSync(new URL("../../components/admin/CreateSitePanel.tsx", import.meta.url), "utf8");
    const visible = src.split("\n").filter((line) => {
      const t = line.trim();
      return line.includes("—") && !t.startsWith("//") && !t.startsWith("*") && !t.startsWith("/*") && !t.startsWith("{/*");
    });
    assert.deepEqual(visible, []);
    assert.match(src, /1\. Choose a starter/);
    assert.match(src, /4\. Starter content/);
  });
});
