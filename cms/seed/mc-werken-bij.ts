/**
 * Werken bij Mister Chameleon: the motivation pages of misterchameleon.nl
 * (tenant "statamic"), published by publishWerkenBijMotivationAction.
 *
 * One overview, one page per candidate motivation (interest-profiles/
 * motivation.ts) and the application page. Every page ends at /solliciteren,
 * where the platform's application form is the conversion.
 *
 * Copy rules: "je"-form, no dashes, and nothing about working here that the
 * site does not already say (a small team, ownership, the whole customer
 * journey). Where facts are missing (salary, hours, contract) the page says
 * they are discussed in the first conversation instead of promising them.
 * The keywords of each page are what makes its motivation profile score.
 */

import { MOTIVATION_CATALOG } from "@/interest-profiles/motivation-catalog";
import type { MotivationKey } from "@/interest-profiles/motivation";

const ASSET = "https://cms.misterchameleon.nl/assets/";
const img = (file: string) => ({ alt: "", url: `${ASSET}${file}`, kind: "image" });

export const APPLY_PATH = "/solliciteren";
export const OVERVIEW_PATH = "/werken-bij-wat-telt";

export interface WerkenBijPage {
  /** Statamic entry slug; the URL is "/" + slug. */
  slug:          string;
  title:         string;
  seoDescription: string;
  metaKeywords:  string[];
  /** Page-owned hero (hero_page_*), with its banner illustration. */
  hero:          { key: string; content: Record<string, unknown> };
  /** Page-owned proof (proof_page_*): three cards with illustrations. */
  proof?:        { key: string; content: Record<string, unknown> };
  /** text_section blocks: heading + HTML body. */
  texts:         { heading: string; html: string }[];
  /** feature_grid of links (overview page). */
  links?:        { heading: string; items: { title: string; body: string; icon: string; href: string }[] };
  /** cta_section at the end. */
  cta?:          { heading: string; body: string };
  /** form_section with the application form (application page). */
  form?:         { heading: string; subtitle: string; submitLabel: string; successMessage: string };
  motivation?:   MotivationKey;
}

const applyCta = { href: APPLY_PATH, label: "Solliciteer", variant: "primary" };
const overviewCta = { href: OVERVIEW_PATH, label: "Wat telt voor jou?", variant: "secondary" };

const kw = (key: MotivationKey) => [
  ...(MOTIVATION_CATALOG.find((p) => p.key === key)?.tags ?? []).map((t) => t.keyword),
  "werken bij",
];

const endCta = {
  heading: "Klinkt dit als jouw plek?",
  body:    "Stuur ons je sollicitatie. Je hoort snel van ons, ook als er nu geen vacature openstaat die precies past.",
};

function proof(key: string, tag: string, title: string, items: [string, string, string][]) {
  return {
    key,
    content: {
      tag, title, ctas: [],
      items: items.map(([t, text, file]) => ({ title: t, text, media: img(file) })),
    },
  };
}

function banner(key: string, tag: string, title: string, subtitle: string, file: string) {
  return {
    key,
    content: {
      tag, title, subtitle,
      ctas: [applyCta, overviewCta],
      media: img(file),
      contentAlign: "left",
      layoutVariant: "hero_page_banner",
    },
  };
}

