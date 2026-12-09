/**
 * Uploading the copy in Setup (owner, 9 Dec 2026): pages matched by address,
 * collection entries, settings merged without touching the house style.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse as parseYaml } from "yaml";
import { planContentWrite, pathsToRead, pageKeyForUri } from "@/lib/site-builder/content-upload";

const PAGE = [
  "title: Installatie", "uri: /installatie", "seo_title: Installatie | Frissel",
  "page_blocks:", "- id: installatie-wat", "  type: feature_grid", "  heading: Wat we installeren",
].join("\n");
const EXISTING = "---\nid: installatie\nblueprint: pages\nsite: nl\ntitle: Installatie\ntemplate: marketing_page\nuri: /installatie\npage_blocks: []\n---\n";

test("page keys follow the sitemap", () => {
  assert.equal(pageKeyForUri("/"), "home");
  assert.equal(pageKeyForUri("/diensten/onderhoud"), "onderhoud");
});

test("a page gets its blocks and SEO and keeps its id and blueprint", () => {
  const inputs = [{ name: "inhoud/paginas/03-installatie.yaml", text: PAGE }];
  assert.deepEqual(pathsToRead(inputs), ["content/collections/pages/nl/installatie.md"]);
  const plan = planContentWrite(inputs, { "content/collections/pages/nl/installatie.md": EXISTING });
  const out = plan.files["content/collections/pages/nl/installatie.md"]!;
  const fm = parseYaml(out.split("---")[1]!) as Record<string, unknown>;
  assert.equal(fm.blueprint, "pages");
  assert.equal(fm.seo_title, "Installatie | Frissel");
  assert.equal((fm.page_blocks as { heading: string }[])[0]!.heading, "Wat we installeren");
  assert.deepEqual(plan.pages, [{ path: "content/collections/pages/nl/installatie.md", uri: "/installatie", created: false }]);
});

test("a collection entry goes to its folder's collection", () => {
  const plan = planContentWrite([{ name: "inhoud/collecties/case_studies/hotel.yaml", text: "id: hotel\nblueprint: case_study\ntitle: Hotel\n" }], {});
  assert.ok(plan.files["content/collections/case_studies/nl/hotel.md"]);
});

test("settings merge, and the house style keeps its logos", () => {
  const plan = planContentWrite(
    [{ name: "site_settings.yaml", text: "site_name: Frissel\nlogo: frissel-logo-v1.svg\nphone: 0318 000 000\n" }],
    { "content/globals/nl/site_settings.yaml": "site_name: Nieuw\nlogo: frissel-test-logo-abc.svg\nother: keep\n" },
  );
  const merged = parseYaml(plan.files["content/globals/nl/site_settings.yaml"]!) as Record<string, string>;
  assert.equal(merged.site_name, "Frissel");
  assert.equal(merged.logo, "frissel-test-logo-abc.svg");
  assert.equal(merged.other, "keep");
  assert.equal(merged.phone, "0318 000 000");
});

test("files that are not copy are skipped with a reason", () => {
  const plan = planContentWrite([{ name: "x.txt", text: "a" }, { name: "kapot.yaml", text: "a: [" }], {});
  assert.equal(plan.skipped.length, 2);
});

test("the action and the panel are wired into Setup", () => {
  const action = readFileSync(new URL("../../app/admin/tenants/[tenantId]/setup/site-content-actions.ts", import.meta.url), "utf8");
  assert.match(action, /^"use server";/);
  assert.match(action, /await requireTenantAction\(tenantId\);/);
  assert.match(action, /withSeedMirror\(plan\.files, repoPaths\)/);
  const page = readFileSync(new URL("../../app/admin/tenants/[tenantId]/setup/page.tsx", import.meta.url), "utf8");
  assert.match(page, /<SiteContentPanel tenantId=\{tenantId\} \/>/);
});
