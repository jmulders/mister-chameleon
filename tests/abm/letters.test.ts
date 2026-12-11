/**
 * ABM letters (brieven met QR-code) — the pure core: campaign codes, links,
 * the address block, merge fields, the CSV, who may get a letter, and the
 * print zip. No database: leads are built in memory.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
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
    const src = read("app/admin/tenants/[tenantId]/content/letters/actions.ts");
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
    // No short link: "scan the code", not the long /go/ address (usability round).
    assert.equal(t.qrCaption, "Scan de code met de camera van uw telefoon.");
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

// ── Fase 3: sending through Stannp ───────────────────────────────────────────

import { createHmac } from "node:crypto";
import {
  stannpCreateLetter, stannpGetLetter, mapStannpStatus, verifyStannpSignature, costToCents, StannpError, STANNP_BASE,
} from "../../lib/abm/letters/stannp.ts";
import { DAILY_JOB_PATHS } from "../../lib/cron/daily-run.ts";

function fakeFetch(answer: { status: number; body: unknown }) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  return { f, calls };
}

const recipient = { firstName: "Mike", lastName: "Smith", company: "Acme BV", address1: "Keizersgracht 1", city: "Amsterdam", postcode: "1015 AA", country: "NL" };

describe("stannp client", () => {
  it("creates a letter with our PDF, basic auth, the recipient and an idempotency key", async () => {
    const { f, calls } = fakeFetch({ status: 200, body: { success: true, data: { id: 123, status: "received", cost: "0.81", pdf: "https://x/p.pdf" } } });
    const l = await stannpCreateLetter({ apiKey: "KEY", fileUrl: "https://signed/pdf", recipient, test: false, tags: ["mc", "brief,q1"], idempotencyKey: "mc-r1-abc" }, f);
    assert.deepEqual(l, { id: "123", status: "received", costCents: 81, pdfUrl: "https://x/p.pdf" });
    assert.equal(calls[0].url, `${STANNP_BASE}/letters/create`);
    const h = calls[0].init.headers as Record<string, string>;
    assert.equal(h.authorization, "Basic " + Buffer.from("KEY:").toString("base64"));
    assert.equal(h["x-idempotency-key"], "mc-r1-abc");
    const form = new URLSearchParams(String(calls[0].init.body));
    assert.equal(form.get("test"), "false");
    assert.equal(form.get("file"), "https://signed/pdf");
    assert.equal(form.get("recipient[city]"), "Amsterdam");
    assert.equal(form.get("recipient[town]"), "Amsterdam");
    assert.equal(form.get("recipient[country]"), "NL");
    assert.equal(form.get("tags"), "mc,brief q1");
  });
  it("treats a 409 idempotent repeat as the first answer", async () => {
    const { f } = fakeFetch({ status: 409, body: { success: true, data: { id: 5, status: "received", cost: "0.81" } } });
    assert.equal((await stannpCreateLetter({ apiKey: "K", fileUrl: "u", recipient, test: false, idempotencyKey: "k" }, f)).id, "5");
  });
  it("turns an error answer into a StannpError with Stannp's message", async () => {
    const { f } = fakeFetch({ status: 401, body: { success: false, error: "Invalid API key" } });
    await assert.rejects(() => stannpGetLetter("bad", "1", f), (e: unknown) => e instanceof StannpError && e.message === "Invalid API key" && e.status === 401);
  });
  it("maps statuses and costs", () => {
    assert.equal(mapStannpStatus("printing"), "printing");
    assert.equal(mapStannpStatus("local_delivery"), "dispatched");
    assert.equal(mapStannpStatus("delivered"), "delivered");
    assert.equal(mapStannpStatus("test"), null);
    assert.equal(costToCents("0.81"), 81);
    assert.equal(costToCents("x"), null);
  });
  it("checks the webhook signature, hex or base64, and refuses the rest", () => {
    const body = '{"event":"mailpiece_status"}';
    const mac = createHmac("sha256", "s3cret").update(body).digest();
    assert.ok(verifyStannpSignature(body, mac.toString("hex"), "s3cret"));
    assert.ok(verifyStannpSignature(body, mac.toString("base64"), "s3cret"));
    assert.ok(!verifyStannpSignature(body + " ", mac.toString("hex"), "s3cret"));
    assert.ok(!verifyStannpSignature(body, mac.toString("hex"), "other"));
    assert.ok(!verifyStannpSignature(body, null, "s3cret"));
    assert.ok(!verifyStannpSignature(body, mac.toString("hex"), null));
  });
});

describe("sending safety", () => {
  const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  it("the nightly letters job runs last in the daily cron", () => {
    assert.equal(DAILY_JOB_PATHS.at(-1), "/api/cron/abm-letters");
    assert.match(read("lib/cron/daily-jobs.ts"), /"\/api\/cron\/abm-letters":\s+\(\) => import\("@\/app\/api\/cron\/abm-letters\/route"\)/);
  });
  it("real sends respect the monthly cap and never resend", () => {
    const src = read("lib/abm/letters/letter-sending.ts");
    assert.match(src, /const SENDABLE: RecipientStatus\[\] = \["selected", "exported", "failed"\]/);
    assert.match(src, /settings\.monthlyCap - await realLettersThisMonth\(tenantId\)/);
  });
  it("the webhook needs a valid signature for anything but Stannp's check", () => {
    const src = read("app/api/webhooks/stannp/[tenantId]/route.ts");
    assert.ok(src.indexOf('payload.event === "test_url"') < src.indexOf("if (!verifyStannpSignature("));
    assert.match(src, /status: 401/);
  });
  it("the lead pipeline only queues a letter, and only for a named, not-unsubscribed person", () => {
    const src = read("lib/lead-base/record-visitor-profile.ts");
    assert.match(src, /if \(person\) \{\s+await queueAutoLetter\(/);
    assert.doesNotMatch(read("lib/abm/letters/auto-queue.ts"), /from "\.\/(letter-pdf|stannp|campaign-letters|letter-texts|letter-sending)"/);
  });
});

// ── Fase 4: results and follow-up ────────────────────────────────────────────

import { campaignFunnel, dueForFollowUp, type FunnelRecipient } from "../../lib/abm/letters/letter-funnel.ts";

describe("campaign results", () => {
  const r = (over: Partial<FunnelRecipient>): FunnelRecipient => ({
    leadId: "l", status: "selected", exportedAt: null, sentAt: null, deliveredAt: null, firstScanAt: null, letterVariant: null, ...over,
  });
  const rows = [
    r({ leadId: "a", status: "delivered", sentAt: "2027-01-01T10:00:00Z", deliveredAt: "2027-01-03T10:00:00Z", firstScanAt: "2027-01-03T12:00:00Z", letterVariant: "Logistiek" }),
    r({ leadId: "b", status: "dispatched", sentAt: "2027-01-01T10:00:00Z", firstScanAt: "2027-01-05T10:00:00Z", letterVariant: "Logistiek" }),
    r({ leadId: "c", status: "exported", exportedAt: "2027-01-02T10:00:00Z", letterVariant: "Standaardbrief" }),
    r({ leadId: "d", status: "selected" }),
  ];
  it("counts the funnel and the median time to the first scan", () => {
    const f = campaignFunnel(rows, new Set(["a"]));
    assert.equal(f.letters, 4);
    assert.equal(f.out, 3);
    assert.equal(f.delivered, 1);
    assert.equal(f.scanned, 2);
    assert.equal(f.converted, 1);
    assert.equal(f.scanRate, 2 / 3);
    assert.equal(f.medianHoursToScan, (50 + 96) / 2);
  });
  it("splits per text variant", () => {
    const f = campaignFunnel(rows, new Set());
    assert.deepEqual(f.byVariant.map((v) => [v.variant, v.letters, v.scanned]), [["Logistiek", 2, 2], ["Standaardbrief", 1, 0]]);
  });
  it("is due for follow-up only after N days, unconverted and once", () => {
    const now = Date.parse("2027-01-10T00:00:00Z");
    const fs = [
      { leadId: "a", firstScanAt: "2027-01-03T00:00:00Z", followedUpAt: null },
      { leadId: "b", firstScanAt: "2027-01-09T00:00:00Z", followedUpAt: null },
      { leadId: "c", firstScanAt: "2027-01-01T00:00:00Z", followedUpAt: "2027-01-05T00:00:00Z" },
      { leadId: "d", firstScanAt: "2027-01-01T00:00:00Z", followedUpAt: null },
      { leadId: "e", firstScanAt: null, followedUpAt: null },
    ];
    assert.deepEqual(dueForFollowUp(fs, new Set(["d"]), 3, now).map((x) => x.leadId), ["a"]);
  });
});

describe("closing the loop: wiring", () => {
  const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  it("a scan with a campaign code marks the letter once and alerts", () => {
    assert.match(read("app/go/[token]/route.ts"), /await recordLetterScan\(tenantId, lead\.id, campaignCode\)/);
    assert.match(read("lib/abm/letters/letter-results.ts"), /\.is\("first_scan_at", null\)/);
  });
  it("the follow-up email is the letter_followup template, once per letter", () => {
    assert.match(read("lib/email/adaptive-email.ts"), /letter_followup:\s+\{ label: "Letter follow-up"/);
    assert.match(read("lib/abm/letters/letter-results.ts"), /dedupeKey: `letter-followup:\$\{r\.id\}`/);
  });
});

describe("Letters lives under Content", () => {
  const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  it("has its own item in the Content menu, right after Email", () => {
    const nav = read("components/admin/TenantSubNav.tsx");
    const email = nav.indexOf('label: "Email"');
    const letters = nav.indexOf('label: "Letters"');
    assert.ok(email > 0 && letters > email && letters - email < 200);
    assert.match(nav, /href: `\$\{base\}\/content\/letters`/);
  });
  it("the old address under Target accounts redirects to it", () => {
    assert.match(read("app/admin/tenants/[tenantId]/audience/accounts/letters/page.tsx"), /redirect\(`\/admin\/tenants\/\$\{encodeURIComponent\(tenantId\)\}\/content\/letters`\)/);
    assert.match(read("app/admin/tenants/[tenantId]/audience/accounts/page.tsx"), /\/content\/letters`/);
  });
});

// ── Usability round (Dec 2026) ───────────────────────────────────────────────

import { slugForLead, pickShortLink, RESERVED_SLUGS } from "../../lib/abm/letters/short-link.ts";
import { QR_CAPTION_NO_LINK, STANDARD_PRIORITY, isStandardVariant } from "../../lib/abm/letters/letter-template.ts";
import { readiness } from "../../lib/abm/letters/letter-core.ts";

describe("short link for the letter", () => {
  it("is made from the company name, without the legal form", () => {
    assert.equal(slugForLead({ company: "Steets B.V." }), "steets");
    assert.equal(slugForLead({ company: "Café de Kroon BV" }), "cafe-de-kroon");
    assert.equal(slugForLead({ company: "Jansen & Zn Holding" }), "jansen-en-zn");
    assert.equal(slugForLead({ name: "Mike Smith" }), "mike-smith");
    assert.equal(slugForLead({}), "");
  });
  it("skips the app's own routes and links other leads already have", () => {
    assert.equal(pickShortLink({ company: "Steets" }, new Set()), "/steets");
    assert.equal(pickShortLink({ company: "Steets" }, new Set(["/steets", "/steets-2"])), "/steets-3");
    assert.ok(RESERVED_SLUGS.has("admin"));
    assert.equal(pickShortLink({ company: "Admin" }, new Set()), "/admin-2");
    assert.equal(pickShortLink({ company: "X" }, new Set()), null);
    assert.equal(pickShortLink({}, new Set()), null);
  });
  it("without a short link the letter says 'scan the code' instead of a long /go/ address", () => {
    const t = letterTextsFor(DEFAULT_LETTER, lead().profile, { purl: "https://a.nl/go/form_5a96bd0a26ac5981?c=q4", vanityUrl: "" });
    assert.equal(t.qrCaption, QR_CAPTION_NO_LINK);
    const withLink = letterTextsFor(DEFAULT_LETTER, lead().profile, { purl: "https://a.nl/go/x?c=q4", vanityUrl: "https://a.nl/steets" });
    assert.equal(withLink.qrCaption, "Scan de code, of ga naar a.nl/steets");
  });
});

describe("the tenant's own standard letter", () => {
  const std = { id: "s", campaignId: null, label: "Standaardbrief", priority: STANDARD_PRIORITY, condition: null,
    headline: "Onze eigen kop", salutation: "", body: "", closing: "", qrCaption: "" };
  it("is recognised and comes after every other variant", () => {
    assert.ok(isStandardVariant(std));
    assert.ok(!isStandardVariant({ ...std, priority: 100 }));
    const other = { ...std, id: "o", label: "Logistiek", priority: 10, condition: { type: "field", field: "companyIndustry", operator: "contains", value: "x" } as RuleCondition };
    assert.equal(selectLetterVariant([std, other], "c1", () => true).label, "Logistiek");
    assert.equal(selectLetterVariant([std, other], "c1", () => false).label, "Standaardbrief");
  });
});

describe("before you print", () => {
  it("lists what is missing", () => {
    assert.deepEqual(readiness({ sender: "", dataSource: "Sales Navigator", optOut: "" }, 0, 2), { sender: false, privacy: false, letters: false, allReady: false });
    assert.deepEqual(readiness({ sender: "Acme", dataSource: "x", optOut: "y" }, 2, 2), { sender: true, privacy: true, letters: true, allReady: true });
  });
  it("status words instead of internal states, one download button, and room on a phone", () => {
    const src = readFileSync(new URL("../../app/admin/tenants/[tenantId]/content/letters/_components/CampaignPanel.tsx", import.meta.url), "utf8");
    assert.match(src, /selected:\s+"To print"/);
    assert.match(src, /Download print file \(zip\)/);
    assert.doesNotMatch(src, /Download for Excel \(NL\)</);
    assert.match(src, /overflow-x-auto[^"]*border-b/);
    assert.match(src, /label="First scan"[^\n]*className="hidden sm:table-cell"/);
  });
});

import {
  summarizeCampaigns, filterCampaigns, filterLetters, letterFilterCounts, type LetterListRow,
} from "../../lib/abm/letters/letter-lists.ts";

describe("the campaign list", () => {
  const camps = [
    { id: "a", tenantId: "t", code: "brief-q1", name: "Brief Q1", createdAt: "2026-01-05T10:00:00Z" },
    { id: "b", tenantId: "t", code: "brief-q2", name: "Brief Q2", createdAt: "2026-04-05T10:00:00Z" },
    { id: "c", tenantId: "t", code: "zomer",    name: "Zomer",    createdAt: "2026-06-01T10:00:00Z" },
  ];
  const sums = summarizeCampaigns(
    camps,
    [
      { campaignId: "a", status: "delivered", exportedAt: null, sentAt: "2026-01-10T09:00:00Z" },
      { campaignId: "a", status: "selected",  exportedAt: null, sentAt: null },
      { campaignId: "b", status: "exported",  exportedAt: "2026-04-06T09:00:00Z", sentAt: null },
      { campaignId: "x", status: "selected",  exportedAt: null, sentAt: null },
    ],
    [
      { code: "brief-q1", leadId: "l1", visitedAt: "2026-01-12T09:00:00Z" },
      { code: "brief-q1", leadId: "l1", visitedAt: "2026-01-13T09:00:00Z" },
      { code: "other",    leadId: "l2", visitedAt: "2026-02-01T09:00:00Z" },
    ],
  );
  const a = sums.find((s) => s.id === "a")!;

  it("counts letters, letters out and leads that scanned, per campaign", () => {
    assert.deepEqual([a.letters, a.toPrint, a.out, a.scanned], [2, 1, 1, 1]);
    assert.equal(a.lastActivityAt, "2026-01-13T09:00:00Z");
    assert.equal(sums.find((s) => s.id === "c")!.lastActivityAt, null);
  });

  it("filters on name or code and on whether letters are out", () => {
    const q = { search: "", filter: "all" as const, sort: "createdAt" as const, dir: "desc" as const };
    assert.deepEqual(filterCampaigns(sums, q).map((s) => s.id), ["c", "b", "a"]);
    assert.deepEqual(filterCampaigns(sums, { ...q, search: "BRIEF" }).map((s) => s.id), ["b", "a"]);
    assert.deepEqual(filterCampaigns(sums, { ...q, filter: "draft" }).map((s) => s.id), ["c"]);
    assert.deepEqual(filterCampaigns(sums, { ...q, filter: "out" }).map((s) => s.id), ["b", "a"]);
  });

  it("sorts on any column, with empty values last both ways", () => {
    const q = { search: "", filter: "all" as const, sort: "lastActivityAt" as const, dir: "desc" as const };
    assert.deepEqual(filterCampaigns(sums, q).map((s) => s.id), ["b", "a", "c"]);
    assert.deepEqual(filterCampaigns(sums, { ...q, dir: "asc" }).map((s) => s.id), ["a", "b", "c"]);
    assert.deepEqual(filterCampaigns(sums, { ...q, sort: "name", dir: "asc" }).map((s) => s.id), ["a", "b", "c"]);
  });
});

describe("the letters list of a campaign", () => {
  const row = (id: string, o: Partial<LetterListRow>): LetterListRow =>
    ({ recipientId: id, name: "", company: "", status: "selected", problem: null, scans: 0, firstScanAt: null, ...o });
  const rows = [
    row("1", { name: "Anna", company: "Steets", status: "selected" }),
    row("2", { name: "Bram", company: "Acme", status: "selected", problem: "No postal address" }),
    row("3", { name: "Cees", company: "Acme", status: "delivered", scans: 2, firstScanAt: "2026-01-02T00:00:00Z" }),
    row("4", { name: "Dirk", company: "Zeta", status: "failed" }),
  ];
  const q = { search: "", filter: "all" as const, sort: "name" as const, dir: "asc" as const };

  it("filters on the stage of the letter", () => {
    const ids = (f: Parameters<typeof filterLetters>[1]["filter"]) => filterLetters(rows, { ...q, filter: f }).map((r) => r.recipientId);
    assert.deepEqual(ids("to-print"), ["1"]);
    assert.deepEqual(ids("not-printable"), ["2"]);
    assert.deepEqual(ids("out"), ["3"]);
    assert.deepEqual(ids("scanned"), ["3"]);
    assert.deepEqual(ids("trouble"), ["4"]);
    assert.deepEqual(letterFilterCounts(rows), { all: 4, "to-print": 1, "not-printable": 1, out: 1, scanned: 1, trouble: 1 });
  });

  it("searches name and company, and sorts on status in the order of a letter's life", () => {
    assert.deepEqual(filterLetters(rows, { ...q, search: "acme" }).map((r) => r.recipientId), ["2", "3"]);
    assert.deepEqual(filterLetters(rows, { ...q, sort: "status" }).map((r) => r.recipientId), ["1", "2", "3", "4"]);
    assert.deepEqual(filterLetters(rows, { ...q, sort: "scans", dir: "desc" }).map((r) => r.recipientId)[0], "3");
  });
});

describe("campaign pages", () => {
  const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  it("the list opens a campaign on its own page, which pages through its letters", () => {
    const list  = read("app/admin/tenants/[tenantId]/content/letters/_components/CampaignList.tsx");
    const panel = read("app/admin/tenants/[tenantId]/content/letters/_components/CampaignPanel.tsx");
    assert.match(list, /href=\{`\$\{base\}\/\$\{encodeURIComponent\(c\.id\)\}`\}/);
    assert.match(list, /<PaginationControls \{\.\.\.pager\} label="campaigns" \/>/);
    assert.match(panel, /<PaginationControls \{\.\.\.pager\} label="letters" \/>/);
    assert.ok(existsSync(new URL("../../app/admin/tenants/[tenantId]/content/letters/[campaignId]/page.tsx", import.meta.url)));
  });
});

import { letterContextFrom, type LetterContextRow } from "../../lib/abm/letters/letter-context.ts";
import { FIELD_REGISTRY } from "../../decision/rules/field-registry.ts";

describe("the letter as context for rules", () => {
  const codes = new Map([["c1", "brief-q1"], ["c2", "brief-q2"]]);
  const r = (o: Partial<LetterContextRow>): LetterContextRow =>
    ({ campaignId: "c1", status: "exported", exportedAt: null, sentAt: null, firstScanAt: null, letterVariant: null, ...o });
  const now = new Date("2026-12-11T12:00:00Z");

  it("takes the newest letter that went out, with its scan, variant and age", () => {
    const ctx = letterContextFrom([
      r({ campaignId: "c1", status: "delivered", sentAt: "2026-10-01T09:00:00Z", firstScanAt: "2026-10-03T09:00:00Z", letterVariant: "Logistiek" }),
      r({ campaignId: "c2", status: "exported", exportedAt: "2026-12-05T09:00:00Z", letterVariant: "Standaardbrief" }),
    ], codes, now);
    assert.deepEqual(ctx, { letterCampaign: "brief-q2", letterScanned: false, letterVariant: "Standaardbrief", daysSinceLetter: 6 });
  });

  it("ignores letters that never reached the lead", () => {
    assert.equal(letterContextFrom([
      r({ status: "selected" }), r({ status: "failed", sentAt: "2026-12-01T00:00:00Z" }), r({ status: "cancelled", sentAt: "2026-12-01T00:00:00Z" }),
    ], codes, now), null);
  });

  it("for a follow-up letter, looks at the letter before it", () => {
    const rows = [
      r({ campaignId: "c1", status: "delivered", sentAt: "2026-10-01T09:00:00Z", firstScanAt: "2026-10-02T09:00:00Z" }),
      r({ campaignId: "c2", status: "exported", exportedAt: "2026-12-05T09:00:00Z" }),
    ];
    assert.equal(letterContextFrom(rows, codes, now, "c2")?.letterCampaign, "brief-q1");
    assert.equal(letterContextFrom(rows, codes, now, "c2")?.letterScanned, true);
  });

  it("the four variables are rule fields, and the site, email and letter variants load them", () => {
    for (const k of ["letterCampaign", "letterScanned", "letterVariant", "daysSinceLetter"] as const) {
      assert.ok(FIELD_REGISTRY[k], `${k} is a rule field`);
      assert.equal(FIELD_REGISTRY[k].resolve({ enrichment: { [k]: "x" } } as never), "x");
    }
    const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
    for (const p of ["lib/pipeline/homepage-pipeline.ts", "lib/cms-page-decision.ts"]) {
      assert.match(read(p), /abmLead,\s+await letterContextForLead\(abmLead\),/);
    }
    assert.match(read("lib/abm/apply-known-lead.ts"), /\.\.\.\(letter \?\? \{\}\),/);
    assert.match(read("lib/email/adaptive-email.ts"), /await loadLetterContext\(params\.tenantId, lead\.id\)/);
    assert.match(read("lib/abm/letters/letter-texts.ts"), /await loadLetterContext\(tenantId, lead\.id, campaignId\)/);
  });
});
