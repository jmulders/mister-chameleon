/**
 * ABM letters — the look of the letter: plain, house style, own letterhead.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  DEFAULT_LETTER_STYLE, addressZoneIsEmpty, cleanColor, cleanImageUrl, firstFamily, googleFontsHref, letterStyleFromRow,
  letterheadWarnings, readableOnWhite, resolveLetterStyle, tenantBrandOf, type TenantBrand,
} from "../../lib/abm/letters/letter-design.ts";
import { PLAIN_STYLE, renderLetterHtml, renderLetterBatchHtml, type LetterPage } from "../../lib/abm/letters/letter-template.ts";
import { letterDesignHtml, letterMergeVariables, PRINTONE_DESIGN_VERSION } from "../../lib/abm/letters/printone.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

const BRAND: TenantBrand = {
  logoUrl: "https://x.supabase.co/storage/v1/object/public/tenant-assets/t/logo.svg",
  color: "#8b2def", bodyFont: "'Inter', system-ui, sans-serif", headingFont: "'Sora', system-ui, sans-serif",
};

const page = (style = PLAIN_STYLE): LetterPage => ({
  addressLines: ["Steets BV", "t.a.v. Anna", "Straat 1", "1011 AB Amsterdam"],
  texts: { variant: "v", headline: "Een idee", salutation: "Beste Anna,", body: "Tekst", closing: "Groet,", qrCaption: "Scan" },
  settings: { sender: "Acme", signature: "Jan", dataSource: "LinkedIn", optOut: "privacy@acme.nl" },
  privacy: "Privacy", qrSvg: "<svg></svg>", date: "11 december 2026", style,
});

describe("the brand from Design", () => {
  it("takes the token colour and fonts first, then the legacy fields, and the logo", () => {
    const b = tenantBrandOf({
      design: { primaryColor: "#000000", tokenOverrides: { color: { primary: "#8B2DEF" }, typography: { fontBody: "'Inter', sans-serif", fontHeading: "'Sora', sans-serif" } } },
      branding: { logo: { url: "https://cdn.test/logo.svg" } },
    });
    assert.deepEqual(b, { logoUrl: "https://cdn.test/logo.svg", color: "#8b2def", bodyFont: "'Inter', sans-serif", headingFont: "'Sora', sans-serif" });
    assert.deepEqual(tenantBrandOf(null), { logoUrl: "", color: "", bodyFont: "", headingFont: "" });
    assert.equal(tenantBrandOf({ design: { primaryColor: "#123" } }).color, "#112233");
  });
});

describe("cleaning", () => {
  it("keeps only hex colours and https image URLs without quotes", () => {
    assert.equal(cleanColor(" #ABC "), "#aabbcc");
    assert.equal(cleanColor("red"), "");
    assert.equal(cleanImageUrl("https://cdn.test/a.png"), "https://cdn.test/a.png");
    assert.equal(cleanImageUrl("http://cdn.test/a.png"), "");
    assert.equal(cleanImageUrl("https://cdn.test/a\".png"), "");
    assert.equal(cleanImageUrl("javascript:alert(1)"), "");
  });
  it("a stored style falls back to the default for unknown values", () => {
    assert.deepEqual(letterStyleFromRow(null), DEFAULT_LETTER_STYLE);
    const s = letterStyleFromRow({ mode: "brand", showLogo: false, color: "#FFF", font: "comic", footer: "  KvK 1  ", logoUrl: "ftp://x" });
    assert.equal(s.mode, "brand"); assert.equal(s.showLogo, false); assert.equal(s.color, "#ffffff");
    assert.equal(s.font, "site"); assert.equal(s.footer, "KvK 1"); assert.equal(s.logoUrl, "");
  });
  it("fonts: a plain family name becomes a Google Fonts link; generic names do not", () => {
    assert.equal(firstFamily("'Inter', system-ui, sans-serif"), "Inter");
    assert.equal(firstFamily("system-ui, sans-serif"), "");
    assert.equal(firstFamily("'Evil\"; }', serif"), "");
    assert.equal(googleFontsHref(["Inter", "Sora", "Inter"]), "https://fonts.googleapis.com/css2?family=Inter:wght@400;700&family=Sora:wght@400;700&display=swap");
    assert.equal(googleFontsHref([]), "");
  });
  it("a pastel is too light for text on paper, a dark colour is fine", () => {
    assert.equal(readableOnWhite("#8b2def"), true);
    assert.equal(readableOnWhite("#ffe8b0"), false);
    assert.equal(readableOnWhite(""), false);
  });
});

describe("the resolved look", () => {
  it("plain: no logo, black, Helvetica, nothing to load", () => {
    const r = resolveLetterStyle(DEFAULT_LETTER_STYLE, BRAND);
    assert.deepEqual([r.logo, r.background, r.fontHref, r.footer, r.accent], ["", "", "", "", "#1a1a1a"]);
    assert.match(r.bodyFont, /^Helvetica/);
  });
  it("brand: the Design logo, colour and fonts, unless the letter sets its own", () => {
    const r = resolveLetterStyle({ ...DEFAULT_LETTER_STYLE, mode: "brand", footer: "KvK 1" }, BRAND);
    assert.equal(r.logo, BRAND.logoUrl);
    assert.equal(r.accent, "#8b2def");
    assert.equal(r.bodyFont, "'Inter', Helvetica, Arial, sans-serif");
    assert.equal(r.headingFont, "'Sora', Helvetica, Arial, sans-serif");
    assert.match(r.fontHref, /family=Inter.*family=Sora/);
    assert.equal(r.footer, "KvK 1");
    const own = resolveLetterStyle({ ...DEFAULT_LETTER_STYLE, mode: "brand", showLogo: true, logoUrl: "https://cdn.test/own.png", color: "#003366", font: "serif" }, BRAND);
    assert.deepEqual([own.logo, own.accent, own.fontHref], ["https://cdn.test/own.png", "#003366", ""]);
    assert.match(own.bodyFont, /^Georgia/);
    assert.equal(resolveLetterStyle({ ...DEFAULT_LETTER_STYLE, mode: "brand", showLogo: false }, BRAND).logo, "");
    assert.equal(resolveLetterStyle({ ...DEFAULT_LETTER_STYLE, mode: "brand" }, { ...BRAND, color: "#ffe8b0" }).accent, "#1a1a1a", "a pastel brand colour stays black");
  });
  it("letterhead: the image as background, no logo and no footer (they are on the letterhead)", () => {
    const r = resolveLetterStyle({ ...DEFAULT_LETTER_STYLE, mode: "letterhead", letterheadUrl: "https://cdn.test/lh.png", footer: "x" }, BRAND);
    assert.deepEqual([r.background, r.logo, r.footer, r.accent], ["https://cdn.test/lh.png", "", "", "#1a1a1a"]);
    assert.equal(r.liftMm, 15, "by default the QR and privacy line stay 15 mm above a letterhead footer");
    assert.equal(resolveLetterStyle({ ...DEFAULT_LETTER_STYLE, mode: "brand", letterheadBottom: 30 }, BRAND).liftMm, 0, "only a letterhead lifts");
    assert.equal(letterStyleFromRow({ mode: "letterhead", letterheadBottom: 500 }).letterheadBottom, 60);
    assert.equal(letterStyleFromRow({ mode: "letterhead", letterheadBottom: "x" }).letterheadBottom, 15);
  });
});

describe("the letterhead check", () => {
  it("an empty address window passes, ink in it fails", () => {
    assert.equal(addressZoneIsEmpty(() => [255, 255, 255]), true);
    // A logo in the top left (above 45 mm) is fine.
    assert.equal(addressZoneIsEmpty((_x, y) => (y < 40 / 297 ? [0, 0, 0] : [255, 255, 255])), true);
    // A grey band across the window is not.
    assert.equal(addressZoneIsEmpty((_x, y) => (y > 60 / 297 && y < 70 / 297 ? [120, 120, 120] : [255, 255, 255])), false);
  });
  it("warns about a non-A4 or small image", () => {
    assert.deepEqual(letterheadWarnings(2480, 3508), []);
    assert.equal(letterheadWarnings(1000, 1000).length, 2);
    assert.deepEqual(letterheadWarnings(null, null), []);
  });
});

describe("the page", () => {
  it("plain renders as before: no logo, no footer, no font link", () => {
    const html = renderLetterHtml(page());
    assert.doesNotMatch(html, /class="logo"|class="bg"|class="footer"|fonts\.googleapis/);
    assert.match(html, /class="page" style="--accent: #1a1a1a;/);
  });
  it("brand: logo, colour, fonts and footer, escaped", () => {
    const st = resolveLetterStyle({ ...DEFAULT_LETTER_STYLE, mode: "brand", footer: "KvK <1>" }, BRAND);
    const html = renderLetterHtml(page(st));
    assert.match(html, /<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/css2\?family=Inter:wght@400;700&amp;family=Sora/);
    assert.match(html, /class="page brand" style="--accent: #8b2def; --body-font: &#39;Inter&#39;/);
    assert.match(html, /<img class="logo" src="https:\/\/x\.supabase\.co\/[^"]+logo\.svg" alt="">/);
    assert.match(html, /<div class="footer">KvK &lt;1&gt;<\/div>/);
    assert.match(html, /\.page \{[^}]*font-family: var\(--body-font/, "the body font is set where the variable lives");
  });
  it("letterhead: the background image comes first, under everything else", () => {
    const st = resolveLetterStyle({ ...DEFAULT_LETTER_STYLE, mode: "letterhead", letterheadUrl: "https://cdn.test/lh.png" }, BRAND);
    const html = renderLetterBatchHtml([page(st), page(st)], "t");
    const first = html.indexOf('<img class="bg" src="https://cdn.test/lh.png"');
    assert.ok(first > 0 && first < html.indexOf('class="address"'));
  });
});

describe("Print.one", () => {
  it("one design for every tenant: the look comes in the merge variables", () => {
    assert.equal(PRINTONE_DESIGN_VERSION, 3);
    const st = resolveLetterStyle({ ...DEFAULT_LETTER_STYLE, mode: "brand", footer: "KvK 1" }, BRAND);
    const vars = letterMergeVariables({ texts: { headline: "h", salutation: "s", body: "b", closing: "c", qrCaption: "q" }, sender: "", signature: "", privacy: "", date: "", qrImage: "", style: st });
    assert.deepEqual([vars.look, vars.logo, vars.accent, vars.footer, vars.lift], ["brand", BRAND.logoUrl, "#8b2def", "KvK 1", "0vw"]);
    const html = letterDesignHtml();
    for (const k of ["look", "logo", "background", "accent", "bodyFont", "headingFont", "fontHref", "footer", "lift"]) assert.match(html, new RegExp(`\\{\\{${k}\\}\\}`), k);
    assert.match(html, /img\[src=""\] \{ display: none; \}/, "an empty image is hidden");
    assert.match(html, /\.footer:empty \{ display: none; \}/);
    assert.match(html, /<div class="footer">\{\{footer\}\}<\/div>/, "no whitespace, so :empty works");
  });
});

describe("wiring", () => {
  it("every way out uses the look: preview/PDF, Stannp, Print.one and Mister Chameleon print", () => {
    const texts = read("lib/abm/letters/letter-texts.ts");
    assert.match(texts, /pages\.push\(await letterPageFor\(l, t, settings, style\)\)/);
    assert.match(read("lib/abm/letters/letter-sending.ts"), /\{ settings, style, texts: texts\.get\(rid\) \}/);
    const po = read("lib/abm/letters/printone-sending.ts");
    assert.match(po, /printoneItemFor\(letter, t, settings, style\)/, "sending");
    assert.match(po, /printoneItemFor\(letter, texts, await getLetterSettings\(tenantId\), await getResolvedLetterStyle\(tenantId\)\)/, "test letter");
    assert.match(read("lib/abm/letters/print-shop-service.ts"), /printoneItemFor\(l, t, settings, style\)/);
  });
  it("the PDF waits for images and web fonts", () => {
    const pdf = read("lib/abm/letters/letter-pdf.ts");
    assert.match(pdf, /waitUntil: "networkidle0"/);
    assert.match(pdf, /fonts\?\.ready/);
  });
  it("the Letter text tab has the look, and the migration adds the column", () => {
    assert.match(read("app/admin/tenants/[tenantId]/content/letters/_components/LetterTextTab.tsx"), /<LetterLook tenantId=\{tenantId\} \/>/);
    const a = read("app/admin/tenants/[tenantId]/content/letters/actions.ts");
    assert.match(a, /export async function saveLetterStyleAction[\s\S]{0,140}requireTenantAction\(tenantId\)/);
    assert.match(read("supabase/migrations/20240101000216_letter_style.sql"), /ADD COLUMN IF NOT EXISTS letter_style jsonb/);
  });
});
