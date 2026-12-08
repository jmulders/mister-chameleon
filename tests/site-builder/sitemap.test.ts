/**
 * The sitemap of a new site: read from indented text or a spreadsheet, checked,
 * and turned into Statamic pages, the page tree, the menus and the hero blocks.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parse as parseYaml } from "yaml";
import { parseSitemap } from "@/lib/site-builder/sitemap/parse";
import { sitemapToStatamic, heroKeyFor } from "@/lib/site-builder/sitemap/to-statamic";

const TEXT = `
# Frissel
Home /                     [hero:video beeld=hero.mp4] [features] [stats] [testimonials] [cta]
Diensten /diensten         [hero:banner] [features:feature_grid_cards] [cta]
  Installatie /installatie [hero:banner beeld=installatie.jpg] [text+image beeld=dak.jpg] [faq] [cta]
  Onderhoud /diensten/onderhoud [hero] [text] [steps]
Werken bij                 [hero:split] [listing:vacatures] [cta]
Contact /contact           [form:contact] [contact]   {kaart}
-- footer
Privacy /privacy           [text]   seo_title="Privacy" seo_description="Hoe we met gegevens omgaan."
`;

describe("the text format", () => {
  const map = parseSitemap(TEXT);
  it("reads pages, depth, menu parent and paths", () => {
    assert.deepEqual(map.pages.map((p) => [p.key, p.path, p.depth, p.parentKey ?? null, p.menu]), [
      ["home", "/", 0, null, "main"],
      ["diensten", "/diensten", 0, null, "main"],
      ["installatie", "/installatie", 1, "diensten", "main"],
      ["onderhoud", "/diensten/onderhoud", 1, "diensten", "main"],
      ["werken-bij", "/werken-bij", 0, null, "main"],
      ["contact", "/contact", 0, null, "main"],
      ["privacy", "/privacy", 0, null, "footer"],
    ]);
  });
  it("reads blocks with variants, targets and media", () => {
    const install = map.pages.find((p) => p.key === "installatie")!;
    assert.deepEqual(install.blocks.map((b) => [b.type, b.variant ?? null, b.target ?? null, b.media ?? null]), [
      ["context_slot", "banner", "hero", "installatie.jpg"],
      ["image", null, null, "dak.jpg"],
      ["faq_section", null, null, null],
      ["cta_section", null, null, null],
    ]);
    const jobs = map.pages.find((p) => p.key === "werken-bij")!;
    assert.equal(jobs.blocks[1]!.target, "vacancies");
  });
  it("reads modules, adds the ones a block implies, and SEO fields", () => {
    assert.deepEqual(map.pages.find((p) => p.key === "contact")!.modules, ["google_maps", "contact_forms"]);
    assert.deepEqual(map.pages.find((p) => p.key === "werken-bij")!.modules, ["vacancy_apply"]);
    assert.equal(map.pages.find((p) => p.key === "privacy")!.seoDescription, "Hoe we met gegevens omgaan.");
    assert.deepEqual(map.media, ["hero.mp4", "installatie.jpg", "dak.jpg"]);
    assert.equal(map.issues.filter((i) => i.level === "error").length, 0, JSON.stringify(map.issues));
  });
});

describe("issues", () => {
  it("names unknown blocks, double addresses, a missing home and over-indenting", () => {
    const map = parseSitemap("Over ons /over [tekstje]\n  Team /team [team]\n      Extra /extra [text]\nOver /over [text]");
    const msgs = map.issues.map((i) => `${i.level}:${i.line}:${i.message}`).join("\n");
    assert.match(msgs, /error:1:Unknown block "tekstje"/);
    assert.match(msgs, /error:3:"Extra" is indented deeper/);
    assert.match(msgs, /error:4:The address \/over appears twice/);
    assert.match(msgs, /error:undefined:There is no home page/);
  });
  it("asks for a collection on a listing", () => {
    const map = parseSitemap("Home / [listing]");
    assert.match(map.issues.map((i) => i.message).join(), /A listing needs a known collection/);
  });
});

describe("the spreadsheet", () => {
  it("reads the same sitemap from CSV with Dutch columns and semicolons", () => {
    const csv = [
      "niveau;titel;adres;blokken;modules;seo_omschrijving",
      "0;Home;/;hero:video beeld=hero.mp4, features, cta;;Koeling en klimaat",
      "0;Diensten;/diensten;[hero:banner] [features];;",
      "1;Installatie;/installatie;hero:banner, text+image beeld=dak.jpg;;",
      "0;Werken bij;;listing:vacatures;vacatures;",
    ].join("\n");
    const map = parseSitemap(csv, "sitemap.csv");
    assert.deepEqual(map.pages.map((p) => [p.key, p.depth, p.parentKey ?? null]), [
      ["home", 0, null], ["diensten", 0, null], ["installatie", 1, "diensten"], ["werken-bij", 0, null],
    ]);
    assert.deepEqual(map.pages[0]!.blocks.map((b) => b.type), ["context_slot", "feature_grid", "cta_section"]);
    assert.equal(map.pages[2]!.blocks[1]!.media, "dak.jpg");
    assert.equal(map.pages[0]!.seoDescription, "Koeling en klimaat");
    assert.equal(map.issues.filter((i) => i.level === "error").length, 0, JSON.stringify(map.issues));
  });
});

describe("to Statamic", () => {
  const map = parseSitemap(TEXT);
  const build = sitemapToStatamic(map, { content: "fill", cmsBaseUrl: "https://cms.example.test" });
  const page = (key: string) => parseYaml(build.files[`content/collections/pages/nl/${key}.md`]!.split("---")[1]!);

  it("writes one entry per page with its blocks in order", () => {
    const install = page("installatie");
    assert.equal(install.uri, "/installatie");
    assert.deepEqual(install.page_blocks.map((b: { type: string }) => b.type), ["context_slot", "image", "faq_section", "cta_section"]);
    assert.equal(install.page_blocks[0].variant_key, "hero_page_installatie");
    assert.deepEqual(install.page_blocks[1].image, ["dak.jpg"]);
    assert.equal(page("werken-bij").page_blocks[1].collection, "vacancies");
    assert.deepEqual(page("contact").page_blocks[0].form, ["contact"]);
    assert.equal(page("privacy").seo_title, "Privacy");
  });
  it("nests a page in the page tree only under its own address, and in the menu by indenting", () => {
    const tree = parseYaml(build.files["content/trees/collections/nl/pages.yaml"]!).tree;
    assert.equal(tree[0].entry, "home");
    const diensten = tree.find((n: { entry: string }) => n.entry === "diensten");
    assert.deepEqual(diensten.children.map((c: { entry: string }) => c.entry), ["onderhoud"]);
    assert.ok(tree.some((n: { entry: string }) => n.entry === "installatie"), "a flat address stays at the top");
    const nav = parseYaml(build.files["content/trees/navigation/nl/main_nav.yaml"]!).tree;
    assert.deepEqual(nav.map((n: { entry: string }) => n.entry), ["diensten", "werken-bij", "contact"]);
    assert.deepEqual(nav[0].children.map((c: { entry: string }) => c.entry), ["installatie", "onderhoud"]);
    const footer = parseYaml(build.files["content/trees/navigation/nl/footer_bottom.yaml"]!).tree;
    assert.deepEqual(footer.map((n: { entry: string }) => n.entry), ["privacy"]);
  });
  it("gives every page with a hero a platform hero block, with its media on the CMS host", () => {
    const home = build.heroBundle.blocks.find((b) => b.key === "hero_page_home")!;
    assert.equal(home.defaultVariant.layoutVariant, "hero_background");
    assert.equal((home.defaultVariant.media as { kind: string }).kind, "video");
    const jobs = build.heroBundle.blocks.find((b) => b.key === heroKeyFor({ key: "werken-bij" }))!;
    assert.equal(jobs.defaultVariant.layoutVariant, "hero_split");
    assert.equal(jobs.defaultVariant.title, "Werken bij");
  });
  it("builds the same files again (stable ids)", () => {
    assert.deepEqual(sitemapToStatamic(map, { content: "fill", cmsBaseUrl: "https://cms.example.test" }).files, build.files);
  });
  it("writes empty blocks without starter copy", () => {
    const empty = sitemapToStatamic(map, { content: "none" });
    const text = parseYaml(empty.files["content/collections/pages/nl/onderhoud.md"]!.split("---")[1]!).page_blocks[1];
    assert.equal(text.heading, undefined);
  });
});

describe("pages the sitemap leaves out", () => {
  it("stay in the page tree, at the top level", async () => {
    const { keepOtherPages } = await import("@/lib/site-builder/sitemap/to-statamic");
    const next = "tree:\n  - entry: home\n  - entry: diensten\n";
    const current = "tree:\n  - entry: home\n  - entry: oud\n    children:\n      - entry: ouder\n";
    const { yaml, kept } = keepOtherPages(next, current);
    assert.deepEqual(kept, ["oud", "ouder"]);
    assert.deepEqual(parseYaml(yaml).tree.map((n: { entry: string }) => n.entry), ["home", "diensten", "oud", "ouder"]);
    assert.equal(keepOtherPages(next, null).yaml, next);
  });
});

describe("seed mirror", () => {
  it("also writes a file under seed/ when the repo has it there", async () => {
    const { withSeedMirror } = await import("@/lib/site-builder/github-commit");
    const out = withSeedMirror({ "content/collections/pages/nl/home.md": "x", "content/trees/x.yaml": "y" },
      new Set(["seed/content/collections/pages/nl/home.md"]));
    assert.deepEqual(Object.keys(out).sort(), ["content/collections/pages/nl/home.md", "content/trees/x.yaml", "seed/content/collections/pages/nl/home.md"]);
    assert.deepEqual(Object.keys(withSeedMirror({ "content/a.md": "x" }, null)), ["content/a.md"]);
  });
});
