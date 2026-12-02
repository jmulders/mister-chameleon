/**
 * A confirmed trial signup waits for a super admin (since 29 Nov 2026).
 *
 * Opening the link proves the address. The signup then waits, the back office
 * hears of it once, and the account is made only on approval. A rejection
 * sends the visitor a short mail. TRIAL_APPROVAL=off is the old way.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  approveTrialSignup,
  approvalRequestMail,
  approvalUrl,
  confirmationMail,
  confirmTrialSignup,
  rejectTrialSignup,
  rejectionMail,
  signTrialConfirmation,
  trialNeedsApproval,
  type ConfirmDeps,
} from "@/billing/trial-signup";
import type { ProvisionedTrial } from "@/billing/trial-provisioning";

const SECRET  = "a-test-secret-that-is-long-enough-for-hs256-x";
const NOW     = new Date("2026-11-29T10:00:00Z");
const PENDING = "11111111-1111-4111-8111-111111111111";

const TRIAL: ProvisionedTrial = {
  tenantId: "voorbeeld", userId: "u1", name: "Sanne", email: "sanne@example.test", company: "Voorbeeld",
  planId: "growth", planLabel: "Growth", now: NOW.toISOString(), trialEndsAt: new Date(NOW.getTime() + 14 * 86400000).toISOString(),
};

/** A pending_trial_signups row in memory, with the calls the code makes. */
function store(status: string | null) {
  const row: Record<string, unknown> | null = status ? { id: PENDING, status, name: "Sanne", email: "sanne@example.test" } : null;
  const updates: Array<Record<string, unknown>> = [];
  const client = {
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: table === "pending_trial_signups" && row ? { ...row } : null, error: null }) }) }),
      update: (patch: Record<string, unknown>) => {
        const conds: Record<string, unknown> = {};
        const chain = {
          eq: (col: string, val: unknown) => { conds[col] = val; return chain; },
          select: async () => {
            const hit = row && Object.entries(conds).every(([k, v]) => row[k] === v);
            if (hit) { Object.assign(row!, patch); updates.push(patch); return { data: [{ ...row }], error: null }; }
            return { data: [], error: null };
          },
        };
        return chain;
      },
      upsert: () => Promise.resolve({ error: null }),
    }),
  };
  return { client: client as never, row, updates };
}

function deps(approval: boolean) {
  const calls: string[] = [];
  const claimed = new Set<string>();
  const d: ConfirmDeps = {
    once: async (_c, key, _t, run) => { if (claimed.has(key)) return "already"; claimed.add(key); await run(); return "ran"; },
    provision: async () => { calls.push("provision"); return { ok: true, trial: TRIAL }; },
    complete:  async () => { calls.push("complete"); },
    needsApproval: () => approval,
    askApproval:   async () => { calls.push("ask"); },
  };
  return { d, calls };
}

describe("the switch", () => {
  it("waits for approval unless TRIAL_APPROVAL is off", () => {
    assert.equal(trialNeedsApproval({}), true);
    assert.equal(trialNeedsApproval({ TRIAL_APPROVAL: "on" }), true);
    assert.equal(trialNeedsApproval({ TRIAL_APPROVAL: "off" }), false);
  });
});

describe("opening the link, with approval", () => {
  it("makes no account: the signup waits and the back office hears of it", async () => {
    const token = await signTrialConfirmation(PENDING, SECRET, NOW);
    const s = store("pending");
    const { d, calls } = deps(true);
    assert.deepEqual(await confirmTrialSignup(s.client, token, SECRET, d, NOW), { state: "awaiting" });
    assert.equal(s.row!["status"], "awaiting_approval");
    assert.deepEqual(calls, ["ask"]);
  });

  it("a second click says it waits and sends no second mail", async () => {
    const token = await signTrialConfirmation(PENDING, SECRET, NOW);
    const s = store("pending");
    const { d, calls } = deps(true);
    await confirmTrialSignup(s.client, token, SECRET, d, NOW);
    assert.deepEqual(await confirmTrialSignup(s.client, token, SECRET, d, NOW), { state: "awaiting" });
    assert.deepEqual(calls, ["ask"]);
  });

  it("tells a rejected visitor so, and an approved one that the account exists", async () => {
    const token = await signTrialConfirmation(PENDING, SECRET, NOW);
    assert.deepEqual(await confirmTrialSignup(store("rejected").client, token, SECRET, deps(true).d, NOW), { state: "rejected" });
    assert.deepEqual(await confirmTrialSignup(store("completed").client, token, SECRET, deps(true).d, NOW), { state: "already" });
  });

  it("does not revive a dismissed signup", async () => {
    const token = await signTrialConfirmation(PENDING, SECRET, NOW);
    const { d, calls } = deps(true);
    assert.deepEqual(await confirmTrialSignup(store("dismissed").client, token, SECRET, d, NOW), { state: "invalid" });
    assert.deepEqual(calls, []);
  });

  it("still makes the account on the click with approval off", async () => {
    const token = await signTrialConfirmation(PENDING, SECRET, NOW);
    const { d, calls } = deps(false);
    assert.deepEqual(await confirmTrialSignup(store("pending").client, token, SECRET, d, NOW), { state: "created", tenantId: "voorbeeld" });
    assert.deepEqual(calls, ["provision", "complete"]);
  });
});

