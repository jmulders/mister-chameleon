/**
 * Maakindustrie: precisie-onderdelen. The sector starter built for the Korvex
 * demo (owner, 9 Dec 2026: a demo site for a fictional B2B manufacturer, built
 * through the setup steps like frissel-test).
 *
 * A maker of precision parts for machine builders: CNC machining, sheet metal,
 * assembly and engineering, selling to technical buyers across Europe and
 * recruiting production staff. What it brings besides pages:
 *
 *   - 29 adaptive blocks (manufacturing-parts.data.ts): the home page's hero,
 *     features, quotes and closer with 6 variants each, Werken bij with 3 to 4,
 *     a hero for every other page, and four notifications. Images point at
 *     {{cms}}/assets/…; applying the starter puts in the tenant's CMS host.
 *   - 16 rules on the three axes. Profile: known customer, country and
 *     language, sector. Events: what the visitor came in on, and a hot lead
 *     from scoring. Time: outside working hours. Four candidate audiences on
 *     Werken bij (evening, job site, social, region).
 *   - A segment per audience (same conditions as its rule), 6 interests,
 *     scoring for the conversion pages and two sequences.
 *
 * The copy is the Korvex demo copy (a fictional company): replace the name and
 * the numbers for a real client.
 */

import type { Blueprint } from "../blueprint-types";
import data from "./manufacturing-parts.data";

type Data = { blocks: NonNullable<Blueprint["adaptiveBlocks"]>; rules: (Blueprint["rules"][number] & { id?: string })[] };
const { blocks, rules } = data as unknown as Data;

/** The condition of one of the Korvex rules, by its id. */
function conditionOf(id: string): Record<string, unknown> {
  const rule = rules.find((r) => r.id === id) as { condition?: Record<string, unknown> } | undefined;
  if (!rule?.condition) throw new Error(`manufacturing-parts: no rule ${id}`);
  return rule.condition;
}

