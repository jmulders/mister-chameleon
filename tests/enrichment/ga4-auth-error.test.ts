/**
 * GA4 history — the test connection shows Google's reason for a failed token
 * exchange and what to do, instead of a bare "invalid_grant".
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";

import { googleAuthErrorMessage } from "../../enrichment/providers/ga4-history.ts";

describe("googleAuthErrorMessage", () => {
  it("a revoked or disabled key: the reason and how to make a new key", () => {
    const m = googleAuthErrorMessage({ error: "invalid_grant", error_description: "Invalid JWT Signature." }, 400);
    assert.match(m, /^Service account authentication failed: invalid_grant \(Invalid JWT Signature\.\)\./);
    assert.match(m, /deleted or disabled in Google Cloud/);
    assert.match(m, /new JSON key/);
  });
  it("a deleted service account", () => {
    assert.match(googleAuthErrorMessage({ error: "invalid_grant", error_description: "Invalid grant: account not found" }, 400), /service account was deleted or disabled/);
  });
  it("a clock problem", () => {
    assert.match(googleAuthErrorMessage({ error: "invalid_grant", error_description: "Invalid JWT: Token must be a short-lived token (60 minutes) and in a reasonable timeframe. Check your iat and exp values" }, 400), /server clock/);
  });
  it("a bare invalid_grant still gets the most likely cause; other errors stay as they are", () => {
    assert.match(googleAuthErrorMessage({ error: "invalid_grant" }, 400), /Most often the key was deleted or disabled/);
    assert.equal(googleAuthErrorMessage(null, 503), "Service account authentication failed: HTTP 503.");
  });
});
