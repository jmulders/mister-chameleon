/**
 * lib/site-builder/sitemap/vocabulary.ts
 *
 * The words a sitemap may use for blocks, collections, forms, modules and
 * menus, in Dutch or English, mapped to what the CMS and the platform call
 * them. The Statamic set handles themselves (`feature_grid`) are accepted too.
 */

import { FUNCTIONALITY_MODULES } from "@/page-config/functionality-modules";

/** A block word → the Statamic set handle (and a fixed target where the word implies one). */
export const BLOCK_WORDS: Readonly<Record<string, { type: string; target?: string }>> = {
  hero:            { type: "context_slot", target: "hero" },
  // An adaptive block on another place than the hero: [adaptief:cta blok=cta_page_home].
  adaptief:        { type: "context_slot", target: "adaptive" },
  adaptive:        { type: "context_slot", target: "adaptive" },
  banner:          { type: "context_slot", target: "hero" },
  text:            { type: "text_section" },
  tekst:           { type: "text_section" },
  richtext:        { type: "rich_text" },
  "rich-text":     { type: "rich_text" },
  "text+image":    { type: "image" },
  "tekst+beeld":   { type: "image" },
  "tekst+foto":    { type: "image" },
  image:           { type: "image" },
  beeld:           { type: "image" },
  foto:            { type: "image" },
  video:           { type: "video" },
  quote:           { type: "quote_block" },
  citaat:          { type: "quote_block" },
  testimonials:    { type: "testimonial_section" },
  referenties:     { type: "testimonial_section" },
  reviews:         { type: "testimonial_section" },
  logos:           { type: "logo_strip" },
  logo:            { type: "logo_strip" },
  stats:           { type: "stats" },
  cijfers:         { type: "stats" },
  features:        { type: "feature_grid" },
  usps:            { type: "feature_grid" },
  diensten:        { type: "feature_grid" },
  faq:             { type: "faq_section" },
  vragen:          { type: "faq_section" },
  team:            { type: "team_section" },
  steps:           { type: "process_steps" },
  stappen:         { type: "process_steps" },
  werkwijze:       { type: "process_steps" },
  timeline:        { type: "timeline" },
  tijdlijn:        { type: "timeline" },
  geschiedenis:    { type: "timeline" },
  cta:             { type: "cta_section" },
  afsluiter:       { type: "cta_section" },
  form:            { type: "form_section" },
  formulier:       { type: "form_section" },
  contact:         { type: "contact_section" },
  listing:         { type: "collection_listing" },
  lijst:           { type: "collection_listing" },
  overzicht:       { type: "collection_listing" },
  related:         { type: "related_content" },
  gerelateerd:     { type: "related_content" },
  prijzen:         { type: "pricing_section" },
  pricing:         { type: "pricing_section" },
  pakketten:       { type: "pricing_section" },
  tarieven:        { type: "pricing_section" },
  // "listing" is the collection listing; the photo and video slider is
  // the listing set, reached by these words.
  galerij:         { type: "listing" },
  gallery:         { type: "listing" },
  slider:          { type: "listing" },
  "zwevend-contact": { type: "floating_contact" },
};

/** The Statamic set handles of mc_page_blocks, accepted as written. */
export const STATAMIC_SETS: readonly string[] = [
  "context_slot", "text_section", "rich_text", "image", "video", "quote_block",
  "testimonial_section", "logo_strip", "stats", "feature_grid", "faq_section",
  "team_section", "process_steps", "timeline", "cta_section", "form_section",
  "contact_section", "floating_contact", "collection_listing", "listing", "related_content",
  "pricing_section",
];

/** The place of an adaptive block → the context slot type. */
export const SLOT_WORDS: Readonly<Record<string, string>> = {
  hero: "hero",
  features: "feature", feature: "feature", usps: "feature", diensten: "feature",
  testimonials: "proof", proof: "proof", citaten: "proof", referenties: "proof", reviews: "proof",
  cta: "cta", afsluiter: "cta",
  notification: "notification", melding: "notification",
};

/** Hero styles → the hero layout variant of the page's hero block. */
export const HERO_STYLES: Readonly<Record<string, string>> = {
  banner:     "hero_page_banner",
  pagina:     "hero_page_banner",
  page:       "hero_page_banner",
  video:      "hero_background",
  background: "hero_background",
  achtergrond: "hero_background",
  foto:       "hero_background",
  split:      "hero_split",
  default:    "hero_default",
  standaard:  "hero_default",
};

/** Collection words for a listing → the Statamic collection handle. */
export const COLLECTION_WORDS: Readonly<Record<string, string>> = {
  vacatures: "vacancies", vacancies: "vacancies", jobs: "vacancies",
  cases: "case_studies", projecten: "case_studies", case_studies: "case_studies", referenties: "case_studies",
  blog: "blog", nieuws: "blog", news: "blog", artikelen: "blog",
  team: "team_members", medewerkers: "team_members", team_members: "team_members",
  events: "events", evenementen: "events",
};

/** Form words → the form handle the template ships. */
export const FORM_WORDS: Readonly<Record<string, string>> = {
  contact: "contact", contactformulier: "contact",
  afspraak: "appointment", appointment: "appointment", afspraken: "appointment",
  sollicitatie: "application", solliciteren: "application", application: "application",
  offerte: "contact", terugbellen: "contact", nieuwsbrief: "newsletter", newsletter: "newsletter",
};

/** Module words (Dutch and English) → the functionality module key. */
export const MODULE_WORDS: Readonly<Record<string, string>> = {
  ...Object.fromEntries(FUNCTIONALITY_MODULES.map((m) => [m.key, m.key])),
  afspraken: "appointment_booking", afspraak: "appointment_booking", booking: "appointment_booking",
  winkelwagen: "cart_checkout", webshop: "cart_checkout", shop: "cart_checkout", checkout: "cart_checkout",
  vacatures: "vacancy_apply", solliciteren: "vacancy_apply", sollicitatie: "vacancy_apply",
  contactformulier: "contact_forms", formulieren: "contact_forms", contact: "contact_forms",
  kaart: "google_maps", maps: "google_maps", routekaart: "google_maps",
  zoeken: "site_search", search: "site_search", zoekfunctie: "site_search",
  blog: "blog_news", nieuws: "blog_news", news: "blog_news",
  nieuwsbrief: "newsletter_signup", newsletter: "newsletter_signup",
  leads: "lead_capture", leadcapture: "lead_capture", download: "lead_capture",
};

/** A module a block implies, so it can be suggested when it is not named. */
export const MODULE_FOR_BLOCK: Readonly<Record<string, string>> = {
  "collection_listing:vacancies": "vacancy_apply",
  "collection_listing:blog": "blog_news",
  "form_section:appointment": "appointment_booking",
  "form_section:application": "vacancy_apply",
  "form_section:contact": "contact_forms",
  "form_section:newsletter": "newsletter_signup",
};

/** Menu words → the menu. */
export const MENU_WORDS: Readonly<Record<string, "main" | "footer" | "hidden">> = {
  main: "main", hoofdmenu: "main", menu: "main", hoofd: "main", hoofdnav: "main",
  footer: "footer", voet: "footer", voettekst: "footer",
  hidden: "hidden", verborgen: "hidden", geen: "hidden", none: "hidden", los: "hidden",
};

/** Option keys that name a media file. */
export const MEDIA_KEYS: readonly string[] = ["beeld", "foto", "image", "img", "video", "media"];
