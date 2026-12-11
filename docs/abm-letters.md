# Brieven met QR-code (ABM letters)

Een gedrukte brief aan een target account, met een persoonlijke QR-code. De QR
opent de persoonlijke link van de lead (`/go/{identifier}`), dus de pagina
personaliseert voor dat account. Elke scan telt voor de campagne waar de brief
bij hoort. Bouwt voort op [abm-personalized-urls.md](abm-personalized-urls.md).

Admin: **Content › Letters** (`/admin/tenants/{tenantId}/content/letters`),
naast Email en Forms. Het oude adres onder Target accounts stuurt door. Op
Target accounts staat een knop naar Letters, want daar beheer je de leads en
hun adressen.

## Fase 1: campagne, QR en printbestand

**Campagne.** Eén verzending, met een naam en een code (`brief-q1-2027`). De
code komt in de QR-link: `https://{site}/go/{identifier}?c=brief-q1-2027`.
`/go` slaat de code op bij het bezoek (`abm_lead_visits.campaign_code`) en
stuurt hem niet door naar de doelpagina. Een ongeldige code (spaties, hoofd-
letters na normaliseren, te lang) wordt genegeerd, het bezoek telt dan zonder
campagne.

**Adres.** Straat, postcode, plaats en land staan in `abm_leads.profile`
(`street`, `postalCode`, `city`, `country`), zoals de andere leadvelden. Meestal
het bedrijfsadres, de brief gaat "t.a.v." de persoon. Invullen kan in het
leadformulier of via de CSV-import (kolommen Street/Address/Straat,
Postcode/Zip, City/Plaats, Country/Land). Postcodes worden `1234 AB`,
landnamen ISO-codes.

**Wie krijgt een brief.** Alleen een actieve lead (niet gepauzeerd of
verlopen) met een volledig adres, van wie het e-mailadres niet op de
afmeldlijst staat. De afmeldcontrole faalt dicht: kan de lijst niet gelezen
worden, dan gaat de brief niet mee. Wie wegvalt, staat met de reden in de admin
en in `LEESMIJ.txt`.

**Printbestand.** Een zip met:

- `adressen.csv`: per brief het adresblok (`adresregel_1` t/m `_5`), de losse
  adresvelden, de persoonlijke link, de korte link (vanity path) en de
  bestandsnamen van de QR-code. UTF-8 met BOM. Er is een komma-versie en een
  puntkomma-versie voor Excel in het Nederlands. Cellen die met `= + - @`
  beginnen krijgen een `'` ervoor (geen formules in een spreadsheet).
- `qr/0001.png` (1200 px) en `qr/0001.svg` per brief.
- `LEESMIJ.txt` voor de drukker, met wie er niet in zit en waarom.

De QR-codes zitten bewust in de zip en niet als link in de CSV. Een
samenvoegprogramma dat afbeeldingen per URL ophaalt, loopt tegen de
bot-bescherming van de hosting aan.

**QR-endpoint.** `GET /api/abm/qr/{identifier}[?c=code][&format=png]` geeft
de QR als SVG of PNG, alleen voor een actieve lead van de tenant van het
domein (anders 404). Handig voor een eigen sjabloon of de webhook. Haalt een
externe dienst (Zapier, Stannp) de afbeelding op, zet dan in Vercel een
firewall-bypass voor `/api/abm/qr/`.

**Webhook.** `lead.qualified` heeft bij een named ABM-lead nu ook
`profile.abmLeadUrl` (de persoonlijke link) en `profile.abmQrUrl` (de QR als
PNG). `abm.lead.visit` heeft `visit.campaign`.

**Tabellen** (migratie 205, handmatig toepassen):

- `abm_campaigns` (`tenant_id`, `code` uniek per tenant, `name`)
- `abm_campaign_recipients` (campagne × lead, met de status van de brief en,
  vanaf fase 3, de gegevens van de verzenddienst)
