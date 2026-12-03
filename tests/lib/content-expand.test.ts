import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ALLOWED_EVENT_TYPES } from "@/tracking/event-types";
import { parseKeywordList, mapStatamicPageBlocksToSections } from "@/cms/mappers/statamic/statamic-mappers";

describe("content_expand", () => {
  it("is an allowed event and a journey event, so its keywords reach the profile", () => {
    assert.ok((ALLOWED_EVENT_TYPES as readonly string[]).includes("content_expand"));
    assert.match(readFileSync("app/api/events/route.ts", "utf8"), /JOURNEY_EVENT_TYPES = new Set<string>\(\[[^\]]*"content_expand"/);
    assert.match(readFileSync("lib/journey/types.ts", "utf8"), /\| "content_expand"/);
    // Every journey event's page_keywords are folded into viewed_keywords.
    assert.match(readFileSync("lib/journey/derive-behavior-state.ts", "utf8"), /if \(event\.page_keywords\) event\.page_keywords\.forEach/);
  });

  it("the FAQ block tracks opening, and an item carries its keywords", () => {
    const block = readFileSync("components/blocks/sections/FaqSectionBlock.tsx", "utf8");
    assert.equal((block.match(/<ExpandTracker>/g) ?? []).length, 2, "both variants");
    assert.equal((block.match(/keywords=\{faq\.keywords\}/g) ?? []).length, 3);
    assert.match(readFileSync("components/molecules/Accordion.tsx", "utf8"), /data-mc-keywords=/);
    assert.match(readFileSync("components/tracking/ExpandTracker.tsx", "utf8"), /addEventListener\("toggle", onToggle, true\)/);
  });
});

describe("FAQ item keywords from the CMS", () => {
  it("parses a comma-separated field: trimmed, lowercase, no duplicates", () => {
    assert.deepEqual(parseKeywordList(" Ouderschapsverlof, verlof ,verlof,"), ["ouderschapsverlof", "verlof"]);
    assert.deepEqual(parseKeywordList(["Parttime", 3, "32 uur"]), ["parttime", "32 uur"]);
    assert.deepEqual(parseKeywordList(undefined), []);
  });

  it("keeps them on the mapped item, and leaves items without keywords as they were", () => {
    const [section] = mapStatamicPageBlocksToSections([{
      id: "f", type: "faq_section", enabled: true, heading: "Arbeidsvoorwaarden",
      items: [
        { question: "Ouderschapsverlof", answer: "…", keywords: "ouderschapsverlof, verlof" },
        { question: "Salaris", answer: "…" },
      ],
    }]) as unknown as [{ items: { question: string; keywords?: string[] }[] }];
    assert.deepEqual(section.items[0].keywords, ["ouderschapsverlof", "verlof"]);
    assert.equal("keywords" in section.items[1], false);
  });
});
