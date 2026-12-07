/**
 * A new tenant's seed carries the tenant's name, not the template's
 * placeholder brand ("Your brand", "Acme"), which on the Frissel demo had to be
 * replaced by hand.
 */

import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";

import { withSiteName, seedNeutralContentIntoRepo, brandLogoSvg } from "../../lib/provisioning/cms-provisioner.ts";

// The template's seed/content/globals/nl/site_settings.yaml, as it is.
const NEUTRAL = [
  "site_name: 'Your brand'",
  "site_tagline: 'Vervang deze placeholder door je eigen slogan.'",
  "logo: placeholder-logo.svg",
  "logo_alt: 'Your brand'",
  "logo_dark: placeholder-logo.svg",
  "logo_dark_alt: 'Your brand'",
  "contact_email: info@example.com",
  "footer_bottom_enabled: true",
  "footer_bottom_copyright: '© {year} Your brand'",
  "theme_preset: minimal-neutral",
].join("\n");

describe("withSiteName", () => {
  it("names the site, the logo texts and the copyright", () => {
    const out = withSiteName(NEUTRAL, "Frissel Klimaattechniek");
    assert.match(out, /^site_name: 'Frissel Klimaattechniek'$/m);
    assert.match(out, /^logo_alt: 'Frissel Klimaattechniek'$/m);
    assert.match(out, /^logo_dark_alt: 'Frissel Klimaattechniek'$/m);
    assert.match(out, /^footer_bottom_copyright: '© \{year\} Frissel Klimaattechniek'$/m);
    assert.doesNotMatch(out, /Your brand/);
  });

  it("leaves every other line alone", () => {
    const out = withSiteName(NEUTRAL, "Frissel").split("\n");
    const before = NEUTRAL.split("\n");
    for (const i of [1, 2, 4, 6, 7, 9]) assert.equal(out[i], before[i]);
  });

  it("replaces the demo seed's Acme too", () => {
    const out = withSiteName("site_name: Acme\nfooter_bottom_copyright: '© {year} Acme'", "Bakkerij De Korf");
    assert.equal(out, "site_name: 'Bakkerij De Korf'\nfooter_bottom_copyright: '© {year} Bakkerij De Korf'");
  });

  it("escapes a quote, and leaves the file alone for an empty name", () => {
    assert.match(withSiteName(NEUTRAL, "Jan's Koeltechniek"), /^site_name: 'Jan''s Koeltechniek'$/m);
    assert.equal(withSiteName(NEUTRAL, "  "), NEUTRAL);
  });
});

// ── In the seed run ───────────────────────────────────────────────────────────

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

function fakeGitHub(files: Record<string, string>) {
  const puts: Record<string, string> = {};
  const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (url.includes("/git/trees/")) {
      return ok({ truncated: false, tree: Object.keys(files).map((path) => ({ path, type: "blob", sha: `sha:${path}` })) });
    }
    if (url.includes("/git/blobs/")) {
      const path = decodeURIComponent(url.split("/git/blobs/")[1]!).slice(4);
      return ok({ content: b64(files[path]!), encoding: "base64" });
    }
    if (url.includes("/contents/") && init?.method === "PUT") {
      const path = decodeURIComponent(url.split("/contents/")[1]!.split("?")[0]!);
      puts[path] = Buffer.from((JSON.parse(String(init.body)) as { content: string }).content, "base64").toString("utf8");
      return ok({ content: { path } });
    }
    if (url.includes("/contents/") && init?.method === "DELETE") return ok({ commit: {} });
    throw new Error(`unexpected fetch ${url}`);
  }) as typeof fetch;
  return puts;
}

const files = () => ({
  "seed/content/globals/nl/site_settings.yaml": NEUTRAL,
  "seed/content/collections/pages/nl/home.md":  "title: 'Your brand home'",
  "content/globals/nl/site_settings.yaml":      "site_name: Template",
  "seed/public/assets/placeholder-logo.svg":    '<svg><title>Your brand</title><text>Your brand</text></svg>',
});

describe("seedNeutralContentIntoRepo with a site name", () => {
  it("writes the tenant's name into site settings and nowhere else", async () => {
    const puts = fakeGitHub(files());
    const res = await seedNeutralContentIntoRepo({
      token: "t", owner: "acme", name: "cms", siteName: "Frissel", retryDelayMs: 0,
    });
    assert.ok(res.ok, res.message);
    assert.match(puts["content/globals/nl/site_settings.yaml"]!, /^site_name: 'Frissel'$/m);
    assert.equal(puts["content/collections/pages/nl/home.md"], "title: 'Your brand home'", "pages are not touched");
  });

  it("copies the seed as it is without a site name", async () => {
    const puts = fakeGitHub(files());
    await seedNeutralContentIntoRepo({ token: "t", owner: "acme", name: "cms", retryDelayMs: 0 });
    assert.equal(puts["content/globals/nl/site_settings.yaml"], NEUTRAL);
  });
});

describe("the seed logo", () => {
  it("carries the tenant's name and initial, not the placeholder", async () => {
    const puts = fakeGitHub(files());
    await seedNeutralContentIntoRepo({ token: "t", owner: "acme", name: "cms", siteName: "Frissel & Zn", retryDelayMs: 0 });
    const svg = puts["public/assets/placeholder-logo.svg"]!;
    assert.doesNotMatch(svg, /Your brand/);
    assert.match(svg, /aria-label="Frissel &amp; Zn"/);
    assert.match(svg, />F<\/text>/);
  });
  it("grows with the name and has a light version for a dark header", () => {
    const width = (svg: string) => Number(/width="(\d+)"/.exec(svg)![1]);
    assert.ok(width(brandLogoSvg("Frissel Klimaattechniek", false)) > width(brandLogoSvg("Ab", false)));
    assert.match(brandLogoSvg("Ab", true), /fill="#F9FAFB"/);
  });
  it("is left alone without a site name", async () => {
    const puts = fakeGitHub(files());
    await seedNeutralContentIntoRepo({ token: "t", owner: "acme", name: "cms", retryDelayMs: 0 });
    assert.match(puts["public/assets/placeholder-logo.svg"]!, /Your brand/);
  });
});
