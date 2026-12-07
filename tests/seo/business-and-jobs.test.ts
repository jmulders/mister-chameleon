/**
 * Structured data on every site: the business (LocalBusiness or the type the
 * settings name) and, on a vacancy, a JobPosting for Google for Jobs. Plus
 * native lazy loading for images below the fold.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { businessJsonLd, businessTypeFor, jobPostingJsonLd, employmentTypes } from "@/lib/seo/structured-data";
import { mapOpeningHours, vacancyJobFacts, selectValue } from "@/cms/providers/structured-facts";

const origin = "https://www.example.nl";
const business = {
  siteName: "Frissel Klimaattechniek", logoUrl: "/assets/logo.svg", businessType: "HVACBusiness",
  telephone: "0318 000 000", email: "info@example.nl",
  address: { street: "Voorbeeldstraat 1", zipCode: "1234 AB", city: "Voorbeeldstad", country: "Nederland" },
  openingHours: [{ days: ["Monday", "Tuesday"], opens: "09:00", closes: "18:00" }],
  socials: ["https://www.linkedin.com/company/x", "javascript:alert(1)"],
};

describe("businessJsonLd", () => {
  const data = JSON.parse(businessJsonLd(business, origin));
  it("uses the settings' type, address, phone, hours, logo and profiles", () => {
    assert.equal(data["@type"], "HVACBusiness");
    assert.equal(data.address.addressCountry, "NL");
    assert.equal(data.address.postalCode, "1234 AB");
    assert.equal(data.telephone, "0318 000 000");
    assert.equal(data.openingHoursSpecification[0].opens, "09:00");
    assert.equal(data.logo, "https://www.example.nl/assets/logo.svg");
    assert.deepEqual(data.sameAs, ["https://www.linkedin.com/company/x"]);
  });
  it("falls back to LocalBusiness with an address and Organization without", () => {
    assert.equal(businessTypeFor({ businessType: "Nonsense", address: { city: "Ede" } }), "LocalBusiness");
    assert.equal(businessTypeFor({ businessType: null, address: null }), "Organization");
  });
  it("leaves out what the settings leave empty", () => {
    const bare = JSON.parse(businessJsonLd({ siteName: "X" }, origin));
    assert.equal(bare.telephone, undefined);
    assert.equal(bare.address, undefined);
  });
  it("cannot be closed early by a value", () => {
    assert.doesNotMatch(businessJsonLd({ siteName: "</script><b>" }, origin), /<\/script>/);
  });
});

describe("jobPostingJsonLd", () => {
  it("carries what Google for Jobs needs", () => {
    const data = JSON.parse(jobPostingJsonLd({
      title: "Servicemonteur", path: "/vacancies/servicemonteur", descriptionHtml: "<p>Het werk</p>",
      datePosted: "2026-12-05", employmentType: "Fulltime", location: "Midden-Nederland",
      salaryMin: 3100, salaryMax: 4200, salaryPeriod: "MONTH", business,
    }, origin));
    assert.equal(data["@type"], "JobPosting");
    assert.equal(data.datePosted, "2026-12-05");
    assert.equal(data.employmentType, "FULL_TIME");
    assert.equal(data.hiringOrganization.name, "Frissel Klimaattechniek");
    assert.equal(data.jobLocation.address.addressLocality, "Midden-Nederland");
    assert.equal(data.jobLocation.address.addressCountry, "NL");
    assert.equal(data.baseSalary.value.minValue, 3100);
    assert.equal(data.url, "https://www.example.nl/vacancies/servicemonteur");
  });
  it("maps Dutch employment types", () => {
    assert.deepEqual(employmentTypes("Parttime, 24 uur"), ["PART_TIME"]);
    assert.deepEqual(employmentTypes("Stage"), ["INTERN"]);
    assert.deepEqual(employmentTypes(undefined), []);
  });
});

describe("structured facts from the CMS", () => {
  it("reads opening hours with Dutch or English day names and drops bad rows", () => {
    assert.deepEqual(
      mapOpeningHours([{ days: ["maandag", { value: "friday" }], opens: "9:00", closes: "17.30" }, { days: [], opens: "x" }]),
      [{ days: ["Monday", "Friday"], opens: "09:00", closes: "17:30" }],
    );
    assert.equal(mapOpeningHours(undefined), null);
  });
  it("builds a vacancy's description from the excerpt and the text blocks", () => {
    const job = vacancyJobFacts({
      excerpt: "Onderhoud & storingen", employment_type: "Fulltime", location: "Utrecht",
      salary_min: "3100", salary_max: 4200, salary_period: { value: "month" },
      page_blocks: [
        { type: "text_section", heading: "Het werk", body: "<ul><li>a</li></ul>" },
        { type: "feature_grid", heading: "Wat we bieden", items: [{ title: "Bus", body: "mee naar huis" }] },
      ],
    });
    assert.match(job.descriptionHtml, /^<p>Onderhoud &amp; storingen<\/p><h3>Het werk<\/h3><ul><li>a<\/li><\/ul><h3>Wat we bieden<\/h3>/);
    assert.equal(job.salaryMin, 3100);
    assert.equal(job.salaryPeriod, "MONTH");
    assert.equal(selectValue({ value: "HVACBusiness" }), "HVACBusiness");
  });
  it("reads terms fields as the API gives them", () => {
    const job = vacancyJobFacts({
      location: [{ title: "Midden-Nederland", slug: "midden-nederland" }],
      employment_type: [{ title: "Fulltime", slug: "fulltime" }],
      education_level: ["mbo-3-4"],
    });
    assert.equal(job.location, "Midden-Nederland");
    assert.equal(job.employmentType, "Fulltime");
    assert.equal(job.educationLevel, "mbo-3-4");
  });
});

describe("wiring", () => {
  it("puts the business on every page and a JobPosting on vacancies", () => {
    assert.match(readFileSync("app/(site)/layout.tsx", "utf8"), /<SiteStructuredData \/>/);
    assert.match(readFileSync("app/(site)/vacancies/vacancy-page.tsx", "utf8"), /jobPostingJsonLd\(/);
  });
});

describe("images load lazily the native way", () => {
  it("uses loading=\"lazy\" with a real src, never data-src", () => {
    const files = execSync('git grep -l "<img" -- components "app/(site)"', { encoding: "utf8" })
      .split("\n").filter(Boolean)
      .filter((f) => !f.endsWith(".stories.tsx") && !f.includes("admin"));
    // Above the fold: heroes and the header logo load at once.
    const eager = ["HeroBackgroundEmbed", "HeroBackgroundVideo", "HeroBlock.tsx", "layout/Header.tsx", "DemoStageSection"];
    for (const f of files) {
      // Comments may mention <img>; only real elements count.
      const src = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      assert.doesNotMatch(src, /data-src=/, f);
      if (eager.some((e) => f.includes(e))) continue;
      for (const m of src.matchAll(/<img\b[\s\S]*?\/>/g)) assert.match(m[0], /loading=/, `${f}: ${m[0].slice(0, 60)}`);
    }
  });
});
