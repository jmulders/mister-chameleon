/**
 * Candidate motivation for the werken-bij blueprint: one page, one hero, one
 * proof block and one rule per motivation (interest-profiles/motivation.ts).
 *
 * The copy is a neutral starting point in "je"-form. It makes no claims about
 * the employer (no numbers, no promises): every proof item points to the page
 * where the employer states its own facts. Replace it per client.
 */

import type { BlueprintPage } from "../blueprint-types";
import type { StoredRule } from "@/decision/rules/stored-rule";
import { MOTIVATION_CATALOG } from "@/interest-profiles/motivation-catalog";
import type { MotivationKey } from "@/interest-profiles/motivation";

export interface MotivationVariantSet {
  motivation: MotivationKey;
  slug:       string;
  pageTitle:  string;
  hero:       { key: string; label: string; content: Record<string, unknown> };
  proof:      { key: string; label: string; content: Record<string, unknown> };
}

const browse = { href: "/vacatures", label: "Bekijk vacatures" };

function meta(label: string, audience: string) {
  return {
    decisionLabel: label,
    intendedAudience: audience,
    intentLevel: "consideration",
    funnelStages: ["consideration"],
    bestForSources: ["google", "linkedin", "direct", "unknown"],
    tone: "credibility",
    primaryGoal: "Laat zien wat voor deze kandidaat telt en leid naar de vacatures.",
  };
}