describe("approving", () => {
  it("makes the account of a waiting signup", async () => {
    const { d, calls } = deps(true);
    assert.deepEqual(await approveTrialSignup(store("awaiting_approval").client, PENDING, d), { ok: true, tenantId: "voorbeeld" });
    assert.deepEqual(calls, ["provision", "complete"]);
  });

  it("refuses a signup that does not wait, and never makes two accounts", async () => {
    const { d, calls } = deps(true);
    assert.equal((await approveTrialSignup(store("pending").client, PENDING, d)).ok, false, "address not confirmed yet");
    assert.equal((await approveTrialSignup(store("rejected").client, PENDING, d)).ok, false);
    assert.equal((await approveTrialSignup(store("completed").client, PENDING, d)).ok, false);
    assert.deepEqual(calls, []);
    const s = store("awaiting_approval");
    await approveTrialSignup(s.client, PENDING, d);
    const again = await approveTrialSignup(s.client, PENDING, d);
    assert.equal(again.ok, false);
    assert.deepEqual(calls, ["provision", "complete"]);
  });
});

describe("rejecting", () => {
  it("marks the signup rejected and mails the visitor once", async () => {
    const s = store("awaiting_approval");
    const sent: Array<{ to: string; subject: string }> = [];
    const send = async (to: string, mail: { subject: string }) => { sent.push({ to, subject: mail.subject }); return true; };
    assert.deepEqual(await rejectTrialSignup(s.client, PENDING, { send }), { ok: true, mailed: true });
    assert.equal(s.row!["status"], "rejected");
    assert.deepEqual(sent, [{ to: "sanne@example.test", subject: "Je aanvraag voor een proefperiode" }]);
    assert.equal((await rejectTrialSignup(s.client, PENDING, { send })).ok, false);
    assert.equal(sent.length, 1);
  });

  it("does not reject a signup that does not wait", async () => {
    const send = async () => true;
    assert.equal((await rejectTrialSignup(store("completed").client, PENDING, { send })).ok, false);
    assert.equal((await rejectTrialSignup(store("pending").client, PENDING, { send })).ok, false);
  });
});

describe("the mails", () => {
  it("the back office mail names the request and leads to the signups page to decide there", () => {
    const mail = approvalRequestMail("https://www.example.nl/", { id: PENDING, name: "Sanne", email: "sanne@example.test", company: "Voorbeeld", planId: "growth", country: "NL" });
    assert.match(mail.subject, /Sanne \(Voorbeeld\)/);
    assert.ok(mail.text.includes("sanne@example.test"));
    assert.ok(mail.html.includes(`href="${approvalUrl("https://www.example.nl", PENDING, "approve").replaceAll("&", "&amp;")}"`));
    assert.ok(mail.html.includes("Afkeuren"));
    assert.equal(approvalUrl("https://www.example.nl/", PENDING, "reject"), `https://www.example.nl/admin/platform/signups?decide=${PENDING}&choice=reject`);
  });

  it("escapes what the visitor typed", () => {
    const mail = approvalRequestMail("https://x", { id: PENDING, name: "<b>x</b>", email: "e", company: "<script>", planId: "growth" });
    assert.equal(mail.html.includes("<script>"), false);
    assert.equal(rejectionMail("nl", { name: "<i>y</i>" }).html.includes("<i>"), false);
  });

  it("the confirmation mail says the request is looked at, when approval is on", () => {
    assert.match(confirmationMail("nl", { name: "S", url: "u", approval: true }).text, /bekijken we je aanvraag/);
    assert.match(confirmationMail("nl", { name: "S", url: "u" }).text, /dan staat je account klaar/);
  });
});

describe("in the pages", () => {
  it("the confirmation page knows the two new outcomes", () => {
    const page = readFileSync("app/(site)/checkout/confirm/page.tsx", "utf8");
    assert.match(page, /awaiting: \{ title: t\.awaitingTitle/);
    assert.match(page, /rejected: \{ title: t\.rejectedTitle/);
  });

  it("only a super admin approves or rejects", () => {
    const actions = readFileSync("app/admin/platform/signups/actions.ts", "utf8");
    for (const name of ["approveSignupAction", "rejectSignupAction"]) {
      const body = actions.slice(actions.indexOf(`export async function ${name}`));
      assert.match(body.slice(0, 400), /await requireSuperAdminAction\(\);/, name);
    }
  });

  it("the migration allows the two new statuses", () => {
    const sql = readFileSync("supabase/migrations/20240101000198_trial_signup_approval.sql", "utf8");
    assert.match(sql, /'awaiting_approval', 'rejected'/);
  });
});