- `abm_lead_visits.campaign_code`

Zonder de migratie blijft `/go` werken: het bezoek wordt dan opgeslagen zonder
campagnecode.

## Fase 2: de brief zelf

**Tekstvarianten.** Tabblad *Letter text*. Een variant heeft een naam, een
prioriteit, optioneel een conditie, en de teksten: kop, aanhef, tekst,
afsluiting en de regel onder de QR-code. De conditie is dezelfde
`RuleCondition` als bij regels en segmenten, met dezelfde editor
(`components/rules/ConditionBuilder`) en dezelfde velden (branche,
bedrijfsgrootte, bedrijfsnaam, land, ...). Ze wordt gecontroleerd met
`validateRuleCondition`, dezelfde controle als voor een regel.

Per lead wint de eerste variant die past:

1. varianten van deze campagne vóór varianten voor alle campagnes;
2. daarbinnen het laagste prioriteitsnummer;
3. een variant zonder conditie past altijd (vangnet);
4. past er niets, dan de ingebouwde standaardbrief.

De conditie wordt geëvalueerd tegen dezelfde beslis-context als de adaptieve
e-mail: een synthetisch verzoek zonder IP-lookup, met de bedrijfsgegevens uit de
lead. Een kapotte conditie past nooit. Een leeg tekstveld valt terug op de
standaardtekst. Plaatshouders: `{firstName}`, `{name}`, `{company}`, `{role}`,
`{industry}`, `{link}`, `{vanityLink}`. Een ontbrekende waarde wordt een neutraal
woord ("uw organisatie"), nooit `{company}` op papier.

**Op elke brief** (alle campagnes, in `abm_settings`): het afzenderblok, de
ondertekening, en de twee gegevens voor artikel 14 AVG (waar de gegevens
vandaan komen, hoe je je afmeldt). Die laatste twee komen klein onderaan elke
brief. Ontbreken ze, dan waarschuwt de admin.

**Opmaak.** A4 volgens NEN/DIN 5008 vorm B: het adres staat 20 mm van links en
45 mm van boven (85 x 45 mm), zodat het door het venster van een standaard
vensterenvelop valt (EA5/6, of C5 met het venster links). De QR-code staat
rechtsonder, 32 mm groot, met het korte adres eronder.

**Voorbeeld.** *Preview a letter* (HTML) en *Preview as PDF*, of *Preview* bij
een lead. De pdf maakt dezelfde headless Chrome als de demo-importer
(`demo/site-render.ts`): lokaal Chrome, op Vercel `@sparticuz/chromium-min`.

**Printbestand.** De kolommen `brief_variant`, `kop`, `aanhef`, `tekst`,
`afsluiting` en `tekst_bij_qr` zijn nu per lead gevuld.

Migratie 206: `abm_letter_variants` en vier kolommen in `abm_settings`.

**De opmaak** (migratie 216, `lib/abm/letters/letter-design.ts`). Bovenaan
*Letter text* kies je er een van drie:

- **Plain:** zwarte tekst in Helvetica, geen logo. Zo was de brief.
- **Your house style:** het logo linksboven (15 tot 33 mm van boven, dus boven
  het adresvenster), de merkkleur op de kop, een lijntje eronder en het kader
  rond de QR-code, de lettertypen van de site (Google Fonts) en een
  voettekst. Logo, kleur en lettertypen komen uit Design (Branding en de
  token-overrides), tenzij de brief zijn eigen logo of kleur heeft. Een
  merkkleur die te licht is voor tekst op papier (contrast onder 3) blijft
  zwart.
- **Your own letterhead:** een A4-afbeelding als achtergrond, de tekst erop.
  De admin kijkt in de browser of het adresvenster (20 tot 105 mm breed, 45
  tot 90 mm hoog) leeg is, en waarschuwt bij een plaatje dat geen A4 is of te
  klein. Met "Space your letterhead uses at the bottom" schuiven de QR-code en
  de privacyregel omhoog, boven een voettekst van het briefpapier.

