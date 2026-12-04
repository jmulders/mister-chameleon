import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalisePagePath, slugPageRedirect, nestedPageAllowed, vacancyPath } from "@/lib/page-path";

describe("normalisePagePath", () => {
  it("drops a trailing slash and keeps the root", () => {
    assert.equal(normalisePagePath("/werken-bij/"), "/werken-bij");
    assert.equal(normalisePagePath("/"), "/");
  });
  it("refuses what is not a root-relative path", () => {
    assert.equal(normalisePagePath("https://www.misterchameleon.nl/werken-bij"), null);
    assert.equal(normalisePagePath("//evil.example/x"), null);
    assert.equal(normalisePagePath(undefined), null);
    assert.equal(normalisePagePath(""), null);
  });
});

describe("slugPageRedirect", () => {
  it("renders a top-level page at its own slug", () => {
    assert.equal(slugPageRedirect("werken-bij", "/werken-bij"), null);
  });
  it("sends a nested page on to its own address", () => {
    assert.equal(slugPageRedirect("missie-en-waarden", "/werken-bij/missie-en-waarden"), "/werken-bij/missie-en-waarden");
  });
  it("leaves a page without a known path and the homepage alone", () => {
    assert.equal(slugPageRedirect("functies", undefined), null);
    assert.equal(slugPageRedirect("home", "/"), null);
  });
});

describe("nestedPageAllowed", () => {
  it("renders only a page that lives under that parent", () => {
    assert.equal(nestedPageAllowed("werken-bij", "missie-en-waarden", "/werken-bij/missie-en-waarden", false), true);
    assert.equal(nestedPageAllowed("werken-bij", "functies", "/functies", false), false);
    assert.equal(nestedPageAllowed("over-ons", "missie-en-waarden", "/werken-bij/missie-en-waarden", false), false);
  });
  it("allows a page without a path in development only", () => {
    assert.equal(nestedPageAllowed("werken-bij", "missie-en-waarden", undefined, true), true);
    assert.equal(nestedPageAllowed("werken-bij", "missie-en-waarden", undefined, false), false);
  });
});

describe("vacancyPath", () => {
  it("follows the CMS when it puts the vacancy under a page", () => {
    assert.equal(vacancyPath("marketingstrateeg", "/werken-bij/vacatures/marketingstrateeg"), "/werken-bij/vacatures/marketingstrateeg");
    assert.equal(vacancyPath("marketingstrateeg", "/werken-bij/vacatures/marketingstrateeg/"), "/werken-bij/vacatures/marketingstrateeg");
  });

  it("keeps the platform route for a tenant whose CMS route is vacancies/{slug}", () => {
    assert.equal(vacancyPath("dev", "/vacancies/dev"), "/vacancies/dev");
    assert.equal(vacancyPath("dev", undefined), "/vacancies/dev");
  });

  it("keeps the platform route for an address no route serves", () => {
    assert.equal(vacancyPath("dev", "/a/b/c/dev"), "/vacancies/dev", "four levels deep");
    assert.equal(vacancyPath("dev", "/werken-bij/vacatures/other"), "/vacancies/dev", "another slug");
    assert.equal(vacancyPath("dev", "https://elsewhere.test/x/y/dev"), "/vacancies/dev", "not a path");
  });
});
