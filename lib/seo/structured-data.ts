/**
 * lib/seo/structured-data.ts
 *
 * Structured data (schema.org, as JSON-LD) for the pages of a site: the
 * organisation behind it, an article, and a person on the team.
 *
 * The owner asked for these on 26 Nov 2026. Until then a site only said what
 * it was called (WebSite on the homepage, lib/seo/site-identity.ts). Search
 * engines and AI assistants read this to know who publishes a page, when an
 * article appeared and who a team page is about.
 *
 * Every builder says only what the page itself shows. Nothing is invented: no
 * rating, no author when the CMS names none, no portrait for a person.
 */

/** Serialise for a <script type="application/ld+json">. `<` is escaped so no value can close the script element. */
function serialise(data: Record<string, unknown>): string {
  return JSON.stringify({ "@context": "https://schema.org", ...data }).replace(/</g, "\\u003c");
}

const filled = (value: string | null | undefined): value is string => typeof value === "string" && value.trim() !== "";

/** The organisation as a node other data can point at. */
function organisationNode(name: string, origin: string, logoUrl?: string | null): Record<string, unknown> {
  return {
    "@type": "Organization",
    name,
    url:     `${origin}/`,
    ...(filled(logoUrl) ? { logo: absoluteUrl(logoUrl, origin) } : {}),
  };
}

/** A root-relative address made absolute. An address that already has a scheme is left alone. */
export function absoluteUrl(url: string, origin: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  return `${origin}${url.startsWith("/") ? "" : "/"}${url}`;
}

/** Organization, for the homepage: the name, the address and the logo of the site. */
export function organizationJsonLd(name: string, origin: string, logoUrl?: string | null): string {
  return serialise(organisationNode(name, origin, logoUrl));
}

export interface ArticleFacts {
  /** "BlogPosting" for a blog article, "NewsArticle" for a news item. */
  type:         "BlogPosting" | "NewsArticle";
  headline:     string;
  description?: string | null;
  /** Path of the article on the site, e.g. "/blog/my-post". */
  path:         string;
  /** "YYYY-MM-DD". Left out when the CMS gives no date. */
  publishedAt?: string | null;
  modifiedAt?:  string | null;
  /** The site's name: the publisher, and the author when the article names no person. */
  siteName:     string;
  logoUrl?:     string | null;
}

/**
 * An article. The author is the organisation: the articles carry no byline, and
 * a made-up person would be a false claim.
 */
export function articleJsonLd(facts: ArticleFacts, origin: string): string {
  const publisher = organisationNode(facts.siteName, origin, facts.logoUrl);
  const url       = absoluteUrl(facts.path, origin);
  return serialise({
    "@type":          facts.type,
    headline:         facts.headline,
    ...(filled(facts.description) ? { description: facts.description } : {}),
    ...(filled(facts.publishedAt) ? { datePublished: facts.publishedAt } : {}),
    ...(filled(facts.modifiedAt) ? { dateModified: facts.modifiedAt } : filled(facts.publishedAt) ? { dateModified: facts.publishedAt } : {}),
    url,
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    author:           publisher,
    publisher,
  });
}

export interface PersonFacts {
  name:     string;
  /** Job title as the page shows it. */
  role?:    string | null;
  /** Path of the person's page on the site, e.g. "/team/anna". */
  path:     string;
  /** A public profile the CMS names, e.g. LinkedIn. */
  sameAs?:  string | null;
  siteName: string;
}

/**
 * A person on the team: name, job title and employer. No image: a portrait on
 * a team page can be a stand-in, and structured data would present it as the
 * person.
 */
