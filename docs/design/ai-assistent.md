# Ontwerp — De AI-assistent in het beheer

Status: **goedgekeurd** op 2 december 2026, in aanbouw. Opgesteld 29 november 2026
op verzoek van de eigenaar. De besluiten van 2 december staan onder "Besluiten".

## Wat het is

Een assistent in het beheer die je helpt het platform in te richten en die werk voor je
uitvoert. Je typt wat je wilt, bijvoorbeeld "laat reclamebureaus de toepassing voor
bureaus zien". De assistent zoekt uit wat ervoor nodig is, legt het uit en zet het
klaar. Jij ziet precies wat er verandert en klikt op **Uitvoeren**.

Eén regel staat boven alles: **de assistent leest vrij, maar schrijft nooit zelf.** Elke
wijziging is eerst een voorstel met een voor-en-na. Pas jouw klik voert het uit, via
dezelfde serveracties en dezelfde validatie als het beheer nu al gebruikt. Dat sluit aan
op hoe AI nu in het platform zit: "adviseert, beslist niet" (`ai/rule-suggester.ts`).

## Wat er al is om op te bouwen

| Bouwsteen | Waar | Gebruik door de assistent |
| --- | --- | --- |
| Regels opslaan met validatie en rechtencheck | `saveTenantRulesAction` in `app/admin/tenants/[tenantId]/rules/actions.ts` (`requireTenantAction`, `validateStoredConfig`) | elke wijziging aan regels loopt hierdoor |
| Een regel voorstellen uit een opdracht | `ai/rule-suggester.ts`, `ai/rule-suggestion-flow.ts` | het hart van "maak een regel voor …" |
| Teksten per versie maken | `ai/variant-generator.ts`, `ai/variant-generation-flow.ts` | "schrijf een titel voor bureaus" |
| Configuratiecontrole | `analyzeRulesConfig` in `decision/rules/config-health.ts` | "klopt mijn inrichting?" |
| Alle velden en operators | `FIELD_REGISTRY` in `decision/rules/field-registry.ts` | weet wat er in een regel kan |
| Hoe vaak een regel afgaat | `rule_fire_daily` (rule-fire-store) | "welke regels doen niets?" |
| Een bezoek naspelen | `RulesDecisionProvider` met een eigen context, zoals in de tests | "wat ziet een reclamebureau 's avonds?" |
| AI-kosten afrekenen | `billing/ai-usage-charge.ts` (portemonnee en `usage_events`) | elk gesprek kost credits |
| Anthropic SDK | `@anthropic-ai/sdk` in `package.json`, adapter in `ai/providers/claude-adapter.ts` | de verbinding met het model |

## Wat de assistent kan

### Fase 1, woensdag

**Lezen en uitleggen** (zonder bevestiging):
- De regels van de tenant in gewone taal: wie krijgt wat, en waarom die volgorde.
- De configuratiecontrole draaien en de bevindingen uitleggen.
- Een bezoek naspelen: "wat ziet een ICT-bedrijf uit Utrecht dat via LinkedIn komt?"
  Het antwoord noemt de winnende regel, het uitgelichte blok en of de vertrouwensdrempel
  iets tegenhoudt.
- Laten zien welke regels de afgelopen 30 dagen afgingen en welke nooit.
- Uitleggen wat een veld betekent en welke waarden het kan hebben.

**Voorstellen en na jouw klik uitvoeren:**
- Een nieuwe regel, ook een uitgelicht-regel per branche.
- Een regel aan- of uitzetten, of een andere plek in de volgorde geven.
- De teksten van een versie van een adaptief blok aanpassen.

### Fase 2

- Een doelgroep (segment) maken of aanpassen.
- Een A/B-test of planexperiment opzetten, en later de uitslag lezen.
- De koppeling nalopen: staat het snippet erop, werkt de CMS-koppeling, komen Leadinfo
  en HubSpot binnen. Per stap zegt hij wat er nog mist.
- Een begeleide eerste inrichting voor een nieuwe tenant, met drie doelgroepen en drie
  versies, in een paar vragen.

