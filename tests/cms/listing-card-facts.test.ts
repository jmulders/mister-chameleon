/**
 * Vacancy and case cards in a listing: the facts a candidate scans for as
 * chips, the location as the category, and a button to the detail page.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { vacancyCardFacts, vacancyJobFacts } from "@/cms/providers/structured-facts";
import { BLOCK_TEXTS } from "@/lib/site-texts/blocks";

describe("vacancy card facts", () => {
  it("reads terms fields and the salary range", () => {
    const job = vacancyJobFacts({
      location: [{ title: "Midden-Nederland", slug: "midden-nederland" }],
      employment_type: [{ title: "Fulltime", slug: "fulltime" }],
      salary_min: 3100, salary_max: 4200,
    });
    assert.equal(job.location, "Midden-Nederland");
    assert.deepEqual(vacancyCardFacts(job), ["Fulltime", "€ 3.100 tot € 4.200"]);
  });
  it("leaves out what is not filled in", () => {
    assert.deepEqual(vacancyCardFacts({ descriptionHtml: "" }), []);
    assert.deepEqual(vacancyCardFacts({ descriptionHtml: "", salaryMin: 2500 }), ["vanaf € 2.500"]);
  });
});

describe("card button", () => {
  it("has a label in every site language", () => {
    for (const t of Object.values(BLOCK_TEXTS)) {
      assert.ok(t.viewVacancy && t.viewCase);
    }
  });
  it("is wired from the provider to the card", () => {
    const provider = readFileSync("cms/providers/statamic-provider.ts", "utf8");
    assert.match(provider, /linkKind:\s+"vacancy"/);
    assert.match(provider, /linkKind:\s+"case"/);
    assert.match(readFileSync("cms/collection-resolver.ts", "utf8"), /linkKind: item\.linkKind/);
    assert.match(readFileSync("components/blocks/listing/ResultCard.tsx", "utf8"), /<CardButton item=\{item\}/);
  });
});
