/**
 * Storage is capped per tenant (owner, 9 Dec 2026): every option runs on the
 * platform's accounts. The quota follows the package; uploads that do not fit
 * are refused with what is used.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { quotaRefusal, formatBytes, storageQuotaBytes } from "@/lib/assets/storage-quota-rules";

const GB = 1024 ** 3;

test("each package has a storage quota", () => {
  assert.equal(storageQuotaBytes({ packageKey: "starter" } as never), 1 * GB);
  assert.equal(storageQuotaBytes({ packageKey: "growth" } as never), 5 * GB);
  assert.equal(storageQuotaBytes({ packageKey: "pro" } as never), 25 * GB);
});

test("a tenant's own quota wins over the package", () => {
  assert.equal(storageQuotaBytes({ packageKey: "starter", storage: { quotaBytes: 3 * GB } } as never), 3 * GB);
});

test("a file that does not fit is refused, with the numbers", () => {
  assert.equal(quotaRefusal(100, 1000, 900), null);
  const msg = quotaRefusal(900 * 1024 * 1024, GB, 200 * 1024 * 1024);
  assert.ok(msg);
  assert.match(msg, /900 MB of 1 GB used/);
  assert.equal(formatBytes(1.5 * GB), "1.5 GB");
});

test("every upload path checks the quota", () => {
  for (const p of [
    "app/admin/tenants/[tenantId]/content/assets/actions.ts",
    "lib/assets/upload-for-picker-action.ts",
    "app/api/admin/assets/upload/route.ts",
  ]) {
    const src = readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
    assert.match(src, /checkStorageQuota\(tenantId, /, p);
  }
  const actions = readFileSync(new URL("../../app/admin/tenants/[tenantId]/content/assets/actions.ts", import.meta.url), "utf8");
  assert.equal(actions.match(/checkStorageQuota\(tenantId, /g)?.length, 2, "server upload and direct upload");
});

test("deleting a scoring rule after the dependency warning asks only once", () => {
  const src = readFileSync(new URL("../../app/admin/tenants/[tenantId]/audience/scoring/_components/BehaviorAdminClient.tsx", import.meta.url), "utf8");
  const dep = src.slice(src.indexOf("async function handleDepConfirm"), src.indexOf("function handleEnable"));
  assert.doesNotMatch(dep, /confirmDialog\(/);
  assert.match(dep, /doDelete\(ruleId\)/);
});