### Fase 3

- Uit zichzelf een wekelijks advies: deze regel ging nooit af, deze versie doet het
  slechter dan de controlegroep.
- Voor de superbeheerder: over tenants heen vergelijken.

### Wat hij nooit doet

Betalingen, Mollie of Stripe, facturen, gebruikers en rechten, een tenant verwijderen,
domeinen en DNS, en sleutels van koppelingen. Daar staat geen gereedschap voor, dus hij
kan het ook niet per ongeluk.

## Hoe het werkt

```
Beheer (paneel rechts)  ──►  POST /api/admin/assistant  (streaming)
        ▲                         │  model + gereedschap (tool use)
        │                         ▼
        │                 leesgereedschap  ──► direct uitgevoerd, antwoord terug
        │                 schrijfgereedschap ──► wordt een VOORSTEL in assistant_actions
        │                         │
  kaart met voor-en-na   ◄────────┘
        │
   [Uitvoeren]  ──►  POST /api/admin/assistant/actions/{id}/execute
                         └─► bestaande serveractie (bv. saveTenantRulesAction)
                             met rechtencheck en validateStoredConfig
```

- **Het paneel.** Een zijpaneel in de layout van `/admin/tenants/[tenantId]`, dat altijd
  over die ene tenant gaat. Elk voorstel is een kaart met wat er verandert, voor en na,
  met **Uitvoeren** en **Annuleren**. Na uitvoeren komt er een knop **Terugdraaien**.
- **De server.** Eén route met een eigen lus voor gereedschap. Leesgereedschap voert hij
  meteen uit. Schrijfgereedschap valideert hij eerst en bewaart hij als voorstel. Het
  model krijgt terug "voorstel klaargezet, wacht op bevestiging". Hij kan dus nooit zelf
  doorschrijven.
- **Uitvoeren.** Een aparte route, alleen voor de ingelogde gebruiker met rechten op die
  tenant. Die route roept dezelfde serveractie aan als het beheer, met dezelfde
  validatie. Wordt de configuratie intussen door iemand anders gewijzigd, dan klopt het
  voor-beeld niet meer en weigert hij. Je vraagt dan een nieuw voorstel.
- **Terugdraaien.** Bij elk uitgevoerd voorstel bewaart hij de configuratie van ervoor.
  Terugdraaien zet die terug, ook via de gewone serveractie.

### Het model

- **Standaard: `claude-sonnet-5-5`.** Snel en betaalbaar voor een gesprek met gereedschap.
- **Voor een zware klus: `claude-opus-5-5`,** zoals een complete inrichting bedenken. Dat
  gebruikt hij alleen als je erom vraagt.
- Met adaptive thinking en streaming, en met `eager_input_streaming` op het
  gereedschap. Elke invoer van gereedschap controleert hij op het schema voordat hij die
  uitvoert.
- Het platform gebruikt nu nog `claude-3-5-haiku-20241022` voor beslissingen. Dat laten
  we staan. De assistent krijgt een eigen modelkeuze in `ai/config.ts`.

### Het gereedschap

| Naam | Soort | Wat het doet |
| --- | --- | --- |
| `get_rules` | lezen | de regels van de tenant, met volgorde en of ze aan staan |
| `check_config` | lezen | `analyzeRulesConfig`, met de bevindingen |
| `list_fields` | lezen | velden, operators en toegestane waarden uit de `FIELD_REGISTRY` |
| `list_blocks` / `get_block` | lezen | adaptieve blokken en hun versies |
| `rule_stats` | lezen | hoe vaak elke regel afging, uit `rule_fire_daily` (30 dagen) |
| `simulate_visit` | lezen | een bezoek naspelen met velden die jij noemt: winnaar, uitgelicht, drempel |
| `propose_rule` | schrijven | een nieuwe regel, gevalideerd zoals de regelvoorsteller nu al doet |
| `propose_rule_change` | schrijven | aan of uit, een andere plek, een andere voorwaarde |
| `propose_block_text` | schrijven | nieuwe teksten voor een versie van een blok |

