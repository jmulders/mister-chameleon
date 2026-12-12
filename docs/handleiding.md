# Handleiding

## Zo werkt je workspace {#begin}

In je workspace stel je in hoe je website zich aanpast aan wie er kijkt. Je bepaalt welke teksten en blokken er zijn, voor welke bezoekers ze bedoeld zijn en hoe je site eruitziet. Je ziet ook wie er langskomt en wat dat oplevert.

Bovenaan staan de hoofdgroepen. Heeft een groep meer pagina's, dan zie je daaronder een tweede rij met tabbladen.

- **Overview** geeft een overzicht van je site en wat er nog moet gebeuren. Zie [Overview](#overview).
- **Design** bepaalt hoe je site eruitziet. Zie [Theme](#design-theme).
- **Content** gaat over je pagina's, formulieren en bestanden. Zie [CMS](#content-cms).
- **Personalization** bevat de blokken en varianten die per bezoeker kunnen wisselen. Zie [Adaptive blocks](#blocks).
- **Rules** bepaalt welke bezoeker welke variant ziet. Zie [Rules](#rules).
- **Audience** laat zien wie je bezoekers zijn: interesses, segmenten, bedrijven en leads. Zie [Leads](#leads).
- **Platform** bevat de koppelingen met je eigen site en andere systemen. Zie [Integrations](#integrations) en [Snippet](#snippet).
- **Admin** gaat over je instellingen, je abonnement en wie er toegang heeft. Zie [Settings](#settings) en [Billing](#billing).

**Uitleg bij elke pagina**

Rechts in de rij met tabbladen staat een rond vraagteken. Klik je erop, dan opent de uitleg bij de pagina waar je bent, in een paneel aan de rechterkant. Je pagina blijft gewoon staan. Pagina's met eigen tabbladen, zoals Snippet en Billing, hebben ook een vraagteken naast die tabbladen. Dat opent de uitleg bij het tabblad dat openstaat. Onderaan het paneel staat de link "Hele handleiding" naar deze pagina.

**Wat je ziet hangt af van je rol**

Sommige knoppen en pagina's zijn er alleen voor platformbeheer, bijvoorbeeld het wijzigen van je pakket of het handmatig toekennen van credits. Zie je iets uit deze handleiding niet terug, dan is het voor jouw account niet beschikbaar.

**Wijzigingen opslaan**

De meeste pagina's hebben een eigen knop om op te slaan. Wat je niet opslaat, geldt niet voor je bezoekers. Bij regels werkt het zo: pas na "Save changes" zien bezoekers het verschil.

## Overview {#overview}

Overview is de startpagina van je omgeving. Je ziet in één oogopslag hoe je account ervoor staat. Vanaf hier spring je snel door naar de pagina's die je het vaakst nodig hebt.

**Wat kun je hier doen**
- Bovenaan zie je je naam, je pakket ("Starter", "Growth" of "Pro") en de status "Active" of "Inactive". "Active" betekent dat meten aanstaat en in je pakket zit.
- Klik op je domeinnaam of op "Open site" om je website in een nieuw tabblad te openen.
- Gebruik de kaarten onder "Quick actions" om direct naar [Setup](#setup), [Design](#design), [Settings](#settings), [Rules](#rules), [Billing](#billing), [CMS](#content-cms), [AI](#ai) of [Debug](#debug) te gaan.
- Bekijk onder "Readiness" welke stappen nog openstaan. De kaart telt hoeveel controles geslaagd zijn en geeft bij elke open stap een hint. Voorbeelden zijn "Primary website URL set" en "Theme preset selected".
- Lees onder "Configuration snapshot" je huidige instellingen terug in de blokken "At a glance", "Package capabilities" en "Platform capabilities".

**Let op**
Deze pagina is alleen een overzicht. Je wijzigt hier niets. Is je account een advertentieaccount, dan zie je hier een eigen overzicht voor je advertenties.

## Design {#design}

Onder Design bepaal je hoe je website eruitziet. Het actieve thema vormt de basis en alles wat je op de andere tabs aanpast, komt daar bovenop. Op elke tab staat de knop "Reset design" waarmee je terug kunt naar een schone start.

### Theme {#design-theme}

Op Theme kies je een kant-en-klare look. Een thema zet in één keer je kleuren, typografie, knoppen, afronding, header en footer en de basisstijl van je blokken.

**Wat kun je hier doen**
- Bekijk onder "Currently applied" welk thema actief is en hoeveel eigen aanpassingen erbovenop liggen ("Site design tokens" en "Block token sets").
- Open "Find by colour" en vul je merkkleuren in bij "Primary", "Background", "Accent" en "Foreground". De thema's worden dan gerangschikt op hoe goed ze bij je kleuren passen. Je ziet ook of het contrast goed leesbaar is. Filter op "All", "Light" of "Dark" en op "Hue family".
- Past geen thema goed, maak dan een eigen look van je kleuren. Kies eventueel kleuren voor "Header", "Footer" en "Top band", een "Heading font" en "Body font", geef een "Name" en klik "Save as token set". De look wordt bewaard en meteen toegepast.
- Blader door de galerij, gegroepeerd per categorie, en klik "Apply" bij het thema dat je wilt. Het actieve thema krijgt het label "Active" en de knop "Reapply".

**Let op**
Een thema geldt direct op je live website. Zie je na "Apply" weinig verschil, dan liggen er waarschijnlijk eigen aanpassingen bovenop. Met "Reset design" en daarna "Yes, reset" wis je alle ontwerpaanpassingen (kleuren, tokens, lettertypes en thema) en ga je terug naar de standaard. Dat kun je niet ongedaan maken. Je koppelingen op [Theme switching](#theme-switching) blijven wel bewaard.

### Customize {#design-customize}

Op Customize bouw je een eigen look of stem je het thema tot in detail af.

**Wat kun je hier doen**
- Gebruik de "Preset builder". Hij begint bij je huidige look ("Current look"). Kies bij "Start from" eventueel een ander vertrekpunt en pas kleuren, lettertypes, knoppen, afronding, header, ruimte en focusstijl aan. De "Live preview" laat meteen zien hoe het wordt. Klik "Save to tenant" om de look op te slaan.
- Importeer bij "Import theme preset (Figma / DTCG)" een JSON-bestand met "Choose preset JSON...". Dat kan een eerder bewaarde look zijn of een export uit Figma of Tokens Studio.
- Bewaar je huidige look als herbruikbare set bij "Save current tokens as set" met "Save set".
- Beheer je sets onder "Saved token sets" met "Apply", "Rename", "Update with current" en "Delete". Sets met het label "Platform" kun je toepassen maar niet wijzigen.
- Stel in de "Advanced token editor" elke waarde los in, zoals kleuren, afronding, ruimte, randen, schaduwen, beweging, componenten en de kleuren van header en footer. Klik daarna "Save tokens". Elke waarde wordt gecontroleerd. Klopt er een niet, dan zie je dat en wordt er niets opgeslagen.

**Let op**
Een look uit de Preset builder, een geïmporteerd bestand of een toegepaste set vervangt je huidige look in één keer, net als een preset. Ook de stijl van je blokken wordt dan opnieuw uit die look afgeleid. Bewaar je huidige look eerst als set als je terug wilt kunnen. Alles wat je hier opslaat, staat direct live.

### Header & footer {#design-layout}

Op Header & footer (tot december 2026 heette dit tabblad Layout) kies je de vorm van je header en footer en stel je je logo's in. Kleuren regel je hier niet. Die staan op [Customize](#design-customize).

**Wat kun je hier doen**
- Kies bij "Header variant" tussen "Minimal", "Flyout", "Mega" en "Transparent". Transparent zweeft zonder achtergrond over de bovenkant van je pagina.
- Kies bij "Footer variant" tussen "Minimal", "Corporate" en "Branding". Stel de ruimte in met "Compact" of "Spacious".
- Pas onder "Navigation typography" de grootte, dikte en letterafstand van je menulinks aan. Met "Clear override" zet je een veld terug naar de standaard van je thema.
- Klik "Save layout settings" om op te slaan.
- Kies onder "Branding logos" je logo bij "Logo (light / primary)" en eventueel een witte variant bij "Logo: dark surface". Klik "Pick logo from library or upload", vul "Alt text" in en klik "Save branding". Met "Remove logo" haal je een logo weg.

**Let op**
Zonder donkere logovariant toont een donkere header of footer het lichte logo. Je logo's komen uit je [Assets](#content-assets).
Een logo dat je hier instelt, gaat voor het logo in je CMS. Laat je beide leeg, dan toont de site het logo uit het CMS.
"Auto" bij header en footer volgt de instelling in je CMS als die er is, anders de standaard van je thema. Een keuze hier, ook bij "Navigation typography", gaat altijd voor het CMS.

### Typography {#design-typography}

Op Typography bepaal je de lettertypes van je site. Standaard komen ze uit het actieve thema. Wil je eigen lettertypes, dan kies je "My own fonts".

**Wat kun je hier doen**
- Kies bovenaan tussen "Theme fonts" en "My own fonts". Die keuze slaat direct op.
- Kies een lettertype bij "Headings" en bij "Text". Leeg bij Headings betekent: dezelfde als de tekst. Als bron kies je een systeemlettertype, een Google Font of een eigen lettertype.
- Onder "Advanced" staan de serif- en codelettertypes en een lettertype per soort element (tekst, knoppen en menu's, code).
- Upload een eigen lettertype per gewicht als woff2 of woff met "Upload". Met "Remove" haal je het weer weg. Gebruik voor de naam alleen letters, cijfers, spaties, streepjes of lage streepjes. De site laadt het bestand zodra een lettertype-instelling die naam gebruikt.
- Stel "Text size" en "Line height" in.
- Klik "Save fonts" om je keuzes op te slaan.
- Klik "Forget my fonts" om je eigen lettertypes te wissen en terug te gaan naar die van het thema.

**Let op**
De schakelaar slaat direct op. Een override blijft staan als je later een ander thema kiest. Wil je weer de lettertypes van het thema, gebruik dan "Reset to theme defaults".
De lettertypes gelden ook in je blokken. Een thema dat [Theme switching](#theme-switching) op een bepaald moment toont, brengt wel zijn eigen lettertypes mee. Staat er zo'n regel aan, dan zie je je eigen lettertypes alleen buiten die momenten.

### Block styles {#design-block-styles}

Op Block styles stel je de stijl in die al je contentblokken en adaptieve blokken overnemen. Bovenaan kies je een van twee delen. Lettertypes staan op [Typography](#design-typography), beweging op [Motion](#design-motion).

**Wat kun je hier doen**
- Bij **All blocks** vul je onder "Colours and shapes" de kleuren, knoppen, kaarten en hoeken in die elk blok deelt. De groepen die je het vaakst aanpast staan open, en per groep zie je hoeveel waarden er zijn ingevuld. Onder "Per block type" kies je een blok, zoals Hero, Proof, Feature grid, CTA of Forms, en vul je de kleuren van alleen dat blok in. Een leeg veld volgt het thema. Klik "Save". Onder "More" vind je een voorbeeld, "Start from a variation…", importeren en exporteren als JSON en "Clear all values".
- Bij **Single blocks** maak je herbruikbare stijlen, zoals een donkere sectie. Klik "+ Add set", vul "Name", "Key (slug)" en eventueel een omschrijving in en klik "Save token sets". Met "Load example sets" krijg je uitgewerkte voorbeelden.

**Let op**
Een stijl voor één blok doet pas iets als je de key aan een blok koppelt. Dat doe je in het veld "Token set" bij een pagina op [Pages](#content-pages) of bij een blok op [Adaptive blocks](#blocks). "Remove" bij een set geldt pas na "Save token sets".

### Motion {#design-motion}

Op Motion stel je in hoe blokken binnenkomen en opvallen. Bovenaan kies je een van drie delen.

**Wat kun je hier doen**
- Bij **Per block type** kies je een bloktype, links in de lijst of op je telefoon in de keuzelijst, en geef je elk blok van dat type een effect, bijvoorbeeld "Count up (numbers)" bij Stats zodat de cijfers optellen. Kies een effect, klik "Add effect" en dan "Save". Elk type slaat apart op. Het getal achter een type is het aantal effecten, en bovenaan staan de types die al een effect hebben.
- Bij **All blocks** kies je de effecten voor elk blok zonder eigen effect en zonder effect voor zijn type, en klik je "Save default effects".
- Bij **Effect sets** maak je een set met een naam die je aan een los blok geeft in de paginabouwer of de blokeditor, of verwijder je er een met "Delete".

**Let op**
Een blok met een eigen effect houdt dat. Daarna telt het effect van het bloktype, en pas daarna de effecten voor alle blokken. Per groep (binnenkomst, accent, doorlopend) geldt één effect. Geavanceerde effecten staan standaard uit en spelen nooit bij bezoekers die minder beweging hebben ingesteld.

### Theme switching {#theme-switching}

Met Theme switching laat je bepaalde bezoekers een ander thema zien. Je koppelt een voorwaarde aan een thema. Gaat de voorwaarde af, dan ziet die bezoeker het gekoppelde thema zolang zijn bezoek duurt.

**Wat kun je hier doen**
- Bovenaan staat "When which style shows". Daar zie je per uur van een gewone week welke stijl een bezoeker krijgt, met de kleur van die stijl. Eronder staat per stijl hoeveel uur per week hij in beeld is, en hoeveel uur je eigen stijl te zien is. Beweeg over een vakje voor het uur en de regel. Het huidige uur heeft een rand.
- Onder "Also, on top of the week" staan de koppelingen die niet aan de klok hangen, zoals feestdagen, vaste datums, campagnelinks of telefoons. Je ziet wanneer ze gelden en of ze dan voorgaan op de week. Staat er "on today", dan geldt die koppeling vandaag.
- Daaronder zie je "Default theme". Dat thema geldt als geen enkele koppeling past.
- Maak onder "Add mapping" een koppeling. Je hebt drie manieren.
  - Met "Raw condition" kies je bij "When this condition fires…" een eigen regel ("Your rules") of een ingebouwde voorwaarde ("Built-in conditions"), zoals "Christmas season", "Weekend" of "Mobile visitors". Kies bij "… apply this theme" het thema en klik "Add".
  - Met "Context Library" kies je een of meer bezoekersprofielen, eventueel met "Min. confidence". Geef een "Rule label" en "Priority", kies bij "Apply theme" het thema en klik "Add".
  - "Context + condition" werkt hetzelfde, met een extra voorwaarde bij "Additionally require this condition (AND)". Beide moeten dan kloppen.
- Wijzig in de lijst per koppeling het thema, zet hem aan of uit in de kolom "On" of verwijder hem met "Remove mapping".

**Let op**
Koppelingen werken meteen op je live site. Verwijderen gebeurt zonder extra bevestiging. Je eigen regels maak je op [Rules](#rules).
Een ingebouwde voorwaarde of een bezoekersprofiel wisselt alleen het thema. De inhoud die een bezoeker ziet, blijft door je eigen regels bepaald. Koppel je een thema aan een van je eigen regels, dan bepaalt die regel beide.
Verwijder je een koppeling met een ingebouwde voorwaarde of een bezoekersprofiel, dan verdwijnt ook de regel die daarvoor was aangemaakt.
Kunnen je opgeslagen regels niet worden gelezen, dan kun je hier niets wijzigen. Herstel ze eerst op [Rules](#rules).
Het weekoverzicht geldt voor een gewone bezoeker: op een computer, zonder campagnelink en zonder bezoekersprofiel. Gaan de koppelingen samen over alle uren, dan komt je eigen stijl nooit in beeld. Zet er dan een of meer uit.

## Content {#content}

Onder Content beheer je alles rond de inhoud van je website. Denk aan de koppeling met je CMS, pagina's, formulieren, e-mails, brieven en beeldmateriaal. Welke onderdelen je gebruikt, hangt af van waar je pagina's staan. Werk je met een extern CMS zoals Statamic, Sanity of Storyblok, dan schrijf je de teksten daar.

### CMS {#content-cms}

Op Content zie je in een oogopslag welke content je site heeft: per soort een kaart met het aantal, en bovenaan met welk CMS je website werkt en of de verbinding in orde is. Werk je met het ingebouwde CMS van het platform, dan beheer je hier ook je contentvarianten.

**Wat kun je hier doen**
- Bekijk op de regel "CMS" welk CMS gekoppeld is en of de status "Connected" of "Connection failed" is.
- De kaarten tonen hoeveel pagina's, formulieren (met inzendingen in de laatste 30 dagen), e-mails, briefcampagnes (met hoeveel brieven er zijn en hoeveel ervan gescand zijn), bestanden en adaptieve blokken er zijn. Klik een kaart aan om erheen te gaan.
- Klik "Open CMS" om je externe CMS in een nieuw tabblad te openen.
- Bij het ingebouwde CMS zie je onder "Page Inventory" je pagina's. Ontbreekt de homepage, /about of /contact, dan meldt "Missing required pages" dat. Via "Full content stats →" ga je naar [Status](#content-status).
- Beheer de varianten per type, met de tabs "Hero", "Proof", "CTA", "Feature", "Conversion" en "Notification". Klik "+ New variant" om er een te maken, klik een variant aan om hem te bewerken en klik "Save". "Seed defaults" vult startvarianten aan.
- Onder "CMS Sync" zet je startpagina's en startvarianten opnieuw in je CMS met "Sync CMS" of "Resync CMS". Het panel toont vooraf wat het schrijft.

**Let op**
"Delete" bij een variant vraagt eerst om "Confirm delete" en is daarna definitief. Een seed-knop zoals "Seed Sanity content →" vervangt handmatig bewerkte inhoud door de startwaarden. Gebruik je een extern CMS en staan hier toch varianten, dan gaan die voor op je CMS. Je bewerkt of verwijdert ze dan hier.

### Pages {#content-pages}

Op Pages zie je de pagina's die op het platform zelf staan, met titel, slug, template, aantal blokken en laatste wijziging. Hier bewerk je de opbouw van zo'n pagina.

**Wat kun je hier doen**
- Klik "Edit →" bij een pagina om de editor te openen. Met "View page" bekijk je de pagina op je site.
- Wijzig onder "Identity" de "Title" en "Slug" en klik "Save changes".
- Stel onder "Context slots" de adaptieve plekken voor en na je inhoud in ("Before content" en "After content"). Kies welke varianten mogen bij "Allowed variants" en welke als terugval dient bij "Fallback variant". Klik "Save context slots".
- Bouw onder "Content flow" de pagina op. Voeg blokken toe met "Add block", kies een "Block type" en "Variant" en eventueel een "Token set" of een afbeelding met "Pick image". Verplaats blokken met "Move up" en "Move down" of haal ze weg met "Remove block". Klik "Save content flow".

**Let op**
Elke sectie slaat apart op, dus klik per sectie op de eigen opslaanknop. Een nieuwe slug geeft de pagina een nieuw adres. Staan je pagina's in een extern CMS, dan is deze lijst leeg en werk je in dat CMS.

### Blueprints {#content-blueprints}

Blueprints zijn kant-en-klare opzetten per branche. Eén blueprint zet in één keer pagina's, gedragsregels, scoreregels en reeksen voor je klaar. Je kiest er een bij het opzetten van de site: Setup › Initialize the site › "Industry setup". Deze pagina staat niet meer in het Content-menu. Je opent hem vanuit die stap met "Compare the blueprints".

**Wat kun je hier doen**
- Blader door "Industry blueprints" en klik een blueprint aan voor een voorbeeld.
- Bekijk in het voorbeeld welke "Pages", "Behavioral Rules" en "Scoring Rules" erin zitten.
- Klik "Activate Blueprint". Na de vraag "Are you sure?" bevestig je met "Yes, apply blueprint" of stop je met "Cancel".
- Vink "Force overwrite (replaces existing rules and scoring rules)" aan als je bestaande regels en scoreregels wilt laten vervangen.
- Na afloop zie je hoeveel regels, scoreregels en reeksen zijn aangemaakt.

**Let op**
Activeren werkt direct door op je site. Je gedragsregels op [Rules](#rules) worden vervangen door die van de blueprint, ook zonder Force. Heeft de blueprint een aanbevolen thema, dan verandert ook je thema. Bestaande pagina's met dezelfde slug blijven staan. Scoreregels en reeksen die al bestaan, worden zonder Force overgeslagen. Zie ook [Scoring](#scoring).

### Forms {#content-forms}

Onder Forms regel je wat er gebeurt als een bezoeker een formulier op je site invult. Wie krijgt een melding, krijgt de inzender een bevestiging en hoe lang blijven inzendingen bewaard?

**Wat kun je hier doen**
- Bovenaan zie je of e-mail klaar is ("Email ready") en waar elke instelling vandaan komt.
- Kies bij "Email Transport" voor "Use platform default" of een eigen verzendaccount. De keuzes staan in de lijst. Vul "Sender identity" in, klik "Save transport" en controleer het met "Send test".
- Zet bij "Notification Recipients" de adressen die een melding krijgen, één per regel, en klik "Save recipients".
- Stel bij "Default Form Behavior" in of inzendingen bewaard worden, of de inzender een bevestiging krijgt, een "Webhook URL", een succesbericht of een doorverwijzing. Klik "Save behavior".
- Vul bij "Spam protection" je eigen sleutels in en klik "Save Turnstile keys".
- Kies bij "Submission retention (GDPR)" hoe lang inzendingen blijven staan en klik "Save".
- Klik in "Registered Forms" op "Configure" voor één formulier. Zet daar "Override Tenant Defaults" aan, kies meldingen, bevestiging, opslag, spamcontrole, adresvelden en indeling, en klik "Save overrides". Onder "Variants" maak je alternatieve versies met "Add variant".
- Via "All submissions" of "View submissions" open je de inzendingen. Filter, zoek, klik "Export CSV" of verwijder een inzending met "Delete".

**Let op**
Met een bewaartermijn worden oudere inzendingen elke dag automatisch verwijderd. Een verwijderde inzending is weg. Een formuliervariant toon je via een regel op [Rules](#rules). De spamcontrole per formulier werkt pas als de sleutels hier zijn ingevuld.

### Email {#content-email}

Op Email regel je de e-mails die je site naar bezoekers en leads stuurt: wanneer elke e-mail verstuurd wordt, wat erin staat en wie hem kreeg. De inhoud past zich per ontvanger aan, met dezelfde blokken als op je website. De pagina heeft vier tabbladen.

**Wat kun je hier doen**
- **When** toont elke e-mail die automatisch verstuurd wordt. Per e-mail zie je wat hem laat versturen, of hij aan staat ("On", "Off" of "By hand"), waar je dat instelt en hoeveel er de afgelopen 30 dagen verstuurd zijn, mislukt of niet verstuurd. Dat zijn:
  - de bevestiging per formulier. Die zet je aan of uit op [Forms](#content-forms);
  - de opvolgmail na een formulier. Zet hier "On" aan, kies een e-mail en klik "Save". Wie voor het eerst een formulier invult, krijgt die één keer. Staat er ook een bevestiging aan, dan waarschuwt de pagina dat iemand twee e-mails krijgt;
  - de opvolgmail na een brief, een paar dagen na een scan. Die stel je in op [Letters](#content-letters);
  - een campagne, die je zelf verstuurt bij Send.
- Bij **Templates** kies je bovenaan één e-mail. Daaronder stel je bij "Content" het "Subject", de "Preheader" en de blokken in. Voeg blokken toe met "+ Add block…", "+ Add text" of "+ Add HTML", haal ze weg met "Remove" en klik "Save". "Reset to default" zet de e-mail terug. Bij "Variants" maak je een versie met eigen onderwerp, voorbeeldtekst en blokken; een regel op [Rules](#rules) bepaalt wie welke variant krijgt. Bij "Preview and test" vul je een adres in en klik je "Preview". Je ziet of het adres een bekende lead is ("known lead") of de standaardversie krijgt. Met "Send test" stuur je die versie naar een testadres.
- Bij **Send** stuur je een e-mail naar een groep [Leads](#leads). Filter op "Industry" en "Company size", klik "Load audience", selecteer ontvangers en klik "Send campaign to".
- **Sent** toont elke e-mail die verstuurd is: wanneer, aan wie, welke e-mail en waarom (bevestiging, opvolgmail, campagne of test), het onderwerp en de status. "Not sent" betekent dat het adres op je [Suppression](#suppression)-lijst staat. Zoek op adres, filter op e-mail of status en blader met "Previous" en "Next".

**Let op**
Een campagne verstuurt echte e-mails en die kun je niet terughalen. Adressen op je [Suppression](#suppression)-lijst worden altijd overgeslagen en niemand krijgt dezelfde campagne twee keer. Verzending gebruikt de e-mailinstellingen op [Forms](#content-forms). E-mails aan je eigen team, zoals een melding van een nieuwe inzending, staan niet op deze pagina.

### Letters {#content-letters}

Op Letters maak je gedrukte brieven met een persoonlijke QR-code voor je [Target accounts](#accounts). De QR-code opent de persoonlijke link van de lead, dus de site personaliseert voor dat account, en elke scan telt voor de campagne.

**Wat kun je hier doen**
- Letters toont al je campagnes in een lijst. Zoek op naam of code, kies "Not printed yet" of "Letters out" en sorteer door op een kolomkop te klikken. Maak met "+ New campaign" een campagne: één verzending, met een naam en een code die in de QR-link komt.
- Klik op een campagne om die te openen. Voeg op het tabblad "Letters" met "+ Add leads" leads toe. Een lead heeft een postadres nodig; dat vul je in bij [Target accounts](#accounts). Zoek, filter (bijvoorbeeld "To print" of "Scanned") en sorteer de brieven, en blader met de knoppen onder de lijst. Download het printbestand voor een drukker met "Download print file (zip)": de adressen, een QR-code per brief en een leesmij. Vink "For Excel (Dutch)" aan als je de lijst in een Nederlandse Excel opent.
- Laat je de brieven drukken door een drukkerij, download dan bij "Through a print shop" de "Print-ready PDF": alle brieven die nog geprint moeten worden, één A4 per brief, met het adres op de plek van het venster van een vensterenvelop (C5 of DL, venster links). Bij meer dan 100 brieven krijg je meerdere delen. Heeft de drukkerij ze gepost, klik dan "Mark all … in print file as posted", of selecteer brieven en klik "Mark … selected as posted". Vanaf die dag tellen de opvolgingen.
- Kies op "Letter text" bij "The look" hoe de brief eruitziet: "Plain" (zwarte tekst), "Your house style" (je logo, merkkleur en lettertypen uit Design, met een voettekst als je wilt) of "Your own letterhead" (je eigen briefpapier als A4-afbeelding, liefst 2480 × 3508 pixels). Houd op briefpapier het gemarkeerde adresvak vrij: daar komen het adres en de postzegel. Bekijk het resultaat met "Preview a letter" of een gratis proefbrief onder Sending.
- Vul op "Letter text" daaronder de afzender, de ondertekening en de twee AVG-gegevens in: die staan op elke brief. Pas daaronder de brief zelf aan met "Edit the letter". Wil je per soort bedrijf een andere tekst, maak dan een variant met een conditie, net als een regel (bijvoorbeeld branche of bedrijfsgrootte). Elke lead krijgt de eerste variant die past, en anders de gewone brief.
- Op "Sending" staan drie manieren om de brieven te laten drukken en posten: door Mister Chameleon, door je eigen drukkerij (met de PDF op het tabblad "Letters"), of via een print-and-mail-dienst met je eigen account: Print.one (Nederland) of Stannp. Koppel Print.one met je API-sleutel, kies je Print.one-campagne met het product Letter A4, maak eerst een gratis "Test letter (free, PDF)" en verstuur dan. Laat Mister Chameleon de brieven drukken en posten via "Printed and posted by Mister Chameleon", als het platform dat aanbiedt. Je ziet de prijs per brief, het totaal en je tegoed. Klik "Order printing" en bevestig: het bedrag gaat van je tegoed af. Tot het drukken begint kun je de opdracht annuleren met "Cancel", dan krijg je het bedrag terug. Te weinig tegoed? Waardeer op onder Billing.
- Koppel op "Sending" je Stannp-account om de brieven te laten drukken en posten. Stuur eerst een testbrief: die kost niets en laat zien of het adres in het venster valt.
- Zie op "Results" hoeveel brieven zijn verstuurd, bezorgd, gescand en geconverteerd, ook per tekstvariant, en wie er scande. Scant iemand een brief voor het eerst, dan zie je dat altijd onder het belletje rechtsboven in de admin. Vul bij "Alerts to sales" een e-mailadres in om ook een mail te krijgen; Slack werkt alleen als je een Slack-webhook hebt ingesteld. Kies daar ook wat er gebeurt als iemand scant maar niet converteert: niets, "Remind sales" (een herinnering onder het belletje en per mail naar die adressen, plus Slack als dat is ingesteld), een e-mail aan de lead of "Send a second letter" uit een campagne die je kiest. Vink "Send a second letter when nobody scanned the first one" aan om ook wie niet scande na een aantal dagen een tweede brief te sturen. Met Stannp gekoppeld gaat die vanzelf de deur uit, anders staat hij in die campagne klaar om te printen.

**Let op**
Brieven gaan alleen naar actieve leads met een volledig adres, die zich niet hebben afgemeld op [Suppression](#suppression). Echte brieven via Stannp kosten geld van je Stannp-saldo en gaan niet terug zodra Stannp drukt. Komen de gegevens niet van de persoon zelf, dan moet de brief zeggen waar ze vandaan komen en hoe je je afmeldt; vul daarvoor de twee velden op "Letter text" in.

### Assets {#content-assets}

Assets is je mediabibliotheek. Hier upload en beheer je de afbeeldingen en video's die je op pagina's, in blokken en als logo gebruikt.

**Wat kun je hier doen**
- Klik "Upload image" om een afbeelding of video toe te voegen.
- Zoek met "Search by name or title…" en filter op tag ("All tags") of map ("All folders" of "Unfiled").
- Maak een nieuwe map met "New folder…" en "Create".
- Wissel tussen raster en lijst met de knoppen voor de weergave.
- Kopieer het adres van een bestand met "Copy URL" of open het origineel met "Open original".
- Pas met "Edit metadata" de "Title", "Alt text", "Tags (comma-separated)" en "Folder" aan en klik "Save".
- Verwijder een bestand met "Delete".

**Let op**
Verwijderen kun je niet ongedaan maken. Controleer eerst of het bestand nog ergens op je site staat. Vul altijd een alt-tekst in, zodat schermlezers weten wat er op de afbeelding staat.

### Status {#content-status}

Status geeft een overzicht van de pagina's die op het platform staan. Je wijzigt hier niets, je kijkt alleen.

**Wat kun je hier doen**
- Bekijk de tellers "Total pages", "Total blocks" en "Templates". Bij "CMS" zie je welk CMS gekoppeld is en of het is ingericht.
- Zie onder "Template breakdown" hoeveel pagina's elk template gebruikt.
- Zie onder "Block types used" welke blokken het vaakst voorkomen.
- Open een pagina vanuit "Recently updated pages", of ga met "Manage pages →" naar [Pages](#content-pages).
- Heb je nog geen pagina's, klik dan "Create the first page →". Kies een preset, vul "Page title" en "URL slug" in en klik "Create page".

**Let op**
Pagina's die in een extern CMS staan, tellen hier niet mee.

## Personalization {#personalization}

Je website heeft vaste plekken die per bezoeker kunnen wisselen. Zo'n plek heet een slot. Voorbeelden zijn de kop bovenaan de pagina (Hero), het blok met bewijs zoals klantverhalen (Proof) en de oproep tot actie (CTA). Voor elk slot maak je blokken. Elk blok is een variant van dat slot en heeft een eigen sleutel, de block key.

Welke variant een bezoeker ziet, bepalen je regels onder [Rules](#rules). Een regel kan bijvoorbeeld zeggen dat iemand die via een advertentie binnenkomt een bepaalde Hero en CTA ziet. Past er geen regel, dan krijgt de bezoeker het "Default plan". Wil je het, dan kan AI per slot meekiezen. Met experimenten test je of een andere combinatie beter werkt, en onder Performance zie je wat personalisatie oplevert.

De tabbladen werken samen. Onder [Adaptive blocks](#blocks) maak en bewerk je de blokken. [Variants](#variants) laat zien welke variant op welke pagina staat. [Performance](#performance) meet het resultaat. [Experiments](#experiments) zet varianten tegen elkaar af en [AI](#ai) legt uit hoe beslissingen tot stand kwamen.

### Adaptive blocks {#blocks}

Hier beheer je de blokken per slot en zie je waar elk blok vandaan komt. Welke variant een bezoeker ziet, bepalen je [regels](#rules).

**Wat kun je hier doen**

- Een slot kiezen met de tabbladen, zoals Hero, Proof en CTA. Heb je highlightblokken, dan verschijnt ook Highlight.
- Zoeken met "Search block key…" en filteren op status of op "Used in rules".
- De status lezen. "Customized" is jouw versie van een platformblok. "Own" is een eigen blok zonder platformversie. "Platform default" komt uit de gedeelde catalogus. "Not configured" bestaat nog niet.
- Een blok bekijken door op de rij of het oog te klikken.
- Met "Edit", "Customize" of "Create" het bewerkpaneel openen voor tekst, opmaak, media en knoppen. Vul alle velden onder "AI / Decision" in als AI dit blok mag kiezen. Sla op met "Save block".
- Op "Used in N rules" klikken voor de regels die het blok gebruiken.
- Met "Generate variant" AI een nieuwe variant laten schrijven.
- Onderaan bij Forms via "Manage" naar je formuliervarianten gaan. Zie [Forms](#content-forms).

**Let op**

- Na "Save block" gaat jouw versie altijd voor de platformversie.
- "Reset to default" gooit jouw versie definitief weg. Regels tonen dan weer de platformversie. Blokken met "Own" hebben deze knop niet.

### Variants {#variants}

Deze pagina laat zien welke variant elke pagina van je site standaard toont. Dat is de terugvaloptie per slot, ingesteld bij de pagina zelf. Je regels kunnen die keuze per bezoeker overschrijven. De pagina is alleen om te bekijken. Je ziet hem alleen als het platform je pagina's beheert.

**Wat kun je hier doen**

- In "Page → Slot assignments" per pagina de variant voor Hero, Proof en CTA bekijken. Een lege cel betekent dat dat slot op die pagina niet is ingesteld.
- In "Variant → Pages" per variant zien op welke pagina's hij staat en waar hij vandaan komt.
- Het ingeklapte deel "Dead variants (no pages reference these keys)" openen. Daar staan varianten die op geen enkele pagina als terugvaloptie staan.
- Met "Refresh" de gegevens opnieuw ophalen, bijvoorbeeld nadat je pagina's hebt aangepast.

**Let op**

- Een variant onder "Dead variants" kan nog steeds verschijnen als een regel hem kiest. Kijk dus eerst bij [Rules](#rules) voordat je iets opruimt.
- "Dead" betekent hier iets anders dan bij [Rule firings](#rules-firings). Hier gaat het om pagina's, daar om regels.

### Performance {#performance}

Levert personalisatie echt meer op? Deze pagina vergelijkt hoe vaak bezoekers een formulier versturen als ze aangepaste inhoud zien, met bezoekers die de standaardpagina krijgen. Je ziet ook waar je leads vandaan komen.

**Wat kun je hier doen**

- Bovenaan de totalen lezen, zoals "Profiles", "Conversions" (verstuurde formulieren), "Conversion rate" en "Personalization lift".
- In "Personalized vs baseline" bezoekers die in een segment vielen vergelijken met de rest.
- In "Conversion by segment" per [segment](#segments) het aantal profielen, conversies en het percentage zien.
- In "Channel attribution" per kanaal zien hoeveel bezoekers, leads en conversies er waren, met "Lead rate" en "Conv. rate". Het kanaal wordt bij het eerste bezoek vastgelegd uit de campagnegegevens in de link of de verwijzende site.

**Let op**

- Het blok "Randomized holdout (true lift)" verschijnt alleen als je onder [Integrations](#integrations) een "Personalization holdout" hebt ingesteld. Een willekeurig deel van je bezoekers krijgt dan de standaardpagina. Alleen die vergelijking laat het echte effect zien. De vergelijking met de baseline is een indicatie.
- De cijfers tellen alleen bezoekers die toestemming gaven.
- Er zit geen toets op of een verschil toeval is. Kijk daarom ook naar de aantallen naast de percentages.

### Experiments {#experiments}

Met een experiment test je een andere combinatie van varianten tegen wat een regel nu laat zien. Elk experiment hoort bij één regel. De ene helft ziet het plan van de regel (de controlegroep), de andere helft ziet de uitdager met de slots die jij hebt aangepast.

**Wat kun je hier doen**

- Alle experimenten aan of uit zetten met de schakelaar "Experiments engine".
- Een experiment maken onder "New plan experiment". Vul "Name" en "ID" in en kies een "Target rule". Kies onder "Challenger plan (bucket 1)" voor minstens één slot een andere variant. Bij "Traffic (%)" bepaal je welk deel van de bezoekers die op de regel vallen meedoet. Kies een "Status" en klik op "Create experiment".
- Onder "Results" per groep de "Visitors", "Requests" en "Rate" zien, met het verschil en een oordeel zoals "Too early to tell" of "Challenger ahead".
- In "All plan experiments" een experiment pauzeren met "Pause", starten met "Activate", aanpassen met "Edit" of verwijderen met "Delete".

**Let op**

- Je hebt eerst een regel nodig. Zie [Rules](#rules).
- Het "ID" kun je later niet wijzigen. Een experiment op "Ended" kun je niet hervatten.
- Lopen er twee actieve experimenten op dezelfde regel, dan telt alleen het oudste.
- Laat een experiment lang genoeg lopen voordat je conclusies trekt.
- Zit A/B-testen niet in je abonnement, dan zie je dat bij de schakelaar.

### AI {#ai}

Deze pagina heet "Decisions". Hij legt uit hoe recente keuzes voor je bezoekers tot stand kwamen. Dat kan via een regel, een experiment, AI of de standaardinstelling. Je stelt hier niets in. De AI-stand zet je onder [Settings](#settings).

**Wat kun je hier doen**

- Onder "AI configuration" de "Mode", het AI-model en de "Confidence threshold" bekijken. In Shadow rekent AI mee maar ziet de bezoeker de uitkomst niet. In Live wordt de AI-keuze getoond als AI zeker genoeg is.
- De tellers "Total decisions", "AI-driven", "Rule-driven" en "AI agreement" lezen.
- In het logboek de laatste vijftig beslissingen bekijken, met het pad, de getoonde varianten en of AI het eens was met de regels.
- Onderaan lezen wat "Rule match", "A/B experiment", "AI decision" en "Default fallback" betekenen.
- Via "View raw AI logs" naar "AI Logs" gaan, met de ruwe beslissingen en hoe vaak AI afweek.

**Let op**

- AI draait alleen op pagina's die het platform zelf toont. Toont je site de blokken via de snippet of een CMS-add-on, dan beslissen alleen de regels en blijft het logboek leeg.
- De stand, het model en de drempel wijzig je onder "AI Settings" in [Settings](#settings).
- De links "Variant AI metadata" en "Platform-wide logs" zie je alleen als platformbeheerder.

## Rules {#rules-group}

Regels bepalen welke bezoeker welke variant ziet. Een regel heeft een voorwaarde (wanneer) en een uitkomst (wat de bezoeker te zien krijgt). Onder [Rules](#rules) maak je de regels. Met [Attributes](#rules-attributes) en [Variables](#rules-variables) geef je regels en teksten extra gegevens mee. Onder [Rule firings](#rules-firings) zie je of je regels ook echt iets doen.

### Rules {#rules}

Hier maak en beheer je je regels. Bij elk paginabezoek loopt het platform de regels af van boven naar beneden, in volgorde van prioriteit. De eerste regel die past, wint. Een lager getal betekent een hogere prioriteit. Past geen enkele regel, dan geldt het "Default plan".

**Wat kun je hier doen**

- Alle personalisatie uitzetten met de schakelaar "Rules engine". Iedereen krijgt dan de standaardpagina.
- Een regel toevoegen met "Add rule". Kies een doel of "Build from scratch (advanced)". Met "Suggest rule" stelt AI een regel voor die je eerst nakijkt. Dat kost credits.
- Een regel openen met "Edit". Bij "When" stel je de voorwaarden in en kies je of "All" of "Any" moet kloppen. Bij "Then show" kies je de variant per slot. Bij "Priority" vul je een uniek getal in. "Advanced options" geeft extra slots, formuliervarianten, "Set context" en een webhook.
- Regels aan of uit zetten met "Enable" en "Disable", verschuiven met de pijltjes en filteren.
- Het "Default plan" aanpassen.
- Met "Contexts" kant-en-klare voorwaarden bekijken.
- Met "Seed preset rules" de standaardregels toevoegen. Je eigen regels blijven staan.
- Met "Export tenant data" je regels, varianten en bezoekersprofielen downloaden.
- "Config health" lezen. Dat meldt onder meer dubbele prioriteiten en regels die nooit aan de beurt komen.

Een goede volgorde voor je prioriteiten:

1. Regels die maar op één pagina gelden, bijvoorbeeld kandidaten op werken bij met een voorwaarde op "pathname". Een kenmerk van een eerder bezoek, zoals de zoekterm waarmee iemand binnenkwam, blijft aan de sessie hangen. Staat die doelgroepregel hoger, dan wint hij ook op die ene pagina, terwijl die pagina geen variant voor die doelgroep heeft.
2. De doelgroepregels: zoekterm, binnenkomstpagina, bedrijf.
3. Regels op tijd, zoals "buiten kantooruren". Zo houdt een bekende doelgroep 's avonds zijn eigen variant.

Wil je zelf zien wat een doelgroep krijgt? Geef in de cookiebalk toestemming voor "Personalization", anders zie je altijd de standaardpagina. Open elke doelgroeplink in een nieuw privévenster, omdat de zoekterm van je eerste bezoek blijft hangen.

Er zijn drie bijzondere soorten regels. Een "Tag-only" regel legt alleen iets vast over de bezoeker en laat lagere regels hun werk doen. Een "Webhook-only" regel stuurt een melding naar een ander systeem en kiest geen variant. Een "Highlight" regel kiest los van de winnende regel een blok voor het Highlight-slot.

**Let op**

- Wijzigingen gelden pas na "Save changes".
- De schakelaar "Rules engine" en "Seed preset rules" werken direct.
- "Reset to defaults" vervangt al je opgeslagen regels door de standaardset. Dat kun je niet terugdraaien. Exporteer eerst als je twijfelt.
- Heb je nog nooit opgeslagen, dan krijgen bezoekers de ingebouwde regels van het platform.
- Je abonnement bepaalt hoeveel regels tegelijk actief mogen zijn.

### Attributes {#rules-attributes}

Op deze pagina, "Custom attributes", leg je eigen kenmerken vast die je pagina's meegeven. Denk aan een categorie of een status van een product. Een vastgelegd kenmerk kun je daarna gebruiken in een regel, als "Attribute condition", en als bron voor [Variables](#rules-variables).

**Wat kun je hier doen**

- Een kenmerk toevoegen met "Add attribute". Vul "Name" in en kies een "Type" (string, number of boolean).
- Eventueel een "Label (optional)", "Allowed values (optional, comma-separated)" en "Description (optional)" invullen.
- Een kenmerk weghalen met "Remove".
- Opslaan met "Save changes".

**Let op**

- Je pagina moet de waarde zelf meegeven. Bovenaan de pagina staat hoe dat technisch werkt. Geef dat door aan wie je website bouwt.
- Een kenmerk dat je hier niet hebt vastgelegd, negeert het platform.
- Een bezoeker kan deze waarden zelf aanpassen. Gebruik ze dus alleen om inhoud te variëren, nooit voor toegang, prijzen of beveiliging.
- Je kunt maximaal 32 kenmerken vastleggen.

### Variables {#rules-variables}

Op deze pagina, "Copy variables", beheer je de variabelen die je in teksten kunt invoegen. Een variabele staat tussen accolades in je tekst en wordt bij het tonen van de pagina vervangen door een waarde over de bezoeker, zoals zijn apparaat of stad. Je kunt ruwe waarden omzetten naar leesbare tekst, bijvoorbeeld mobile naar mobiel. Je voegt variabelen in via "Insert variable" in het bewerkpaneel van een blok.

**Wat kun je hier doen**

- Een variabele toevoegen met "Add variable" en bij "Source" een ingebouwd gegeven ("Built-in") of een eigen kenmerk ("Custom attributes") kiezen.
- De "Token (alias)" en een "Label (optional)" invullen.
- Met "Add mapping" een ruwe waarde koppelen aan de tekst die de bezoeker ziet.
- Een "Fallback" invullen voor als de waarde ontbreekt.
- Een variabele weghalen met "Remove variable".
- Met "Materialise defaults" of "Reset to defaults" de standaardset in het formulier zetten.
- Opslaan met "Save changes".

**Let op**

- Zolang je hier niets hebt opgeslagen, toont het invoegmenu de standaardvariabelen.
- "Reset to defaults" vult alleen het formulier. Pas na "Save changes" geldt het.
- Elke token moet uniek zijn. Met fouten kun je niet opslaan.
- Je teksten bewaren de variabele zelf. Een wijziging hier geldt dus meteen voor alle teksten die de variabele gebruiken.

### Rule firings {#rules-firings}

Deze pagina, "Personalization stats", laat zien of je regels in de praktijk iets doen. Je kunt hier niets wijzigen. Regels pas je aan onder [Rules](#rules).

**Wat kun je hier doen**

- In "Variant Usage" per slot zien hoeveel regels elke variant gebruiken. "reused" betekent twee of meer regels, "single-use" één en "dead" geen enkele. "page" is een blok dat bij één pagina hoort en geen regel nodig heeft. Platformvarianten die geen regel gebruikt, staan er niet tussen.
- Per slot de balk van het contentbudget lezen. Die zet je aantal varianten af tegen het maximum en kleurt mee als je de grens nadert.
- In "Slot assignment matrix" zien welke variant elke regel per slot kiest.
- In "Score distribution across real sessions" zien hoe echte bezoeken over de scores verdeeld zijn. Je krijgt een waarschuwing als een score bijna niemand onderscheidt. Zie [Scoring](#scoring).
- In "Rule firings" per regel zien hoe vaak hij de afgelopen periode afging en wanneer het laatst.
- Met "Refresh" de gegevens opnieuw ophalen.

**Let op**

- Een regel met "never fired" lijkt in orde maar doet niets. Vaak is de voorwaarde te streng of wint een regel met een hogere prioriteit altijd eerst.
- Dode varianten kosten ruimte in je contentbudget. Ruim ze op of laat ze door meer regels gebruiken.

## Audience {#audience}

Onder Audience vind je alles over de mensen die je website bezoeken. Wie komen er, waar zijn ze in geïnteresseerd, hoe ver zijn ze in hun oriëntatie en welke bedrijven zitten erachter? Het platform volgt bezoekers op basis van hun gedrag en deelt ze in. Die indeling gebruik je vervolgens om je website per bezoeker aan te passen met [Rules](#rules).

De tabbladen werken samen. Met [Interests](#interests) en [Scoring](#scoring) bepaal je hoe gedrag wordt gemeten. Met [Segments](#segments) maak je groepen bezoekers. [Target accounts](#accounts) zijn de bedrijven en contactpersonen die je zelf actief benadert. Onder [Leads](#leads) zie je wie er echt langskomt. Via [Retargeting](#retargeting) stuur je leads door naar je advertentieplatforms en [Suppression](#suppression) houdt bij wie je niet meer mag benaderen. Met [Journey](#journey) kijk je mee met één bezoek.

### Interests {#interests}

Een interesseprofiel beschrijft een onderwerp waar een bezoeker interesse in kan hebben. Elk profiel heeft trefwoorden met een gewicht. Bezoekt iemand pagina's met die trefwoorden, dan stijgt de score voor dat profiel. Het profiel met de hoogste score geldt als de belangrijkste interesse van de bezoeker. Die scores kun je gebruiken in [Rules](#rules) en in AI-beslissingen.

**Wat kun je hier doen**

- Platformprofielen voor jouw website aan of uit zetten met de schakelaar in de kolom "Tenant". Met de vinkjes en "Enable" of "Disable" doe je dat voor meerdere profielen tegelijk.
- Een eigen profiel maken met "New profile". Vul "Profile key", "Name", eventueel "Description" en "Avatar" in, zet het profiel op actief en voeg trefwoorden toe met "Add keyword". Sla op met "Create profile".
- Een eigen profiel aanpassen via "Edit" en opslaan met "Save changes".
- Een eigen profiel verwijderen met "Delete profile" en daarna "Confirm delete".

**Let op**

- De trefwoorden moeten overeenkomen met de trefwoorden die je op je pagina's hebt ingesteld. Hoofdletters maken niet uit.
- De "Profile key" kun je na het aanmaken niet meer wijzigen.
- Zet je een profiel uit dat in een regel wordt gebruikt, dan krijg je een waarschuwing. Kies je "Disable anyway", dan matcht die regel niet meer.
- Verwijderen is definitief.
- Platformprofielen kun je alleen aan of uit zetten. Ze aanpassen via "View" kan alleen als platformbeheerder.

### Segments {#segments}

Een segment is een groep bezoekers die aan bepaalde voorwaarden voldoet. Denk aan bezoekers uit een bepaalde branche of bezoekers met een hoge koopintentie. Bij elk bezoek controleert het platform in welke segmenten een bezoeker valt. Die segmenten gebruik je daarna in [Rules](#rules), bij [Target accounts](#accounts) en als filter bij [Leads](#leads).

**Wat kun je hier doen**

- Een segment maken met "New segment". Vul "Label" in. De "Key" wordt daaruit automatisch gemaakt. Voeg eventueel een "Description (optional)" en "Avatar (optional)" toe en stel bij "Criteria" de voorwaarden in. Sla op met "Create segment".
- Bekijken welke voorwaarden een segment heeft met "Criteria".
- Een segment wijzigen met "Edit" en opslaan met "Save changes".
- Segmenten aan of uit zetten met "Activate" en "Deactivate". Met de vinkjes kan dat ook voor meerdere tegelijk.
- Kant-en-klare segmenten toevoegen met "Seed starter segments". Segmenten die je al hebt, worden overgeslagen.
- Een segment verwijderen met "Delete".

**Let op**

- De "Key" kun je na het aanmaken niet meer wijzigen.
- Gebruikt een actieve regel het segment, dan krijg je eerst een waarschuwing. Na "Deactivate anyway" of "Delete anyway" matcht die regel niet meer.
- Wordt het segment nergens gebruikt, dan verwijdert "Delete" het meteen, zonder extra vraag.
- Zit je aan de limiet van je abonnement, dan worden starter segmenten inactief aangemaakt.

### Target accounts {#accounts}

Hier beheer je de bedrijven en contactpersonen die je zelf actief benadert. Elk contact krijgt een persoonlijke link. Wie daarop klikt, komt direct op de juiste pagina en ziet een website die past bij zijn bedrijf. Wie echt langskomt, zie je ook onder [Leads](#leads).

**Wat kun je hier doen**

- Een contact toevoegen met "+ New lead" rechtsboven de lijst. Vul gegevens in zoals "First name", "Company" en "Role", kies een "Target page", eventueel een "Vanity path" en een "Audience segment", en klik "Add lead".
- Veel contacten tegelijk toevoegen: kies na "+ New lead" de optie "Import leads (CSV)". Plak een CSV, bijvoorbeeld een export uit Sales Navigator, kies de "Target page for all imported leads" en klik "Import". Per regel wordt een link gemaakt.
- De link kopiëren met "Copy link" of een contact wijzigen met "Edit" en "Update lead". Met "Status" zet je een link op active, paused of expired.
- Met het pijltje voor een contact zie je welke pagina's hij heeft bezocht.
- Het "Account dashboard" openen. Daar zie je per account de score, de bezoeken en of het al in HubSpot staat. Je kunt filteren en downloaden met "Export CSV".

**Let op**

- Hier staan namen en e-mailadressen van echte personen. Ga er zorgvuldig mee om.
- "Delete" verwijdert een contact meteen, zonder extra vraag.
- Een link met status paused of expired stuurt de bezoeker naar je homepage.
- Vul bij voorkeur een e-mailadres in. Dan komt een contact niet dubbel in je CRM.
- Vanaf welke score een account "Hot" is, stel je in bij [Integrations](#integrations).

### Leads {#leads}

Hier zie je iedere bezoeker van je website en hoe goed het platform hem kent: anoniem, herkend als bedrijf (recognised), bekend als persoon (known) of klant (customer). Elke lead krijgt een score van 0 tot 100, op basis van dat niveau, de koopintentie, hoe recent en hoe vaak hij langskwam. Profielen worden 90 dagen bewaard. Onderaan koppel je je CRM en andere systemen.

**Wat kun je hier doen**

- Filteren op "Identity level", "Status", "Segment", "Company" en "Min intent" met "Apply filters". "Reset" wist de filters.
- Sorteren op "Hottest" of "Most recent". "Group by account" zet sessies van hetzelfde bedrijf bij elkaar.
- In de kolom "Next step" zien wat je met een lead kunt doen: "Act this week", "Follow up", "Keep warm" of "Not yet". Bij een groep geldt het advies van de sessie met de hoogste score.
- Op de score klikken voor de uitleg "Why 65?". Je ziet dan het advies in een zin en hoe de score is opgebouwd uit vier delen: "Who" (hoe goed je de bezoeker kent), "Interest" (koopintentie), "Recency" (hoe kort geleden) en "Visits" (hoe vaak). Is de score lager omdat het laatste bezoek lang geleden is, dan staat dat eronder.
- Op het aantal bezoeken klikken voor de tijdlijn met bezochte pagina's. "Journey" opent de sessie in [Journey](#journey).
- Profielen verwijderen met "Delete", "Delete all" of "Delete selected".
- De getoonde lijst downloaden met "Export CSV" of "Export JSON".
- Bij "Outbound webhook" een "Webhook URL" opslaan met "Save webhook". Je systeem krijgt dan een bericht zodra een lead kwalificeert. Met "Generate" en "Save secret" onderteken je die berichten.
- Bij "Back-office sync API" een sleutel maken, vervangen of intrekken met "Generate key", "Rotate key" en "Revoke". Zo levert je eigen systeem zelf leads aan.
- Bij "HubSpot CRM sync" je token opslaan met "Save token". "Test connection" maakt of werkt één testbedrijf bij in HubSpot.
- Bij "Hot-lead Slack alerts" een "Slack webhook URL" en "Min score" opslaan met "Save".
- Bij "Recent webhook deliveries" de laatste 25 verzendingen bekijken en er een opnieuw sturen met "Replay".

**Let op**

- Het advies volgt vaste regels op basis van de score en het niveau. Het is een hulpmiddel om te kiezen wie je eerst benadert, geen garantie.
- Verwijderen is definitief en wist de persoon helemaal: het profiel, de bezochte pagina's, de verstuurde webhookberichten en de gekoppelde lead met naam. Een gekoppeld HubSpot contact gaat naar de prullenbak van HubSpot, de persoon verdwijnt uit je advertentiedoelgroepen en het e-mailadres komt op de [Suppression](#suppression) lijst.
- De sleutel van de sync API zie je maar één keer.
- "Replay" stuurt naar de URL die nu is ingesteld.
- Staat je tegoed op nul, dan worden herkenningen niet afgerekend. Vul aan via [Billing](#billing).

### Retargeting {#retargeting}

Met Retargeting stuur je je leads door naar doelgroepen op Google Ads, Meta en LinkedIn. Zo kun je hen daar opnieuw bereiken met advertenties. E-mailadressen en telefoonnummers worden onherkenbaar gemaakt (gehasht) voordat ze de deur uitgaan. Alleen leads met een e-mailadres doen mee.

**Wat kun je hier doen**

- De dagelijkse synchronisatie aanzetten met "Daily audience sync enabled". Die draait elke nacht om 03:30.
- Kijken hoeveel leads meedoen met "Preview segment" en direct synchroniseren met "Sync now".
- Bij "Segment: which leads" kiezen wie meedoet via "Min. lead level", "Status", "Min. intent score" en "Min. hot score (0-100)". Sla op met "Save segment".
- Per platform de gegevens van je advertentieaccount invullen. Klik "Save", controleer met "Test connection" en ontkoppel met "Disconnect".
- Met "Conversion feedback to ad platforms" laat je een ingevuld formulier terugmelden aan het platform, zodat het beter kan bieden. Sla op met "Save conversion feedback".
- Onder "Extra audiences" maak je met "+ New audience" meer doelgroepen naast de hoofddoelgroep, elk met een eigen filter. Kies bij "Got a letter of" een briefcampagne (of "Any letter campaign") en bij "Scanned it" of iemand de brief scande. Met "Count people" zie je hoeveel mensen er nu in vallen. Maak eerst op het advertentieplatform een nieuwe, lege klantenlijst en vul de id daarvan in.
- Onder "Recent syncs" zie je per keer hoeveel leads zijn toegevoegd en verwijderd, met de naam van de extra doelgroep erbij.

**Let op**

- Leads delen met advertentieplatforms is een aparte verwerking. Daar heb je een eigen grondslag voor nodig, zoals toestemming, en een verwerkersovereenkomst met elk platform. Laat "Only leads with consent or target accounts (recommended)" aan, tenzij je privacyverantwoordelijke iets anders heeft bepaald.
- Met die optie aan doen je eigen target accounts mee, ook als ze nog niet op je site zijn geweest. Iemand die alleen een formulier invulde, doet pas mee als die je cookiemelding heeft geaccepteerd.
- Een target account zonder bezoek doet niet mee als je segment filtert op status, intent of score. Zo'n account heeft die gegevens nog niet.
- Bij conversiefeedback gaat het gehashte e-mailadres mee. De klik-id (gclid of fbclid) gaat alleen mee als de bezoeker toestemming voor advertenties gaf.
- "Disconnect" wist de gekoppelde gegevens van dat platform meteen.
- Adressen op de [Suppression](#suppression) lijst doen nooit mee.
- Gebruik voor elke extra doelgroep een eigen lijst. De synchronisatie voegt mensen toe en haalt ze weg, dus een lijst die je deelt met de hoofddoelgroep raakt door elkaar.
- Een extra doelgroep verwijderen laat de lijst op het advertentieplatform staan. Verwijder die daar zelf, of gebruik hem opnieuw.

### Suppression {#suppression}

Dit is je lijst met e-mailadressen die je niet meer mag benaderen. Bijvoorbeeld omdat iemand zich heeft afgemeld of zijn toestemming heeft ingetrokken. Adressen op deze lijst doen niet mee in je [Retargeting](#retargeting) doelgroepen en de conversiefeedback, krijgen geen adaptieve e-mail, en gaan niet met naam naar je lead-webhook, Slack of HubSpot. De lijst vult zich met afmeldingen uit e-mails, met leads die je onder [Leads](#leads) wist, via een koppeling met je eigen systemen, en je kunt zelf adressen toevoegen.

**Wat kun je hier doen**

- Een adres toevoegen bij "Suppress email address" en op "Suppress" klikken.
- In de lijst zien wanneer en waarom een adres is toegevoegd, en via welke weg.
- Een adres weer vrijgeven met "Remove".

**Let op**

- Een adres dat je hier toevoegt, wordt meteen uit je advertentiedoelgroepen gehaald. Adressen die via een afmelding of je eigen systemen binnenkomen, vallen er bij de volgende nachtelijke synchronisatie uit.
- Gebruik "Remove" alleen als de persoon opnieuw toestemming heeft gegeven. Je krijgt eerst een vraag om het te bevestigen.

### Journey {#journey}

Met Journey kijk je mee met één bezoek. Je ziet in welke fase de bezoeker zit, hoe zeker het platform daarvan is, of er sprake is van verwarrend gedrag en waarom hij een bepaalde versie van je website te zien krijgt. Handig voor demo's, overleg en het verbeteren van je personalisatie. Er verschijnen alleen sessies van bezoekers die je cookiemelding hebben geaccepteerd.

**Wat kun je hier doen**

- Een sessie kiezen uit de lijst. Per sessie zie je de datum en tijd, de eerste pagina, de bron, het apparaat en, als die bekend is, de locatie of het bedrijf. De lijst werkt zichzelf elke 15 seconden bij. Filter op fase, typ een deel van een pagina, bron, plaats of bedrijf, of plak een sessiecode en klik "Look up". Met "Load my session" bekijk je je eigen bezoek.
- Een sessie van het afgelopen halfuur opent met de live monitor aan.
- Wisselen naar een andere sessie met de keuzelijst "Switch session…" of terug naar de lijst met "Change session".
- De gegevens bijwerken met "Refresh". Met "Pause" en "Resume" stop of start je het automatisch bijwerken.
- Bekijken wat de bezoeker deed onder "Recent Journey Events".
- Onder "Matched Behavioral Sequences" zien welke vaste routes de bezoeker heeft afgelegd. Je ziet ook routes die nog bezig zijn.
- Onder "Why This Experience?" lezen welke personalisatie actief is en wat er nodig is voor meer.
- Bij een sessie zonder gegevens op "Seed test events for this session" klikken. Dat zet een paar testbezoeken in je eigen browsersessie, zodat je de pagina kunt uitproberen.

**Let op**

- Deze pagina verandert niets aan je website. Je kijkt alleen.
- Welke routes en scores meetellen, stel je in bij [Scoring](#scoring).

### Scoring {#scoring}

Hier bepaal je hoe het gedrag van bezoekers wordt gescoord. Elke actie, zoals een paginabezoek, een klik op een knop of een ingevuld formulier, kan punten opleveren. Die punten worden minder naarmate de actie langer geleden is. Samen bepalen ze de koopintentie en de fase van een bezoeker. Die gebruik je weer in [Rules](#rules) en zie je terug in [Journey](#journey).

**Wat kun je hier doen**

- Op "Overview" lezen hoe de scoring werkt.
- Op "Scoring Rules" een regel maken met "Add Rule". Vul "Rule Name" in en kies "Event Type", eventueel "Event Value (optional)", "Score" en "Decay Profile". Sla op met "Save Rule".
- Kant-en-klare regels toevoegen met de knop "Install" of later "Seed missing presets".
- Regels wijzigen met "Edit", uitzetten met "Deactivate", aanzetten met "Enable" of verwijderen met "Delete". Met de vinkjes doe je dat voor meerdere tegelijk.
- Op "Sequences" een route maken met "Add Sequence". Vul "Pattern Name", "Slug (unique key)", "Max Gap (minutes)" en "Score Bonus" in, voeg stappen toe met "Add step" en klik "Save Sequence".
- Op "Decay Profiles" bekijken hoe snel punten vervagen.

**Let op**

- Verwijderen is definitief. Wil je een regel tijdelijk stoppen, kies dan "Deactivate".
- Gebruiken regels deze scores, dan krijg je eerst een waarschuwing. Die regels kunnen daarna minder vaak of niet meer matchen.
- Een route heeft minstens twee stappen nodig.
- Decay profiles zijn voor alle klanten gelijk. Je kunt ze hier alleen bekijken.

## Platform {#platform}

Onder Platform regel je de technische kant van je website. Hier koppel je andere systemen, kies je welke bezoekersgegevens het platform ophaalt en zet je de snippet op je site. Ook vind je hier de instellingen voor zoeken, opslag van bestanden en het opsporen van problemen.

De meeste pagina's hoef je maar één keer in te stellen. Daarna kom je er vooral terug als je iets nieuws koppelt of als iets niet werkt zoals je verwacht.

### Integrations {#integrations}

Op deze pagina bepaal je welke koppelingen actief zijn voor jouw website. Geheime sleutels van het platform zelf staan hier niet. Die beheert de platformbeheerder. Ontbreekt zo'n sleutel, dan zie je een melding en kun je de schakelaar niet aanzetten.

**Wat kun je hier doen**

- Bij "CMS" kiezen welk CMS je site gebruikt, bijvoorbeeld Statamic, en de bijbehorende gegevens invullen.
- Bij "CRM" met "Use CRM data in decisioning" de HubSpot-koppeling aanzetten. Dan wegen de CRM-gegevens mee in je regels.
- Bij "AI" de modus kiezen. Dat is "Disabled", "Shadow (observe)" of "Live (serve AI)". Stel ook de "Confidence threshold" in. Dezelfde instellingen staan onder "AI Settings" in [Settings](#settings).
- Bij "Enrichment" per bron kiezen wat meedoet, zoals het handelsregister, de bedrijfsherkenning en seizoensmomenten. Locatie opzoeken gebeurt altijd als het platform de gegevens heeft. Hier stel je ook "Hot-lead score threshold", "Personalization holdout (%)" en "Lead-score tuning" in.
- Bij "Google Tag Manager" je "Container ID" invullen.
- Bij "Google Analytics 4" je "Measurement ID" en "Send mode" invullen en eventueel "Analytics History" aanzetten. Controleer de koppeling met "Test connection".
- Alles bewaren met "Save all settings".

**Let op**

- Alle kaarten worden samen opgeslagen met "Save all settings".
- Maak je een veld leeg en sla je op, dan wordt de waarde ook echt gewist.
- Heb je een stap op [Pipeline](#pipeline) apart ingesteld, dan neemt een schakelaar hier die instelling mee.
- Domeinen beheer je op de pagina Setup.
- De "Test IP Override" geldt alleen voor je homepage.
- Met "Personalization holdout (%)" krijgt een deel van je bezoekers bewust geen personalisatie. Zo meet je het effect.
- Verrijking kost enrichment credits. Zie [Billing](#billing).

### Pipeline {#pipeline}

Als een bezoeker binnenkomt, haalt het platform in stappen extra gegevens op. Denk aan locatie, het weer of het bedrijf achter het bezoek. Op deze pagina bepaal je welke stappen meedoen en in welke volgorde. Een stap die je hier niet aanraakt, volgt zijn schakelaar op [Integrations](#integrations). De stappen zijn verdeeld over vaste groepen: "Wave 1 (Parallel)", "Wave 2 (Parallel)" en "Sequential".

**Wat kun je hier doen**

- Een stap aan of uit zetten met de schakelaar.
- Met de pijltjes de volgorde binnen een groep aanpassen.
- Je wijzigingen bewaren met "Save changes".
- Met "Reset overrides" je eigen keuzes weghalen. Elke stap volgt dan weer zijn schakelaar op Integrations en de standaardvolgorde.
- Bij "First-party company DB" kiezen of je gebruikmaakt van gedeelde bedrijfsgegevens ("Consume") en of je eigen resultaten daaraan bijdraagt ("Contribute"). Kies "Inherit", "On" of "Off" en klik op "Save".

**Let op**

- Wijzigingen gelden vanaf de volgende paginaweergave.
- Een uitgezette stap kost geen credits en vertraagt niets.
- Een stap die een koppeling nodig heeft, wordt overgeslagen zolang die koppeling niet is ingesteld. Ook als hij hier aan staat.
- Drie stappen werken alleen met een adres dat een bezoeker in een formulier invult: het gebouw bij het adres, het gemiddelde energieverbruik in de postcode en het energielabel. Ze staan aan zodra het platform de gegevens heeft. Zet je ze hier uit, dan worden ze voor jouw site overgeslagen. Elk nieuw energielabel kost enrichment credits.
- In welke groep een stap zit, kun je niet veranderen.
- Zet of verplaats je een stap hier, dan gaat die keuze voor de schakelaar op Integrations.

### Calendar {#calendar}

Met deze pagina laat je bezoekers een afspraak inplannen in je eigen Google Calendar. Het platform maakt de afspraken aan via een vast serviceaccount. Jij deelt je agenda met dat account en vult hier in welke agenda en welke uren beschikbaar zijn.

**Wat kun je hier doen**

- Je eigen agenda aanzetten met "Use a dedicated calendar for this tenant's bookings".
- In Google Calendar je agenda delen met het adres dat op de pagina staat. Geef daarbij het recht "Make changes to events".
- De "Calendar ID" van je agenda invullen. Die vind je in Google Calendar bij de instellingen van de agenda onder "Integrate calendar".
- De "Timezone" kiezen.
- Je werktijden instellen met "First slot hour (incl.)" en "Last hour (excl.)".
- Opslaan met "Save".

**Let op**

- Zie je een gele melding, dan is het serviceaccount nog niet ingesteld. Boeken werkt dan nog niet. Neem contact op met je platformbeheerder.
- Zonder het juiste deelrecht kan het platform geen afspraken in je agenda zetten.

### Webhooks {#webhooks}

Een webhook stuurt automatisch een bericht naar een ander systeem als er iets gebeurt op je site. Op deze pagina zie je alle webhooks van je website bij elkaar. Ook kun je hier losse webhookregels maken die niets aan je website veranderen.

**Wat kun je hier doen**

- De webhook voor gekwalificeerde leads bekijken, met de laatste verzendingen. Instellen doe je via "Configure in Leads". Zie [Leads](#leads).
- Een losse webhookregel maken met "New webhook rule". Vul "Label" en "Destination URL (https)" in en kies bij "Fires when" of alle of één van de voorwaarden moet kloppen. Voeg voorwaarden toe met "Add condition".
- Eventueel een "Signing secret (optional)" invullen, zodat de ontvanger kan controleren dat het bericht echt van jou komt.
- Bij "Payload fields" kiezen welke gegevens worden meegestuurd.
- Opslaan met "Save webhook rule". Een regel aanpassen of verwijderen doe je met "Edit" en "Delete". Laat je bij "Edit" het geheim leeg, dan blijft het bestaande geheim staan.

**Let op**

- Velden die toestemming vereisen, worden weggelaten als de bezoeker die toestemming niet heeft gegeven.
- Regels die een variant tonen én een webhook sturen, pas je aan in [Rules](#rules).
- Verwijderen kun je niet ongedaan maken.

### Snippet {#snippet}

De snippet is een klein stukje code dat je in je eigen website plaatst. Daarmee personaliseert het platform pagina's die niet op het platform zelf draaien. Denk aan een WordPress-site of een site die je bureau heeft gebouwd. Draait je site volledig op het platform, dan heb je de snippet meestal niet nodig.

Bovenaan de pagina vind je tabbladen voor de installatie en de fijnafstelling.

#### Install {#snippet-install}

Hier zet je de snippet aan en haal je de code op die in je website moet.

**Wat kun je hier doen**

- Een sitesleutel maken met "Generate site key". De sleutel is openbaar en mag in je paginacode staan.
- De sleutel of de complete code kopiëren met "Copy".
- De code bij "Script Tag" in de head van je website plakken.
- De snippet aan of uit zetten met de schakelaar bovenaan.
- Een nieuwe sleutel maken met "Regenerate key".
- Bij "Markup Convention" zien hoe je onderdelen van je pagina markeert, zodat het platform weet wat het mag vervangen.

**Let op**

- "Regenerate key" maakt de oude sleutel direct ongeldig. Vervang de code op je website meteen, anders stopt de personalisatie.
- Zet je de schakelaar uit, dan zien bezoekers direct weer je gewone inhoud.
- Laat het woord "async" in de code staan. Dat zorgt dat je pagina niet trager laadt.

#### Selectors {#snippet-selectors}

Soms kun je de code van je pagina niet aanpassen, bijvoorbeeld bij een paginabouwer in WordPress. Met dit tabblad wijs je dan zelf aan welk onderdeel van de pagina bij welk slot hoort.

**Wat kun je hier doen**

- Bij "Slot name" een slot kiezen of intypen.
- Bij "CSS selector" aangeven welk element op je pagina daarbij hoort.
- Een extra regel toevoegen met "Add mapping" of een regel weghalen met het kruisje.
- Alles bewaren met "Save mappings".

**Let op**

- Een lege of foute selector wordt genegeerd. Je pagina gaat er niet van stuk, maar dat onderdeel wordt dan ook niet aangepast.
- Markeringen in je paginacode blijven gewoon werken. Selectors zijn een extra manier.

#### Security {#snippet-security}

Je sitesleutel is openbaar. Iemand anders zou hem dus op een andere site kunnen gebruiken en zo jouw verbruik opdrijven. Op dit tabblad leg je vast vanaf welke domeinen de sleutel mag werken.

**Wat kun je hier doen**

- Een domein invullen, zonder https en zonder pad.
- Meer domeinen toevoegen met "Add domain" of er een weghalen met het kruisje.
- Opslaan met "Save origins".
- Aan de gekleurde balk zien of de beperking actief is.

**Let op**

- Zodra er één domein in de lijst staat, weigert het platform verzoeken van alle andere domeinen. Daar werkt personalisatie dan niet meer.
- Een adres met www telt als hetzelfde domein. Andere subdomeinen, zoals een testomgeving, moet je apart toevoegen.
- Haal je alle domeinen weg, dan staat de beperking weer uit.

#### Timing {#snippet-timing}

De snippet houdt je pagina heel even verborgen tot de personalisatie klaar is. Zo ziet een bezoeker de tekst niet verspringen. Op dit tabblad bepaal je hoe lang de snippet daarop wacht.

**Wat kun je hier doen**

- "Reveal delay (ms)" instellen. Zo lang blijft de pagina maximaal verborgen.
- "Request timeout (ms)" instellen. Daarna stopt de snippet met wachten op een antwoord.
- "Consent wait (ms)" instellen. Zo lang wacht de eerste beslissing op het antwoord van je cookiebanner.
- Opslaan met "Save timing".

**Let op**

- Laat je een veld leeg, dan geldt de standaardwaarde. Die zie je als grijze tekst in het veld.
- De waarden komen in de code van de snippet terecht. Kopieer na het opslaan de code opnieuw op het tabblad [Install](#snippet-install) en zet hem op je site.

#### Consent {#snippet-consent}

De snippet leest de toestemming uit die een bezoeker in jouw cookiebanner geeft. Op dit tabblad kies je wat er gebeurt als je site helemaal geen toestemmingssignaal doorgeeft.

**Wat kun je hier doen**

- "Auto (deny by default)" kiezen. Zonder signaal blijven verrijking, blijvend gedrag en statistieken uit. Dit is de privacyvriendelijke keuze voor nieuwe sites.
- "Always (grant by default)" kiezen. Gebruik dit alleen als je de snippet pas laadt nadat een bezoeker in je eigen banner toestemming heeft gegeven.
- Opslaan met "Save consent setting".

**Let op**

- Een duidelijk signaal van de bezoeker wordt altijd gevolgd, ook een weigering via de browser.
- Basispersonalisatie, zoals apparaat en herkomst van het bezoek, werkt altijd.
- Is er voor je account een strengere privacygrens ingesteld, dan gaat die altijd voor.

#### How it works {#snippet-how}

Dit tabblad legt stap voor stap uit wat de snippet doet. Je ziet hoe de pagina laadt, welke signalen worden gelezen, hoe het platform een variant kiest en hoe de tekst wordt vervangen. Onderaan staan veelgestelde vragen, bijvoorbeeld over laadsnelheid en cookies.

**Wat kun je hier doen**

- De uitleg lezen of doorsturen naar je webbouwer.

Er valt op dit tabblad niets in te stellen.

### Search {#search}

Hier kies je hoe het zoeken op je website werkt. Het platform kan zelf de beste manier kiezen. Je kunt ook vastleggen welke zoekmachine je site gebruikt.

**Wat kun je hier doen**

- Bij "Search provider" kiezen voor "Auto-detect (recommended)". Het platform kiest dan zelf.
- Een vaste zoekbron kiezen als dat voor jouw site nodig is.
- Kies je voor een losse zoekindex, dan vul je "Instance URL", "API key" en eventueel "Index prefix" in. Opgeslagen sleutels worden niet meer getoond. Vervangen kan met "Replace key".
- Opslaan met "Save settings".
- Bij een losse zoekindex alle inhoud opnieuw inlezen met "Reindex now". Daarna zie je hoeveel documenten zijn ingelezen.

**Let op**

- "Reindex now" overschrijft de bestaande zoekindex met de inhoud die nu in je CMS staat.
- Je kunt pas opnieuw inlezen als de gegevens van de zoekindex zijn opgeslagen.

### Storage {#storage}

Hier kies je waar bestanden worden bewaard die je uploadt, zoals afbeeldingen. Voor de meeste websites is de standaardinstelling van het platform de beste keuze.

**Wat kun je hier doen**

- "Platform default" kiezen. Je gebruikt dan wat de platformbeheerder heeft ingesteld.
- Een andere opslagplek kiezen. Bij elke optie zie je "configured" of "not configured".
- Onder "Effective provider for uploads" controleren welke opslag echt wordt gebruikt.
- Opslaan met "Save storage settings".

**Let op**

- Opties met "not configured" kun je niet kiezen. De gegevens daarvoor regelt de platformbeheerder.
- De keuze geldt voor nieuwe uploads.

### Debug {#debug}

Deze pagina helpt je uitzoeken waarom een bezoeker een bepaalde versie van je site ziet. Je kunt een diagnosepaneel op je site tonen en een democonsole instellen. Ook zie je hier of er ergens iets stil misgaat.

**Wat kun je hier doen**

- Het diagnosepaneel aanzetten met "Show debug overlay on site" en bij "Debug level" kiezen voor "Summary" of "Full".
- De democonsole aanzetten met "Show scenario control". Daarmee wissel je op je live site van persona en simuleer je situaties.
- Opslaan met "Save debug settings".
- Bij "Scenario Panel" kiezen wat de console aanbiedt en opslaan met "Save scenario panel".
- Eigen persona's maken bij "Scenario Personas" en opslaan met "Save personas".
- Bij "Built-in presets & personas" standaardpersona's verbergen of aanpassen en opslaan met "Save overrides".
- Onder "Failure signals" zien of het opslaan van formulieren, het versturen van mail of het kiezen van varianten recent is misgegaan.

**Let op**

- Het diagnosepaneel is zichtbaar op je live site. Zet het na het testen weer uit.
- De instellingen voor de democonsole veranderen niets aan de personalisatie voor gewone bezoekers.

## Admin {#admin}

Onder Admin regel je de basis van je account. Je zet je website klaar voor livegang, beheert algemene instellingen, regelt je abonnement en tegoed en ziet wie toegang heeft.

### Setup {#setup}

Op deze pagina loop je de stappen door om je website live te zetten. Je ziet wat al klaar is en wat nog moet gebeuren.

**Wat kun je hier doen**

- Bij "Setup readiness" zien welke controles al slagen en welke nog openstaan.
- Bij "Avatar" het pictogram van je werkruimte kiezen.
- Via "Open Design" je thema en uitstraling instellen. Zie [Design](#design-theme).
- Bij "Site builder readiness" controleren of templates, blokken en CMS goed zijn ingesteld.
- Een schrijfsleutel voor je CMS toevoegen met "Add write token".
- Je site voor het eerst vullen met "Initialize site". Kies daarbij of je alleen ontbrekende inhoud toevoegt, alleen de opbouw maakt of alles vervangt.
- Bij "Industry setup" een blueprint kiezen. Die zet de gedragsregels, scoreregels en reeksen van die branche erbij. De pagina's komen uit je keuze bij "What kind of site?". Regels die je al had, blijven staan.
- Bij "Custom Domains" een domein toevoegen met "Add". Zet daarna de getoonde DNS-records bij je domeinregistrar en controleer ze met "Check".
- Een domein als hoofddomein instellen met "Set primary" of weghalen met "Remove".

**Let op**

- "Replace all content" vervangt alle bestaande teksten in je CMS, ook teksten die je zelf hebt geschreven. Dat kun je niet terugdraaien.
- Een nieuw domein werkt pas als de DNS-records kloppen.
- Bij een Statamic-site zie je extra kaarten om het CMS te installeren en bij te werken.

### Settings {#settings}

Hier staan de algemene instellingen van je website. Denk aan de naam, domeinen, talen, functies en welke blokken je pakket toestaat.

**Wat kun je hier doen**

- Bij "Identity" de "Display name", "Slug", "Primary domain", "Additional domains" en "Timezone" aanpassen.
- Bij "Package" je huidige plan bekijken en via "Manage subscription" naar [Billing](#billing) gaan.
- Bij "AI Settings" de AI-modus en de "Confidence threshold" instellen.
- Bij "CMS Settings" je CMS kiezen.
- Bij "Languages" talen toevoegen, een standaardtaal kiezen met "Set default" en per taal bepalen of hij zichtbaar is.
- Bij "Design", "Allowed Blocks" en "Features" de basisstijl, beschikbare blokken en functies zoals "Experiments", "AI" en "Analytics" instellen.
- Alles bewaren met "Save changes".
- Bij "Self-service mode" kiezen of je zelf varianten en teksten maakt of dat je bureau dat doet.
- Bij "Data retention after termination" instellen hoeveel dagen na opzegging persoonsgegevens worden bewaard.

**Let op**

- Het pakket zelf wijzigen kan alleen als platformbeheerder. Jij wijzigt je plan via [Billing](#billing).
- Sommige onderdelen, zoals AI, vragen om een hoger plan.
- Meerdere talen werken alleen met Statamic.
- Het verwijderen van een account bij "Danger zone" zie je alleen als platformbeheerder. Dat is definitief.

### Billing {#billing}

Op deze pagina regel je je abonnement, je tegoed en je betalingen. Er zijn twee soorten tegoed die los van elkaar staan.

**Enrichment credits** gebruik je voor het verrijken van bezoekers. Bijvoorbeeld het herkennen van een bedrijf, de locatie of een koppeling met je CRM. Opgeslagen resultaten en mislukte opvragingen kosten niets.

**Session credits** zijn extra gepersonaliseerde bezoeken bovenop het maandelijkse aantal uit je plan. Ze verlopen niet.

Bovenaan zie je altijd je saldo aan enrichment credits, de status van je tegoed en wat je vandaag en deze maand hebt verbruikt. Krijg je een melding over een openstaande betaling of een afgelopen proefperiode, dan kun je die direct vanaf daar oplossen.

**Let op**

- Kopen en upgraden zijn echte betalingen. Je rondt ze af op de betaalpagina.
- Prijzen en limieten veranderen soms. Je ziet altijd de actuele bedragen op de pagina.
- Is je saldo op, dan stopt de verrijking. Je site blijft werken, maar personaliseert dan alleen op herkomst en gedrag.

#### Credits & Usage {#billing-credits}

Dit tabblad laat zien waar je enrichment credits deze maand aan opgaan. Hier zet je ook grenzen aan je verbruik.

**Wat kun je hier doen**

- Bij "Usage by Category" het verbruik zien voor "Recognition", "Adaptation" en "Brainpower". Je ziet ook hoeveel opvragingen gratis uit de opslag kwamen of zijn tegengehouden.
- Bij "Feature Breakdown" het verbruik per onderdeel bekijken.
- Bij "Monthly Budget" een maximum per maand instellen met "Monthly credit cap". Laat je nul staan, dan is er geen maximum.
- Bij "When cap is reached, switch to" kiezen wat er gebeurt als het maximum is bereikt: "Full Adaptive", "Smart Lite" of "Static Fallback".
- Bij "Cost Controls" een hele categorie uitzetten.
- Opslaan met "Save changes".

**Let op**

- Het maximum geldt per kalendermaand.
- Een uitgezette categorie draait niet meer. Dat merk je direct in de personalisatie op je site.

#### Enrichment Wallet {#billing-wallet}

Hier koop je enrichment credits bij en regel je hoe je betaalt.

**Wat kun je hier doen**

- Bij "Buy Enrichment Credits" een bundel kiezen en op "Buy now" klikken.
- Een betaalmethode instellen of wijzigen met "Set up payment method", "Change payment method" of "Manage payment & invoices".
- Bij "Auto-Reload" automatisch bijkopen aanzetten. Stel "Reload when balance drops below", "Top-up amount" en "Monthly reload cap" in.
- Bij "Notifications" meldingen instellen met "Email alerts", "SMS alerts", "Alert email" en "Low balance threshold (credits)".
- Afhankelijk van hoe je betaalt ook je factuurgegevens invullen bij "Billing details" en je facturen bekijken bij "Invoices".
- Alle bijschrijvingen en afschrijvingen bekijken bij "Enrichment Credit History".

**Let op**

- "Buy now" en automatisch bijkopen zijn echte betalingen.
- Automatisch bijkopen werkt alleen met een goedgekeurde betaalmethode.
- Handmatig credits toekennen en "Reactivate wallet" zie je alleen als platformbeheerder.
- Toont een bundel "Not configured", dan kun je hem nog niet kopen.

#### Plan {#billing-plan}

Op dit tabblad zie je je abonnement en kies of wijzig je je plan.

**Wat kun je hier doen**

- Je huidige plan, de looptijd en een schatting van de kosten in deze periode bekijken.
- Kiezen tussen "Monthly" en "Annual".
- Een plan afsluiten met "Subscribe to" of wijzigen met "Upgrade to", "Downgrade to" of "Switch to".
- Bij "Payment Due Notifications" zien welke mail er wordt verstuurd als een betaling mislukt en hoe lang je site daarna blijft werken ("Quarantine window"). Aanpassen kan alleen als platformbeheerder.

**Let op**

- Een planwijziging is een echte betaling. Onder de plannen staat wanneer de wijziging ingaat.
- Op een jaarplan kun je tussentijds alleen upgraden.
- Staat er al een wijziging klaar, dan kun je pas iets nieuws kiezen als die is ingegaan.
- Het beheer van het abonnement zelf en "Mark as paid" zie je alleen als platformbeheerder.

#### Sessions {#billing-sessions}

Je plan bevat een aantal gepersonaliseerde bezoeken per maand. Op dit tabblad zie je hoeveel je er al hebt gebruikt en koop je er extra bij.

**Wat kun je hier doen**

- Bij "Personalised sessions" je verbruik van deze maand zien, met een balk die laat zien hoe vol je zit.
- Bij "Bonus credit balance" zien hoeveel extra bezoeken je nog hebt.
- Bij "Buy session credits" een bundel kiezen en op "Buy now" klikken.
- Alle aankopen en afschrijvingen bekijken bij "Session credit history".

**Let op**

- Is het maandelijkse aantal op en heb je geen extra bezoeken meer, dan zien bezoekers je gewone site zonder personalisatie. Dat blijft zo tot de nieuwe maand of tot je bijkoopt.
- Extra bezoeken worden pas gebruikt als het aantal uit je plan op is.
- "Buy now" is een echte betaling.

#### Payments {#billing-payments}

Hier vind je een overzicht van je betaalde facturen.

**Wat kun je hier doen**

- Bovenaan zien hoeveel je in totaal hebt betaald, hoeveel facturen er zijn en wanneer je laatste betaling was.
- In de lijst per factuur de datum, omschrijving, periode, het bedrag en de status bekijken.
- Op het factuurnummer klikken om de factuur te openen.
- Een factuur opslaan met "Download PDF".

**Let op**

- Zie je hier niets terwijl je wel betaalt, kijk dan onder "Invoices" op het tabblad [Enrichment Wallet](#billing-wallet).

#### Debug {#billing-debug}

Dit tabblad is een technisch overzicht van je tegoed. Het is vooral bedoeld voor support als er iets niet lijkt te kloppen.

**Wat kun je hier doen**

- Bij "Anomalies & flags" zien of er iets opvalt aan je tegoed of betalingen.
- De totalen per categorie van deze maand bekijken.
- Bij "Blocked enrichments this month" zien welke opvragingen zijn tegengehouden.
- Bij "Last auto-reload attempts" zien of automatisch bijkopen is gelukt.
- Bij "Usage / ledger reconciliation" controleren of verbruik en afschrijvingen gelijk lopen.

**Let op**

- Een verschil rechtzetten met "Reconcile ledger" kan alleen als platformbeheerder.

### Users {#users}

Op deze pagina zie je wie toegang heeft tot je werkruimte. Dit zie je alleen als platformbeheerder.

**Wat kun je hier doen**

- Een nieuwe gebruiker aanmaken met "New user".
- Een bestaande gebruiker toegang geven. Kies de gebruiker en klik op "Assign".
- Per gebruiker de status en de laatste inlog zien.
- Iemand de toegang ontnemen met "Remove".

**Let op**

- Platformbeheerders hebben altijd toegang tot elke werkruimte. Je kunt ze hier niet weghalen.
- Na "Remove" kan die persoon direct niet meer in deze werkruimte.

## Ads {#ads-group}

Deze groep zie je alleen als je account een adverteerdersaccount is. Je advertenties verschijnen dan op websites van uitgevers. Weergaven en klikken worden afgerekend met je tegoed. Je account heeft dan een kortere menubalk met alleen de onderdelen die voor adverteerders gelden.

### Ads {#ads}

Hier beheer je je advertenties en zie je hoe ze presteren.

**Wat kun je hier doen**

- De adverteerdersmodus aan of uit zetten met "Enable advertiser mode" en "Disable advertiser mode". Alleen een platformbeheerder ziet die knoppen. Hij kan de modus ook aan of uit zetten bij Settings, onder "Access".
- Bij "Slots" kiezen welke advertentieplekken je aanbiedt.
- Bij "Account theme" de basisstijl van je advertenties kiezen en opslaan met "Save theme".
- De code bij "Embed code for publishers" doorgeven aan een uitgever.
- Bij "Approved publishers" een domein toevoegen met "Add + approve" en uitgevers goedkeuren of blokkeren met "Approve" en "Block".
- Een advertentie maken bij "New ad". Vul onder meer "Name", "Slot", "Landing URL (click destination)" en de doelgroep in en klik op "Create ad".
- Bij "Page and frequency" vul je onder "Page topics" onderwerpen in, zoals "elektrische auto" of "laadpaal". De advertentie verschijnt dan alleen op een pagina die daarover gaat. Het platform leest daarvoor de titel, omschrijving, koppen, tags en het begin van de tekst van de pagina waar het advertentieblok staat. Een onderwerp telt als heel woord of als hele zin. Hiervoor is geen toestemming van de bezoeker nodig, en het kost geen toeslag.
- Bij "Show one visitor at most" stel je in hoe vaak één bezoeker deze advertentie mag zien, per uur, dag, week of 30 dagen. Met 0 geldt er geen grens.
- Bij "Ads" een advertentie aanpassen met "Edit" of stilzetten met "Pause" en "Resume".
- Resultaten bekijken bij "Performance" en "Ad-audience sessions".

**Let op**

- Is je tegoed op, dan worden er geen advertenties getoond. Je vult het aan onder [Billing](#billing).
- Alleen goedgekeurde domeinen kunnen je advertenties tonen.
- De tarieven bij "Rate card" stelt de platformbeheerder in.
- De frequentiegrens geldt per publisher-site en per browser. Het platform volgt bezoekers niet over sites heen: wie je advertentie op twee sites ziet, telt op elke site apart. Op een ander apparaat, in een andere browser of na het wissen van de browseropslag begint de telling opnieuw.
- De frequentiegrens telt alleen bezoekers die toestemming voor personalisatie gaven. Een anonieme bezoeker krijgt bij elke pagina een nieuw kenmerk, dus die kan het platform niet herkennen.
- Onderwerpen van de pagina tellen ook mee voor "Interest keywords", al bij het eerste bezoek.

### Publishers {#publishers}

Hier zie je op welke websites je advertenties verschijnen en wat die uitgevers aan je verdienen. Je ziet per uitgever de omzet over de afgelopen periode, het percentage dat de uitgever krijgt, wat hij heeft verdiend, wat al is uitbetaald en wat nog openstaat.

**Wat kun je hier doen**

- Een uitgever openen met "Manage".
- Een eigen percentage instellen bij "Revshare" en opslaan met "Save". Laat je het leeg, dan geldt het standaardpercentage.
- Contactgegevens, btw-nummer, KvK-nummer en betaalafspraken invullen en opslaan met "Save details".
- Een uitbetaling vastleggen met "Record payout".

**Let op**

- "Record payout" legt alleen vast dat je hebt betaald. Er wordt geen geld overgemaakt. Dat doe je zelf.
- Het standaardpercentage stelt de platformbeheerder in.