export function personJsonLd(facts: PersonFacts, origin: string): string {
  return serialise({
    "@type":  "Person",
    name:     facts.name,
    ...(filled(facts.role) ? { jobTitle: facts.role } : {}),
    url:      absoluteUrl(facts.path, origin),
    ...(filled(facts.sameAs) && /^https?:\/\//i.test(facts.sameAs) ? { sameAs: [facts.sameAs] } : {}),
    worksFor: organisationNode(facts.siteName, origin),
  });
}

// ── The business behind every page ───────────────────────────────────────────

/**
 * schema.org types a site may name in its settings (business_type). The
 * common LocalBusiness subtypes for the sites on the platform, plus
 * Organization for a business without a public address.
 */
export const BUSINESS_TYPES: readonly string[] = [
  "Organization", "Corporation", "NGO", "EducationalOrganization", "School",
  "LocalBusiness", "ProfessionalService", "HomeAndConstructionBusiness", "GeneralContractor",
  "HVACBusiness", "Plumber", "Electrician", "RoofingContractor", "HousePainter", "Locksmith",
  "MovingCompany", "AutoRepair", "AutoDealer", "Store", "Bakery", "Florist",
  "FoodEstablishment", "Restaurant", "CafeOrCoffeeShop", "LodgingBusiness", "Hotel",
  "MedicalBusiness", "Dentist", "Physician", "Physiotherapy", "Pharmacy",
  "HealthAndBeautyBusiness", "HairSalon", "BeautySalon", "ExerciseGym", "SportsActivityLocation",
  "LegalService", "Attorney", "Notary", "AccountingService", "FinancialService", "InsuranceAgency",
  "RealEstateAgent", "TravelAgency", "EmploymentAgency", "ChildCare", "EntertainmentBusiness",
];

const COUNTRY_CODES: Record<string, string> = {
  nederland: "NL", netherlands: "NL", "the netherlands": "NL", nl: "NL",
  belgië: "BE", belgie: "BE", belgium: "BE", be: "BE",
  duitsland: "DE", germany: "DE", deutschland: "DE", de: "DE",
};

export interface BusinessFacts {
  siteName:      string;
  logoUrl?:      string | null;
  businessType?: string | null;
  telephone?:    string | null;
  email?:        string | null;
  address?:      { street?: string; zipCode?: string; city?: string; country?: string } | null;
  openingHours?: { days: string[]; opens: string; closes: string }[] | null;
  /** Public profiles (LinkedIn, Instagram, …). */
  socials?:      string[];
}

/** The business type to write: the settings' choice when known, else LocalBusiness with an address and Organization without. */
export function businessTypeFor(facts: Pick<BusinessFacts, "businessType" | "address">): string {
  if (facts.businessType && BUSINESS_TYPES.includes(facts.businessType)) return facts.businessType;
  const a = facts.address;
  return a && (filled(a.street) || filled(a.city)) ? "LocalBusiness" : "Organization";
}

function postalAddress(a: NonNullable<BusinessFacts["address"]>): Record<string, unknown> | undefined {
  const country = filled(a.country) ? (COUNTRY_CODES[a.country.trim().toLowerCase()] ?? a.country.trim()) : undefined;
  const out = {
    ...(filled(a.street) ? { streetAddress: a.street } : {}),
    ...(filled(a.zipCode) ? { postalCode: a.zipCode } : {}),
    ...(filled(a.city) ? { addressLocality: a.city } : {}),
    ...(country ? { addressCountry: country } : {}),
  };
  return Object.keys(out).length ? { "@type": "PostalAddress", ...out } : undefined;
}

/**
 * The business behind the site, on every page: name, address, phone, e-mail,
 * opening hours, logo and public profiles, all from the site settings. A
 * field the settings leave empty is left out; nothing is invented.
 */
export function businessJsonLd(facts: BusinessFacts, origin: string): string {
  const type = businessTypeFor(facts);
  const address = facts.address ? postalAddress(facts.address) : undefined;
  const logo = filled(facts.logoUrl) ? absoluteUrl(facts.logoUrl, origin) : undefined;
  const socials = (facts.socials ?? []).filter((u) => /^https?:\/\//i.test(u));
  return serialise({
    "@type": type,
    "@id":   `${origin}/#organization`,
    name:    facts.siteName,
    url:     `${origin}/`,
    ...(logo ? { logo, image: logo } : {}),
    ...(filled(facts.telephone) ? { telephone: facts.telephone } : {}),
    ...(filled(facts.email) ? { email: facts.email } : {}),
    ...(address ? { address } : {}),
    ...(facts.openingHours?.length
      ? { openingHoursSpecification: facts.openingHours.map((h) => ({
          "@type": "OpeningHoursSpecification", dayOfWeek: h.days, opens: h.opens, closes: h.closes })) }
      : {}),
    ...(socials.length ? { sameAs: socials } : {}),
  });
}

// ── Vacancies: JobPosting (Google for Jobs) ──────────────────────────────────

/** Map a free employment type ("Fulltime", "Parttime, 24 uur", "Leer-werktraject") to schema.org values. */
export function employmentTypes(raw: string | undefined): string[] {
  const t = (raw ?? "").toLowerCase();
  const out = new Set<string>();
  if (/full[\s-]?time|voltijd|fulltime/.test(t)) out.add("FULL_TIME");
  if (/part[\s-]?time|deeltijd|parttime/.test(t)) out.add("PART_TIME");
  if (/freelance|zzp|contract|interim/.test(t)) out.add("CONTRACTOR");
  if (/tijdelijk|temporary|seizoen/.test(t)) out.add("TEMPORARY");
  if (/stage|intern/.test(t)) out.add("INTERN");
  if (/vrijwillig|volunteer/.test(t)) out.add("VOLUNTEER");
  return [...out];
}

export interface JobPostingFacts {
  title:            string;
  path:             string;
  descriptionHtml:  string;
  /** "YYYY-MM-DD" */
  datePosted?:      string | null;
  validThrough?:    string | null;
  employmentType?:  string;
  location?:        string;
  salaryMin?:       number;
  salaryMax?:       number;
  salaryPeriod?:    string;
  business:         BusinessFacts;
}

/**
 * A vacancy as a JobPosting, so Google for Jobs can show it. The place of work
 * is the vacancy's own location, with the business address for the street and
 * country when the vacancy names none. A salary only when the CMS holds
 * figures.
 */
export function jobPostingJsonLd(facts: JobPostingFacts, origin: string): string {
  const b = facts.business;
  const org = {
    "@type": "Organization",
    name:    b.siteName,
    sameAs:  `${origin}/`,
    ...(filled(b.logoUrl) ? { logo: absoluteUrl(b.logoUrl, origin) } : {}),
  };
  const country = b.address?.country ? (COUNTRY_CODES[b.address.country.trim().toLowerCase()] ?? b.address.country.trim()) : undefined;
  const place = {
    "@type": "Place",
    address: {
      "@type": "PostalAddress",
      ...(filled(facts.location) ? { addressLocality: facts.location }
        : filled(b.address?.city) ? { addressLocality: b.address!.city } : {}),
      ...(!filled(facts.location) && filled(b.address?.street) ? { streetAddress: b.address!.street } : {}),
      ...(!filled(facts.location) && filled(b.address?.zipCode) ? { postalCode: b.address!.zipCode } : {}),
      ...(country ? { addressCountry: country } : {}),
    },
  };
  const types = employmentTypes(facts.employmentType);
  const salary = facts.salaryMin || facts.salaryMax
    ? {
        baseSalary: {
          "@type": "MonetaryAmount",
          currency: "EUR",
          value: {
            "@type": "QuantitativeValue",
            ...(facts.salaryMin ? { minValue: facts.salaryMin } : {}),
            ...(facts.salaryMax ? { maxValue: facts.salaryMax } : {}),
            ...(facts.salaryMin && !facts.salaryMax ? { value: facts.salaryMin } : {}),
            unitText: facts.salaryPeriod ?? "MONTH",
          },
        },
      }
    : {};
  return serialise({
    "@type":            "JobPosting",
    title:              facts.title,
    description:        facts.descriptionHtml || facts.title,
    ...(filled(facts.datePosted) ? { datePosted: facts.datePosted } : {}),
    ...(filled(facts.validThrough) ? { validThrough: facts.validThrough } : {}),
    ...(types.length ? { employmentType: types.length === 1 ? types[0] : types } : {}),
    hiringOrganization: org,
    jobLocation:        place,
    url:                absoluteUrl(facts.path, origin),
    directApply:        false,
    ...salary,
  });
}
