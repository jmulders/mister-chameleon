/**
 * Photos on feature cards and next to contact details (8-12-2026). Jasper
 * wanted a photo per card under "De techniek" on a case and the office
 * building next to the contact details; neither block could carry one.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mapStatamicPageBlocksToSections } from "@/cms/mappers/statamic/statamic-mappers";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const BASE = "https://cms.example.nl";

describe("feature cards with a photo", () => {
  const sections = mapStatamicPageBlocksToSections([{
    id: "g1", type: "feature_grid", enabled: true, heading: "De techniek",
    items: [
      { type: "feature", title: "Warmtepomp", body: "…", image: { url: "/assets/pomp.jpg" }, image_alt: "Warmtepomp op het dak" },
      { type: "feature", title: "Zones", body: "…" },
    ],
  }], BASE) as unknown as Array<{ _type: string; features: Array<{ imageUrl?: string; imageAlt?: string }> }>;
  const [withPhoto, without] = sections.find((s) => s._type === "featureGrid")!.features;

  it("maps the photo and its description", () => {
    assert.equal(withPhoto.imageUrl, `${BASE}/assets/pomp.jpg`);
    assert.equal(withPhoto.imageAlt, "Warmtepomp op het dak");
    assert.equal(without.imageUrl, undefined);
  });

  it("passes it to the block, which shows it in every card variant", () => {
    assert.match(read("cms/mappers/page-config-mapper.ts"), /imageUrl:\s+f\.imageUrl,/);
    const block = read("components/blocks/sections/FeatureGridBlock.tsx");
    assert.equal(block.match(/<FeatureImage feature=\{feature\} \/>/g)?.length, 6);
  });

  it("the Statamic fieldset offers photo, description and link", () => {
    const yaml = read("provisioning/statamic/fieldsets/mrc_feature_grid.yaml");
    for (const h of ["image", "image_alt", "link_href", "link_label"]) assert.match(yaml, new RegExp(`handle: ${h}\\n`), h);
  });
});

describe("contact details with a photo", () => {
  const sections = mapStatamicPageBlocksToSections([{
    id: "c1", type: "contact_section", enabled: true, heading: "Contactgegevens",
    phone: "0318 000 000", image: { url: "/assets/kantoor.jpg" }, image_alt: "Ons kantoor",
  }], BASE) as unknown as Array<{ _type: string; imageUrl?: string; imageAlt?: string }>;
  const contact = sections.find((s) => s._type === "contactSection")!;

  it("maps the photo", () => {
    assert.equal(contact.imageUrl, `${BASE}/assets/kantoor.jpg`);
    assert.equal(contact.imageAlt, "Ons kantoor");
  });

  it("shows it beside the details in the default and split layouts", () => {
    assert.match(read("cms/mappers/page-config-mapper.ts"), /imageUrl:\s+section\.imageUrl,/);
    const block = read("components/blocks/sections/ContactSectionBlock.tsx");
    assert.equal(block.match(/<ContactPhoto url=\{imageUrl\} alt=\{imageAlt\} \/>/g)?.length, 2);
    assert.match(read("provisioning/statamic/fieldsets/mrc_contact_section.yaml"), /handle: image\n/);
  });
});