Alles staat in `abm_settings.letter_style` (jsonb). De opmaak geldt voor het
voorbeeld, de pdf, Stannp, Print.one en Mister Chameleon print. Print.one
krijgt één ontwerp voor alle tenants (versie 3): de opmaak gaat mee in de
merge-variabelen (`look`, `logo`, `background`, `accent`, `bodyFont`,
`headingFont`, `fontHref`, `footer`, `lift`). De pdf wacht tot de afbeeldingen
en lettertypen geladen zijn (`networkidle0` en `document.fonts.ready`).

## Fase 3: versturen via Stannp

Tabblad *Sending*. De klant koppelt zijn eigen Stannp-account (EU,
`api-eu1.stannp.com`). Stannp drukt, envelopt en post. De kosten gaan van het
Stannp-saldo van de klant, het platform rekent er niets voor.

**Koppelen.** De API-sleutel wordt eerst bij Stannp gecontroleerd (saldo
opvragen) en daarna versleuteld opgeslagen (`lib/email-crypto`).

**Testbrief.** Stannps testmodus: er wordt niets gedrukt, gepost of
afgeschreven. Je krijgt Stannps eigen rendering terug, om te zien of het adres
in het venster valt, en de prijs per brief. Doe dit voor elke nieuwe opmaak.

**Echt versturen.** Na een bevestiging met het aantal en de geschatte kosten.
Per aanroep maximaal 15 brieven (de functie heeft 60 seconden). De admin roept
opnieuw aan tot alles weg is. Voor elke brief:

1. de brief renderen (fase 2) en er een pdf van maken;
2. de pdf in de privé-bucket `abm-letters` zetten, met een getekende link van
   een uur;
3. `letters/create` bij Stannp met die link en het adres;
4. de pdf weer weggooien.

De idempotentiesleutel is per ontvanger en adres. Een dubbele klik of een
nieuwe poging post dus nooit twee keer, en een verbeterd adres krijgt een
nieuwe poging. Een brief die al verstuurd is, gaat nooit opnieuw.

**Maandmaximum.** Ten hoogste `letter_monthly_cap` echte brieven per
kalendermaand (Amsterdamse tijd), alle campagnes samen. Standaard 50.

**Annuleren.** Zolang Stannp nog niet drukt (status `queued`), via *Cancel* in
de lijst.

**Status.** Per brief: `queued`, `printing`, `dispatched`, `delivered`,
`returned`, `cancelled` of `failed`. Twee bronnen:

- de nachtelijke taak `/api/cron/abm-letters`, de laatste van
  `/api/cron/daily`. Die vraagt Stannp naar brieven onderweg, met een eigen
  limiet van 20 seconden;
- optioneel de webhook `POST /api/webhooks/stannp/{tenantId}` (event
  `mailpiece_status`), ingesteld in Stannp met het geheim uit de admin. Elke
  melding moet een geldige `X-Stannp-Signature` hebben (HMAC-SHA256 van de
  body, hex of base64). Alleen Stannps controle `test_url` krijgt zonder
  handtekening 200: die verandert niets. De route valt onder `/api/webhooks/`,
  dat de firewall doorlaat.

**Automatisch.** Optioneel per tenant, voor één campagne. Kwalificeert een
named lead (dezelfde overgang als de `lead.qualified`-webhook) en haalt hij de
leadscore, dan zet `queueAutoLetter` hem op die campagne. Dat is één insert in
de leadpijplijn, zonder pdf en zonder Stannp. Iemand die zich afmeldde, wordt
overgeslagen. De nachtelijke taak verstuurt de brief, binnen het maandmaximum,
maximaal 10 per tenant per nacht.

Migratie 207: Stannp- en automatische kolommen in `abm_settings`,
`abm_campaign_recipients.auto`, en de privé-bucket `abm-letters` (alleen pdf,
max. 10 MB).

