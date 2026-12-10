/**
 * The "?" HelpLink must hydrate without a mismatch (10 Dec 2026: a fresh admin
 * saw "Hydration failed" on admin pages with an unseen tour). The link sits in
 * TenantSubNav, inside its own <Suspense>, which hydrates after HelpProvider.
 * When the seen tours travelled through the context, the provider had already
 * switched to the localStorage value and the link hydrated with a dot the
 * server never rendered. Now the link reads the store itself, and the
 * context only carries stable callbacks.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { hasUnseenTour, helpLinkView } from "../../lib/help/help-link.ts";
import { markTourSeen, tourForSection } from "../../lib/help/tours.ts";

const LABEL = "Uitleg bij deze pagina";
const SECTION = "overview"; // has a tour

describe("hasUnseenTour", () => {
  it("is false while the seen tours are not loaded (server, hydration)", () => {
    assert.equal(hasUnseenTour(null, SECTION), false);
  });

  it("is true for a fresh viewer and false once the tour is seen", () => {
    const tour = tourForSection(SECTION);
    assert.ok(tour);
    assert.equal(hasUnseenTour({}, SECTION), true);
    assert.equal(hasUnseenTour(markTourSeen({}, tour), SECTION), false);
  });

  it("is false for a section without a tour", () => {
    assert.equal(hasUnseenTour({}, "no-such-section"), false);
  });
});

describe("helpLinkView", () => {
  it("renders the plain label and no dot without a new tour, as on the server", () => {
    assert.deepEqual(helpLinkView({ label: LABEL, tourDot: true, hasNewTour: false }), { label: LABEL, dot: false });
  });

  it("shows the dot and the longer label for a new tour", () => {
    assert.deepEqual(
      helpLinkView({ label: LABEL, tourDot: true, hasNewTour: true }),
      { label: `${LABEL}, met een nieuwe rondleiding`, dot: true },
    );
  });

  it("shows no dot on a link without tourDot", () => {
    assert.equal(helpLinkView({ label: LABEL, tourDot: false, hasNewTour: true }).dot, false);
  });
});

describe("HelpProvider", () => {
  const src = readFileSync("components/admin/help/HelpProvider.tsx", "utf8");

  it("keeps the seen tours out of the context", () => {
    assert.match(src, /useMemo<HelpContextValue>\(\(\) => \(\{ open, close, startTour \}\), \[open, close, startTour\]\)/);
    assert.match(src, /<HelpContext\.Provider value=\{value\}>/);
    assert.doesNotMatch(src, /hasNewTour: \(sectionId/);
  });

  it("lets HelpLink read the seen tours itself", () => {
    const helpLink = src.slice(src.indexOf("export function HelpLink"));
    assert.match(helpLink, /useHasNewTour\(section\)/);
    assert.match(src, /useSyncExternalStore<string \| null \| undefined>\(subscribeSeen, readSeenRaw, serverSeen\)/);
  });
});
