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
  {
    id: "design-customize", version: 1, section: "design-customize", title: "Rondleiding door Customize",
    steps: [
      {
        target: "design-customize-builder",
        title: "Een eigen look bouwen",
        body: "Kies bij Start from een vertrekpunt en pas kleuren, lettertypes en knoppen aan. De Live preview laat meteen zien hoe het wordt, en met Save to tenant sla je de look op.",
      },
      {
        target: "design-customize-import",
        title: "Een look importeren",
        body: "Laad met Choose preset JSON... een eerder bewaarde look of een export uit je ontwerpprogramma. Het bestand vervangt je huidige look in één keer.",
      },
      {
        target: "design-customize-sets",
        title: "Looks bewaren als set",
        body: "Met Save set bewaar je je huidige look, zodat je er later naar terug kunt. Onder Saved token sets zet je een set weer actief met Apply.",
      },
      {
        target: "design-customize-advanced",
        title: "Elke waarde los instellen",
        body: "In de Advanced token editor stel je kleuren, afronding, ruimte, schaduwen en meer tot in detail in. Klik daarna op Save tokens.",
      },
    ],
  },
  {
    id: "design-layout", version: 2, section: "design-layout", title: "Rondleiding door Header & footer",
    steps: [
      {
        target: "design-layout-header",
        title: "De vorm van je header",
        body: "Kies tussen Minimal, Flyout, Mega en Transparent. Transparent zweeft zonder achtergrond over de bovenkant van je pagina.",
      },
      {
        target: "design-layout-footer",
        title: "De vorm van je footer",
        body: "Kies tussen Minimal, Corporate en Branding, en stel de ruimte in met Compact of Spacious.",
      },
      {
        target: "design-layout-nav",
        title: "Je menulinks",
        body: "Pas hier de grootte, dikte en letterafstand van je menulinks aan. Laat je een veld leeg, dan geldt de standaard van je thema.",
      },
      {
        target: "design-layout-save",
        title: "Opslaan",
        body: "Klik op Save layout settings om je keuzes te bewaren. Zolang je dat niet hebt gedaan, staat hier Unsaved changes.",
      },
      {
        target: "design-layout-logos", section: "content-assets",
        title: "Je logo's",
        body: "Kies een logo voor lichte vlakken en eventueel een witte variant voor een donkere header of footer. Klik daarna op Save branding.",
      },
    ],
  },
  {
    id: "design-typography", version: 2, section: "design-typography", title: "Rondleiding door Typography",
    steps: [
      {
        target: "design-typography-override",
        title: "Thema of eigen lettertypes",
        body: "Standaard komen je lettertypes uit het thema. Kies My own fonts om ze zelf te kiezen. Die keuze slaat direct op.",
      },
      {
        target: "design-typography-editor",
        title: "Koppen en tekst",
        body: "Kies een lettertype voor de koppen en een voor de tekst, en stel de tekstgrootte en regelafstand in. Klik daarna op Save fonts. Serif, code en een lettertype per element staan onder Advanced.",
      },
      {
        target: "design-typography-reset",
        title: "Terug naar het thema",
        body: "Met Forget my fonts wis je je eigen lettertypes en gaat de site terug naar die van het thema.",
      },
    ],
  },
  {
    id: "design-block-styles", version: 3, section: "design-block-styles", title: "Rondleiding door Block styles",
    steps: [
      {
        target: "design-block-styles-parts",
        title: "Twee delen",
        body: "All blocks geldt voor elk blok op je site. Bij Single blocks maak je een afwijkende stijl die je aan één blok geeft.",
      },
      {
        target: "design-block-styles-site",
        title: "Stijl voor alle blokken",
        body: "Bovenaan staan de kleuren en vormen die elk blok deelt. Daaronder kies je een bloktype, zoals Hero of Forms, voor de kleuren van alleen dat blok. Een leeg veld volgt het thema. Klik op Save.",
      },
      {
        target: "design-block-styles-motion", section: "design-motion",
        title: "Beweging",
        body: "Lettertypen stel je in op Typography, beweging op Motion.",
      },
    ],
  },
  {
    id: "design-motion", version: 2, section: "design-motion", title: "Rondleiding door Motion",
    steps: [
      {
        target: "design-motion-parts",
        title: "Drie delen",
        body: "Per block type geeft elk blok van een type een effect. All blocks geldt voor blokken zonder eigen effect. Een effect set geef je aan één los blok.",
      },
      {
        target: "design-motion-type",
        title: "Per bloktype",
        body: "Kies links een type, zoals Stats, en geef het een effect, bijvoorbeeld optellende cijfers. Het getal achter een type is het aantal effecten. Klik op Save; elk type slaat apart op.",
      },
      {
        target: "design-motion-defaults",
        title: "Voor alle blokken",
        body: "Bij All blocks kies je de effecten voor elk blok zonder eigen effect en zonder effect voor zijn type. Klik op Save default effects.",
      },
    ],
  },
  {
    id: "theme-switching", version: 2, section: "theme-switching", title: "Rondleiding door Theme switching",
    steps: [
      {
        target: "theme-week",
        title: "Wanneer welke stijl",
        body: "Hier zie je per uur van een gewone week welke stijl een bezoeker krijgt, en hoeveel uur je eigen stijl in beeld komt. Beweeg over een vakje voor het uur en de regel.",
      },
      {
        target: "theme-switching-default",
        title: "Je standaardthema",
        body: "Dit thema zien bezoekers bij wie geen enkele koppeling past.",
      },
      {
        target: "theme-switching-add",
        title: "Een koppeling maken",
        body: "Kies een voorwaarde en het thema dat die bezoeker dan ziet, en klik op Add. Een koppeling werkt meteen op je live site.",
      },
      {
        target: "theme-switching-modes", section: "rules",
        title: "Drie manieren",
        body: "Met Raw condition kies je een regel of ingebouwde voorwaarde. Met Context Library kies je bezoekersprofielen, en Context + condition combineert die twee.",
      },
      {
        target: "theme-switching-list",
        title: "Je koppelingen",
        body: "Wijzig per koppeling het thema, zet hem aan of uit in de kolom On, of verwijder hem. Verwijderen gebeurt zonder extra vraag.",
      },
    ],
  },
  {
    id: "content-cms", version: 2, section: "content-cms", title: "Rondleiding door Content",
    steps: [
      {
        target: "content-cms-provider",
        title: "Je CMS",
        body: "Hier zie je welk CMS je site gebruikt en of de verbinding werkt. Bij een goede verbinding staat er Connected.",
      },
      {
        target: "content-cms-overview",
        title: "Al je content op een rij",
        body: "Per soort content zie je hoeveel er is: pagina's, formulieren, e-mails, brieven, bestanden en adaptieve blokken. Klik een kaart aan om erheen te gaan.",
      },
      {
        target: "content-cms-pages", section: "content-status",
        title: "Je pagina's",
        body: "De pagina's die op het platform zelf staan. Via Full content stats ga je naar het overzicht op Status.",
      },
      {
        target: "content-cms-variants",
        title: "Contentvarianten",
        body: "Kies een type, zoals Hero of CTA, en maak met + New variant een nieuwe variant. Klik een variant aan om hem te bewerken.",
      },
      {
        target: "content-cms-sync",
        title: "Je CMS bijwerken",
        body: "Hier zet je startpagina's en startvarianten opnieuw in je CMS. Het panel laat vooraf zien wat het schrijft.",
      },
    ],
  },
  {
    id: "content-pages", version: 1, section: "content-pages", title: "Rondleiding door Pages",
    steps: [
      {
        target: "content-pages-header",
        title: "Pagina's op het platform",
        body: "Hier zie je hoeveel pagina's er op het platform staan. Staan je pagina's in een extern CMS, dan is deze lijst leeg en werk je in dat CMS.",
      },
      {
        target: "content-pages-table",
        title: "Het overzicht",
        body: "Per pagina zie je de titel, het adres, het template, het aantal blokken en de laatste wijziging.",
      },
      {
        target: "content-pages-edit",
        title: "Een pagina bewerken",
        body: "Klik op Edit om de titel, het adres en de blokken van een pagina aan te passen. Elk onderdeel in de editor heeft een eigen opslaanknop.",
      },
    ],
  },
  {
    id: "content-blueprints", version: 1, section: "content-blueprints", title: "Rondleiding door Blueprints",
    steps: [
      {
        target: "content-blueprints-intro",
        title: "Kant-en-klare opzetten",
        body: "Een blueprint zet in één keer pagina's, regels, scoreregels en reeksen voor een branche klaar.",
      },
      {
        target: "content-blueprints-grid",
        title: "Kies een branche",
        body: "Elke kaart is een blueprint. Je ziet meteen hoeveel pagina's, regels en scoreregels erin zitten.",
      },
      {
        target: "content-blueprints-card", section: "rules",
        title: "Bekijken en activeren",
        body: "Klik een kaart aan voor een voorbeeld. Met Activate Blueprint zet je hem op je site, en je regels op Rules worden dan vervangen.",
      },
    ],
  },
  {
    id: "content-forms", version: 1, section: "content-forms", title: "Rondleiding door Forms",
    steps: [
      {
        target: "content-forms-status",
        title: "Is alles klaar?",
        body: "Hier zie je of e-mail werkt en waar elke instelling vandaan komt. Bij Email ready is alles in orde.",
      },
      {
        target: "content-forms-transport",
        title: "Hoe e-mail verstuurd wordt",
        body: "Gebruik de standaard van het platform of een eigen verzendaccount. Klik op Save transport en controleer het met Send test.",
      },
      {
        target: "content-forms-recipients",
        title: "Wie een melding krijgt",
        body: "Zet hier de adressen die een melding krijgen bij een nieuwe inzending, één per regel. Klik daarna op Save recipients.",
      },
      {
        target: "content-forms-behavior",
        title: "Wat er na verzenden gebeurt",
        body: "Bepaal of inzendingen bewaard worden, of de inzender een bevestiging krijgt en welk bericht hij ziet. Klik op Save behavior.",
      },
      {
        target: "content-forms-registered",
        title: "Per formulier",
        body: "Klik op Configure om voor één formulier af te wijken van de standaard of om varianten te maken.",
      },
      {
        target: "content-forms-submissions",
        title: "De inzendingen",
        body: "Hier open je alle inzendingen. Je kunt ze filteren, doorzoeken en downloaden als CSV.",
      },
    ],
  },
  {
    id: "content-email", version: 2, section: "content-email", title: "Rondleiding door Email",
    steps: [
      {
        target: "content-email-tabs",
        title: "Vier tabbladen",
        body: "When laat zien wanneer welke e-mail verstuurd wordt. Bij Templates pas je één e-mail tegelijk aan. Met Send verstuur je een campagne: echte e-mails die je niet kunt terughalen. Sent toont wie wat wanneer kreeg.",
      },
      {
        target: "content-email-when",
        title: "Wanneer gaat er een e-mail uit",
        body: "Per e-mail zie je wat hem laat versturen, of hij aan staat, waar je dat instelt en hoeveel er de afgelopen 30 dagen verstuurd zijn. Klik op een e-mail om de tekst aan te passen.",
      },
      {
        target: "content-email-auto", section: "content-forms",
        title: "Opvolgmail na een formulier",
        body: "Zet On aan en kies een e-mail. Wie voor het eerst een formulier invult, krijgt die dan één keer. Staat er ook een bevestiging aan, dan krijgt diegene twee e-mails.",
      },
      {
        target: "content-email-pick",
        title: "Kies een e-mail",
        body: "Kies bovenaan welke e-mail je aanpast. Daaronder staan de inhoud, de varianten en het voorbeeld van die ene e-mail. Een regel bepaalt wie welke variant krijgt.",
      },
      {
        target: "content-email-preview",
        title: "Bekijken en testen",
        body: "Vul een adres in en klik op Preview. Daarna kun je die versie naar je eigen testadres sturen.",
      },
      {
        target: "content-email-sent",
        title: "Verstuurd",
        body: "Elke verstuurde e-mail met tijd, ontvanger, onderwerp en of hij aankwam. Zoek op adres of filter op e-mail en status.",
      },
    ],
  },
  {
    id: "content-letters", version: 2, section: "content-letters", title: "Rondleiding door Letters",
    steps: [
      {
        target: "content-letters-campaigns",
        title: "Campagnes",
        body: "Een campagne is één verzending. Zoek, filter en sorteer de lijst, en klik op een campagne om de brieven te zien. De code komt in de QR-link, zo telt elke scan voor die campagne.",
      },
      {
        target: "content-letters-add", section: "accounts",
        title: "Leads toevoegen",
        body: "Voeg target accounts toe. Een brief gaat alleen naar een actieve lead met een volledig postadres.",
      },
      {
        target: "content-letters-print",
        title: "Het printbestand",
        body: "Een zip met de adressen, een QR-code per brief en een leesmij. Daarmee kan elke drukker aan de slag.",
      },
      {
        target: "content-letters-tabs",
        title: "Tekst, versturen en resultaten",
        body: "Stel per variant de tekst in, verstuur via Stannp en zie wie er scande en converteerde.",
      },
    ],
  },
  {
    id: "content-assets", version: 1, section: "content-assets", title: "Rondleiding door Assets",
    steps: [
      {
        target: "content-assets-upload",
        title: "Bestanden toevoegen",
        body: "Klik op Upload image om afbeeldingen of video's toe te voegen. Je kunt er meerdere tegelijk kiezen.",
      },
      {
        target: "content-assets-search",
        title: "Zoeken",
        body: "Zoek op naam of titel. Met de keuzelijsten ernaast filter je op tag of map.",
      },
      {
        target: "content-assets-folder",
        title: "Mappen",
        body: "Typ een naam en klik op Create om een nieuwe map te maken.",
      },
      {
        target: "content-assets-view",
        title: "Raster of lijst",
        body: "Wissel hier tussen een raster met voorbeelden en een lijst met details.",
      },
      {
        target: "content-assets-library",
        title: "Je bestanden",
        body: "Kopieer het adres van een bestand, pas de titel en alt-tekst aan of verwijder het. Verwijderen kun je niet ongedaan maken.",
      },
    ],
  },
  {
    id: "content-status", version: 1, section: "content-status", title: "Rondleiding door Status",
    steps: [
      {
        target: "content-status-stats",
        title: "In cijfers",
        body: "Hoeveel pagina's, blokken en templates er op het platform staan, en welk CMS gekoppeld is. Op deze pagina kijk je alleen, je wijzigt niets.",
      },
      {
        target: "content-status-templates",
        title: "Templates",
        body: "Hoeveel pagina's elk template gebruikt.",
      },
      {
        target: "content-status-blocks",
        title: "Blokken",
        body: "Welke blokken het vaakst op je pagina's voorkomen.",
      },
      {
        target: "content-status-recent",
        title: "Laatst gewijzigd",
        body: "De pagina's die het laatst zijn aangepast. Klik op Edit om er een te openen.",
      },
      {
        target: "content-status-manage", section: "content-pages",
        title: "Naar je pagina's",
        body: "Via Manage pages ga je naar de volledige lijst op Pages.",
      },
    ],
  },
  {
    id: "variants", version: 1, section: "variants", title: "Rondleiding door Variants",
    steps: [
      {
        target: "variants-refresh",
        title: "Gegevens verversen",
        body: "Deze pagina is alleen om te bekijken. Met Refresh haal je de gegevens opnieuw op, bijvoorbeeld nadat je pagina's hebt aangepast.",
      },
      {
        target: "variants-slots",
        title: "Variant per pagina",
        body: "Hier zie je per pagina welke variant standaard in Hero, Proof en CTA staat. Een lege cel betekent dat dat slot op die pagina niet is ingesteld.",
      },
      {
        target: "variants-pages",
        title: "Pagina's per variant",
        body: "Andersom kan ook. Per variant zie je op welke pagina's hij staat en waar hij vandaan komt.",
      },
      {
        target: "variants-dead", section: "rules",
        title: "Ongebruikte varianten",
        body: "Klap dit open voor varianten die op geen enkele pagina staan. Een regel kan ze nog steeds kiezen, dus kijk eerst bij Rules voordat je iets opruimt.",
      },
    ],
  },
  {
    id: "performance", version: 1, section: "performance", title: "Rondleiding door Performance",
    steps: [
      {
        target: "performance-totals",
        title: "De totalen",
        body: "Bovenaan staan het aantal profielen, de verstuurde formulieren, het conversiepercentage en de Personalization lift.",
      },
      {
        target: "performance-holdout", section: "integrations",
        title: "Het echte effect",
        body: "Heb je een holdout ingesteld, dan krijgt een willekeurig deel van je bezoekers de standaardpagina. Deze vergelijking laat het echte effect van personalisatie zien.",
      },
      {
        target: "performance-baseline",
        title: "Aangepast tegen standaard",
        body: "Bezoekers die in een segment vielen, naast bezoekers die de standaardpagina kregen. Dat is een indicatie, kijk ook naar de aantallen naast de percentages.",
      },
      {
        target: "performance-segments", section: "segments",
        title: "Per segment",
        body: "Per segment zie je het aantal profielen, conversies en het percentage.",
      },
      {
        target: "performance-channels",
        title: "Waar je leads vandaan komen",
        body: "Per kanaal zie je bezoekers, leads en conversies. Het kanaal wordt bij het eerste bezoek vastgelegd.",
      },
    ],
  },
  {
    id: "experiments", version: 1, section: "experiments", title: "Rondleiding door Experiments",
    steps: [
      {
        target: "experiments-engine",
        title: "Alles aan of uit",
        body: "Met deze schakelaar zet je alle experimenten tegelijk aan of uit. Staat hij uit, dan krijgt iedereen gewoon het plan van de regel.",
      },
      {
        target: "experiments-create",
        title: "Een experiment maken",
        body: "Open New plan experiment, kies een regel en geef minstens één slot een andere variant. Klik daarna op Create experiment.",
      },
      {
        target: "experiments-results",
        title: "De uitkomst",
        body: "Per groep zie je bezoekers, aanvragen en het percentage, met een oordeel zoals Too early to tell. Laat een experiment lang genoeg lopen.",
      },
      {
        target: "experiments-list",
        title: "Je experimenten",
        body: "Hier pauzeer je een experiment met Pause, start je het met Activate of pas je het aan met Edit.",
      },
    ],
  },
  {
    id: "ai", version: 1, section: "ai", title: "Rondleiding door AI",
    steps: [
      {
        target: "ai-links",
        title: "Ruwe logboeken",
        body: "Deze pagina legt uit hoe keuzes voor je bezoekers tot stand kwamen. Via View raw AI logs zie je de ruwe beslissingen.",
      },
      {
        target: "ai-config", section: "settings",
        title: "Hoe AI is ingesteld",
        body: "Hier zie je de stand, het model en de minimale zekerheid. Aanpassen doe je onder Settings.",
      },
      {
        target: "ai-stats",
        title: "De tellers",
        body: "Hoeveel beslissingen er waren, hoeveel door AI en hoeveel door een regel, en hoe vaak AI het eens was.",
      },
      {
        target: "ai-log",
        title: "Het logboek",
        body: "De laatste vijftig beslissingen, met het pad, de getoonde varianten en of AI het eens was met de regels.",
      },
      {
        target: "ai-guide",
        title: "Wat de labels betekenen",
        body: "Onderaan staat wat Rule match, A/B experiment, AI decision en Default fallback betekenen.",
      },
    ],
  },
  {
    id: "rules-attributes", version: 1, section: "rules-attributes", title: "Rondleiding door Attributes",
    steps: [
      {
        target: "rules-attributes-intro",
        title: "Eigen kenmerken",
        body: "Je pagina geeft deze waarden zelf mee. Hier staat hoe dat technisch werkt, geef dat door aan wie je website bouwt.",
      },
      {
        target: "rules-attributes-list",
        title: "Je kenmerken",
        body: "Elk kenmerk heeft een naam en een type. Een label, toegestane waarden en een omschrijving zijn optioneel.",
      },
      {
        target: "rules-attributes-add",
        title: "Een kenmerk toevoegen",
        body: "Met Add attribute leg je een nieuw kenmerk vast. Daarna kun je het in een regel gebruiken als Attribute condition.",
      },
      {
        target: "rules-attributes-save",
        title: "Opslaan",
        body: "Pas na Save changes zijn je kenmerken vastgelegd. Gebruik ze alleen om inhoud te variëren, want een bezoeker kan de waarden zelf aanpassen.",
      },
    ],
  },
  {
    id: "rules-variables", version: 1, section: "rules-variables", title: "Rondleiding door Variables",
    steps: [
      {
        target: "rules-variables-intro",
        title: "Variabelen in je tekst",
        body: "Een variabele staat tussen accolades in je tekst en wordt vervangen door een waarde over de bezoeker, zoals zijn apparaat of stad.",
      },
      {
        target: "rules-variables-empty",
        title: "Beginnen met de standaard",
        body: "Heb je nog niets opgeslagen, dan gebruikt het invoegmenu de standaardvariabelen. Met Materialise defaults zet je die in het formulier om aan te passen.",
      },
      {
        target: "rules-variables-list",
        title: "Je variabelen",
        body: "Kies per variabele een bron en een token. Met Add mapping zet je een ruwe waarde om naar leesbare tekst, en de Fallback geldt als de waarde ontbreekt.",
      },
      {
        target: "rules-variables-add",
        title: "Een variabele toevoegen",
        body: "Met Add variable maak je een nieuwe variabele. Elke token moet uniek zijn.",
      },
      {
        target: "rules-variables-save",
        title: "Opslaan",
        body: "Pas na Save changes geldt het. Een wijziging werkt meteen door in alle teksten die de variabele gebruiken.",
      },
    ],
  },
  {
    id: "rules-firings", version: 1, section: "rules-firings", title: "Rondleiding door Rule firings",
    steps: [
      {
        target: "rules-firings-usage",
        title: "Hoe vaak varianten worden gebruikt",
        body: "Per slot zie je hoeveel regels elke variant gebruiken, naast je contentbudget. Een variant op dead gebruikt geen enkele regel en kost toch ruimte.",
      },
      {
        target: "rules-firings-matrix",
        title: "Wie kiest wat",
        body: "Deze tabel laat zien welke variant elke regel per slot kiest.",
      },
      {
        target: "rules-firings-scores", section: "scoring",
        title: "Verdeling van de scores",
        body: "Zo zijn echte bezoeken over de scores verdeeld. Je krijgt een waarschuwing als een score bijna niemand onderscheidt.",
      },
      {
        target: "rules-firings-fires", section: "rules",
        title: "Gaan je regels af",
        body: "Per regel zie je hoe vaak hij afging en wanneer het laatst. Staat er never fired, dan doet de regel niets.",
      },
    ],
  },
  {
    id: "search", version: 1, section: "search", title: "Rondleiding door Search",
    steps: [
      {
        target: "search-provider",
        title: "Hoe je site zoekt",
        body: "Kies Auto-detect (recommended) om het platform zelf te laten kiezen, of leg een vaste zoekbron vast.",
      },
      {
        target: "search-credentials",
        title: "Gegevens van de zoekindex",
        body: "Bij een losse zoekindex vul je hier het adres en de sleutel in. Een opgeslagen sleutel wordt niet meer getoond, vervangen kan met Replace key.",
      },
      {
        target: "search-save",
        title: "Opslaan",
        body: "Zodra je iets wijzigt, verschijnt Save settings. Pas daarna geldt je keuze.",
      },
      {
        target: "search-reindex",
        title: "Opnieuw inlezen",
        body: "Met Reindex now lees je alle inhoud uit je CMS opnieuw in. Dat overschrijft de bestaande zoekindex.",
      },
    ],
  },
  {
    id: "storage", version: 1, section: "storage", title: "Rondleiding door Storage",
    steps: [
      {
        target: "storage-providers",
        title: "Waar je bestanden staan",
        body: "Voor de meeste sites is Platform default de beste keuze. Een optie met not configured kun je niet kiezen.",
      },
      {
        target: "storage-effective",
        title: "Wat er echt wordt gebruikt",
        body: "Hier zie je welke opslag nieuwe uploads op dit moment krijgen.",
      },
      {
        target: "storage-save",
        title: "Opslaan",
        body: "Klik op Save storage settings. De keuze geldt voor nieuwe uploads.",
      },
    ],
  },
  {
    id: "debug", version: 1, section: "debug", title: "Rondleiding door Debug",
    steps: [
      {
        target: "debug-overlay",
        title: "Diagnose op je site",
        body: "Zet Show debug overlay on site aan om te zien waarom een bezoeker een bepaalde versie krijgt. Het paneel is zichtbaar op je live site, zet het na het testen weer uit.",
      },
      {
        target: "debug-scenario-panel",
        title: "De democonsole",
        body: "Kies wat de democonsole aanbiedt en klik op Save scenario panel. Gewone bezoekers merken hier niets van.",
      },
      {
        target: "debug-personas",
        title: "Eigen persona's",
        body: "Maak persona's voor de democonsole en sla ze op met Save personas.",
      },
      {
        target: "debug-builtin",
        title: "Standaardpersona's",
        body: "Verberg of pas de standaardpersona's aan en sla op met Save overrides.",
      },
      {
        target: "debug-failures",
        title: "Wat er stil misging",
        body: "Hier zie je of het opslaan van formulieren, het versturen van mail of het kiezen van varianten recent is misgegaan.",
      },
    ],
  },
  {
    id: "interests", version: 1, section: "interests", title: "Rondleiding door Interests",
    steps: [
      {
        target: "interests-new",
        title: "Een eigen profiel",
        body: "Met New profile maak je een eigen interesseprofiel. Je geeft het trefwoorden met elk een gewicht.",
      },
      {
        target: "interests-stats", section: "rules",
        title: "Wat er actief is",
        body: "Hier zie je hoeveel eigen profielen je hebt en hoeveel platformprofielen aan of uit staan. Rechts staan de variabelen die je in regels kunt gebruiken.",
      },
      {
        target: "interests-table",
        title: "Alle profielen",
        body: "Bovenaan staan je eigen profielen, daaronder die van het platform. Een eigen profiel pas je aan met Edit, een platformprofiel bekijk je met View.",
      },
      {
        target: "interests-tenant",
        title: "Aan of uit voor jouw site",
        body: "Met de schakelaar in de kolom Tenant zet je een platformprofiel aan of uit. Met de vinkjes doe je dat voor meerdere profielen tegelijk.",
      },
    ],
  },
  {
    id: "segments", version: 1, section: "segments", title: "Rondleiding door Segments",
    steps: [
      {
        target: "segments-new",
        title: "Een segment maken",
        body: "Met New segment geef je een groep bezoekers een naam en stel je bij Criteria de voorwaarden in. Sla op met Create segment.",
      },
      {
        target: "segments-seed",
        title: "Snel beginnen",
        body: "Met Seed starter segments voeg je kant-en-klare segmenten toe. Segmenten die je al hebt, worden overgeslagen.",
      },
      {
        target: "segments-list",
        title: "Je segmenten",
        body: "Een groen bolletje betekent dat het segment actief is. Per segment bekijk je de voorwaarden met Criteria en gebruik je Edit, Activate of Deactivate en Delete.",
      },
    ],
  },
  {
    id: "accounts", version: 2, section: "accounts", title: "Rondleiding door Target accounts",
    steps: [
      {
        target: "accounts-dashboard",
        title: "Per account bekijken",
        body: "In het Account dashboard zie je per account de score en de bezoeken. Je kunt er filteren en downloaden met Export CSV.",
      },
      {
        target: "accounts-add",
        title: "Een contact toevoegen",
        body: "Met + New lead vul je de gegevens in, kies je een Target page en klik je Add lead. Het contact krijgt dan een eigen link naar die pagina. Veel contacten tegelijk? Kies daar Import leads (CSV): per regel wordt een link gemaakt.",
      },
      {
        target: "accounts-list",
        title: "Je contacten",
        body: "Met Copy link kopieer je de persoonlijke link en met het pijltje zie je welke pagina's iemand bezocht. Delete verwijdert een contact meteen, zonder extra vraag.",
      },
    ],
  },
  {
    id: "suppression", version: 1, section: "suppression", title: "Rondleiding door Suppression",
    steps: [
      {
        target: "suppression-add", section: "retargeting",
        title: "Een adres blokkeren",
        body: "Vul een e-mailadres in en klik Suppress. Het adres gaat direct uit je advertentiedoelgroepen.",
      },
      {
        target: "suppression-list",
        title: "Geblokkeerde adressen",
        body: "Hier zie je per adres waarom, via welke weg en wanneer het is toegevoegd. Adressen kunnen ook vanzelf binnenkomen via een koppeling met je eigen systemen.",
      },
      {
        target: "suppression-remove",
        title: "Weer vrijgeven",
        body: "Remove haalt een adres zonder extra vraag van de lijst. Doe dat alleen als de persoon opnieuw toestemming heeft gegeven.",
      },
    ],
  },
  {
    id: "retargeting", version: 1, section: "retargeting", title: "Rondleiding door Retargeting",
    steps: [
      {
        target: "retargeting-sync",
        title: "Synchroniseren",
        body: "Zet Daily audience sync enabled aan om elke nacht te synchroniseren. Met Preview segment zie je hoeveel leads meedoen en met Sync now stuur je ze direct door.",
      },
      {
        target: "retargeting-segment",
        title: "Wie er meedoet",
        body: "Kies welke leads meedoen, bijvoorbeeld vanaf een bepaald niveau of een minimale score, en klik Save segment. Alleen leads met een e-mailadres doen mee.",
      },
      {
        target: "retargeting-platforms",
        title: "Je advertentieaccounts",
        body: "Vul per platform de gegevens van je advertentieaccount in, klik Save en controleer met Test connection. Disconnect wist de gekoppelde gegevens meteen.",
      },
      {
        target: "retargeting-conversions",
        title: "Conversies terugmelden",
        body: "Zet Conversion feedback to ad platforms aan om ingevulde formulieren terug te melden, zodat het platform beter kan bieden. Sla op met Save conversion feedback.",
      },
      {
        target: "retargeting-runs",
        title: "Eerdere synchronisaties",
        body: "Onder Recent syncs zie je per keer en per platform hoeveel leads zijn toegevoegd en verwijderd.",
      },
    ],
  },
  {
    id: "journey", version: 2, section: "journey", title: "Rondleiding door Journey",
    steps: [
      {
        target: "journey-lookup",
        title: "Een sessie opzoeken",
        body: "Plak een sessiecode en klik Look up. Of typ een deel van een pagina, bron, apparaat, plaats of bedrijf, dan filtert de lijst eronder mee.",
      },
      {
        target: "journey-sessions",
        title: "Recente sessies",
        body: "De lijst toont per sessie de datum en tijd, de eerste pagina, de bron, het apparaat en, als die bekend is, de locatie of het bedrijf. Klik op een rij om het bezoek te bekijken. Een sessie van het afgelopen halfuur opent met de live monitor aan. Je ziet alleen bezoekers die je cookiemelding hebben geaccepteerd.",
      },
      {
        target: "journey-live",
        title: "Gegevens bijwerken",
        body: "Met Refresh werk je de gegevens bij. Met Resume en Pause zet je het automatisch bijwerken aan of uit.",
      },
      {
        target: "journey-overview",
        title: "Waar de bezoeker staat",
        body: "Hier zie je de scores van de bezoeker en in welke fase hij zit. De tijdlijn laat zien welke fase hierna komt.",
      },
      {
        target: "journey-why",
        title: "Waarom deze versie",
        body: "Onder Why This Experience? lees je welke personalisatie actief is en wat er nodig is voor meer.",
      },
      {
        target: "journey-events", section: "scoring",
        title: "Wat de bezoeker deed",
        body: "Onder Recent Journey Events zie je de acties van de bezoeker. Onder Matched Behavioral Sequences zie je welke vaste routes hij aflegde, ook als ze nog bezig zijn.",
      },
    ],
  },
  {
    id: "scoring", version: 1, section: "scoring", title: "Rondleiding door Scoring",
    steps: [
      {
        target: "scoring-tabs",
        title: "Vier tabbladen",
        body: "Op Scoring Rules bepaal je hoeveel punten een actie oplevert en op Sequences maak je routes die een bonus geven. Decay Profiles laat zien hoe snel punten vervagen.",
      },
      {
        target: "scoring-stats",
        title: "Wat je nu hebt",
        body: "Hier zie je hoeveel scoreregels, routes en decay profiles er zijn.",
      },
      {
        target: "scoring-journey", section: "journey",
        title: "Het resultaat bekijken",
        body: "Via Journey Intelligence zie je bij een echt bezoek welke fase en scores eruit komen.",
      },
      {
        target: "scoring-how",
        title: "Hoe het werkt",
        body: "Elke actie van een bezoeker wordt vastgelegd en levert via je regels punten op die langzaam vervagen. Samen met de routes bepalen die punten de koopintentie en de fase.",
      },
    ],
  },
  {
    id: "integrations", version: 1, section: "integrations", title: "Rondleiding door Integrations",
    steps: [
      {
        target: "integrations-calendar", section: "calendar",
        title: "Afspraken laten inplannen",
        body: "Via Calendar booking laat je bezoekers een afspraak maken in je eigen Google Calendar. Dat stel je in op een aparte pagina.",
      },
      {
        target: "integrations-cms",
        title: "Je CMS",
        body: "Kies welk CMS je site gebruikt en vul de gegevens in die erbij horen. Geheime sleutels van het platform staan hier niet, die beheert de platformbeheerder.",
      },
      {
        target: "integrations-ai",
        title: "De AI-modus",
        body: "Kies Disabled, Shadow (observe) of Live (serve AI). Bij Shadow draait de AI mee, maar zien bezoekers nog niets van de uitkomst.",
      },
      {
        target: "integrations-enrichment",
        title: "Bezoekers verrijken",
        body: "Zet Enable enrichment aan en kies per bron wat meedoet. Verrijking kost enrichment credits.",
      },
      {
        target: "integrations-save",
        title: "Alles samen opslaan",
        body: "Alle kaarten op deze pagina bewaar je in één keer met Save all settings.",
      },
    ],
  },
  {
    id: "pipeline", version: 1, section: "pipeline", title: "Rondleiding door Pipeline",
    steps: [
      {
        target: "pipeline-wave",
        title: "Vaste groepen",
        body: "De stappen zijn verdeeld over vaste groepen die na elkaar draaien. In welke groep een stap zit, kun je niet veranderen.",
      },
      {
        target: "pipeline-controls",
        title: "Aan, uit en volgorde",
        body: "Met de schakelaar zet je een stap aan of uit, met de pijltjes verschuif je hem binnen zijn groep. Een uitgezette stap kost geen credits.",
      },
      {
        target: "pipeline-save",
        title: "Opslaan of terugzetten",
        body: "Bewaar je keuzes met Save changes. Reset to defaults wist je eigen volgorde en keuzes.",
      },
      {
        target: "pipeline-first-party",
        title: "Gedeelde bedrijfsgegevens",
        body: "Kies bij Consume en Contribute voor Inherit, On of Off en klik op Save. Dit sla je los van de stappen hierboven op.",
      },
    ],
  },
  {
    id: "calendar", version: 1, section: "calendar", title: "Rondleiding door Calendar",
    steps: [
      {
        target: "calendar-enable",
        title: "Je eigen agenda",
        body: "Vink dit aan om afspraken van bezoekers in je eigen Google Calendar te laten zetten.",
      },
      {
        target: "calendar-share",
        title: "Agenda delen",
        body: "Deel je agenda in Google Calendar met het adres dat hier staat. Geef daarbij het recht \"Make changes to events\", anders kan het platform geen afspraken maken.",
      },
      {
        target: "calendar-id",
        title: "Welke agenda",
        body: "Plak hier de Calendar ID. Die vind je in Google Calendar bij de instellingen van de agenda onder \"Integrate calendar\".",
      },
      {
        target: "calendar-hours",
        title: "Je werktijden",
        body: "Bepaal vanaf welk uur het eerste tijdslot begint en voor welk uur het laatste eindigt.",
      },
      {
        target: "calendar-save",
        title: "Opslaan",
        body: "Klik op Save om je agenda en werktijden te bewaren.",
      },
    ],
  },
  {
    id: "webhooks", version: 1, section: "webhooks", title: "Rondleiding door Webhooks",
    steps: [
      {
        target: "webhooks-lead", section: "leads",
        title: "Webhook voor leads",
        body: "Hier zie je waar het bericht over gekwalificeerde leads heen gaat en hoe de laatste verzendingen gingen. Instellen doe je via Configure in Leads.",
      },
      {
        target: "webhooks-rules",
        title: "Losse webhookregels",
        body: "Deze regels sturen een bericht als hun voorwaarde klopt. Ze veranderen niets aan wat bezoekers op je site zien.",
      },
      {
        target: "webhooks-add",
        title: "Een regel maken",
        body: "Klik op New webhook rule, vul een label en een https adres in en kies de voorwaarden en de velden die mee moeten. Bewaar met Save webhook rule.",
      },
      {
        target: "webhooks-combine", section: "rules",
        title: "Regels met een variant",
        body: "Regels die een variant tonen en ook een webhook sturen, zie je hier alleen. Aanpassen doe je in Rules.",
      },
    ],
  },
  {
    id: "snippet", version: 1, section: "snippet", title: "Rondleiding door Snippet",
    steps: [
      {
        target: "snippet-tabs",
        title: "Tabbladen",
        body: "Op Install zet je de snippet klaar. De andere tabbladen zijn voor de fijnafstelling, zoals selectors, beveiliging, timing en toestemming.",
      },
      {
        target: "snippet-status", section: "snippet-install",
        title: "Aan of uit",
        body: "Hier zie je of de snippet actief is. Met de schakelaar zet je hem aan of uit, en staat hij uit dan zien bezoekers direct je gewone inhoud.",
      },
      {
        target: "snippet-site-key", section: "snippet-install",
        title: "Je sitesleutel",
        body: "Maak een sleutel met Generate site key. Regenerate key maakt de oude sleutel meteen ongeldig, dus vervang dan ook de code op je site.",
      },
      {
        target: "snippet-script", section: "snippet-install",
        title: "De code voor je site",
        body: "Kopieer deze code met Copy en plak hem in de head van je website. Laat het woord async erin staan.",
      },
      {
        target: "snippet-markup", section: "snippet-install",
        title: "Onderdelen markeren",
        body: "Hier zie je hoe je onderdelen van je pagina markeert, zodat het platform weet wat het mag vervangen.",
      },
    ],
  },
  {
    id: "setup", version: 1, section: "setup", title: "Rondleiding door Setup",
    steps: [
      {
        target: "setup-readiness",
        title: "Wat er nog moet",
        body: "Deze lijst laat zien welke controles al slagen en welke nog openstaan voordat je live gaat.",
      },
      {
        target: "setup-design", section: "design-theme",
        title: "Thema en design",
        body: "Via Open Design kies je de look van je site of stel je hem zelf samen.",
      },
      {
        target: "setup-site-builder",
        title: "Klaar om te bouwen",
        body: "Hier controleer je of templates, blokken en je CMS goed zijn ingesteld.",
      },
      {
        target: "setup-create-site",
        title: "Je site vullen",
        body: "Met Initialize site zet je de eerste pagina's en inhoud klaar. Kies je Replace all content, dan overschrijf je ook teksten die je zelf hebt geschreven.",
      },
      {
        target: "setup-domains",
        title: "Je eigen domein",
        body: "Voeg een domein toe met Add en zet de getoonde DNS-records bij je domeinregistrar. Daarna controleer je ze met Check.",
      },
    ],
  },
  {
    id: "settings", version: 1, section: "settings", title: "Rondleiding door Settings",
    steps: [
      {
        target: "settings-identity",
        title: "Naam en domeinen",
        body: "Bij Identity pas je de naam, slug, domeinen en tijdzone van je website aan.",
      },
      {
        target: "settings-package", section: "billing-plan",
        title: "Je pakket",
        body: "Hier zie je je huidige plan. Wijzigen doe je via Manage subscription op de pagina Billing.",
      },
      {
        target: "settings-features",
        title: "Functies",
        body: "Zet functies zoals Experiments, AI en Analytics aan of uit. Sommige functies vragen om een hoger plan.",
      },
      {
        target: "settings-save",
        title: "Opslaan",
        body: "Alle kaarten hierboven bewaar je samen met Save changes.",
      },
      {
        target: "settings-self-service",
        title: "Zelf aan de slag",
        body: "Kies of je zelf varianten en teksten maakt of dat je bureau dat doet. De schakelaar werkt meteen, zonder opslaan.",
      },
      {
        target: "settings-retention",
        title: "Gegevens na opzegging",
        body: "Stel in hoeveel dagen na opzegging persoonsgegevens worden bewaard en klik op Save.",
      },
    ],
  },
  {
    id: "billing", version: 1, section: "billing", title: "Rondleiding door Billing",
    steps: [
      {
        target: "billing-balance",
        title: "Je saldo",
        body: "Hier zie je je enrichment credits, de status van je tegoed en wat je vandaag en deze maand hebt verbruikt.",
      },
      {
        target: "billing-tabs",
        title: "Tabbladen",
        body: "Elk tabblad gaat over een eigen onderwerp, zoals bijkopen, je plan, extra bezoeken en je facturen.",
      },
      {
        target: "billing-categories", section: "billing-credits",
        title: "Waar je credits heen gaan",
        body: "Bij Usage by Category zie je je verbruik van deze maand voor Recognition, Adaptation en Brainpower.",
      },
      {
        target: "billing-budget", section: "billing-credits",
        title: "Een maximum per maand",
        body: "Stel een Monthly credit cap in en kies wat er gebeurt als die is bereikt. Bewaar met Save changes.",
      },
      {
        target: "billing-cost-controls", section: "billing-credits",
        title: "Kosten beperken",
        body: "Zet hier een hele categorie uit. Dat merk je direct in de personalisatie op je site.",
      },
    ],
  },
  {
    id: "users", version: 1, section: "users", title: "Rondleiding door Users",
    steps: [
      {
        target: "users-new",
        title: "Nieuwe gebruiker",
        body: "Met New user maak je een nieuwe gebruiker aan.",
      },
      {
        target: "users-assign",
        title: "Toegang geven",
        body: "Kies een bestaande gebruiker en klik op Assign om hem toegang tot deze werkruimte te geven.",
      },
      {
        target: "users-assigned",
        title: "Wie er toegang heeft",
        body: "Per gebruiker zie je de status en de laatste inlog. Met Remove kan iemand direct niet meer in deze werkruimte.",
      },
      {
        target: "users-platform-admins",
        title: "Platformbeheerders",
        body: "Platformbeheerders hebben altijd toegang tot elke werkruimte. Je kunt ze hier niet weghalen.",
      },
    ],
  },
  {
    id: "ads", version: 1, section: "ads", title: "Rondleiding door Ads",
    steps: [
      {
        target: "ads-enable",
        title: "Adverteerdersmodus",
        body: "Met Enable advertiser mode wordt je account een advertentieaccount. Weergaven en klikken gaan dan van je tegoed af.",
      },
      {
        target: "ads-account", section: "billing",
        title: "Sleutel en tegoed",
        body: "Hier zie je de sleutel die uitgevers gebruiken en je tegoed. Is het tegoed op, dan worden er geen advertenties getoond.",
      },
      {
        target: "ads-slots",
        title: "Advertentieplekken",
        body: "Kies welke plekken je aanbiedt. Alleen de plekken die aan staan, komen in de code voor uitgevers.",
      },
      {
        target: "ads-embed",
        title: "Code voor uitgevers",
        body: "Geef deze code aan een uitgever. Die plakt hem op de plek waar je advertentie moet verschijnen.",
      },
      {
        target: "ads-new",
        title: "Een advertentie maken",
        body: "Vul onder meer de naam, de plek, de inhoud en de doelgroep in en klik op Create ad.",
      },
      {
        target: "ads-list",
        title: "Je advertenties",
        body: "Per advertentie zie je de uitgaven, weergaven en klikken. Met Edit pas je hem aan, met Pause en Resume zet je hem stil of weer aan.",
      },
    ],
  },
  {
    id: "publishers", version: 1, section: "publishers", title: "Rondleiding door Publishers",
    steps: [
      {
        target: "publishers-totals",
        title: "De totalen",
        body: "Hier zie je het standaardpercentage voor uitgevers, wat ze in totaal hebben verdiend en wat nog openstaat.",
      },
      {
        target: "publishers-table",
        title: "Je uitgevers",
        body: "Elke rij is een website waarop je advertenties verschijnen, met de omzet, het percentage en wat al is uitbetaald.",
      },
      {
        target: "publishers-manage",
        title: "Een uitgever beheren",
        body: "Via Manage stel je een eigen percentage in, vul je gegevens in en leg je een uitbetaling vast. Record payout maakt zelf geen geld over.",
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
