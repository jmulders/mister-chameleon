/**
 * Every date in the admin and dashboard is formatted with ADMIN_LOCALE and
 * ADMIN_TIME_ZONE (owner, 2 Dec 2026: React #418 on the platform integration
 * pages and the demo importer). Without a fixed zone the server renders UTC
 * and the browser Amsterdam time, so hydration fails and the tree is redrawn.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";

const files = execSync("git ls-files app/admin app/dashboard components/admin", { encoding: "utf8" })
  .split("\n")
  .filter((f) => /\.tsx?$/.test(f));

// A date formatter call: Intl.DateTimeFormat(...) or <Date>.toLocale*String(...).
const CALL = /(Intl\.DateTimeFormat|\.toLocale(?:Date|Time)String|(?:new Date\((?:[^()]|\([^()]*\))*\)|\b(?:d|date|dt|ts)\b)\.toLocaleString)\(([^)]{0,400})\)/g;

describe("admin dates have a fixed time zone", () => {
  it("no date formatter without timeZone", () => {
    const offenders: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(CALL)) {
        if (!m[2]!.includes("timeZone")) {
          offenders.push(`${f}:${src.slice(0, m.index).split("\n").length}`);
        }
      }
    }
    // RuleFireStatsPanel is fixed in a separate change (claude/admin-text-fixes).
    const left = offenders.filter((o) => !o.startsWith("app/admin/tenants/[tenantId]/rules/_components/RuleFireStatsPanel.tsx"));
    assert.deepEqual(left, []);
  });
});
