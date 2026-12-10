/**
 * ABM letters (brieven met QR-code) — the pure core: campaign codes, links,
 * the address block, merge fields, the CSV, who may get a letter, and the
 * print zip. No database: leads are built in memory.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";
import { unzipSync, strFromU8 } from "fflate";

import {
  normaliseCampaignCode, campaignCodeFromName, buildLeadLinks, normaliseBaseUrl,
  normaliseCountry, normalisePostalCode, postalAddressOf, addressLines,
  fillLetterFields, toCsv,
} from "../../lib/abm/letters/letter-core.ts";
import { skipReasonFor } from "../../lib/abm/letters/letter-core.ts";
import { buildPrintZip, printRow, PRINT_HEADER } from "../../lib/abm/letters/print-file.ts";
import type { AbmLead } from "../../lib/abm/abm-store.ts";
import type { CampaignLetters } from "../../lib/abm/letters/letter-core.ts";

function lead(over: Partial<AbmLead> = {}, profile: AbmLead["profile"] = {}): AbmLead {
  return {
    id: "lead-1", tenantId: "t1", identifier: "ax93zQ", vanityPath: null, targetPath: "/",
    profile: {
      firstName: "Mike", name: "Mike Smith", company: "Acme BV", role: "Head of Marketing",
      street: "Keizersgracht 1", postalCode: "1015aa", city: "Amsterdam", ...profile,
    },
    segmentHint: null, status: "active", expiresAt: null, firstSeenAt: null, lastSeenAt: null,
    visitCount: 0, externalId: null, contactName: null, contactEmail: null, ...over,
  };
}

describe("campaign codes", () => {
  it("accepts lowercase, digits and single dashes", () => {
    assert.equal(normaliseCampaignCode("brief-2027-q1"), "brief-2027-q1");
    assert.equal(normaliseCampaignCode("  Brief-Q1 "), "brief-q1");
  });
  it("refuses anything that could be garbage or an injection", () => {
    for (const bad of ["", "a b", "a--b", "-a", "a-", "a/b", "a?c=1", "é", "x".repeat(49), null, undefined]) {
      assert.equal(normaliseCampaignCode(bad as string), null, String(bad));
    }
  });
  it("suggests a code from a name", () => {
    assert.equal(campaignCodeFromName("Brief Q1 2027"), "brief-q1-2027");
    assert.equal(campaignCodeFromName("  Één & ander! "), "een-ander");
    assert.equal(normaliseCampaignCode(campaignCodeFromName("x".repeat(80) + " y")), "x".repeat(48));
  });
});

describe("links", () => {
  it("builds the personal link with the campaign code, and the QR image URLs", () => {
    const l = buildLeadLinks({ baseUrl: "acme.nl/", identifier: "ax93zQ", vanityPath: "voor-mike", campaignCode: "brief-q1" });
    assert.equal(l.purl, "https://acme.nl/go/ax93zQ?c=brief-q1");
    assert.equal(l.vanityUrl, "https://acme.nl/voor-mike");
    assert.equal(l.qrSvgUrl, "https://acme.nl/api/abm/qr/ax93zQ?c=brief-q1");
    assert.equal(l.qrPngUrl, "https://acme.nl/api/abm/qr/ax93zQ?c=brief-q1&format=png");
  });
  it("leaves out an invalid campaign code instead of printing it", () => {
    const l = buildLeadLinks({ baseUrl: "https://acme.nl", identifier: "ax93zQ", campaignCode: "bad code" });
    assert.equal(l.purl, "https://acme.nl/go/ax93zQ");
    assert.equal(l.qrPngUrl, "https://acme.nl/api/abm/qr/ax93zQ?format=png");
    assert.equal(l.vanityUrl, "");
  });
  it("normalises the base", () => {
    assert.equal(normaliseBaseUrl("http://x.nl//"), "http://x.nl");
    assert.equal(normaliseBaseUrl(""), "");
  });
});

describe("postal address", () => {
  it("writes Dutch postcodes as 1234 AB and maps country names", () => {
    assert.equal(normalisePostalCode("1015aa"), "1015 AA");
    assert.equal(normalisePostalCode(" 1015 AA "), "1015 AA");
    assert.equal(normalisePostalCode("10115", "DE"), "10115");
    assert.equal(normaliseCountry("Nederland"), "NL");
    assert.equal(normaliseCountry("belgië"), "BE");
    assert.equal(normaliseCountry(""), "NL");
    assert.equal(normaliseCountry("de"), "DE");
  });
  it("needs street, postcode and city", () => {
    assert.ok(postalAddressOf(lead().profile));
    assert.equal(postalAddressOf(lead({}, { city: "" }).profile), null);
    assert.equal(postalAddressOf(lead({}, { street: " " }).profile), null);
  });
  it("lays out the address block the Dutch business way", () => {
    const p = lead().profile;
    assert.deepEqual(addressLines(p, postalAddressOf(p)!), [
      "Acme BV", "t.a.v. Mike Smith, Head of Marketing", "Keizersgracht 1", "1015 AA  AMSTERDAM",
    ]);
    const be = lead({}, { country: "BE", postalCode: "1000", city: "Brussel" }).profile;
    assert.equal(addressLines(be, postalAddressOf(be)!).at(-1), "BE");
  });
});

describe("merge fields", () => {
  const links = { purl: "https://acme.nl/go/x?c=q1", vanityUrl: "" };
  it("fills the fields and falls back to neutral words", () => {
    assert.equal(fillLetterFields("Beste {firstName}, iets voor {company}?", lead().profile, links), "Beste Mike, iets voor Acme BV?");
    assert.equal(fillLetterFields("Beste {firstName}, iets voor {company}?", {}, links), "Beste, iets voor uw organisatie?");
    assert.equal(fillLetterFields("Ga naar {vanityLink}", {}, links), "Ga naar acme.nl/go/x?c=q1");
  });
  it("leaves unknown placeholders alone", () => {
    assert.equal(fillLetterFields("{onbekend}", {}, links), "{onbekend}");
  });
});

describe("csv", () => {
  it("quotes where needed, defuses formulas and starts with a BOM", () => {
    const csv = toCsv(["a", "b"], [["x;y", '=HYPERLINK("evil")'], ["regel\ntwee", "@cmd"]], ";");
    assert.ok(csv.startsWith("\uFEFFa;b\r\n"));
    assert.ok(csv.includes('"x;y";"\'=HYPERLINK(""evil"")"'));
    assert.ok(csv.includes('"regel\ntwee";\'@cmd'));
  });
});

describe("who gets a letter", () => {
  const now = Date.parse("2027-01-10T00:00:00Z");
  it("only an active lead with an address that did not unsubscribe", () => {
    assert.equal(skipReasonFor(lead(), false, now), null);
    assert.equal(skipReasonFor(null, false, now), "lead-gone");
    assert.equal(skipReasonFor(lead({ status: "paused" }), false, now), "inactive");
    assert.equal(skipReasonFor(lead({ expiresAt: "2027-01-01T00:00:00Z" }), false, now), "inactive");
    assert.equal(skipReasonFor(lead(), true, now), "suppressed");
    assert.equal(skipReasonFor(lead({}, { postalCode: "" }), false, now), "no-address");
  });
});

describe("print file", () => {
  function data(): CampaignLetters {
    const ok   = lead();
    const none = lead({ id: "lead-2", identifier: "noaddr" }, { street: "", company: "Geen Adres BV" });
    const mk = (l: AbmLead, id: string, skip: CampaignLetters["letters"][number]["skip"]) => ({
      recipient: { id, campaignId: "c1", leadId: l.id, status: "selected" as const, exportedAt: null, sentAt: null, deliveredAt: null, provider: null, providerRef: null, providerStatus: null, costCents: null, error: null },
      lead: l,
      address: postalAddressOf(l.profile),
      links: buildLeadLinks({ baseUrl: "https://acme.nl", identifier: l.identifier, campaignCode: "brief-q1" }),
      skip,
    });
    return {
      campaign: { id: "c1", tenantId: "t1", code: "brief-q1", name: "Brief Q1", createdAt: "" },
      baseUrl: "https://acme.nl",
      letters: [mk(ok, "r1", null), mk(none, "r2", "no-address")],
    };
  }

  it("a row has a value for every column", () => {
    const d = data();
    assert.equal(printRow(d.letters[0], 1, "brief-q1").length, PRINT_HEADER.length);
  });

  it("zips the CSV, a PNG and SVG QR per letter and a readme listing who was left out", async () => {
    const out = await buildPrintZip(data(), ";");
    assert.deepEqual(out.recipientIds, ["r1"]);
    assert.equal(out.skipped, 1);
    const files = unzipSync(out.zip);
    assert.deepEqual(Object.keys(files).sort(), ["LEESMIJ.txt", "adressen.csv", "qr/0001.png", "qr/0001.svg"]);
    const csv = strFromU8(files["adressen.csv"]);
    assert.ok(csv.includes("https://acme.nl/go/ax93zQ?c=brief-q1"));
    assert.ok(csv.includes("qr/0001.png"));
    assert.ok(csv.includes("1015 AA  AMSTERDAM"));
    assert.ok(!csv.includes("Geen Adres BV"));
    assert.ok(strFromU8(files["qr/0001.svg"]).startsWith("<svg"));
    // PNG magic number
    assert.deepEqual([...files["qr/0001.png"].slice(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
    assert.ok(strFromU8(files["LEESMIJ.txt"]).includes("Geen Adres BV: no postal address"));
  });
});

describe("wiring", () => {
  const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  it("/go records the campaign code with the visit", () => {
    const src = read("app/go/[token]/route.ts");
    assert.match(src, /normaliseCampaignCode\(req\.nextUrl\.searchParams\.get\("c"\)\)/);
    assert.match(src, /recordAbmVisit\(lead\.id, target, campaignCode\)/);
  });
  it("the print file and the QR endpoint are guarded", () => {
    assert.match(read("app/api/admin/tenants/[tenantId]/letters/[campaignId]/print-file/route.ts"), /guardTenantRoute\(tenantId\)/);
    assert.match(read("app/api/abm/qr/[token]/route.ts"), /if \(!lead\) return notFound/);
  });
  it("the letter actions check the tenant first", () => {
    const src = read("app/admin/tenants/[tenantId]/audience/accounts/letters/actions.ts");
    const fns = src.split("export async function").slice(1);
    assert.ok(fns.length >= 5);
    for (const fn of fns) assert.match(fn, /await requireTenantAction\(tenantId\)/);
  });
});

// ── Fase 2: letter texts ─────────────────────────────────────────────────────

import {
  selectLetterVariant, letterTextsFor, privacyLine, renderLetterHtml, DEFAULT_LETTER,
  type LetterVariant,
} from "../../lib/abm/letters/letter-template.ts";
import { validateRuleCondition, type RuleCondition } from "../../decision/rules/stored-rule.ts";

describe("letter variants", () => {
  const cond = (value: string): RuleCondition => ({ type: "field", field: "companyIndustry", operator: "contains", value });
  const v = (over: Partial<LetterVariant>): LetterVariant => ({
    id: over.label ?? "v", campaignId: null, label: "v", priority: 100, condition: null,
    headline: "", salutation: "", body: "", closing: "", qrCaption: "", ...over,
  });
  const industry = (i: string) => (c: RuleCondition) => i.includes(String((c as { value: string }).value));

  it("takes the campaign's own variants first, then the lowest priority, then a fallback", () => {
    const vs = [
      v({ label: "global-logistiek", priority: 1, condition: cond("logistiek") }),
      v({ label: "campagne-logistiek", priority: 50, campaignId: "c1", condition: cond("logistiek") }),
      v({ label: "global-vangnet", priority: 500 }),
      v({ label: "andere-campagne", priority: 0, campaignId: "c2" }),
    ];
    assert.equal(selectLetterVariant(vs, "c1", industry("logistiek")).label, "campagne-logistiek");
    assert.equal(selectLetterVariant(vs, "c1", industry("zorg")).label, "global-vangnet");
    assert.equal(selectLetterVariant(vs, "c3", industry("logistiek")).label, "global-logistiek");
  });
  it("falls back to the standard letter, and a broken condition never matches", () => {
    const vs = [v({ label: "kapot", condition: cond("x") })];
    assert.equal(selectLetterVariant(vs, "c1", () => { throw new Error("boom"); }), DEFAULT_LETTER);
    assert.equal(selectLetterVariant([], "c1", () => true), DEFAULT_LETTER);
  });
  it("fills the texts, with the standard text for empty fields", () => {
    const t = letterTextsFor(v({ label: "x", headline: "Hallo {company}" }), lead().profile, { purl: "https://a/go/x", vanityUrl: "" });
    assert.equal(t.headline, "Hallo Acme BV");
    assert.equal(t.salutation, "Beste Mike,");
    assert.ok(t.body.includes("Acme BV"));
    assert.equal(t.qrCaption, "Scan de code, of ga naar a/go/x");
  });
  it("conditions are validated like a rule's", () => {
    assert.deepEqual(validateRuleCondition(cond("logistiek")), []);
    assert.ok(validateRuleCondition({ type: "nonsense" }).length > 0);
    assert.ok(validateRuleCondition(null).length > 0);
  });
});

describe("the letter page", () => {
  const settings = { sender: "Acme BV\nAmsterdam", signature: "Jan", dataSource: "LinkedIn Sales Navigator", optOut: "privacy@acme.nl" };
  it("adds the article 14 line, or nothing when both parts are unknown", () => {
    const line = privacyLine(settings, lead().profile);
    assert.ok(line.includes("LinkedIn Sales Navigator") && line.includes("privacy@acme.nl") && line.includes("Acme BV"));
    assert.equal(privacyLine({ ...settings, dataSource: "", optOut: "" }, {}), "");
  });
  it("escapes everything that comes from a lead or a variant", () => {
    const html = renderLetterHtml({
      addressLines: ["<script>alert(1)</script> BV"],
      texts: { variant: "x", headline: "<img src=x onerror=alert(1)>", salutation: "Beste \"Mike\"", body: "Regel 1\nRegel 2\n\nAlinea 2", closing: "Groet", qrCaption: "Scan" },
      settings, privacy: "p", qrSvg: "<svg></svg>", date: "10 december 2026",
    });
    assert.ok(!html.includes("<script>alert"));
    assert.ok(!html.includes("<img src=x"));
    assert.ok(html.includes("&lt;script&gt;"));
    assert.ok(html.includes("<p>Regel 1<br>Regel 2</p><p>Alinea 2</p>"));
    assert.ok(html.includes("size: A4"));
    assert.ok(html.includes("top: 45mm; left: 20mm"), "address in the DIN 5008 window");
  });
});