export const MOTIVATION_VARIANTS: readonly MotivationVariantSet[] = [
  {
    motivation: "motivation_vakidioot", slug: "/vakmanschap", pageTitle: "Het vak",
    hero: { key: "hero_careers_motivation_vakidioot", label: "Careers. Drijfveer vakidioot", content: {
      tag: "Het vak staat voorop", title: "Werk waarin je vakmanschap telt",
      subtitle: "Lees met welke technieken en projecten je aan de slag gaat en hoe we samen het niveau hoog houden.",
      ctas: [browse, { href: "/vakmanschap", label: "Lees over het werk" }],
      decisionMeta: meta("Careers drijfveer vakidioot", "Kandidaten die vooral lezen over het vak zelf"),
    } },
    proof: { key: "proof_careers_motivation_vakidioot", label: "Careers. Bewijs vakidioot", content: {
      tag: "Het werk", title: "Wat je hier echt doet", ctas: [],
      items: [
        { title: "Met welke techniek werk je?", text: "Op de pagina over het vak staat met welke technieken en gereedschappen je werkt." },
        { title: "Aan wat voor projecten?", text: "Je leest er voorbeelden van het werk dat je collega's nu doen." },
        { title: "Hoe blijf je scherp?", text: "En hoe je je vak bijhoudt, met certificeringen en kennisdelen." },
      ],
      decisionMeta: meta("Careers bewijs vakidioot", "Kandidaten die vooral lezen over het vak zelf"),
    } },
  },
  {
    motivation: "motivation_zekerheid", slug: "/zekerheid", pageTitle: "Zekerheid",
    hero: { key: "hero_careers_motivation_zekerheid", label: "Careers. Drijfveer zekerheidszoeker", content: {
      tag: "Zekerheid", title: "Weet waar je aan toe bent",
      subtitle: "Lees wat voor contract je krijgt, wie onze vaste klanten zijn en hoe we er financieel voor staan.",
      ctas: [browse, { href: "/zekerheid", label: "Lees over zekerheid" }],
      decisionMeta: meta("Careers drijfveer zekerheidszoeker", "Kandidaten die zoeken naar een stabiele werkgever"),
    } },
    proof: { key: "proof_careers_motivation_zekerheid", label: "Careers. Bewijs zekerheidszoeker", content: {
      tag: "Zekerheid", title: "Duidelijkheid vooraf", ctas: [],
      items: [
        { title: "Wat voor contract krijg je?", text: "Op de pagina over zekerheid staat welk contract je krijgt en wat er na je proeftijd gebeurt." },
        { title: "Voor wie werk je?", text: "Je leest er voor welke klanten we werken en hoe lang al." },
        { title: "Hoe staan we ervoor?", text: "En wat je mag verwachten van pensioen en doorbetaling." },
      ],
      decisionMeta: meta("Careers bewijs zekerheidszoeker", "Kandidaten die zoeken naar een stabiele werkgever"),
    } },
  },
  {
    motivation: "motivation_parttime", slug: "/parttime", pageTitle: "Parttime en flexibel",
    hero: { key: "hero_careers_motivation_parttime", label: "Careers. Drijfveer parttimer", content: {
      tag: "Werk dat past bij je leven", title: "Werk naast je andere plannen",
      subtitle: "Lees hoeveel uur je kunt werken, hoe flexibel je tijden zijn en hoe ver je moet reizen.",
      ctas: [browse, { href: "/parttime", label: "Lees over parttime werken" }],
      decisionMeta: meta("Careers drijfveer parttimer", "Kandidaten die zoeken naar parttime en flexibel werk"),
    } },
    proof: { key: "proof_careers_motivation_parttime", label: "Careers. Bewijs parttimer", content: {
      tag: "Flexibel werken", title: "Zo combineer je werk met de rest", ctas: [],
      items: [
        { title: "Hoeveel uur?", text: "Op de pagina over parttime werken staat welke functies je in deeltijd kunt doen." },
        { title: "Wanneer en waar?", text: "Je leest er hoe flexibel je tijden zijn en of je thuis kunt werken." },
        { title: "En je reistijd?", text: "Plus waar we zitten en wat we doen aan kinderopvang en reiskosten." },
      ],
      decisionMeta: meta("Careers bewijs parttimer", "Kandidaten die zoeken naar parttime en flexibel werk"),
    } },
  },
  {
    motivation: "motivation_voorwaarden", slug: "/arbeidsvoorwaarden", pageTitle: "Arbeidsvoorwaarden",
    hero: { key: "hero_careers_motivation_voorwaarden", label: "Careers. Drijfveer materialist", content: {
      tag: "Arbeidsvoorwaarden", title: "Zie meteen wat je verdient",
      subtitle: "Lees wat je salaris is, welke regelingen je krijgt en wat er verder bij je baan hoort.",
      ctas: [browse, { href: "/arbeidsvoorwaarden", label: "Bekijk de arbeidsvoorwaarden" }],
      decisionMeta: meta("Careers drijfveer materialist", "Kandidaten die vooral lezen over salaris en voorwaarden"),
    } },
    proof: { key: "proof_careers_motivation_voorwaarden", label: "Careers. Bewijs materialist", content: {
      tag: "Arbeidsvoorwaarden", title: "Geen verrassingen achteraf", ctas: [],
      items: [
        { title: "Wat verdien je?", text: "Op de pagina over arbeidsvoorwaarden staat de salarisrange per functie." },
        { title: "Wat krijg je erbij?", text: "Je leest er welke vergoedingen en regelingen je krijgt." },
        { title: "Hoe groeit je salaris?", text: "En hoe je salaris meegroeit met je ervaring." },
      ],
      decisionMeta: meta("Careers bewijs materialist", "Kandidaten die vooral lezen over salaris en voorwaarden"),
    } },
  },
  {
    motivation: "motivation_carriere", slug: "/groeien", pageTitle: "Groeien",
    hero: { key: "hero_careers_motivation_carriere", label: "Careers. Drijfveer carrièretijger", content: {
      tag: "Groeien", title: "Kijk verder dan je eerste functie",
      subtitle: "Lees welke groeipaden er zijn, hoe we je ontwikkeling begeleiden en waar je over een paar jaar kunt staan.",
      ctas: [browse, { href: "/groeien", label: "Bekijk de groeipaden" }],
      decisionMeta: meta("Careers drijfveer carrièretijger", "Kandidaten die zoeken naar groei en ontwikkeling"),
    } },
    proof: { key: "proof_careers_motivation_carriere", label: "Careers. Bewijs carrièretijger", content: {
      tag: "Ontwikkeling", title: "Je groei is geen toeval", ctas: [],
      items: [
        { title: "Welke kant kun je op?", text: "Op de pagina over groeien staan de groeipaden per vakgebied." },
        { title: "Wie helpt je?", text: "Je leest er hoe begeleiding en opleiding geregeld zijn." },
        { title: "Hoe snel?", text: "En hoe je voortgang wordt besproken en beloond." },
      ],
      decisionMeta: meta("Careers bewijs carrièretijger", "Kandidaten die zoeken naar groei en ontwikkeling"),
    } },
  },
  {
    motivation: "motivation_starter", slug: "/starters", pageTitle: "Starters",
    hero: { key: "hero_careers_motivation_starter", label: "Careers. Drijfveer starter", content: {
      tag: "Starters", title: "Begin je loopbaan hier",
      subtitle: "Lees welke startersfuncties, stages en traineeships er zijn en hoe we je begeleiden in je eerste maanden.",
      ctas: [browse, { href: "/starters", label: "Bekijk wat je als starter kunt" }],
      decisionMeta: meta("Careers drijfveer starter", "Kandidaten aan het begin van hun loopbaan"),
    } },
    proof: { key: "proof_careers_motivation_starter", label: "Careers. Bewijs starter", content: {
      tag: "Starten", title: "Zo begin je bij ons", ctas: [],
      items: [
        { title: "Wat kun je als starter?", text: "Op de pagina voor starters staan de startersfuncties, stages en traineeships." },
        { title: "Wie begeleidt je?", text: "Je leest er hoe je wordt ingewerkt en wie je helpt." },
        { title: "En daarna?", text: "En hoe je na je start verder kunt groeien." },
      ],
      decisionMeta: meta("Careers bewijs starter", "Kandidaten aan het begin van hun loopbaan"),
    } },
  },
];

