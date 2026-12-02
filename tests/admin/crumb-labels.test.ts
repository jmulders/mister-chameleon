/** Record ids in the breadcrumb read as a word, not as a UUID (seen on Platform › Partners › 555afff6-…). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { crumbLabel } from "../../lib/admin/breadcrumbs.ts";

const id = "555afff6-ff9f-4042-a867-4e38809abe7d";

test("a partner or user id reads as Partner / User", () => {
  assert.equal(crumbLabel(["admin", "platform", "partners", id], 3), "Partner");
  assert.equal(crumbLabel(["admin", "users", id], 2), "User");
});

test("an id under another list reads as Details", () => {
  assert.equal(crumbLabel(["admin", "something", id], 2), "Details");
});

test("other segments are humanized as before", () => {
  assert.equal(crumbLabel(["admin", "platform", "ip-cache"], 2), "Ip Cache");
  assert.equal(crumbLabel(["admin", "tenants", "statamic"], 2), "Statamic");
});
