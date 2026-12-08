/**
 * Admin pages use the width there is (8-12-2026, Jasper: "hier pak je niet de
 * hele beschikbare ruimte"). Forms, page wrappers and intro texts carry no
 * max width of their own; dialogs, drawers, inputs and truncated table cells
 * may, and so may the two pages that are centred on purpose.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { execSync } from "node:child_process";

test("no page, form or intro in the admin is capped to a fixed width", () => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")));
  const out = execSync(
    `git grep -n -E "max-w-(xl|2xl|3xl|4xl|5xl|6xl|7xl)([^a-z0-9-]|$)" -- app/admin app/dashboard components/admin || true`,
    { encoding: "utf8", env: env as NodeJS.ProcessEnv },
  );
  const allowed = /Modal|Dialog|Drawer|fixed inset|mx-auto|RecipeGallery|rounded-xl bg-white shadow|rounded-2xl border border-neutral-200 bg-white shadow|login|2fa|reset-password|forgot/;
  const offenders = out.split("\n").filter((l) => l.trim() && !allowed.test(l));
  assert.deepEqual(offenders, []);
});
