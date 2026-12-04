/**
 * A section menu (such as the werken-bij menu) renders the same rich dropdown
 * as the main menu.
 *
 * Until Dec 2026 the section menus went through a bare mapper that kept only
 * label, href and children. Card images, descriptions and the CTA card set on
 * the werken-bij menu in the CMS were silently dropped.
 */
import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { mapStatamicNavItem } from "@/cms/providers/statamic-nav-item";
import type { StatamicNavTreeItem } from "@/cms/providers/statamic-client";

const CMS = "https://cms.example.test/";

describe("mapStatamicNavItem", () => {
  const item: StatamicNavTreeItem = {
    id: "werken-bij-ons",
    title: "Werken bij ons",
    url: "/werken-bij/missie-en-waarden",
    header_variant: null,
    megaCta: {
      position: "right",
      heading: "Bekijk de vacatures",
      url: "/werken-bij/vacatures",
      text: "Zie waar we nu mensen voor zoeken.",
      imageFile: "mc-open-werk-sollicitatie-kaart.svg",
    },
    children: [
      {
        id: "missie-en-waarden",
        title: "Missie en waarden",
        url: "/werken-bij/missie-en-waarden",
        header_variant: null,
        excerpt: "Waarom we bestaan.",
        imageFile: "/assets/mc-open-werk-missie-kaart.svg",
      },
      {
        id: "wat-je-kunt-verwachten",
        title: "Wat je kunt verwachten",
        url: "/werken-bij/wat-je-kunt-verwachten",
        header_variant: null,
        imageFile: "https://cdn.example.test/kaart.svg",
      },
    ],
  };

  const mapped = mapStatamicNavItem(item, CMS);

  it("keeps the CTA card and resolves its image to the CMS assets", () => {
    assert.deepEqual(mapped.megaCta, {
      position: "right",
      heading: "Bekijk de vacatures",
      href: "/werken-bij/vacatures",
      text: "Zie waar we nu mensen voor zoeken.",
      imageUrl: "https://cms.example.test/assets/mc-open-werk-sollicitatie-kaart.svg",
    });
  });

  it("keeps each child's card image and description", () => {
    const [missie, verwachten] = mapped.children ?? [];
    assert.equal(missie?.description, "Waarom we bestaan.");
    assert.equal(missie?.imageUrl, "https://cms.example.test/assets/mc-open-werk-missie-kaart.svg");
    assert.equal(verwachten?.imageUrl, "https://cdn.example.test/kaart.svg");
    assert.equal(verwachten?.description, undefined);
  });

  it("leaves out what the CMS did not set", () => {
    const bare = mapStatamicNavItem({ id: "x", title: "X", url: "/x", header_variant: null }, CMS);
    assert.deepEqual(bare, { id: "x", label: "X", href: "/x", openInNewTab: false, headerVariant: null });
  });
});