export const manufacturingPartsBlueprint: Blueprint = {
  key:         "manufacturing_parts",
  name:        "Maakindustrie: precisie-onderdelen",
  description: "Producent van precisie-onderdelen voor machinebouwers: technische inkopers, prijsvergelijkers, bestaande klanten, maatwerk, sectoren, buitenland en werven van vakmensen.",
  industry:    "manufacturing",
  longDescription:
    "Gebouwd op de Korvex-demo. Hero, aanbod, citaten en afsluiter op de homepage met varianten voor de technische inkoper, de prijsvergelijker, " +
    "de bestaande klant, de maatwerkzoeker, vier sectoren en buitenlandse bezoekers (Engels en Duits), plus vier kandidaatdoelgroepen voor Werken bij. " +
    "Regels op profiel, gebeurtenissen en tijd, met segmenten, interesses, scoring en reeksen voor dezelfde doelgroepen.",
  tags: ["maakindustrie", "precisie", "cnc", "plaatwerk", "machinebouw", "b2b", "werken bij"],

  pages: [
    { slug: "/",                     title: "Home",                 blocks: [{ type: "hero" }, { type: "features" }, { type: "stats" }, { type: "testimonials" }, { type: "cta" }] },
    { slug: "/wat-we-maken",         title: "Wat we maken",         blocks: [{ type: "hero" }, { type: "features" }] },
    { slug: "/cnc-verspaning",       title: "CNC-verspaning",       blocks: [{ type: "hero" }, { type: "features" }] },
    { slug: "/engineering",          title: "Engineering en maatwerk", blocks: [{ type: "hero" }, { type: "features" }] },
    { slug: "/kwaliteit",            title: "Kwaliteit",            blocks: [{ type: "hero" }, { type: "features" }, { type: "faq" }] },
    { slug: "/cases",                title: "Cases",                blocks: [{ type: "hero" }] },
    { slug: "/kennisbank",           title: "Kennisbank",           blocks: [{ type: "hero" }] },
    { slug: "/werken-bij",           title: "Werken bij",           blocks: [{ type: "hero" }, { type: "testimonials" }, { type: "cta" }] },
    { slug: "/contact",              title: "Contact",              blocks: [{ type: "hero" }, { type: "form" }] },
    { slug: "/offerte-aanvragen",    title: "Offerte aanvragen",    blocks: [{ type: "hero" }, { type: "form" }] },
    { slug: "/technisch-gesprek",    title: "Technisch gesprek",    blocks: [{ type: "hero" }, { type: "form" }] },
    { slug: "/productie-bezoeken",   title: "Productie bezoeken",   blocks: [{ type: "hero" }, { type: "form" }] },
    { slug: "/berekening-aanvragen", title: "Berekening aanvragen", blocks: [{ type: "hero" }, { type: "form" }] },
    { slug: "/proefserie",           title: "Proefserie",           blocks: [{ type: "hero" }, { type: "form" }] },
  ],

  // The Korvex rules as they run; ids are replaced by manufacturing_parts_rule_<n> on apply.
  rules: rules.map((r) => {
    const copy = { ...r };
    delete copy.id;
    return copy;
  }),

  adaptiveBlocks: blocks,

  // The segments use the same conditions as the rules, so a segment and its
  // rule always agree on who belongs.
  segments: [
    { key: "technische-inkoper", label: "Technische inkoper",   description: "Zoekt op techniek, materiaal of specificatie.",                    criteria: conditionOf("korvex.technisch") },
    { key: "prijsvergelijker",   label: "Prijsvergelijker",     description: "Komt binnen op prijs, kosten of vergelijking.",                      criteria: conditionOf("korvex.prijs") },
    { key: "bestaande-klant",    label: "Bestaande klant",      description: "Klant in het CRM, of herkend als terugkerende bezoeker.",            criteria: conditionOf("korvex.bestaande_klant") },
    { key: "maatwerkzoeker",     label: "Maatwerkzoeker",       description: "Zoekt co-engineering, een prototype of maatwerk.",                    criteria: conditionOf("korvex.maatwerk") },
    { key: "buitenland",         label: "Buitenlandse bezoeker", description: "Van buiten Nederland en België, of een browser zonder Nederlands.", criteria: conditionOf("korvex.internationaal") },
    { key: "duitstalig",         label: "Duitstalige bezoeker", description: "Uit Duitsland, Oostenrijk of Zwitserland.",                           criteria: conditionOf("korvex.duits") },
    { key: "warme-lead",         label: "Warme lead",           description: "Hoge leadscore uit de scoring.",                                      criteria: conditionOf("korvex.warm") },
    { key: "kandidaat-vakman",   label: "Kandidaat-vakman",     description: "Kijkt bij Werken bij.",                                               criteria: { type: "field", field: "pathname", operator: "contains", value: "/werken-bij" } },
  ],

  interests: [
    { key: "cnc-verspaning", name: "CNC-verspaning", description: "Frezen, draaien, toleranties.",
      tags: [{ keyword: "cnc", weight: 3 }, { keyword: "frezen", weight: 3 }, { keyword: "draaien", weight: 2.5 }, { keyword: "tolerantie", weight: 2 }] },
    { key: "plaatwerk", name: "Plaatbewerking", description: "Lasersnijden, kanten, lassen.",
      tags: [{ keyword: "plaatwerk", weight: 3 }, { keyword: "laser", weight: 2.5 }, { keyword: "kanten", weight: 2.5 }, { keyword: "lassen", weight: 2 }] },
    { key: "assemblage", name: "Assemblage", description: "Subassemblages en modules.",
      tags: [{ keyword: "assemblage", weight: 3 }, { keyword: "module", weight: 2 }, { keyword: "montage", weight: 2 }] },
    { key: "engineering-maatwerk", name: "Engineering en maatwerk", description: "Co-engineering, prototypes, maakbaarheid.",
      tags: [{ keyword: "engineering", weight: 3 }, { keyword: "prototype", weight: 3 }, { keyword: "maatwerk", weight: 3 }, { keyword: "ontwerp", weight: 1.5 }] },
    { key: "kwaliteit-certificering", name: "Kwaliteit en certificering", description: "ISO 9001, ISO 13485, meetrapporten.",
      tags: [{ keyword: "iso", weight: 2.5 }, { keyword: "kwaliteit", weight: 2.5 }, { keyword: "meetrapport", weight: 3 }, { keyword: "certificaat", weight: 2 }] },
    { key: "werken-in-productie", name: "Werken in de productie", description: "Vacatures, leer-werktraject, carrière.",
      tags: [{ keyword: "vacature", weight: 3 }, { keyword: "operator", weight: 2.5 }, { keyword: "solliciteren", weight: 3 }, { keyword: "verspaner", weight: 2.5 }] },
  ],

  scoringRules: [
    { key: "offerte_view",    label: "Offerte aanvragen bekeken",    event_type: "page_view", event_value: "/offerte-aanvragen",    score: 40, decay_profile: "standard", priority: 10 },
    { key: "berekening_view", label: "Berekening aanvragen bekeken", event_type: "page_view", event_value: "/berekening-aanvragen", score: 35, decay_profile: "standard", priority: 10 },
    { key: "technisch_view",  label: "Technisch gesprek bekeken",    event_type: "page_view", event_value: "/technisch-gesprek",    score: 35, decay_profile: "standard", priority: 10 },
    { key: "bezoek_view",     label: "Productie bezoeken bekeken",   event_type: "page_view", event_value: "/productie-bezoeken",   score: 30, decay_profile: "standard", priority: 20 },
    { key: "kwaliteit_view",  label: "Kwaliteit bekeken",            event_type: "page_view", event_value: "/kwaliteit",            score: 15, decay_profile: "standard", priority: 30 },
    { key: "engineering_view", label: "Engineering bekeken",         event_type: "page_view", event_value: "/engineering",          score: 15, decay_profile: "standard", priority: 30 },
    { key: "cases_view",      label: "Cases bekeken",                event_type: "page_view", event_value: "/cases",                score: 10, decay_profile: "standard", priority: 40 },
    { key: "form_submit",     label: "Formulier verstuurd",          event_type: "form_submit", event_value: null,                  score: 60, decay_profile: "slow",     priority: 5 },
  ],

  sequencePatterns: [
    { slug: "techniek-kwaliteit-offerte", label: "Techniek, dan kwaliteit, dan offerte", max_gap_minutes: 120, score: 35,
      sequence: [{ event_type: "page_view", event_value: "/cnc-verspaning" }, { event_type: "page_view", event_value: "/kwaliteit" }, { event_type: "page_view", event_value: "/offerte-aanvragen" }] },
    { slug: "case-berekening", label: "Cases, dan berekening", max_gap_minutes: 120, score: 30,
      sequence: [{ event_type: "page_view", event_value: "/cases" }, { event_type: "page_view", event_value: "/berekening-aanvragen" }] },
  ],
};
