/**
 * A tenant site shows its own favicon when its CMS site settings name one.
 * Before, every tenant site showed the platform's icon: the favicon path came
 * only from the base theme (seen on the Frissel demo, 7 Dec 2026).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { siteFaviconIcons } from "@/lib/seo/icons";

describe("siteFaviconIcons", () => {
  it("names an SVG favicon with its type, for browsers and Apple devices", () => {
    const icons = siteFaviconIcons("https://cms.example.test/assets/favicon-v1.svg") as { icon: { url: string; type?: string }[]; apple: { url: string } };
    assert.deepEqual(icons.icon, [{ url: "https://cms.example.test/assets/favicon-v1.svg", type: "image/svg+xml" }]);
    assert.equal(icons.apple.url, "https://cms.example.test/assets/favicon-v1.svg");
  });
  it("gives nothing without a favicon, so the platform icons stay", () => {
    assert.equal(siteFaviconIcons(null), null);
    assert.equal(siteFaviconIcons("  "), null);
  });
  it("is wired from the site settings to the site layout", () => {
    assert.match(readFileSync("cms/providers/statamic-provider.ts", "utf8"), /resolveStatamicAsset\(siteGlobal\.favicon\)/);
    assert.match(readFileSync("lib/seo/site-facts.ts", "utf8"), /faviconUrl: site\?\.faviconUrl/);
    assert.match(readFileSync("app/(site)/layout.tsx", "utf8"), /siteFaviconIcons\(facts\?\.faviconUrl\)/);
  });
});