**Nog niet echt geprobeerd:** Stannp zelf. De client volgt de documentatie
(veldnamen, testmodus, 409 bij herhaling, statussen, handtekening) en is getest
tegen een nep-Stannp. De eerste testbrief bij een echt account is de proef. Let
daarbij op twee punten die de documentatie niet hard maakt: de plaats van het
adresvenster van Stannp, en of de handtekening hex of base64 is (beide worden
geaccepteerd).

## Drukken via een drukkerij

Naast Stannp kan een tenant de brieven laten drukken en posten door een eigen
drukkerij. Op het tabblad *Letters* staat het blok "Through a print shop":

- **Print-ready PDF** (`/api/admin/tenants/{tenantId}/letters/{campaignId}/print-pdf?part=N`):
  alle brieven die nog geprint moeten worden (`printableLetters`: mag de deur
  uit, staat op "To print" of "In print file", niet via Stannp), één A4 per
  brief in dezelfde opmaak als de preview (`renderLetterBatchHtml`), in delen
  van 100 (`PDF_PART_SIZE`) zodat één render binnen de 60 seconden blijft. De
  brieven in de PDF gaan naar "In print file", en hun tekstvariant wordt bewaard.
- **Mark as posted** (`markPosted`): brieven in een printbestand die niet via
  Stannp gingen, worden "In the post" (`dispatched`), met `sent_at` op vandaag
  en `provider` `print-shop`. Vanaf die datum tellen de opvolging en
  `daysSinceLetter`.

Een drukkerij krijgt namen en adressen en is dus een verwerker: sluit een
verwerkersovereenkomst en stuur de PDF via een veilige weg, niet als bijlage
in een gewone e-mail.

## Mister Chameleon print (doorrekenen aan tenants)

Het platform kan het drukken en posten zelf aanbieden. Jij laat een drukkerij
het werk doen, de tenant betaalt per brief uit zijn tegoed (de wallet, 1 credit
= €0,01).

- **Instellen** (Admin › Platform › Print orders, superadmin): aan of uit, de
  prijs per brief (drukken, envelop en porto) en een korte toelichting voor
  tenants. Opgeslagen in `platform_settings`, sleutel `letter_print`. Zonder
  prijs staat de dienst uit.
- **Bestellen** (tenant, tabblad *Sending*): alle brieven die nog geprint
  moeten worden (`printableLetters`). `placePrintOrder` maakt de opdracht,
  schrijft het totaal af van de wallet (`debitWallet`, reference_type
  `letter_print`), en geeft de brieven aan de opdracht: status `queued`,
  provider `mc-print`, provider_ref = de opdracht. Lukt het afschrijven niet,
  dan vervalt de opdracht. Brieven die tussendoor veranderden, worden
  terugbetaald.
- **Afhandelen** (platform): PDF per opdracht (`/api/admin/platform/print-orders/{id}/pdf?part=N`,
  in delen van 100) voor de drukkerij, dan "Mark printing" en "Mark posted".
  De brieven volgen: `printing`, dan `dispatched` met `sent_at`, zodat
  opvolging en `daysSinceLetter` vanaf de postdatum tellen.
- **Annuleren** kan zolang de opdracht op "Ordered" staat, door de tenant of
  het platform. Het totaal gaat terug op de wallet (`creditWallet`, categorie
  `refund`) en de brieven staan weer op "To print". Maar één annulering of stap
  wint: de status moet nog kloppen.

Migratie 211: `abm_print_orders`. Stannps "Cancel" laat opdrachten van
`mc-print` met rust. De drukkerij is een subverwerker: zorg voor een
verwerkersovereenkomst, en noem haar in de verwerkersovereenkomst met je
tenants.

## Een netwerk van drukkerijen

Achter Mister Chameleon print kunnen meerdere drukkerijen staan (migratie 212,
`print_shops`, platformbreed). Onder Admin › Platform › Print orders, blok
"Print shops":