const keywordsOf = (key: string) =>
  (MOTIVATION_CATALOG.find((p) => p.key === key)?.tags ?? []).map((t) => t.keyword);

/** One page per motivation; its keywords are what lets the profile score. */
export const MOTIVATION_PAGES: BlueprintPage[] = MOTIVATION_VARIANTS.map((v) => ({
  slug:  v.slug,
  title: v.pageTitle,
  blocks: [
    { type: "hero", note: `Adaptief hero-blok. Zet bij deze pagina de trefwoorden (metaKeywords): ${keywordsOf(v.motivation).join(", ")}.` },
    { type: "textSection", note: "De feiten van de werkgever over dit onderwerp. Alleen wat klopt, liefst concreet." },
    { type: "ctaSection", note: "Adaptief CTA-blok naar de vacatures." },
  ],
}));

/** Minimum share of the motivation signal before its version is shown. */
export const MOTIVATION_MIN_SHARE = 0.4;

/**
 * Rules 24 to 29: after drop-off (10) and high intent (20), before job detail
 * (30), so a clear motivation shapes the message for anyone still exploring.
 * The five first motivations keep 25 to 29; the starter (added later) is 24.
 */
export const MOTIVATION_RULES: Omit<StoredRule, "id">[] = MOTIVATION_VARIANTS.map((v, i) => ({
  priority: i < 5 ? 25 + i : 24,
  label:    `Drijfveer ${v.pageTitle.toLowerCase()} → eigen kop en bewijs`,
  reason:   `De kandidaat las vooral over ${v.pageTitle.toLowerCase()}. Laat zien wat daarover te vertellen is.`,
  condition: {
    type:  "group",
    logic: "and",
    conditions: [
      { type: "field", field: "interestMotivation",      operator: "equals",                value: v.motivation },
      { type: "field", field: "interestMotivationShare", operator: "greater_than_or_equal", value: MOTIVATION_MIN_SHARE },
    ],
  },
  plan: { heroKey: v.hero.key, proofKey: v.proof.key, ctaKey: "cta_careers_browse" },
})) as Omit<StoredRule, "id">[];