### Veiligheid

- **Rechten.** Superbeheerders en tenantbeheerders van klanten mogen hem gebruiken. Een
  tenantbeheerder ziet en wijzigt alleen zijn eigen tenant. De rechtencheck zit in de
  route en nog eens in de serveractie.
- **Bevestiging.** Geen enkele schrijfactie zonder klik. Hoogstens vijf voorstellen per
  beurt.
- **Data, geen opdracht.** Teksten uit het CMS, namen van regels en wat een bezoeker
  invulde gaan als data naar het model, nooit als opdracht. In de systeemprompt staat dat
  het model daar geen instructies uit opvolgt.
- **Geen persoonsgegevens.** Het model krijgt geen bezoekersprofielen, alleen
  configuratie en tellingen.
- **Spoor.** Elk voorstel, elke uitvoering en elke terugdraai staat in
  `assistant_actions`, met wie, wanneer, voor en na.

## Kosten en credits

- **Wat het kost.** Schatting met `claude-sonnet-5-5` ($2 per miljoen tokens invoer,
  $10 uitvoer, $0,10 voor invoer uit de cache), bij ongeveer vier aanroepen per vraag:
  $0,05 tot $0,15 per vraag, meestal rond $0,10. Een gesprek van acht vragen ongeveer
  $0,80. Met `claude-opus-5-5` ongeveer het dubbele. Na de bouw meten we het echte
  verbruik uit de tokens per bericht en stellen we de bedragen bij.
- **Inbegrepen.** In Growth en Pro zitten 50 antwoorden per maand per tenant. Starter
  betaalt vanaf het eerste antwoord.
- **Daarboven** kost een antwoord 15 credits (€ 0,15), afgeschreven met
  `billing/ai-usage-charge.ts` na een geslaagd antwoord, net als bij de tekstgenerator.
  Ter vergelijking: een regelvoorstel kost nu 6 credits.
- Vooraf kijkt hij of er een inbegrepen antwoord of saldo is. Is het op, dan zegt het
  paneel dat en stopt het.
- **Prompt caching** op de systeemprompt, de lijst met gereedschap en de
  `FIELD_REGISTRY`. Die zijn groot en veranderen weinig, dus een tweede vraag in een
  gesprek kost veel minder.
- **Een maximum per maand per tenant,** standaard € 10 aan credits, in te stellen in het
  beheer. Een superbeheerder valt er niet onder.

## Data

Een migratie met drie tabellen:

- `assistant_conversations`: id, tenant_id, user_id, gestart, laatst gebruikt.
- `assistant_messages`: gesprek, rol, inhoud, tokens. Blijft **30 dagen** staan: voor de
  beheerder, om te zien waar klanten op vastlopen en om fouten na te zoeken. Er kunnen
  namen van medewerkers in staan, daarom niet langer.
- `assistant_actions`: gesprek, soort, status (`proposed`, `executed`, `cancelled`,
  `undone`, `rejected`), voor (jsonb), na (jsonb), wie, wanneer. Blijft **12 maanden**
  staan, als spoor van wie wat wijzigde.

In productie draait de eigenaar de migratie zelf als SQL, vóór de uitrol.

## Bouwplan voor woensdag

1. De migratie en de typen. De SQL voor productie gaat naar de eigenaar.
2. `POST /api/admin/assistant`: de lus, de systeemprompt, de zes leesgereedschappen en
   streaming.
3. De drie schrijfgereedschappen als voorstel, met de routes voor uitvoeren en
   terugdraaien.
4. Het paneel in het beheer: gesprek, kaarten met voor-en-na en de knoppen.
5. Credits: vooraf het saldo nalopen, achteraf afschrijven.
6. Tests:
   - elk gereedschap valideert zijn invoer
   - een schrijfgereedschap schrijft nooit zelf
   - uitvoeren checkt de rechten en of de voorkant nog klopt
   - terugdraaien
   - een prompt-injectie in een bloktekst wordt niet opgevolgd
   - geen saldo betekent geen gesprek