export const WERKEN_BIJ_PAGES: readonly WerkenBijPage[] = [
  // ── Overview ───────────────────────────────────────────────────────────────
  {
    slug: "werken-bij-wat-telt", title: "Wat telt voor jou?",
    seoDescription: "Wat vind jij belangrijk in je werk? Lees per onderwerp hoe het is om bij Mister Chameleon te werken.",
    metaKeywords: ["werken bij", "vacatures", "solliciteren"],
    hero: banner("hero_page_werken_bij_wat_telt", "Werken bij", "Wat telt voor jou?",
      "De een kiest een baan om het vak, de ander om de zekerheid, de uren, het salaris of de groei. Lees wat jij belangrijk vindt.",
      "mc-rond-puzzel-hoofd.svg"),
    texts: [],
    links: {
      heading: "Kies wat je wilt weten",
      items: [
        { title: "Het vak", body: "Met wat voor werk je bezig bent en hoe je je vak bijhoudt.", icon: "Wrench", href: "/werken-bij-vakmanschap" },
        { title: "Zekerheid", body: "Eerlijk over wie we zijn en wat je van ons kunt verwachten.", icon: "Shield", href: "/werken-bij-zekerheid" },
        { title: "Parttime en flexibel", body: "Hoe je je werk combineert met de rest van je leven.", icon: "Clock", href: "/werken-bij-parttime" },
        { title: "Arbeidsvoorwaarden", body: "Hoe we praten over je salaris en je regelingen.", icon: "Scale", href: "/werken-bij-arbeidsvoorwaarden" },
        { title: "Groeien", body: "Hoe je hier meer verantwoordelijkheid krijgt.", icon: "TrendingUp", href: "/werken-bij-groeien" },
      ],
    },
    cta: endCta,
  },

  // ── Vakidioot ──────────────────────────────────────────────────────────────
  {
    slug: "werken-bij-vakmanschap", title: "Het vak", motivation: "motivation_vakidioot",
    seoDescription: "Werk aan personalisatie van begin tot eind: van doelgroepen en klantreizen tot regels, teksten en meten.",
    metaKeywords: kw("motivation_vakidioot"),
    hero: banner("hero_page_werken_bij_vakmanschap", "Het vak", "Werk waarin je vakmanschap telt",
      "Bij ons houd je je bezig met een vak dat nog volop in ontwikkeling is: een website die zich aanpast aan wie er kijkt.",
      "mc-rond-regelaars-hoofd.svg"),
    texts: [{
      heading: "Van doelgroep tot meting",
      html: "<p>Ons werk begint niet bij de techniek. Het begint bij de klant en bij wat hij wil bereiken. "
          + "Samen vertalen we zijn ambities naar doelen, brengen we zijn doelgroepen in kaart en werken we ze uit tot persona's en klantreizen.</p>"
          + "<p>Daarna richten we het platform zo in dat elke bezoeker de inhoud krijgt die bij hem past. "
          + "Je bedenkt de regels die per bezoek beslissen, je schrijft de varianten en je meet met een controlegroep of het werkt. "
          + "Wat je bouwt, staat kort daarna op de site van een klant.</p>",
    }],
    proof: proof("proof_page_werken_bij_vakmanschap", "Het werk", "Waar je je in verdiept", [
      ["Regels die beslissen", "Je bepaalt welke bezoeker welke versie van een pagina ziet, op basis van wat hij leest en waar hij vandaan komt.", "mc-open-regelaars-kaart-3.svg"],
      ["Meten wat werkt", "Je vergelijkt met een controlegroep, zodat je weet of een verandering echt iets oplevert.", "mc-open-meetlint-kaart-3.svg"],
      ["Het hele plaatje", "Je werkt aan de hele klantreis, van de eerste klik tot de aanvraag.", "mc-open-puzzel-kaart-3.svg"],
    ]),
    cta: endCta,
  },

  // ── Zekerheidszoeker ───────────────────────────────────────────────────────
  {
    slug: "werken-bij-zekerheid", title: "Zekerheid", motivation: "motivation_zekerheid",
    seoDescription: "Eerlijk over zekerheid bij Mister Chameleon: wat we je wel en niet kunnen beloven, en wat je vooraf hoort.",
    metaKeywords: kw("motivation_zekerheid"),
    hero: banner("hero_page_werken_bij_zekerheid", "Zekerheid", "Weet waar je aan toe bent",
      "We zijn een jong en klein bedrijf. Dat zeggen we liever meteen. Wat we je wel bieden, is duidelijkheid.",
      "mc-rond-gebouw-hoofd.svg"),
    texts: [{
      heading: "Eerlijk over wie we zijn",
      html: "<p>We gaan je niet vertellen dat we al tientallen jaren bestaan. We zijn een jong bedrijf met een klein team, dat een nieuw soort product bouwt.</p>"
          + "<p>Zekerheid begint voor ons bij duidelijkheid. In het eerste gesprek hoor je hoe we ervoor staan, wat voor contract je krijgt en wat onze plannen zijn. "
          + "Vraag gerust door. Je moet een goede keuze kunnen maken.</p>",
    }],
    proof: proof("proof_page_werken_bij_zekerheid", "Zekerheid", "Wat je vooraf hoort", [
      ["Je contract", "Je hoort vooraf welk contract je krijgt en wat er na je proeftijd gebeurt.", "mc-open-slot-kaart-3.svg"],
      ["Hoe we ervoor staan", "We vertellen open hoe het bedrijf ervoor staat en waar we naartoe willen.", "mc-open-gebouw-kaart-3.svg"],
      ["Korte lijnen", "Je werkt direct samen met de mensen die het platform bouwen.", "mc-open-handen-3.svg"],
    ]),
    cta: endCta,
  },

  // ── Parttimer ──────────────────────────────────────────────────────────────
  {
    slug: "werken-bij-parttime", title: "Parttime en flexibel", motivation: "motivation_parttime",
    seoDescription: "Werk combineren met de rest van je leven: hoe we bij Mister Chameleon kijken naar uren, tijden en reistijd.",
    metaKeywords: kw("motivation_parttime"),
    hero: banner("hero_page_werken_bij_parttime", "Parttime en flexibel", "Werk dat past bij de rest van je leven",
      "Je hebt meer dan alleen je werk. Vertel ons hoeveel uur je wilt werken en wat je verder nodig hebt.",
      "mc-rond-stopwatch-hoofd.svg"),
    texts: [{
      heading: "Je uren spreken we samen af",
      html: "<p>Wil je parttime werken, op vaste dagen of met andere tijden? Zet het gewoon in je sollicitatie. "
          + "Hoeveel uur je werkt, op welke dagen en waar, spreken we samen af in het eerste gesprek.</p>"
          + "<p>Ook je reistijd en zaken als kinderopvang mag je meteen ter sprake brengen. Dan weten we allebei snel of het past.</p>",
    }],
    proof: proof("proof_page_werken_bij_parttime", "Flexibel werken", "Wat je meteen kunt bespreken", [
      ["Je uren", "Hoeveel uur je per week wilt werken.", "mc-open-stopwatch-kaart-3.svg"],
      ["Je dagen en tijden", "Op welke dagen en tijden het voor jou werkt.", "mc-open-stoel-kaart-3.svg"],
      ["Je reistijd", "Hoe ver je wilt reizen en wanneer je liever thuis werkt.", "mc-open-kompas-kaart-3.svg"],
    ]),
    cta: endCta,
  },

  // ── Materialist ────────────────────────────────────────────────────────────
  {
    slug: "werken-bij-arbeidsvoorwaarden", title: "Arbeidsvoorwaarden", motivation: "motivation_voorwaarden",
    seoDescription: "Salaris en arbeidsvoorwaarden bij Mister Chameleon: wat je in het eerste gesprek hoort.",
    metaKeywords: kw("motivation_voorwaarden"),
    hero: banner("hero_page_werken_bij_arbeidsvoorwaarden", "Arbeidsvoorwaarden", "Duidelijk over wat je verdient",
      "Een goed salaris en goede regelingen horen erbij. We praten er liever meteen over dan aan het eind.",
      "mc-rond-weegschaal-hoofd.svg"),
    texts: [{
      heading: "Geen verrassingen achteraf",
      html: "<p>Op deze pagina noemen we geen bedragen. Je salaris hangt af van je rol en je ervaring, en we doen geen beloftes die we niet kunnen waarmaken.</p>"
          + "<p>Wat we wel doen: in het eerste gesprek hoor je wat je verdient, hoeveel vakantiedagen je krijgt en welke regelingen erbij horen. "
          + "Zo weet je waar je aan toe bent voordat je een keuze maakt.</p>",
    }],
    proof: proof("proof_page_werken_bij_arbeidsvoorwaarden", "Arbeidsvoorwaarden", "Wat je in het eerste gesprek hoort", [
      ["Je salaris", "Wat je verdient in de rol waarop je solliciteert.", "mc-open-weegschaal-kaart-3.svg"],
      ["Je regelingen", "Vakantiedagen, pensioen en wat je verder krijgt.", "mc-open-dozen-kaart-3.svg"],
      ["Je contract", "Alle afspraken zwart op wit, voordat je tekent.", "mc-open-krant-kaart-3.svg"],
    ]),
    cta: endCta,
  },

  // ── Carrièretijger ─────────────────────────────────────────────────────────
  {
    slug: "werken-bij-groeien", title: "Groeien", motivation: "motivation_carriere",
    seoDescription: "Groeien bij Mister Chameleon: in een klein team krijg je snel meer verantwoordelijkheid.",
    metaKeywords: kw("motivation_carriere"),
    hero: banner("hero_page_werken_bij_groeien", "Groeien", "Groei met het werk mee",
      "In een klein team groeit je werk snel mee met wat je kunt. Je krijgt verantwoordelijkheid zodra je die aankunt.",
      "mc-rond-kameleon-tak-3.svg"),
    texts: [{
      heading: "Groeien door eigenaarschap",
      html: "<p>Bij ons is er geen lange ladder met vaste treden. Je groeit doordat je werk groter wordt. "
          + "Je begint aan een onderdeel van de klantreis en neemt steeds meer zelf in handen.</p>"
          + "<p>Waar je naartoe wilt en wat je daarvoor wilt leren, bespreken we samen. Vertel het ons in je sollicitatie.</p>",
    }],
    proof: proof("proof_page_werken_bij_groeien", "Groeien", "Zo groeit je werk mee", [
      ["Eigenaarschap", "Wat je bedenkt of bouwt, staat kort daarna op de site van een klant.", "mc-open-raak-kaart-3.svg"],
      ["Steeds meer zelf", "Je krijgt meer verantwoordelijkheid zodra je die aankunt.", "mc-open-blokken-kaart-3.svg"],
      ["Jouw richting", "Waar je naartoe wilt, bespreken we samen.", "mc-open-kompas-kaart-3.svg"],
    ]),
    cta: endCta,
  },

  // ── Application page (conversion) ─────────────────────────────────────────
  {
    slug: "solliciteren", title: "Solliciteren",
    seoDescription: "Solliciteer bij Mister Chameleon. Vul het formulier in, je hoort snel van ons.",
    metaKeywords: ["solliciteren", "sollicitatie", "werken bij", "vacatures"],
    hero: {
      key: "hero_page_solliciteren",
      content: {
        tag: "Solliciteren", title: "Solliciteer bij ons",
        subtitle: "Vul het formulier in. Je hoort snel van ons, ook als er nu geen vacature openstaat die precies past.",
        ctas: [], media: img("mc-rond-handen-hoofd.svg"), contentAlign: "left", layoutVariant: "hero_page_banner",
      },
    },
    texts: [],
    form: {
      heading: "Je sollicitatie",
      subtitle: "Vertel kort wie je bent en waarom je bij ons wilt werken. Wil je parttime werken of heb je andere wensen? Zet het erbij.",
      submitLabel: "Verstuur sollicitatie",
      successMessage: "Bedankt voor je sollicitatie. We nemen snel contact met je op.",
    },
  },
];

