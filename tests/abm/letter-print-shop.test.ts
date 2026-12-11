/**
 * ABM letters — printing through a print shop instead of Stannp: one
 * print-ready PDF per 100 letters, and "Mark as posted" when the print shop
 * has posted them.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";

import { pdfPart, printableLetters, PDF_PART_SIZE, type CampaignLetter } from "../../lib/abm/letters/letter-core.ts";
import { renderLetterBatchHtml, renderLetterHtml, type LetterPage } from "../../lib/abm/letters/letter-template.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

const letter = (id: string, o: { status?: string; provider?: string | null; skip?: string | null } = {}) => ({
  recipient: { id, status: o.status ?? "selected", provider: o.provider ?? null },
  lead: null, address: null, links: null, skip: o.skip ?? null,
}) as unknown as CampaignLetter;

describe("which letters go to the print shop", () => {
  it("to print or in a print file, may go out, not via Stannp", () => {
    const ids = printableLetters([
      letter("new"), letter("again", { status: "exported" }),
      letter("stannp", { status: "queued", provider: "stannp" }),
      letter("posted", { status: "dispatched", provider: "print-shop" }),
      letter("noaddress", { skip: "no-address" }),
      letter("failed", { status: "failed" }),
    ]).map((l) => l.recipient.id);
    assert.deepEqual(ids, ["new", "again"]);
  });

  it("in parts of 100, and a part number out of range is clamped", () => {
    const many = Array.from({ length: 250 }, (_, i) => letter(`r${i}`));
    assert.equal(PDF_PART_SIZE, 100);
    const p2 = pdfPart(many, 2);
    assert.deepEqual([p2.parts, p2.total, p2.part, p2.letters.length, p2.letters[0].recipient.id], [3, 250, 2, 100, "r100"]);
    assert.equal(pdfPart(many, 9).part, 3);
    assert.equal(pdfPart(many, 9).letters.length, 50);
    assert.equal(pdfPart(many, Number("x")).part, 1);
  });
});

describe("the print-ready PDF", () => {
  const page = (name: string): LetterPage => ({
    addressLines: [name, "Straat 1", "1234 AB  Plaats"],
    texts: { variant: "v", headline: `Kop ${name}`, salutation: "Beste,", body: "Tekst", closing: "Groet,", qrCaption: "Scan" },
    settings: { sender: "Acme", signature: "Jan", dataSource: "", optOut: "" },
    privacy: "", qrSvg: "<svg></svg>", date: "11 december 2026",
  });

  it("puts every letter on its own A4 page, with the same layout as one letter", () => {
    const html = renderLetterBatchHtml([page("A"), page("B"), page("C")], "Brieven");
    assert.equal(html.match(/<div class="page"[ >]/g)?.length, 3);
    assert.match(html, /\.page \+ \.page \{ break-before: page; page-break-before: always; \}/);
    assert.match(html, /\.address \{ position: absolute; top: 45mm; left: 20mm;/);
    assert.ok(html.indexOf("Kop A") < html.indexOf("Kop B"));
    const single = renderLetterHtml(page("A"));
    assert.equal(single.match(/<div class="page"[ >]/g)?.length, 1);
  });

  it("escapes what comes from the lead", () => {
    assert.doesNotMatch(renderLetterBatchHtml([page("<b>X</b>")], "t"), /<b>X<\/b>/);
  });
});

describe("the print-shop route and posting", () => {
  it("the PDF route checks the admin, takes one part, and marks those letters in a print file", () => {
    const src = read("app/api/admin/tenants/[tenantId]/letters/[campaignId]/print-pdf/route.ts");
    assert.match(src, /guardTenantRoute\(tenantId\)/);
    assert.match(src, /pdfPart\(data\.letters,/);
    assert.match(src, /await markExported\(tenantId, ids\)/);
  });

  it("marking as posted only moves letters in a print file that did not go through Stannp", () => {
    const src = read("lib/abm/letters/campaign-store.ts");
    assert.match(src, /status: "dispatched", sent_at: now, provider: "print-shop"/);
    assert.match(src, /\.eq\("status", "exported"\)\.is\("provider", null\)/);
    assert.match(read("app/admin/tenants/[tenantId]/content/letters/actions.ts"), /export async function markPostedAction[\s\S]{0,200}requireTenantAction\(tenantId\)/);
  });
});

describe("headless Chrome on Vercel", () => {
  it("is not bundled, so @sparticuz/chromium-min can unpack Chromium at runtime", () => {
    const cfg = read("next.config.mjs");
    assert.match(cfg, /"@sparticuz\/chromium-min",/);
    assert.match(cfg, /"puppeteer-core",/);
  });

  it("the print-ready PDF route gets the memory Chrome needs", () => {
    const v = JSON.parse(read("vercel.json"));
    assert.equal(v.functions["app/api/admin/tenants/[tenantId]/letters/[campaignId]/print-pdf/route.ts"].memory, 1600);
  });

  it("a failed PDF says why, instead of a bare 500", () => {
    assert.match(read("lib/abm/letters/letter-pdf.ts"), /throw new LetterPdfError\("launch", detail\)/);
    assert.match(read("app/api/admin/tenants/[tenantId]/letters/[campaignId]/print-pdf/route.ts"), /NextResponse\.json\(\{ error: "Could not make the PDF", detail \}, \{ status: 500 \}\)/);
  });
});