7. Eerst alleen aan voor de tenant `statamic`, achter een schakelaar
   (`ASSISTANT_ENABLED`). Daarna proberen we het met een echte inrichting.

## Stand van de bouw (2 december 2026)

Gebouwd in de eerste stap:

- Migratie `20240101000199_assistant.sql` met de drie tabellen. Voor productie als SQL 43.
- `POST /api/admin/assistant` met de lus (`ai/assistant/run-turn.ts`), de systeemprompt
  en het gereedschap (`ai/assistant/tools.ts`): `get_rules`, `check_config`,
  `list_fields`, `list_variants`, `rule_stats`, `simulate_visit`, `propose_rule` en
  `propose_rule_change`.
- Uitvoeren, annuleren en terugdraaien als serveracties
  (`app/admin/tenants/[tenantId]/assistant-actions.ts`). Elke klik checkt opnieuw de
  rechten en of de regels nog gelijk zijn aan die van het voorstel, en slaat op via
  `saveTenantRulesAction`.
- Het paneel (`components/admin/AssistantPanel.tsx`), alleen waar `ASSISTANT_ENABLED`
  de tenant noemt.
- Afrekenen volgens de besluiten (`ai/assistant/limits.ts`), en de nachtelijke
  opschoning (`/api/cron/assistant-purge`). Een gesprek is 30 dagen na de start niet
  meer te hervatten en wordt dan in zijn geheel verwijderd, met de berichten erin. Losse
  oude berichten uit een lopend gesprek weghalen kan niet: dan begint de geschiedenis
  halverwege en weigert de API hem.

Nog niet in deze stap:

- `list_blocks` / `get_block` / `propose_block_text`: teksten van een blok voorstellen.
- Het maximum per tenant in het beheer instellen. Nu is het vast € 10 per maand.
- De automatische terugval op een ander model bij een weigering (`fallbacks`). De
  geïnstalleerde SDK (0.95) kent die parameter nog niet. Een weigering geeft nu een
  nette melding.
- Het naspelen houdt geen rekening met gedrag en met de vertrouwensdrempel.

## Besluiten (2 december 2026)

- **Wie:** superbeheerders en tenantbeheerders van klanten.
- **Afrekenen:** 50 antwoorden per maand inbegrepen in Growth en Pro, daarboven 15
  credits per antwoord. Starter betaalt per antwoord.
- **Budget:** standaard maximaal € 10 per tenant per maand, in te stellen in het beheer.
- **Bewaren:** gesprekken 30 dagen, voorstellen en uitvoeringen 12 maanden.
- **Taal:** Nederlands. Engels komt later, als één instelling.

## Voorbeelden

> **Jij:** Laat ICT-bedrijven een toepassing zien onder de kop.
>
> **Assistent:** Daar is een uitgelicht-regel voor. Ik zet er een klaar op de SBI-codes
> voor software en IT-diensten (62100, 62200, 62900, 63100, 58290 en hun oude codes), met
> het blok `highlight_ict`. Dat blok bestaat al. *[kaart: nieuwe regel, voor/na]*
> **[Uitvoeren]**

> **Jij:** Waarom ziet een terugkerende bezoeker nog de gewone kop?
>
> **Assistent:** Ik heb het nagespeeld. De regel "Returning Visitor" wint, maar die
> leunt op gedrag. Daarom houdt de vertrouwensdrempel de kop tegen tot de site zeker
> genoeg is van de bezoeker. Bij dit bezoek is dat 27%, en voor de kop is 55% nodig.
> Wil je dat terugkerende bezoekers het meteen zien? Dan kan ik een regel op een feit
> voorstellen, zoals de campagne waar ze vandaan komen. *[kaart]*

> **Jij:** Ruim mijn regels op.
>
> **Assistent:** De controle vindt drie dingen: twee regels die in 30 dagen niet
> afgingen, en één regel die altijd door een hogere wordt voorgegaan. Zal ik ze uitzetten?
> Ze blijven bewaard. *[drie kaarten]*
