/**
 * Koel- en klimaattechniek: the sector starter built from the Frissel demo
 * (owner, 9 Dec 2026: "een starter kunnen kiezen waarin de rules, interesses,
 * segmenten etc zijn opgenomen voor een bedrijf in de sector van frissel").
 *
 * An installation company for cooling, air conditioning and heat pumps that
 * serves business premises, retail and the food industry, and recruits
 * technicians. What it brings besides pages:
 *
 *   - 25 adaptive blocks with their variants per audience (heroes of every
 *     page, the home page's services, quotes and closer, Werken bij, and four
 *     notifications), in climate-installer.data.json. Images point at
 *     {{cms}}/assets/…; applying the starter puts in the tenant's CMS host.
 *   - 10 rules: urgent breakdowns, planned maintenance, sustainability, food
 *     industry, out of office hours, small business, and four candidate
 *     audiences on Werken bij.
 *   - 7 segments and 6 interests for the same audiences, so the rules,
 *     targeting and reports speak one language.
 *   - Scoring for the pages that signal a request, and two sequences.
 *
 * The copy is Frissel's demo copy (a fictional company): replace the name and
 * the numbers for a real client.
 */

import type { Blueprint } from "../blueprint-types";
import data from "./climate-installer.data";

type Data = { blocks: NonNullable<Blueprint["adaptiveBlocks"]>; rules: (Blueprint["rules"][number] & { id?: string })[] };
const { blocks, rules } = data as unknown as Data;

const field = (f: string, operator: string, value: unknown) => ({ type: "field", field: f, operator, value });

/** The condition of one of the Frissel rules, by its original id. */
function conditionOf(id: string): Record<string, unknown> {
  const rule = rules.find((r) => r.id === id) as { condition?: Record<string, unknown> } | undefined;
  if (!rule?.condition) throw new Error(`climate-installer: no rule ${id}`);
  return rule.condition;
}

