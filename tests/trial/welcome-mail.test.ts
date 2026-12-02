/**
 * The mail that confirms a trial.
 *
 * It used to be English on the Dutch site and said that no credit card was
 * needed, while the checkout asks for a card. It now follows the language of
 * the site and repeats the promise the price page makes.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildTrialWelcomeMail } from "../../lib/trial/welcome-mail";

const INPUT = {
  name:      "Sanne <b>de Vries</b>",
  planLabel: "Growth",
  trialEnds: new Date("2026-11-27T12:00:00Z"),
  adminUrl:  "https://www.misterchameleon.nl",
};

describe("buildTrialWelcomeMail", () => {
  it("writes the Dutch mail in je-form with a Dutch date", () => {
    const mail = buildTrialWelcomeMail("nl", INPUT);
    assert.match(mail.subject, /^Welkom bij Mister Chameleon/);
    assert.match(mail.text, /27 november 2026/);
    assert.match(mail.text, /Je betaalt pas na 14 dagen/);
    assert.match(mail.text, /https:\/\/www\.misterchameleon\.nl\/admin/);
    assert.doesNotMatch(mail.text + mail.subject, /\b(u|uw)\b/i);
    assert.doesNotMatch(mail.text + mail.subject, /\b(your|trial|welcome)\b/i);
  });

  it("keeps the English mail for an English site", () => {
    const mail = buildTrialWelcomeMail("en", INPUT);
    assert.match(mail.subject, /^Welcome to Mister Chameleon/);
    assert.match(mail.text, /27 November 2026/);
  });

  for (const locale of ["nl", "en"] as const) {
    it(`makes no promise about a credit card and uses no dashes (${locale})`, () => {
      const mail = buildTrialWelcomeMail(locale, INPUT);
      const all  = `${mail.subject}\n${mail.text}\n${mail.html}`;
      assert.doesNotMatch(all, /credit ?card/i);
      assert.doesNotMatch(all, /[—–]/);
    });

    it(`escapes the name in the html and leaves it as typed in the text (${locale})`, () => {
      const mail = buildTrialWelcomeMail(locale, INPUT);
      assert.ok(mail.html.includes("Sanne &lt;b&gt;de Vries&lt;/b&gt;"));
      assert.ok(!mail.html.includes("<b>de Vries</b>"));
      assert.ok(mail.text.includes("Sanne <b>de Vries</b>"));
    });
  }
});

describe("the welcome mail of a trial without payment details", () => {
  it("says nothing is charged instead of 'you pay after 14 days'", () => {
    const nl = buildTrialWelcomeMail("nl", { ...INPUT, withoutPayment: true });
    assert.match(nl.text, /geen betaalgegevens ingevuld en er wordt niets afgeschreven/);
    assert.doesNotMatch(nl.text, /Je betaalt pas na 14 dagen/);
    assert.match(buildTrialWelcomeMail("en", { ...INPUT, withoutPayment: true }).text, /nothing is charged/);
    assert.match(buildTrialWelcomeMail("nl", INPUT).text, /Je betaalt pas na 14 dagen/);
  });

  it("is the Dutch mail wherever a trial account is made or the welcome is resent", () => {
    const provisioning = readFileSync("billing/trial-provisioning.ts", "utf8");
    assert.match(provisioning, /buildTrialWelcomeMail\("nl", \{[\s\S]*?withoutPayment: source === "E-mail"/);
    const actions = readFileSync("app/admin/platform/signups/actions.ts", "utf8");
    assert.equal((actions.match(/buildTrialWelcomeMail\("nl"/g) ?? []).length, 2, "process and resend");
    for (const src of [provisioning, actions]) assert.doesNotMatch(src, /Welcome to Mister Chameleon/);
  });
});