/**
 * The motivation variants of the werken-bij rules (hero_careers_motivation_*,
 * proof_careers_motivation_*) for this site: the page's own message, pointing
 * to that page and to the application form.
 */
export function motivationOverrides(): { key: string; label: string; content: Record<string, unknown> }[] {
  const out: { key: string; label: string; content: Record<string, unknown> }[] = [];
  for (const p of WERKEN_BIJ_PAGES) {
    if (!p.motivation || !p.proof) continue;
    const name = p.motivation.replace("motivation_", "");
    const hero = p.hero.content;
    out.push({
      key: `hero_careers_motivation_${name}`, label: `Werken bij. Drijfveer ${p.title.toLowerCase()}`,
      content: {
        tag: hero.tag, title: hero.title, subtitle: hero.subtitle, media: hero.media,
        ctas: [applyCta, { href: `/${p.slug}`, label: `Lees meer over ${p.title.toLowerCase()}`, variant: "secondary" }],
      },
    });
    out.push({
      key: `proof_careers_motivation_${name}`, label: `Werken bij. Bewijs ${p.title.toLowerCase()}`,
      content: p.proof.content,
    });
  }
  return out;
}

/** Buttons added to the existing /werken-bij hero when missing. */
export const WERKEN_BIJ_HERO_CTAS = [applyCta, overviewCta] as const;

