/**
 * ABM letters — sending through Print.one (print.one, v3 API). The client is
 * tested against a fake fetch that checks what we send and answers like the
 * documented API (docs.print.one/v3).
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  PRINTONE_BASE, PrintoneError, printoneListCampaigns, printoneCreateLetterDesign, printoneAddItem, printoneCancelItem,
  printoneItemPreview, printoneCampaignProblem, mapPrintoneStatus, letterDesignHtml, letterMergeVariables, printoneRecipientOf,
  type Fetch,
} from "../../lib/abm/letters/printone.ts";

import { PLAIN_STYLE } from "../../lib/abm/letters/letter-template.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

type Call = { url: string; method: string; headers: Record<string, string>; body: unknown };
function fake(answer: (c: Call) => { status?: number; json?: unknown; bytes?: Uint8Array; type?: string }): { f: Fetch; calls: Call[] } {
  const calls: Call[] = [];
  const f = (async (url: string, init: RequestInit = {}) => {
    const c: Call = { url: String(url), method: init.method ?? "GET", headers: (init.headers ?? {}) as Record<string, string>, body: init.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(c);
    const a = answer(c);
    const body = a.bytes ?? (a.json !== undefined ? JSON.stringify(a.json) : "");
    return new Response(body as BodyInit, { status: a.status ?? 200, headers: { "content-type": a.type ?? (a.bytes ? "application/pdf" : "application/json") } });
  }) as unknown as Fetch;
  return { f, calls };
}

describe("the Print.one client", () => {
  it("sends the API key as x-api-key and reads campaigns with their product for the Netherlands", async () => {
    const { f, calls } = fake(() => ({ json: { data: [
      { id: "cmp_1", name: "Brieven", status: "running", destinations: [{ destination: ["NETHERLANDS"], product: "LETTER_A4" }] },
      { id: "cmp_2", name: "Kaarten", status: "created", destinations: [{ destination: ["NETHERLANDS"], product: "POSTCARD_A5" }] },
    ] } }));
    const list = await printoneListCampaigns("key-1", f);
    assert.equal(calls[0].url, `${PRINTONE_BASE}/v3/campaigns`);
    assert.equal(calls[0].headers["x-api-key"], "key-1");
    assert.deepEqual(list.map((c) => [c.id, c.nlProduct]), [["cmp_1", "LETTER_A4"], ["cmp_2", "POSTCARD_A5"]]);
    assert.equal(printoneCampaignProblem(list[0]), null);
    assert.match(printoneCampaignProblem(list[1]) ?? "", /Letter A4/);
    assert.match(printoneCampaignProblem({ ...list[0], status: "archived" }) ?? "", /closed/);
  });

  it("adds our letter design as a LETTER_A4 default for the Netherlands", async () => {
    const { f, calls } = fake(() => ({ json: { data: { id: "tmpl_9" } } }));
    assert.equal(await printoneCreateLetterDesign("k", "cmp_1", f), "tmpl_9");
    assert.equal(calls[0].method, "POST");
    assert.equal(calls[0].url, `${PRINTONE_BASE}/v3/campaigns/cmp_1/designs/NETHERLANDS`);
    const b = calls[0].body as { format: string; default: boolean; pages: { content: string }[] };
    assert.equal(b.format, "LETTER_A4");
    assert.equal(b.default, true);
    assert.equal(b.pages[0].content, letterDesignHtml());
  });

  it("adds an item with recipient, merge variables and draft", async () => {
    const { f, calls } = fake(() => ({ json: { data: { id: "ord_1", status: "draft", friendlyStatus: "Concept" } } }));
    const item = await printoneAddItem("k", "cmp_1", {
      recipient: { name: "Steets BV", address: "Proefstraat 1", postalCode: "1011 AB", city: "Amsterdam", country: "NL" },
      mergeVariables: { headline: "Hoi" }, draft: true,
    }, f);
    assert.deepEqual(item, { id: "ord_1", status: "draft", friendlyStatus: "Concept" });
    assert.equal(calls[0].url, `${PRINTONE_BASE}/v3/campaigns/cmp_1/items`);
    assert.equal((calls[0].body as { draft: boolean }).draft, true);
  });

  it("turns an error answer into a PrintoneError with the API's message and code", async () => {
    const { f } = fake(() => ({ status: 400, json: { message: "Recipient's address is invalid", code: 10004 } }));
    await assert.rejects(printoneCancelItem("k", "cmp_1", "ord_1", f), (e: unknown) =>
      e instanceof PrintoneError && e.status === 400 && e.code === 10004 && /address is invalid/.test(e.message));
  });

  it("downloads the preview PDF, also when the API answers with a link", async () => {
    const pdf = new Uint8Array([37, 80, 68, 70]);
    const direct = fake(() => ({ bytes: pdf }));
    assert.deepEqual(await printoneItemPreview("k", "cmp_1", "ord_1", direct.f), pdf);
    const viaLink = fake((c) => c.url.endsWith("/preview") ? { json: { data: { url: "https://files.print.one/p.pdf" } } } : { bytes: pdf });
    assert.deepEqual(await printoneItemPreview("k", "cmp_1", "ord_1", viaLink.f), pdf);
    assert.equal(viaLink.calls[1].url, "https://files.print.one/p.pdf");
  });
});

describe("statuses, recipient and the design", () => {
  it("maps Print.one's status words to ours, and leaves unknown ones alone", () => {
    assert.equal(mapPrintoneStatus("created"), "queued");
    assert.equal(mapPrintoneStatus("in_production"), "printing");
    assert.equal(mapPrintoneStatus("sent"), "dispatched");
    assert.equal(mapPrintoneStatus("", "Verzonden"), "dispatched");
    assert.equal(mapPrintoneStatus("cancelled"), "cancelled");
    assert.equal(mapPrintoneStatus("failed"), "failed");
    assert.equal(mapPrintoneStatus("something_new"), null);
  });

  it("puts the company on the name line and the person as t.a.v.", () => {
    const a = { street: "Proefstraat 1", postalCode: "1011 AB", city: "Amsterdam", country: "NL" };
    assert.deepEqual(printoneRecipientOf({ company: "Steets BV", name: "Anna de Vries" }, a),
      { name: "Steets BV", addressLine2: "t.a.v. Anna de Vries", address: "Proefstraat 1", postalCode: "1011 AB", city: "Amsterdam", country: "NL" });
    assert.equal(printoneRecipientOf({ name: "Anna" }, a).name, "Anna");
    assert.equal(printoneRecipientOf({ name: "Anna" }, a).addressLine2, undefined);
  });

  it("the design uses every merge variable, escaped, and leaves the address to Print.one", () => {
    const html = letterDesignHtml();
    const vars = letterMergeVariables({ texts: { headline: "h", salutation: "s", body: "b", closing: "c", qrCaption: "q" }, sender: " Acme ", signature: "Jan", privacy: "p", date: "1 januari", qrImage: "data:image/png;base64,AA", style: PLAIN_STYLE });
    for (const k of Object.keys(vars)) assert.match(html, new RegExp(`\\{\\{${k}\\}\\}`), `${k} in the design`);
    assert.doesNotMatch(html, /\{\{\{/, "no unescaped variables");
    assert.doesNotMatch(html, /class="address"/);
    assert.equal(vars.sender, "Acme");
  });
});

describe("wiring", () => {
  it("the key is stored encrypted and checked with Print.one first", () => {
    const s = read("lib/abm/letters/printone-sending.ts");
    assert.match(s, /await printoneListCampaigns\(k\);[\s\S]{0,200}printone_api_key: encryptSecret\(k\)/);
  });
  it("a test letter is a design preview: no item, no draft", () => {
    const s = read("lib/abm/letters/printone-sending.ts");
    const test = s.slice(s.indexOf("export async function printoneTestLetter"), s.indexOf("export interface PrintoneSendResult"));
    assert.match(test, /await printoneDesignPreview\(/);
    assert.doesNotMatch(test, /printoneAddItem/);
    assert.doesNotMatch(read("lib/abm/letters/print-shop-service.ts").slice(read("lib/abm/letters/print-shop-service.ts").indexOf("export async function printoneShopTestLetter")).split("export async function pushOrderToPrintone")[0], /printoneAddItem/);
  });
  it("Stannp and Print.one share the monthly cap; the nightly job syncs Print.one; Cancel goes to the right service", () => {
    assert.match(read("lib/abm/letters/letter-sending.ts"), /\.in\("provider", \["stannp", "printone"\]\)/);
    assert.match(read("app/api/cron/abm-letters/route.ts"), /await syncPrintoneStatuses\(/);
    assert.match(read("app/admin/tenants/[tenantId]/content/letters/actions.ts"), /via === "printone" \? await cancelPrintoneLetter/);
  });
  it("the test route and the actions check the tenant", () => {
    assert.match(read("app/api/admin/tenants/[tenantId]/letters/[campaignId]/printone-test/route.ts"), /guardTenantRoute\(tenantId\)/);
    const a = read("app/admin/tenants/[tenantId]/content/letters/actions.ts");
    for (const fn of ["getPrintoneInfoAction", "connectPrintoneAction", "disconnectPrintoneAction", "choosePrintoneCampaignAction", "sendPrintoneLettersAction"]) {
      assert.match(a, new RegExp(`export async function ${fn}[\\s\\S]{0,160}requireTenantAction\\(tenantId\\)`));
    }
  });
  it("the migration adds the Print.one settings", () => {
    const sql = read("supabase/migrations/20240101000213_abm_printone.sql");
    for (const c of ["printone_api_key", "printone_campaign_id", "printone_design_id", "printone_design_version"]) assert.match(sql, new RegExp(`ADD COLUMN IF NOT EXISTS ${c}`));
  });
});

describe("the Sending tab", () => {
  const ui = read("app/admin/tenants/[tenantId]/content/letters/_components/SendingMethods.tsx");
  const p1 = read("app/admin/tenants/[tenantId]/content/letters/_components/PrintoneSection.tsx");

  it("offers each way as a card with a status, and shows only the chosen one", () => {
    for (const t of ['title: "Mister Chameleon"', 'title: "Your own print shop"', 'title: "Print.one"', 'title: "Stannp"']) assert.ok(ui.includes(t), t);
    assert.match(ui, /role="radiogroup"/);
    assert.match(ui, /\{way === "printone" && \(/);
    assert.match(ui, /\{way === "stannp" && \(/);
  });

  it("opens on the way that is set up, and hides Mister Chameleon print when the platform does not offer it", () => {
    assert.match(ui, /setWay\(p1Ready \? "printone" : sendingInfo\.stannpConfigured \? "stannp" : mcShown \? "mc" : "shop"\)/);
    assert.match(ui, /const mcShown = !!mc && \(mc\.enabled \|\| mc\.orders\.length > 0\);/);
  });

  it("Print.one goes in numbered steps, and says what to do when the account has no campaign", () => {
    for (const t of ["Connect your Print.one account", "Pick the Print.one campaign", "Make a free test letter", "Send the letters"]) assert.ok(p1.includes(t), t);
    assert.match(p1, /Your Print\.one account has no campaign yet/);
  });
});

import { printoneErrorFrom } from "../../lib/abm/letters/printone.ts";

describe("Print.one's combined errors", () => {
  it("show the real causes next to 'Could not create order'", () => {
    const e = printoneErrorFrom(400, {
      status: 400, message: "Could not create order", code: 10003, uri: "https://api.print.one/v3/campaigns/x/items",
      errors: [{ message: "You don't have a default postal stamp for country 'NL'", code: 10106 }, { message: "The merge variable qrImage is missing from the merge variables", code: 10027 }],
    });
    assert.equal(e.code, 10003);
    assert.equal(e.message, "Could not create order: You don't have a default postal stamp for country 'NL'; The merge variable qrImage is missing from the merge variables");
  });
  it("reads a code sent as text, and a validation error's field", () => {
    const e = printoneErrorFrom(400, { message: "Invalid input data", code: "10001", errors: [{ property: "recipient.postalCode", message: "must be a valid postal code" }] });
    assert.equal(e.code, 10001);
    assert.equal(e.message, "Invalid input data: recipient.postalCode: must be a valid postal code");
  });
});

import { printoneDesignPreview } from "../../lib/abm/letters/printone.ts";

describe("the design preview (the free test letter)", () => {
  it("asks for a preview of the default design and downloads the PDF from the link", async () => {
    const pdf = new Uint8Array([37, 80, 68, 70]);
    const { f, calls } = fake((c) => c.method === "POST"
      ? { json: { data: { url: "https://api.print.one/v3/campaigns/cmp_1/designs/NETHERLANDS/tmpl_1/preview/prev_1?asImages=false", detailsUrl: "x", warnings: ["Text overflows page 1"] } } }
      : { bytes: pdf });
    const out = await printoneDesignPreview("k", "cmp_1", { recipient: { name: "A", address: "B 1", postalCode: "1011 AB", city: "C", country: "NL" }, mergeVariables: { headline: "h" } }, f);
    assert.equal(calls[0].url, `${PRINTONE_BASE}/v3/campaigns/cmp_1/designs/preview?asImages=false`);
    assert.deepEqual((calls[0].body as { mergeVariables: unknown }).mergeVariables, { headline: "h" });
    assert.equal(calls[1].headers["x-api-key"], "k");
    assert.deepEqual(out.pdf, pdf);
    assert.deepEqual(out.warnings, ["Text overflows page 1"]);
  });
});

describe("the design scales to Print.one's render size", () => {
  it("uses only page-relative sizes (vw), no mm or pt, and a new version replaces the old design", async () => {
    const html = letterDesignHtml();
    const css = html.slice(html.indexOf("<style>"), html.indexOf("</style>"));
    assert.doesNotMatch(css, /\d(mm|pt|px)\b/, "no absolute units");
    assert.match(css, /\.mc \{ position: relative; width: 100vw; height: 141\.429vw;/);
    const { PRINTONE_DESIGN_VERSION } = await import("../../lib/abm/letters/printone.ts");
    assert.ok(PRINTONE_DESIGN_VERSION >= 2);
  });
});
