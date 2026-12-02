/**
 * Guided tours for the tenant admin.
 *
 * A tour belongs to one manual section (the page's help section, see
 * help-sections.ts) and walks through a few elements on that page. Each step
 * points at an element marked with data-tour="<target>". Steps whose element
 * is not on the page (hidden for this role, empty state) are skipped.
 *
 * Bump `version` when a tour changes enough that people should see it again:
 * the "?" shows its dot until the current version has been seen.
 */

export interface TourStep {
  /** Value of the data-tour attribute on the element to highlight. */
  target:   string;
  title:    string;
  body:     string;
  /** Manual section opened by "Meer uitleg" (defaults to the tour's section). */
  section?: string;
}

export interface Tour {
  id:      string;
  version: number;
  /** Help section of the page this tour belongs to. */
  section: string;
  title:   string;
  steps:   TourStep[];
}

export const TOURS: readonly Tour[] = [
  {
    id: "overview", version: 1, section: "overview", title: "Rondleiding door je workspace",
    steps: [
      {
        target: "tenant-nav", section: "begin",
        title: "Je workspace",
        body: "Bovenaan staan de hoofdgroepen. Kies je een groep, dan zie je eronder de pagina's die erbij horen.",
      },
      {
        target: "help-button", section: "begin",
        title: "Uitleg en rondleidingen",
        body: "Via dit vraagteken open je bij elke pagina de uitleg. Staat er een rood stipje bij, dan is er voor die pagina een rondleiding die je nog niet hebt gezien.",
      },
      {
        target: "overview-actions",
        title: "Snel naar je werk",
        body: "Met deze kaarten ga je direct naar de pagina's die je het vaakst nodig hebt.",
      },
      {
        target: "overview-readiness",
        title: "Wat er nog moet gebeuren",
        body: "Deze lijst laat zien welke onderdelen van je site klaar zijn en welke nog aandacht nodig hebben.",
      },
      {
        target: "overview-snapshot",
        title: "Hoe je site nu is ingesteld",
        body: "Hier zie je in één oogopslag de belangrijkste instellingen van je site.",
      },
    ],
  },
  {
    id: "design-theme", version: 1, section: "design-theme", title: "Rondleiding door Theme",
    steps: [
      {
        target: "design-applied",
        title: "Wat je nu gebruikt",
        body: "Hier zie je welke look je site nu heeft en hoeveel je daar zelf aan hebt aangepast.",
      },
      {
        target: "design-explorer",
        title: "Zoeken op kleur",
        body: "Kies een kleur, dan zie je de looks die daarbij passen.",
      },
      {
        target: "design-gallery",
        title: "Kant-en-klare looks",
        body: "Kies een look om hem op je hele site toe te passen. Wil je alles zelf bepalen, ga dan naar het tabblad Customize.",
        section: "design-customize",
      },
    ],
  },
  {
    id: "blocks", version: 1, section: "blocks", title: "Rondleiding door Adaptive blocks",
    steps: [
      {
        target: "blocks-slots",
        title: "Plekken op je site",
        body: "Elk tabblad is een plek op je pagina, zoals de hero of de call to action. Het getal laat zien hoeveel blokken er voor die plek zijn.",
      },
      {
        target: "blocks-filter",
        title: "Zoeken en filteren",
        body: "Zoek op de naam van een blok, of laat alleen de blokken zien die je hebt aangepast of zelf hebt gemaakt.",
      },
      {
        target: "blocks-list",
        title: "De blokken zelf",
        body: "Klik op een blok voor een voorbeeld. Met de knoppen rechts pas je een blok aan voor jouw site of zet je het terug.",
      },
    ],
  },
  {
    id: "rules", version: 1, section: "rules", title: "Rondleiding door Rules",
    steps: [
      {
        target: "rules-list",
        title: "Je regels",
        body: "Elke regel zegt welke bezoeker welke variant ziet. Een regel bestaat uit een voorwaarde en de variant die je dan toont.",
      },
      {
        target: "rules-add",
        title: "Een regel toevoegen",
        body: "Kies een voorbeeld als begin en pas het daarna aan. Zo heb je snel een werkende regel.",
      },
      {
        target: "rules-default",
        title: "Als geen regel past",
        body: "Het standaardplan geldt voor bezoekers bij wie geen enkele regel past, zoals mensen die je adres zelf intikken.",
      },
      {
        target: "rules-save",
        title: "Opslaan",
        body: "Pas na Save changes zien bezoekers het verschil. Zolang je niet hebt opgeslagen, staat hier Unsaved changes.",
      },
    ],
  },
  {
    id: "leads", version: 2, section: "leads", title: "Rondleiding door Leads",
    steps: [
      {
        target: "leads-filters",
        title: "Filteren",
        body: "Beperk de lijst, bijvoorbeeld op identiteitsniveau, bedrijf of intentie. Klik daarna op Apply filters.",
      },
      {
        target: "leads-export",
        title: "Exporteren",
        body: "Download de bezoekers die je nu ziet als CSV of JSON.",
      },
      {
        target: "leads-toolbar",
        title: "Groeperen en sorteren",
        body: "Zet Group by account aan om bezoekers van hetzelfde bedrijf bij elkaar te zien. Standaard staan de warmste bezoekers bovenaan.",
      },
      {
        target: "leads-table",
        title: "Wie er langskwam",
        body: "Elke rij is een bezoeker. Het gekleurde getal is de leadscore, en Next step zegt wat je nu het beste kunt doen. Klik op de score om te zien hoe hij is opgebouwd.",
        section: "scoring",
      },
    ],
  },
];

const BY_SECTION = new Map(TOURS.map((t) => [t.section, t]));
const BY_ID = new Map(TOURS.map((t) => [t.id, t]));

/** The tour for a page's help section, if there is one. */
export function tourForSection(section: string): Tour | null {
  return BY_SECTION.get(section) ?? null;
}

export function tourById(id: string): Tour | null {
  return BY_ID.get(id) ?? null;
}

// ── Seen state (per browser) ─────────────────────────────────────────────────
// Only a convenience (whether the "?" shows a dot), so localStorage is enough.
// Every access is guarded: storage can be blocked or missing.

export const TOURS_SEEN_KEY = "mc.admin.tours.seen";

export type SeenMap = Record<string, number>;

export function parseSeen(raw: string | null): SeenMap {
  if (!raw) return {};
  try {
    const v: unknown = JSON.parse(raw);
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out: SeenMap = {};
    for (const [k, n] of Object.entries(v)) if (typeof n === "number") out[k] = n;
    return out;
  } catch {
    return {};
  }
}

export function isTourSeen(seen: SeenMap, tour: Tour): boolean {
  return (seen[tour.id] ?? 0) >= tour.version;
}

export function markTourSeen(seen: SeenMap, tour: Tour): SeenMap {
  return { ...seen, [tour.id]: tour.version };
}
