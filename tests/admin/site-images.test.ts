/**
 * Uploading the site's photos in Setup (owner, 9 Dec 2026): by their own name
 * into the CMS, only what the sitemap and copy name, small, no videos in the repo.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { siteImageName, mediaNamesIn, batchesOf, isVideoName, SITE_IMAGE_LIMITS } from "@/lib/site-builder/site-images";

test("file names become what the CMS serves", () => {
  assert.equal(siteImageName("Monteur Dak.JPG"), "monteur-dak.jpg");
  assert.equal(siteImageName("frissel-team-monteurs-v1.jpg"), "frissel-team-monteurs-v1.jpg");
  assert.equal(siteImageName("Café façade.jpeg"), "cafe-facade.jpg");
  assert.equal(siteImageName("geen-extensie"), null);
});

test("the names a sitemap and the copy mention", () => {
  const names = mediaNamesIn(
    "Home / [hero:video beeld=frissel-hero-v1.mp4] [text+image beeld=frissel-team-v1.jpg]\n" +
    "image: frissel-installatie-v1.jpg\nurl: https://cms.example.nl/assets/frissel-pand-v1.jpg",
  );
  assert.deepEqual([...names].sort(), ["frissel-hero-v1.mp4", "frissel-installatie-v1.jpg", "frissel-pand-v1.jpg", "frissel-team-v1.jpg"]);
  assert.ok(isVideoName("frissel-hero-v1.mp4"));
});

test("batches stay under the request cap", () => {
  const MB = 1024 * 1024;
  const b = batchesOf([{ size: 2 * MB }, { size: 1.5 * MB }, { size: 1 * MB }, { size: 3 * MB }]);
  assert.deepEqual(b.map((x) => x.length), [2, 2]);
  assert.ok(b.every((x) => x.reduce((s, f) => s + f.size, 0) <= SITE_IMAGE_LIMITS.maxBatchBytes));
  assert.equal(SITE_IMAGE_LIMITS.maxRepoAssetBytes, 200 * MB);
});

test("the action writes images to public/assets, refuses videos and checks the cap", () => {
  const src = readFileSync(new URL("../../app/admin/tenants/[tenantId]/setup/site-images-actions.ts", import.meta.url), "utf8");
  assert.match(src, /^"use server";/);
  assert.match(src, /await requireTenantAction\(tenantId\);/);
  assert.match(src, /const path = `public\/assets\/\$\{name\}`;/);
  assert.match(src, /videos go to the asset library, not the CMS/);
  assert.match(src, /maxRepoAssetBytes/);
  assert.match(src, /unsafeSvgReason/);
  const panel = readFileSync(new URL("../../components/admin/SiteImagesPanel.tsx", import.meta.url), "utf8");
  assert.match(panel, /uploadForPickerClient\(fd\)/, "videos go to the library");
  assert.match(panel, /not named in the sitemap or copy/);
  const page = readFileSync(new URL("../../app/admin/tenants/[tenantId]/setup/page.tsx", import.meta.url), "utf8");
  assert.match(page, /<SiteImagesPanel tenantId=\{tenantId\} \/>/);
});
