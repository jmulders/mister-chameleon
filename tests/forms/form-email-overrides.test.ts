/**
 * The per-form subject and sender name from the admin reach the mails.
 *
 * Forms → <form> → Email Customisation saved "Custom subject" and "Custom
 * sender name", but until Dec 2026 no send path read them: the mails went out
 * with the default subject and the tenant's sender name.
 */
import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { dispatchBackofficeNotification, dispatchSubmitterConfirmation, withSenderName } from "@/forms/email";
import { getFormDefinition } from "@/forms/registry";

describe("withSenderName", () => {
  it("swaps the display name and keeps the address", () => {
    assert.equal(withSenderName("Acme <hi@acme.test>", "Acme Werving"), "Acme Werving <hi@acme.test>");
    assert.equal(withSenderName("hi@acme.test", "Acme Werving"), "Acme Werving <hi@acme.test>");
  });

  it("leaves the sender alone without a name", () => {
    assert.equal(withSenderName("Acme <hi@acme.test>", undefined), "Acme <hi@acme.test>");
    assert.equal(withSenderName("Acme <hi@acme.test>", "  "), "Acme <hi@acme.test>");
  });

  it("cannot be used to add a header or a second address", () => {
    assert.equal(withSenderName("hi@acme.test", "Evil\r\nBcc: x@y.test"), "\"Evil Bcc: x@y.test\" <hi@acme.test>");
    assert.equal(withSenderName("hi@acme.test", "A <b@c.test>"), "\"A b@c.test\" <hi@acme.test>");
  });

  it("quotes a name with a comma", () => {
    assert.equal(withSenderName("hi@acme.test", "Werving, Acme"), "\"Werving, Acme\" <hi@acme.test>");
  });
});

describe("form mails with the per-form overrides", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = realFetch; });

  const sent: Record<string, unknown>[] = [];
  const capture = () => {
    sent.length = 0;
    globalThis.fetch = (async (_url: string, init: { body: string }) => {
      sent.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ id: "1" }), { status: 200 });
    }) as unknown as typeof fetch;
  };
  const platformEmailConfig = {
    transportType: "resend" as const, resendApiKey: "test",
    fromName: "Mister Chameleon", fromEmail: "info@misterchameleon.nl", backofficeEmail: "team@misterchameleon.nl",
  };
  const formDef = getFormDefinition("contact", "nl")!;
  const values = { name: "Jan", email: "jan@example.test", message: "Hoi" };

  it("uses the custom subject, with placeholders, and the sender name for the notification", async () => {
    capture();
    const res = await dispatchBackofficeNotification({
      formDef, values, platformEmailConfig,
      subjectOverride: "Nieuwe vraag van {{name}}", senderName: "Website Mister Chameleon",
    });
    assert.equal(res.ok, true);
    assert.equal(sent[0]?.subject, "Nieuwe vraag van Jan");
    assert.equal(sent[0]?.from, "Website Mister Chameleon <info@misterchameleon.nl>");
  });

  it("uses the sender name, not the notification subject, for the visitor's confirmation", async () => {
    capture();
    await dispatchSubmitterConfirmation({
      formDef, values, platformEmailConfig,
      subjectOverride: "Nieuwe vraag van {{name}}", senderName: "Website Mister Chameleon",
    });
    assert.equal(sent[0]?.subject, "We hebben je bericht ontvangen");
    assert.equal(sent[0]?.from, "Website Mister Chameleon <info@misterchameleon.nl>");
  });

  it("keeps the defaults without overrides", async () => {
    capture();
    await dispatchBackofficeNotification({ formDef, values, platformEmailConfig });
    assert.equal(sent[0]?.from, "Mister Chameleon <info@misterchameleon.nl>");
    assert.notEqual(sent[0]?.subject, "Nieuwe vraag van Jan");
  });
});
