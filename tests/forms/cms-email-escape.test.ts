/**
 * CMS form email actions: visitor values in the HTML part are escaped.
 *
 * A visitor can type markup into a form field. In the HTML part of the mail it
 * must arrive as text, while the CMS-authored template stays real HTML. The
 * plain-text part and the subject keep the raw value.
 *
 * sendMail lays every mail out in the house style (lib/email/layout.ts), so the
 * HTML that goes out is a full document around the body. The checks look for
 * the body inside it, and for the visitor's markup never appearing as a tag.
 *
 * Fetch-stubbed (Resend transport); no infra. Safe for the fast suite.
 */

import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { dispatchCMSEmailActions } from "../../forms/email.ts";
import type { CMSEmailAction } from "../../forms/cms-form.ts";
import type { TenantEmailTransport } from "../../tenant/types.ts";

const realFetch = globalThis.fetch;

interface SentPayload { subject: string; text: string; html?: string }

/** Stubs fetch so each Resend call is captured instead of sent. */
function captureResend(): SentPayload[] {
  const sent: SentPayload[] = [];
  globalThis.fetch = (async (_url: unknown, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)) as SentPayload);
    return new Response("{}", { status: 200 });
  }) as unknown as typeof fetch;
  return sent;
}

const transport: TenantEmailTransport = { transportType: "resend", resendApiKey: "re_test_key" };

const PAYLOAD = "<img src=x onerror=alert(1)>";
const ESCAPED = "&lt;img src=x onerror=alert(1)&gt;";

function action(overrides: Partial<CMSEmailAction>): CMSEmailAction {
  return {
    actionType:    "backoffice",
    enabled:       true,
    recipientType: "fixed",
    recipient:     "team@example.com",
    subject:       "New message from {{name}}",
    body:          "<p>Name: <strong>{{name}}</strong></p>",
    contentFormat: "html",
    ...overrides,
  };
}

async function send(a: CMSEmailAction): Promise<SentPayload> {
  const sent = captureResend();
  const results = await dispatchCMSEmailActions({
    actions:         [a],
    allVars:         { name: PAYLOAD },
    fromAddress:     "noreply@example.com",
    tenantTransport: transport,
  });
  assert.deepEqual(results, [{ ok: true }]);
  assert.equal(sent.length, 1);
  return sent[0];
}

describe("dispatchCMSEmailActions: escaping visitor values", () => {
  afterEach(() => { globalThis.fetch = realFetch; });

  it("escapes the value in the html and keeps it raw in the text (format html)", async () => {
    const mail = await send(action({ contentFormat: "html" }));

    assert.ok(mail.html?.includes(`<p>Name: <strong>${ESCAPED}</strong></p>`), "the authored HTML stays, the value is escaped");
    assert.ok(!mail.html?.includes(PAYLOAD), "visitor markup must not become a tag");
    assert.equal(mail.text, `Name: ${PAYLOAD}`);
    assert.equal(mail.subject, `New message from ${PAYLOAD}`);
  });

  it("escapes the value in the html and keeps it raw in the text (format both)", async () => {
    const mail = await send(action({ contentFormat: "both" }));

    assert.ok(mail.html?.includes(`<p>Name: <strong>${ESCAPED}</strong></p>`));
    assert.ok(!mail.html?.includes(PAYLOAD));
    assert.ok(mail.text.includes(PAYLOAD));
    assert.ok(!mail.text.includes(ESCAPED));
  });

  it("escapes the auto-generated body in the html when no body is authored", async () => {
    const mail = await send(action({ contentFormat: "html", body: "" }));

    assert.ok(mail.html?.includes(`name: ${ESCAPED}`));
    assert.ok(!mail.html?.includes(PAYLOAD));
    assert.equal(mail.text, `name: ${PAYLOAD}`);
  });

  it("format text: the raw value in the text; the layout builds the html from it, escaped", async () => {
    const mail = await send(action({ contentFormat: "text", body: "Name: {{name}}" }));

    assert.equal(mail.text, `Name: ${PAYLOAD}`);
    assert.ok(mail.html?.includes(`Name: ${ESCAPED}`), "the layout escapes the text it turns into html");
    assert.ok(!mail.html?.includes(PAYLOAD));
  });
});
