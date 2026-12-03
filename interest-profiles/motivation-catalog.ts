/**
 * The five candidate motivation profiles (see motivation.ts) as catalog
 * entries. Kept in their own file so the werken-bij blueprint, the migration
 * and the tests share one list of keywords.
 */

import type { CatalogProfile } from "./catalog";

const careers = {
  isActive:              true,
  family:                "careers" as const,
  recommendedSiteModels: ["careers", "employer_brand"],
  defaultStatus:         "active" as const,
};

export const MOTIVATION_CATALOG: readonly CatalogProfile[] = [
  {
    key: "motivation_vakidioot", name: "Vakidioot",
    description: "Candidate reads about the work itself: the craft, technology, projects and specialisation.",
    tags: [
      { keyword: "vakmanschap", weight: 2.5 }, { keyword: "vakinhoud", weight: 2.5 }, { keyword: "techniek", weight: 2.0 },
      { keyword: "technologie", weight: 2.0 }, { keyword: "projecten", weight: 1.5 }, { keyword: "innovatie", weight: 1.5 },
      { keyword: "specialisatie", weight: 2.0 }, { keyword: "certificering", weight: 1.5 }, { keyword: "gereedschap", weight: 1.5 },
      { keyword: "tools", weight: 1.0 }, { keyword: "craftsmanship", weight: 2.0 },
    ],
    ...careers,
  },
  {
    key: "motivation_zekerheid", name: "Zekerheidszoeker",
    description: "Candidate reads about security: a stable employer, permanent contracts, long-standing clients, how long the company exists.",
    tags: [
      { keyword: "zekerheid", weight: 2.5 }, { keyword: "stabiel", weight: 2.0 }, { keyword: "vast contract", weight: 2.5 },
      { keyword: "vaste baan", weight: 2.0 }, { keyword: "vaste klanten", weight: 1.5 }, { keyword: "opgericht", weight: 1.5 },
      { keyword: "geschiedenis", weight: 1.0 }, { keyword: "financieel gezond", weight: 2.0 }, { keyword: "pensioen", weight: 1.5 },
      { keyword: "stability", weight: 2.0 },
      // What a reader opens under terms of employment (3 Dec 2026).
      { keyword: "contract", weight: 1.5 },
    ],
    ...careers,
  },
  {
    key: "motivation_parttime", name: "Parttimer",
    description: "Candidate reads about flexibility: part-time work, flexible hours, childcare, working from home, travel distance.",
    tags: [
      { keyword: "parttime", weight: 2.5 }, { keyword: "deeltijd", weight: 2.5 }, { keyword: "flexibele uren", weight: 2.5 },
      { keyword: "flexibel werken", weight: 2.0 }, { keyword: "32 uur", weight: 2.0 }, { keyword: "kinderopvang", weight: 2.0 },
      { keyword: "thuiswerken", weight: 1.5 }, { keyword: "hybride", weight: 1.0 }, { keyword: "reistijd", weight: 1.5 },
      { keyword: "reisafstand", weight: 1.5 }, { keyword: "part-time", weight: 2.5 },
      // What a reader opens under terms of employment (3 Dec 2026).
      { keyword: "ouderschapsverlof", weight: 2.5 }, { keyword: "geboorteverlof", weight: 2.5 }, { keyword: "verlof", weight: 1.5 },
    ],
    ...careers,
  },
  {
    key: "motivation_voorwaarden", name: "Materialist",
    description: "Candidate reads about pay and benefits: salary, collective agreement, bonus, car, secondary benefits.",
    tags: [
      { keyword: "salaris", weight: 2.5 }, { keyword: "loon", weight: 2.0 }, { keyword: "arbeidsvoorwaarden", weight: 2.5 },
      { keyword: "secundaire arbeidsvoorwaarden", weight: 2.5 }, { keyword: "cao", weight: 1.5 }, { keyword: "bonus", weight: 2.0 },
      { keyword: "leaseauto", weight: 2.0 }, { keyword: "auto van de zaak", weight: 2.0 }, { keyword: "reiskostenvergoeding", weight: 1.5 },
      { keyword: "dertiende maand", weight: 2.0 }, { keyword: "salary", weight: 2.0 },
      // What a reader opens under terms of employment (3 Dec 2026).
      { keyword: "vakantiedagen", weight: 2.0 }, { keyword: "laptop", weight: 1.0 }, { keyword: "telefoon", weight: 1.0 },
    ],
    ...careers,
  },
  {
    key: "motivation_carriere", name: "Carrièretijger",
    description: "Candidate reads about growth: career paths, development, training, leadership.",
    tags: [
      { keyword: "doorgroeien", weight: 2.5 }, { keyword: "groeipad", weight: 2.5 }, { keyword: "loopbaanpad", weight: 2.0 },
      { keyword: "carrière", weight: 2.0 }, { keyword: "ontwikkeling", weight: 1.5 }, { keyword: "opleiding", weight: 1.5 },
      { keyword: "opleidingsbudget", weight: 2.0 }, { keyword: "academy", weight: 1.5 },
      { keyword: "leiderschap", weight: 2.0 }, { keyword: "career path", weight: 2.0 },
      // What a reader opens under training and development (3 Dec 2026).
      { keyword: "groeipaden", weight: 2.5 }, { keyword: "begeleiding", weight: 1.5 }, { keyword: "cursus", weight: 1.5 },
    ],
    ...careers,
  },
  {
    // The sixth motivation (3 Dec 2026): someone at the start of a career.
    // "traineeship" moved here from motivation_carriere.
    key: "motivation_starter", name: "Starter",
    description: "Candidate reads about starting out: starter jobs, internships, traineeships, a first job.",
    tags: [
      { keyword: "starter", weight: 2.5 }, { keyword: "startersfunctie", weight: 2.5 }, { keyword: "stage", weight: 2.5 },
      { keyword: "stages", weight: 2.5 }, { keyword: "afstudeerstage", weight: 2.5 }, { keyword: "traineeship", weight: 2.5 },
      { keyword: "trainee", weight: 2.0 }, { keyword: "eerste baan", weight: 2.5 }, { keyword: "afgestudeerd", weight: 2.0 },
      { keyword: "junior", weight: 1.5 }, { keyword: "werkervaring", weight: 1.0 }, { keyword: "internship", weight: 2.0 },
    ],
    ...careers,
  },
];