/**
 * The Statamic page_blocks of a page: the page's own hero slot, its texts,
 * its cards, links, the closing call to action or the application form.
 * Field names follow the Statamic sets (see cms/mappers/statamic).
 */
export function buildWerkenBijPageBlocks(page: WerkenBijPage): Record<string, unknown>[] {
  const blocks: Record<string, unknown>[] = [
    { id: `${page.slug}_hero`, type: "context_slot", slot_type: "hero", variant_key: page.hero.key, is_active: true, enabled: true },
  ];
  for (const [i, t] of page.texts.entries()) {
    blocks.push({ id: `${page.slug}_text_${i + 1}`, type: "text_section", enabled: true, heading: t.heading, body: t.html });
  }
  if (page.proof) {
    blocks.push({ id: `${page.slug}_proof`, type: "context_slot", slot_type: "proof", variant_key: page.proof.key, is_active: true, enabled: true });
  }
  if (page.links) {
    blocks.push({
      id: `${page.slug}_links`, type: "feature_grid", enabled: true, heading: page.links.heading,
      items: page.links.items.map((it, i) => ({
        id: `${page.slug}_link_${i + 1}`, icon: it.icon, title: it.title, body: it.body, link_href: it.href, link_label: "Lees meer",
      })),
    });
  }
  if (page.form) {
    blocks.push({
      id: `${page.slug}_form`, type: "form_section", enabled: true, variant: "form_inline",
      heading: page.form.heading, subtitle: page.form.subtitle, form_key: "application",
      submit_label: page.form.submitLabel, success_message: page.form.successMessage, post_submit: "message",
    });
  }
  if (page.cta) {
    blocks.push({
      id: `${page.slug}_cta`, type: "cta_section", enabled: true, heading: page.cta.heading, body: page.cta.body,
      primary_cta: { label: "Solliciteer", href: APPLY_PATH },
      ...(page.slug === "werken-bij-wat-telt" ? {} : { secondary_cta: { label: "Wat telt voor jou?", href: OVERVIEW_PATH } }),
    });
  }
  return blocks;
}
