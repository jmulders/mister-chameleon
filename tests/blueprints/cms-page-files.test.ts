/**
 * The starter's pages go to the tenant's CMS repo as files (frissel-test,
 * 9 Dec 2026): through the CMS write route they landed on cms-content and won
 * over the sitemap's and the copy's pages on main at every deploy.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse as parseYaml } from "yaml";
import {
  cmsPageKey, cmsPagePath, planBlueprintPageFiles, PAGES_TREE_PATH,
} from "@/blueprints/cms-page-files";
import type { BlueprintPage } from "@/blueprints/blueprint-types";

const page = (slug: string, title: string, blocks: string[] = []): BlueprintPage =>
  ({ slug, title, blocks: blocks.map((type) => ({ type })) }) as unknown as BlueprintPage;

const PAGES = [
  page("/", "Home", ["features"]),
  page("/diensten", "Diensten", ["features"]),
  page("/contact", "Contact", ["form"]),
  page("/vacatures/[slug]", "Vacature"),
];

const frontMatter = (text: string) => parseYaml(text.split("---")[1]!) as Record<string, unknown>;

test("page keys and paths follow the sitemap's", () => {
  assert.equal(cmsPageKey("/"), "home");
  assert.equal(cmsPageKey("/diensten"), "diensten");
  assert.equal(cmsPageKey("/diensten/onderhoud"), "onderhoud");
  assert.equal(cmsPagePath("diensten"), "content/collections/pages/nl/diensten.md");
});

test("on an empty repo every page is created, with the home page first in the tree", () => {
  const plan = planBlueprintPageFiles({ pages: PAGES, repoPaths: new Set(), currentTree: null, force: false });
  assert.deepEqual(plan.created, ["home", "diensten", "contact"]);
  assert.deepEqual(plan.skipped, []);
  const home = frontMatter(plan.files[cmsPagePath("home")]!);
  assert.equal(home.id, "home");
  assert.equal(home.uri, "/");
  assert.equal(home.blueprint, "pages");
  const blocks = home.page_blocks as { type: string; id: string }[];
  assert.deepEqual(blocks.slice(0, 3).map((b) => b.type), ["context_slot", "context_slot", "context_slot"]);
  assert.equal(blocks.length, 4);
  assert.ok(blocks.every((b) => typeof b.id === "string" && b.id));
  const tree = parseYaml(plan.files[PAGES_TREE_PATH]!) as { tree: { entry: string }[] };
  assert.deepEqual(tree.tree.map((n) => n.entry), ["home", "diensten", "contact"]);
  assert.ok(!Object.keys(plan.files).some((p) => p.includes("[")), "a dynamic route is not a page");
});

test("pages the sitemap already wrote are kept, and nothing is written when all exist", () => {
  const repoPaths = new Set([cmsPagePath("home"), cmsPagePath("diensten"), cmsPagePath("contact"), PAGES_TREE_PATH]);
  const plan = planBlueprintPageFiles({
    pages: PAGES, repoPaths, force: false,
    currentTree: "tree:\n  - entry: home\n  - entry: diensten\n  - entry: contact\n",
  });
  assert.deepEqual(plan.skipped, ["home", "diensten", "contact"]);
  assert.deepEqual(plan.files, {});
});

test("a missing page joins the tree without moving the pages already in it", () => {
  const repoPaths = new Set([cmsPagePath("home"), cmsPagePath("contact"), PAGES_TREE_PATH]);
  const plan = planBlueprintPageFiles({
    pages: PAGES, repoPaths, force: false,
    currentTree: "tree:\n  - entry: home\n  - entry: over-ons\n    children:\n      - entry: contact\n",
  });
  assert.deepEqual(plan.created, ["diensten"]);
  assert.deepEqual(Object.keys(plan.files).sort(), [cmsPagePath("diensten"), PAGES_TREE_PATH].sort());
  const tree = parseYaml(plan.files[PAGES_TREE_PATH]!) as { tree: { entry: string; children?: { entry: string }[] }[] };
  assert.deepEqual(tree.tree.map((n) => n.entry), ["home", "over-ons", "diensten"]);
  assert.deepEqual(tree.tree[1]!.children!.map((n) => n.entry), ["contact"]);
});

test("force replaces a page and keeps its id, so its place in the tree holds", () => {
  const path = cmsPagePath("diensten");
  const plan = planBlueprintPageFiles({
    pages: [page("/diensten", "Diensten", ["features"])],
    repoPaths: new Set([path, PAGES_TREE_PATH]),
    currentTree: "tree:\n  - entry: 6844676f\n",
    currentFiles: { [path]: "---\nid: 6844676f\ntitle: Oud\n---\n" },
    force: true,
  });
  assert.deepEqual(plan.replaced, ["diensten"]);
  assert.equal(frontMatter(plan.files[path]!).id, "6844676f");
  assert.equal(plan.files[PAGES_TREE_PATH], undefined, "the tree already holds it");
});

test("the writer commits to the repo and no longer posts pages through the write route first", () => {
  const src = readFileSync("blueprints/write-cms-pages.ts", "utf8");
  const repoAt = src.indexOf("await tenantRepo(tenant.tenantId)");
  const routeAt = src.indexOf("client.upsertEntry(");
  assert.ok(repoAt > 0 && routeAt > repoAt, "the repo is tried before the write route");
  assert.match(src, /if \(repo\) return await writeToRepo\(repo, blueprint, force\)/);
  assert.match(src, /withSeedMirror\(plan\.files, r\.paths\)/);
});