- Per drukkerij: naam, e-mail voor opdrachten, contactpersoon, inkoopprijs per
  brief (drukken, envelop, porto), postcodegebieden (de eerste twee cijfers,
  bijvoorbeeld `10-19, 35`; leeg is heel Nederland), actief, en de datum van de
  verwerkersovereenkomst. **Zonder die datum krijgt een drukkerij geen
  opdrachten** (`shopCanTakeOrders`): ze verwerkt namen en adressen.
- **Toewijzen:** een nieuwe opdracht gaat meteen naar de drukkerij die de meeste
  adressen bedient, bij gelijke stand de goedkoopste (`pickPrintShop`,
  `autoAssignPrintShop`). Het platform kan dat per opdracht wijzigen zolang hij
  op "Ordered" staat. Een andere drukkerij maakt de oude link ongeldig.
- **Versturen:** "Send to print shop" maakt een link (`/print-order/{token}`, 14
  dagen geldig) en mailt die naar de drukkerij. Alleen de SHA-256 van het token
  staat in de database; de link wordt één keer aan de beheerder getoond. Op die
  pagina downloadt de drukkerij de PDF en meldt ze "Printen gestart" en "Gepost"
  (`POST /api/print-order/{token}/status`). De PDF (`/api/print-order/{token}/pdf`)
  is er alleen zolang de opdracht openstaat. De pagina wordt niet geïndexeerd en
  stuurt geen referrer mee. `print-order` is een gereserveerd pad.
- **Marge:** per opdracht opbrengst (wat de tenant betaalde) min inkoop
  (inkoopprijs keer brieven, vastgelegd bij toewijzen), en het totaal over de
  geposte opdrachten.

## Print.one als drukker achter Mister Chameleon print

Een drukkerij kan ook Print.one zelf zijn (migratie 214, `kind = 'printone'`):
opdrachten gaan dan via de API van het eigen Print.one-account van het
platform de deur uit, zonder dat iemand een PDF downloadt.

- **Instellen** (Platform › Print orders › Print shops): type "Print.one",
  API-sleutel (gecontroleerd en versleuteld opgeslagen, daarna alleen "stored"),
  de Print.one-campagne (Letter A4, Nederland), de inkoopprijs per brief en de
  datum van de verwerkersovereenkomst. Een e-mailadres is hier niet nodig.
- **Proefbrief:** "Test letter" maakt met verzonnen gegevens een concept bij
  Print.one, geeft de PDF-preview en annuleert het concept. Zo controleer je
  het adres in het venster zonder klantdata.
- **Versturen:** een opdracht voor zo'n drukkerij gaat de nacht na het bestellen
  vanzelf naar Print.one (`pushDuePrintoneOrders`), zodat de tenant overdag nog
  kan annuleren. "Send to Print.one" stuurt hem meteen. Elke brief krijgt één
  item; het item-id staat in `fulfilment_ref`, dus een tweede poging verstuurt
  niets dubbel. Staan alle brieven bij Print.one, dan gaat de opdracht naar
  "Printing".
- **Status:** de nachtelijke taak vraagt elk item op (`syncPrintoneShopOrders`).
  Heeft Print.one alle brieven van een opdracht verstuurd, dan gaat de opdracht
  naar "Posted" en de brieven naar "In the post".

## Versturen via Print.one

Print.one (print.one) is een Nederlandse print-and-mail-dienst met een API (v3,
docs.print.one/v3). Een tenant koppelt een eigen account op het tabblad
*Sending*, net als Stannp (migratie 213, `lib/abm/letters/printone.ts` en
`printone-sending.ts`).

- **Koppelen:** de API-sleutel (header `x-api-key`) wordt gecontroleerd door de
  campagnes van het account op te halen, en daarna versleuteld opgeslagen.
