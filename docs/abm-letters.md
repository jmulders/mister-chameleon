# Brieven met QR-code (ABM letters)

Een gedrukte brief aan een target account, met een persoonlijke QR-code. De QR
opent de persoonlijke link van de lead (`/go/{identifier}`), dus de pagina
personaliseert voor dat account. Elke scan telt voor de campagne waar de brief
bij hoort. Bouwt voort op [abm-personalized-urls.md](abm-personalized-urls.md).

Admin: **Audience › Target accounts › Letters**
(`/admin/tenants/{tenantId}/audience/accounts/letters`).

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

## Privacy

- Brieven gaan naar zakelijke adressen en vragen geen opt-in zoals e-mail, maar
  artikel 14 AVG geldt wel: komen de gegevens niet van de persoon zelf
  (bijvoorbeeld Sales Navigator), dan moet de brief zeggen waar ze vandaan komen
  en hoe je je afmeldt. Het standaardsjabloon (fase 2) heeft daar een regel voor.
- Een brief gaat rond op kantoor. Wie de QR scant, landt als die lead. Houd de
  pagina op bedrijfsniveau, de voornaam staat alleen in de brief.
- De pagina personaliseert pas na toestemming voor cookies. De scan telt ook
  zonder (het bezoek op `/go` valt onder gerechtvaardigd belang, net als nu).
