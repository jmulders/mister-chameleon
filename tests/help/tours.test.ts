/**
 * Guided tours in the tenant admin (owner, 2 Dec 2026: tours per page, started
 * from the help panel, with a dot on the "?" until seen).
 *
 * A step whose data-tour target does not exist is silently skipped in the
 * browser, so these tests check every target against the source.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { parseManual } from "../../lib/help/manual.ts";
import { allHelpSectionIds, HELP_START, SNIPPET_TAB_SECTIONS, BILLING_TAB_SECTIONS } from "../../lib/help/help-sections.ts";
import {
  TOURS, tourForSection, tourById, parseSeen, isTourSeen, markTourSeen,
} from "../../lib/help/tours.ts";
import { placePopover, shouldAlignTop, TOP_SAFE } from "../../lib/help/tour-position.ts";

const manual = parseManual(readFileSync("docs/handleiding.md", "utf8"));

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules") continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name.endsWith(".tsx")) out.push(p);
  }
  return out;
}
const source = [...walk("app"), ...walk("components")].map((f) => readFileSync(f, "utf8")).join("\n");

describe("tour definitions", () => {
  it("ids and sections are unique", () => {
    assert.equal(new Set(TOURS.map((t) => t.id)).size, TOURS.length);
    assert.equal(new Set(TOURS.map((t) => t.section)).size, TOURS.length);
  });

  it("every tour belongs to a page section the '?' can open", () => {
    const pageSections = new Set(allHelpSectionIds());
    for (const t of TOURS) assert.ok(pageSections.has(t.section), `${t.id}: ${t.section}`);
  });

  it("every page the '?' can open has a tour", () => {
    // In-page tab sections (Snippet, Billing) share their page's tour; "begin" is not a page.
    const notPages = new Set([HELP_START, ...Object.values(SNIPPET_TAB_SECTIONS), ...Object.values(BILLING_TAB_SECTIONS)]);
    const missing = allHelpSectionIds().filter((id) => !notPages.has(id) && !tourForSection(id));
    assert.deepEqual(missing, []);
  });

  it("every 'Meer uitleg' section exists in the manual", () => {
    for (const t of TOURS) {
      for (const s of t.steps) {
        const id = s.section ?? t.section;
        assert.ok(manual.byId.has(id), `${t.id}/${s.target}: ${id}`);
      }
    }
  });

  it("every step points at an element marked with data-tour in the source", () => {
    const missing: string[] = [];
    for (const t of TOURS) {
      for (const s of t.steps) {
        const marked = source.includes(`data-tour="${s.target}"`) || source.includes(`tourTarget="${s.target}"`);
        if (!marked) missing.push(`${t.id}/${s.target}`);
      }
    }
    assert.deepEqual(missing, []);
  });

  it("each tour has three to six steps with a title and body", () => {
    for (const t of TOURS) {
      assert.ok(t.steps.length >= 3 && t.steps.length <= 6, t.id);
      for (const s of t.steps) assert.ok(s.title.trim() && s.body.trim(), `${t.id}/${s.target}`);
    }
  });

  it("texts have no dashes and no supplier names", () => {
    const texts = TOURS.flatMap((t) => [t.title, ...t.steps.flatMap((s) => [s.title, s.body])]);
    assert.deepEqual(texts.filter((x) => /[—–]/.test(x) || / - /.test(x)), []);
    const words = /\b(Vercel|Supabase|Ploi|Cloudflare|Anthropic|OpenAI|MaxMind|IPinfo|Meilisearch|Stripe|Mollie|Resend|Leadinfo|OpenKvK|R2)\b/;
    assert.deepEqual(texts.filter((x) => words.test(x)), []);
  });

  it("lookups", () => {
    assert.equal(tourForSection("rules")?.id, "rules");
    assert.equal(tourForSection("billing")?.id, "billing");
    assert.equal(tourForSection("begin"), null);
    assert.equal(tourById("leads")?.section, "leads");
    assert.equal(tourById("nope"), null);
  });
});

describe("seen state", () => {
  const tour = tourById("rules")!;

  it("parses only a plain object of numbers", () => {
    assert.deepEqual(parseSeen(null), {});
    assert.deepEqual(parseSeen("not json"), {});
    assert.deepEqual(parseSeen("[1,2]"), {});
    assert.deepEqual(parseSeen('{"rules":1,"x":"y"}'), { rules: 1 });
  });

  it("a tour counts as seen until its version is bumped", () => {
    const seen = markTourSeen({}, tour);
    assert.equal(isTourSeen(seen, tour), true);
    assert.equal(isTourSeen(seen, { ...tour, version: tour.version + 1 }), false);
    assert.equal(isTourSeen({}, tour), false);
  });
});

describe("popover placement", () => {
  const vp = { width: 1280, height: 800 };
  const pop = { width: 352, height: 200 };

  it("goes below the element when it fits", () => {
    assert.deepEqual(placePopover({ top: 100, left: 40, width: 300, height: 50 }, pop, vp), { top: 162, left: 40, side: "below" });
  });

  it("goes above when there is no room below", () => {
    const p = placePopover({ top: 600, left: 40, width: 300, height: 150 }, pop, vp);
    assert.equal(p.side, "above");
    assert.equal(p.top, 600 - 12 - 200);
  });

  it("overlaps a tall element and stays on screen", () => {
    const p = placePopover({ top: 20, left: 1100, width: 300, height: 1500 }, pop, vp);
    assert.equal(p.side, "inside");
    assert.ok(p.left + pop.width <= vp.width - 12);
    assert.ok(p.top >= 12 && p.top + pop.height <= vp.height - 12);
  });
});

describe("tall blocks", () => {
  const pop = { width: 352, height: 213 };
  const vp = { width: 800, height: 758 };

  it("a centred checklist is moved to the top so the card fits below it", () => {
    const centred = { top: 183.5, left: 20, width: 760, height: 391 };
    assert.equal(placePopover(centred, pop, vp).side, "inside");
    assert.equal(shouldAlignTop(centred, pop, vp), true);
    const atTop = { ...centred, top: TOP_SAFE };
    assert.equal(placePopover(atTop, pop, vp).side, "below");
  });

  it("small elements and blocks taller than the screen are left alone", () => {
    assert.equal(shouldAlignTop({ top: 300, left: 20, width: 200, height: 40 }, pop, vp), false);
    assert.equal(shouldAlignTop({ top: 0, left: 20, width: 760, height: 1400 }, pop, vp), false);
  });
});

describe("wiring", () => {
  it("the help panel runs tours and the tab bar '?' shows the dot", () => {
    const provider = readFileSync("components/admin/help/HelpProvider.tsx", "utf8");
    assert.match(provider, /<TourRunner/);
    assert.match(provider, /Rondleiding starten/);
    assert.match(readFileSync("components/admin/TenantSubNav.tsx", "utf8"), /<HelpLink[^>]*tourDot[^>]*tourTarget="help-button"/);
  });

  it("seen state is only touched inside try/catch", () => {
    const lines = readFileSync("components/admin/help/HelpProvider.tsx", "utf8").split("\n").filter((l) => l.includes("localStorage."));
    assert.ok(lines.length >= 2);
    for (const l of lines) assert.match(l, /try \{.*localStorage.*\} catch/, l);
  });
});