- **Campagne:** de tenant maakt bij Print.one een campagne met het product
  Letter A4 voor Nederland en kiest die hier. Een gesloten campagne, of een met
  een ander product, wordt geweigerd.
- **Ontwerp:** wij zetten één ontwerp in die campagne (`letterDesignHtml`,
  LETTER_A4, handlebars). Alle teksten en de QR-code (een PNG als data-URI, zodat
  Print.one niets van onze site hoeft op te halen) gaan per brief mee als
  merge-variabelen. Een andere tekst vraagt dus geen nieuw ontwerp. Het
  adresvak laten we leeg: Print.one drukt de ontvanger van het item af.
  `PRINTONE_DESIGN_VERSION` ophogen vervangt het ontwerp.
- **Proefbrief:** gratis. De eerste brief wordt een concept-item, de PDF-preview
  van Print.one komt terug als download, en het concept wordt geannuleerd.
  Doe dit eerst: zo zie je of het adres in het venster valt.
- **Versturen:** per brief een item (provider `printone`, provider_ref het
  item-id), binnen de maandlimiet die Stannp en Print.one samen delen.
- **Status:** de nachtelijke taak vraagt elk item op. De API noemt de status
  vrije tekst, dus `mapPrintoneStatus` leest trefwoorden; een onbekende status
  laat de brief staan waar hij is. "Cancel" werkt zolang Print.one niet begonnen is.

Nog niet met een echt account geprobeerd: waar Print.one het adres op een A4
zet en welke statuswoorden terugkomen. De proefbrief laat het eerste zien.

## Fase 4: de cirkel sluiten

Tabblad *Results*, per campagne:

- **De trechter:** brieven, de deur uit (gedrukt of gepost), bezorgd (Stannp),
  gescand, geconverteerd. Geconverteerd betekent dat het bezoekersprofiel van
  de lead MQL, SQL of klant werd.
- **De tijd tot de eerste scan:** de mediaan, vanaf verzenden (of exporteren).
- **Eerste scans per dag**, de laatste 30 dagen.
- **Per tekstvariant** dezelfde cijfers. De variant wordt per brief bewaard
  bij exporteren en verzenden.
- **Wie scande.**

**Eerste scan.** Na een bezoek op `/go` met een campagnecode zet
`recordLetterScan` `first_scan_at` op de brief. De update past alleen zolang
het veld leeg is, dus het gebeurt één keer. Alleen die eerste keer gaat er een
melding uit (migratie 215):

- **In de admin**, altijd: onder het belletje naast het vraagteken
  (`admin_notifications`, `components/admin/NotificationBell.tsx`), met een
  link naar de campagne.
- **Per e-mail**, naar de adressen onder "Alerts to sales" op *Results*
  (`abm_settings.notify_email`, komma-gescheiden, hoogstens vijf).
- **In Slack**, alleen als er een Slack-URL is ingesteld (dezelfde als de
  hot-lead-meldingen onder Audience › Leads).

**Opvolging** (alle campagnes, standaard uit). Wie N dagen na de eerste scan
nog niet geconverteerd is, krijgt één keer een opvolging. Dat doet de
nachtelijke taak:

- **Remind sales** (opgeslagen als `slack`, voor oude rijen): een herinnering
  aan sales om persoonlijk te bellen of te schrijven. Altijd onder het
  belletje (`kind: "letter_followup"`), per e-mail naar dezelfde adressen als
  de scanmelding, en in Slack alleen met een webhook. Dit is de veilige keuze.
- **E-mail:** de adaptieve e-mail "Letter follow-up" (`letter_followup`, aan te
  passen onder Content › Email) aan de lead. De afmeldlijst wordt altijd
  gerespecteerd, en de dedupe-sleutel per brief voorkomt een tweede mail.
  Alleen aanzetten als je deze mensen mag mailen. In Nederland vraagt een
  e-mail aan iemands werkadres meestal vooraf toestemming, tenzij het al een
  klant is. De admin waarschuwt daarvoor.