export const climateInstallerBlueprint: Blueprint = {
  key:         "climate_installer",
  name:        "Koel- en klimaattechniek",
  description: "Installatiebedrijf voor koeling, airco en warmtepompen: storingen, onderhoud, verduurzaming, foodklanten en werven van monteurs.",
  industry:    "installation_services",
  longDescription:
    "Gebouwd op de Frissel-demo. Hero's per pagina met varianten voor spoed, beheer, verduurzaming, food, MKB en buiten kantooruren, " +
    "plus vier kandidaatdoelgroepen voor Werken bij. Met segmenten, interesses, scoring en reeksen voor dezelfde doelgroepen.",
  tags: ["installatie", "koeltechniek", "klimaat", "warmtepomp", "storingsdienst", "werken bij"],

  pages: [
    { slug: "/",                    title: "Home",                blocks: [{ type: "hero" }, { type: "features" }, { type: "stats" }, { type: "testimonials" }, { type: "cta" }] },
    { slug: "/diensten",            title: "Diensten",            blocks: [{ type: "hero" }, { type: "features" }] },
    { slug: "/storingsdienst",      title: "Storingsdienst",      blocks: [{ type: "hero" }, { type: "features" }] },
    { slug: "/onderhoud",           title: "Onderhoud",           blocks: [{ type: "hero" }, { type: "features" }, { type: "faq" }] },
    { slug: "/verduurzaming",       title: "Verduurzaming",       blocks: [{ type: "hero" }, { type: "features" }] },
    { slug: "/cases",               title: "Cases",               blocks: [{ type: "hero" }] },
    { slug: "/werken-bij",          title: "Werken bij",          blocks: [{ type: "hero" }, { type: "testimonials" }, { type: "cta" }] },
    { slug: "/contact",             title: "Contact",             blocks: [{ type: "hero" }, { type: "form" }] },
    { slug: "/inspectie-aanvragen", title: "Inspectie aanvragen", blocks: [{ type: "hero" }, { type: "form" }] },
  ],

  // The Frissel rules as they run; ids are replaced by climate_installer_rule_<n> on apply.
  rules: rules.map((r) => {
    const copy = { ...r };
    delete copy.id;
    return copy;
  }),

  adaptiveBlocks: blocks,

  // The segments use the same conditions as the rules, so a segment and its
  // rule always agree on who belongs.
  segments: [
    { key: "spoedzoeker",          label: "Spoedzoeker",                  description: "Zoekt hulp bij een storing in koeling of airco.",            criteria: conditionOf("frissel.spoed") },
    { key: "planmatige-beheerder", label: "Planmatige beheerder",         description: "Facilitair of vastgoedbeheer dat onderhoud en keuringen plant.", criteria: conditionOf("frissel.beheer") },
    { key: "verduurzamer",         label: "Verduurzamer",                 description: "Wil van het gas af of energie besparen.",                     criteria: conditionOf("frissel.duurzaam") },
    { key: "foodklant",            label: "Foodklant",                    description: "Voedselindustrie, groothandel of koel- en vrieshuis.",          criteria: conditionOf("frissel.food") },
    { key: "mkb-opdrachtgever",    label: "Eenmalige opdrachtgever (MKB)", description: "Klein bedrijf.",                                             criteria: conditionOf("frissel.mkb") },
    { key: "buiten-kantooruren",   label: "Buiten kantooruren",           description: "Bezoek in de avond of het weekend, niet op Werken bij.",       criteria: conditionOf("frissel.buiten_kantoor") },
    { key: "kandidaat-monteur",    label: "Kandidaat-monteur",            description: "Kijkt bij Werken bij.",                                       criteria: field("pathname", "contains", "/werken-bij") },
  ],

  interests: [
    { key: "koeling", name: "Koeling", description: "Koel- en vriescellen, bedrijfskoeling.",
      tags: [{ keyword: "koeling", weight: 3 }, { keyword: "koelcel", weight: 3 }, { keyword: "vriescel", weight: 3 }, { keyword: "co2", weight: 1.5 }] },
    { key: "airco-klimaat", name: "Airco en klimaat", description: "Klimaatbeheersing in kantoren en winkels.",
      tags: [{ keyword: "airco", weight: 3 }, { keyword: "klimaat", weight: 2 }, { keyword: "ventilatie", weight: 1.5 }] },
    { key: "warmtepomp", name: "Warmtepomp en verduurzaming", description: "Van het gas af, energie besparen.",
      tags: [{ keyword: "warmtepomp", weight: 3 }, { keyword: "verduurzaming", weight: 2.5 }, { keyword: "energie", weight: 1.5 }] },
    { key: "onderhoud-keuring", name: "Onderhoud en keuringen", description: "Periodiek onderhoud, F-gassenkeuring.",
      tags: [{ keyword: "onderhoud", weight: 3 }, { keyword: "keuring", weight: 2.5 }, { keyword: "f-gassen", weight: 2 }] },
    { key: "storingsdienst", name: "Storingsdienst", description: "Hulp bij een storing, dag en nacht.",
      tags: [{ keyword: "storing", weight: 3 }, { keyword: "spoed", weight: 2.5 }, { keyword: "storingsdienst", weight: 3 }] },
    { key: "werken-als-monteur", name: "Werken als monteur", description: "Vacatures, leer-werktraject, carrière.",
      tags: [{ keyword: "vacature", weight: 3 }, { keyword: "monteur", weight: 2.5 }, { keyword: "solliciteren", weight: 3 }] },
  ],

  scoringRules: [
    { key: "inspectie_view", label: "Inspectie aanvragen bekeken", event_type: "page_view", event_value: "/inspectie-aanvragen", score: 40, decay_profile: "standard", priority: 10 },
    { key: "contact_view",   label: "Contactpagina bekeken",       event_type: "page_view", event_value: "/contact",             score: 25, decay_profile: "standard", priority: 20 },
    { key: "storing_view",   label: "Storingsdienst bekeken",      event_type: "page_view", event_value: "/storingsdienst",      score: 30, decay_profile: "fast",     priority: 20 },
    { key: "onderhoud_view", label: "Onderhoud bekeken",           event_type: "page_view", event_value: "/onderhoud",           score: 15, decay_profile: "standard", priority: 30 },
    { key: "duurzaam_view",  label: "Verduurzaming bekeken",       event_type: "page_view", event_value: "/verduurzaming",       score: 15, decay_profile: "standard", priority: 30 },
    { key: "cases_view",     label: "Cases bekeken",               event_type: "page_view", event_value: "/cases",               score: 10, decay_profile: "standard", priority: 40 },
    { key: "form_submit",    label: "Formulier verstuurd",         event_type: "form_submit", event_value: null,                 score: 60, decay_profile: "slow",     priority: 5 },
  ],

  sequencePatterns: [
    { slug: "dienst-case-contact", label: "Dienst, dan case, dan contact", max_gap_minutes: 120, score: 30,
      sequence: [{ event_type: "page_view", page_category: "service" }, { event_type: "page_view", event_value: "/cases" }, { event_type: "page_view", event_value: "/contact" }] },
    { slug: "storing-direct", label: "Storingsdienst, dan bellen of formulier", max_gap_minutes: 30, score: 40,
      sequence: [{ event_type: "page_view", event_value: "/storingsdienst" }, { event_type: "cta_click" }] },
  ],
};
