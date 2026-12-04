/**
 * Every mail the platform sends gets one layout.
 *
 * Until Dec 2026 most mails went out as bare text: a form confirmation read
 * "Hallo J.H. Mulders, Bedankt voor je bericht…" in the inbox font, with no
 * logo. sendMail now puts every mail without a full HTML document of its own
 * into lib/email/layout.ts, in the sender's house style.
 */
import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  emailBrandForTenant, emailHtmlFor, isFullEmailDocument, PLATFORM_EMAIL_BRAND, textToEmailHtml,
} from "@/lib/email/layout";
import { sendMail } from "@/forms/mail-transport";

const CONFIRMATION = {
  subject: "We hebben je bericht ontvangen",
  text: "Hallo J.H. Mulders,\n\nBedankt voor je bericht. We hebben het ontvangen en reageren binnen één werkdag.\n\nGroet,\nHet team",
};

describe("emailHtmlFor", () => {
  it("puts a plain-text mail into the layout, with the subject as heading", () => {
    const html = emailHtmlFor(CONFIRMATION, PLATFORM_EMAIL_BRAND);
    assert.ok(isFullEmailDocument(html));
    assert.match(html, /<h1[^>]*>We hebben je bericht ontvangen<\/h1>/);
    assert.match(html, /<p[^>]*>Bedankt voor je bericht\./);
    assert.match(html, /Groet,<br>Het team/);
    assert.match(html, /src="https:\/\/cms\.misterchameleon\.nl\/email\/mister-chameleon-logo\.png"/);
  });

  it("uses the text after the greeting as the inbox preview", () => {
    const html = emailHtmlFor(CONFIRMATION, PLATFORM_EMAIL_BRAND);
    assert.match(html, /<div style="display:none;[^"]*">Bedankt voor je bericht\./);
  });

  it("escapes what a visitor typed", () => {
    const html = emailHtmlFor({ subject: "Hi <b>", text: "Hallo <script>alert(1)</script>," }, PLATFORM_EMAIL_BRAND);
    assert.ok(!html.includes("<script>"));
    assert.ok(html.includes("&lt;script&gt;"));
    assert.ok(html.includes("Hi &lt;b&gt;"));
  });

  it("leaves a mail with its own full document alone", () => {
    const own = "<!DOCTYPE html><html><body>Eigen</body></html>";
    assert.equal(emailHtmlFor({ subject: "x", text: "x", html: own }, PLATFORM_EMAIL_BRAND), own);
  });

  it("puts an HTML fragment into the layout and gives its button the brand colour", () => {
    const fragment = `<p>Welkom</p><a href="https://x.test" style="display:inline-block;background:#4f46e5;color:#fff">Naar je account</a>`;
    const html = emailHtmlFor({ subject: "Welkom", text: "Welkom", html: fragment }, PLATFORM_EMAIL_BRAND);
    assert.ok(html.includes("<p>Welkom</p>"));
    assert.ok(html.includes("background:#672180"));
    assert.ok(!html.includes("#4f46e5"));
  });
});

describe("textToEmailHtml", () => {
  const brand = { link: "#00519e", accent: "#672180" };

  it("links web addresses, without the full stop after them", () => {
    const html = textToEmailHtml("Meld je af: https://site.test/afmelden?t=1.", brand);
    assert.ok(html.includes(`href="https://site.test/afmelden?t=1"`));
    assert.match(html, /<\/a>\.<\/p>/);
  });

  it("turns a label with a colon and the address below it into a button", () => {
    const html = textToEmailHtml("Bekijk de vacature:\nhttps://site.test/vacatures/dev", brand);
    assert.match(html, /<td style="background:#672180;[^"]*">\s*<a href="https:\/\/site\.test\/vacatures\/dev"[^>]*>Bekijk de vacature<\/a>/);
    assert.ok(!html.includes("<p"));
  });
});

describe("emailBrandForTenant", () => {
  it("gives a site in the Mister Chameleon house style that style, on its own address", () => {
    const brand = emailBrandForTenant({
      name: "Mister Chameleon", primaryDomain: "www.misterchameleon.nl",
      design: { theme: "custom", brandLayer: "mister-chameleon" },
    });
    assert.equal(brand?.logoUrl, PLATFORM_EMAIL_BRAND.logoUrl);
    assert.equal(brand?.accent, "#672180");
    assert.equal(brand?.siteUrl, "https://www.misterchameleon.nl");
  });

  it("gives any other site its own name, colour and raster logo, never Mister Chameleon's", () => {
    const brand = emailBrandForTenant({
      name: "Bakkerij De Korf", primaryDomain: "dekorf.test",
      design: { theme: "warm", primaryColor: "#aa5500" },
      branding: { logo: { url: "https://dekorf.test/logo.png" } },
    });
    assert.equal(brand?.name, "Bakkerij De Korf");
    assert.equal(brand?.accent, "#aa5500");
    assert.equal(brand?.logoUrl, "https://dekorf.test/logo.png");
    assert.ok(!JSON.stringify(brand).includes("misterchameleon"));
  });

  it("leaves out an SVG logo, which most mail clients do not show", () => {
    const brand = emailBrandForTenant({ name: "X", branding: { logo: { url: "https://x.test/logo.svg" } } });
    assert.equal(brand?.logoUrl, undefined);
    assert.equal(brand?.accent, "#1a171b");
  });
});

describe("sendMail", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = realFetch; });

  it("sends a text-only mail with the laid-out HTML next to the text", async () => {
    let body: Record<string, unknown> = {};
    globalThis.fetch = (async (_url: string, init: { body: string }) => {
      body = JSON.parse(init.body);
      return new Response(JSON.stringify({ id: "1" }), { status: 200 });
    }) as unknown as typeof fetch;
    const res = await sendMail(
      { from: "Mister Chameleon <info@misterchameleon.nl>", to: ["a@b.test"], ...CONFIRMATION },
      { type: "resend", resendApiKey: "test" },
    );
    assert.equal(res.ok, true);
    assert.equal(body.text, CONFIRMATION.text);
    assert.match(String(body.html), /<h1[^>]*>We hebben je bericht ontvangen<\/h1>/);
  });
});