- **Brief:** een tweede brief uit een gekozen campagne (de vervolgcampagne).

**Geen scan** (alle campagnes, standaard uit). Een brief die N dagen na het
versturen (of exporteren) door niemand gescand is, krijgt één keer een tweede
brief uit een gekozen campagne. Een teruggekomen brief niet: dan klopt het
adres niet.

Een tweede brief zet de lead als automatische brief op de vervolgcampagne. Met
Stannp gekoppeld gaat hij dezelfde nacht de deur uit, binnen de maandlimiet
(`sendAutoLetters` stuurt de automatische brieven van de automatische campagne
en van beide vervolgcampagnes). Zonder Stannp staat hij daar als "To print"
voor het volgende printbestand. Een brief van de vervolgcampagne zelf wordt
niet opnieuw opgevolgd, dus er ontstaat geen keten. Met een variant met de
conditie "Letter scanned" (de vorige brief) kan de tweede brief reageren op de
eerste.

Een lead die al converteerde, wordt overgeslagen en gemarkeerd.

Migratie 209: modus `letter` en `letter_followup_campaign_id`, en
`letter_noscan_enabled`, `letter_noscan_days` en `letter_noscan_campaign_id` in
`abm_settings`. Zonder 209 blijven Slack en e-mail gewoon werken.

Migratie 208: `letter_variant`, `first_scan_at` en `followed_up_at` op
`abm_campaign_recipients`, en `letter_followup_mode` en `letter_followup_days`
in `abm_settings`.

## Opvolgen met de brief als context

Kwam een lead binnen via de QR-code of de korte link, dan kent de site hem (het
`mc_lead`-cookie). Vanaf dan staan bij elk bezoek ook vier variabelen over de
nieuwste brief die naar hem ging in de context
(`lib/abm/letters/letter-context.ts`, geladen in `apply-known-lead.ts`):

| Variabele          | Wat                                                                 |
|--------------------|---------------------------------------------------------------------|
| `letterCampaign`   | de code van de campagne, bijvoorbeeld `brief-q1-2027`               |
| `letterScanned`    | true als hij de QR-code scande of de korte link intypte             |
| `letterVariant`    | de tekstvariant van die brief, bijvoorbeeld `Logistiek`             |
| `daysSinceLetter`  | hele dagen sinds de brief de deur uit ging                          |

Een brief telt zodra hij in een printbestand zat of naar Stannp ging, ook als
hij terugkwam. Een brief die nog geprint moet worden, mislukte of geannuleerd
werd, telt niet.

Dezelfde variabelen gelden in rules voor de site, voor de varianten van de
adaptieve e-mail, en voor de tekstvarianten van een vervolgbrief. Bij die
laatste gaat het om de brief daarvóór, niet om de brief die je nu maakt.

## Migraties toepassen

205 tot en met 216, op volgorde, met de hand (`npm run db:migrate` of de
SQL-editor). Elke migratie kan twee keer draaien. De code werkt ook als een
migratie nog ontbreekt: de campagnes en brieven blijven dan leeg, en `/go`
slaat het bezoek op zonder campagnecode.

## Privacy

- Brieven gaan naar zakelijke adressen en vragen geen opt-in zoals e-mail, maar
  artikel 14 AVG geldt wel: komen de gegevens niet van de persoon zelf
  (bijvoorbeeld Sales Navigator), dan moet de brief zeggen waar ze vandaan komen
  en hoe je je afmeldt. Het standaardsjabloon (fase 2) heeft daar een regel voor.
- Een brief gaat rond op kantoor. Wie de QR scant, landt als die lead. Houd de
  pagina op bedrijfsniveau, de voornaam staat alleen in de brief.
- De pagina personaliseert pas na toestemming voor cookies. De scan telt ook
  zonder (het bezoek op `/go` valt onder gerechtvaardigd belang, net als nu).
