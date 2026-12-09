/**
 * The Frissel demo's adaptive blocks and rules, as the sector starter
 * Koel- en klimaattechniek brings them. Generated from the Frissel import
 * bundle (tools/frissel/gen.py in the Frissel CMS repo); images use {{cms}}
 * for the tenant's CMS host. Edit the copy there and regenerate, not here.
 */

const data: unknown = {
  "blocks": [
    {
      "key": "hero_page_home",
      "label": "Home, hero per doelgroep",
      "isActive": true,
      "defaultVariant": {
        "tag": "Koel- en klimaattechniek voor bedrijven",
        "title": "Het juiste klimaat in uw pand, het hele jaar door",
        "subtitle": "Frissel installeert en onderhoudt koeling, airco en warmtepompen voor bedrijfspanden, winkels en de voedselindustrie in Midden-Nederland.",
        "ctas": [
          {
            "label": "Vraag een inspectie aan",
            "href": "/inspectie-aanvragen"
          },
          {
            "label": "Bekijk onze diensten",
            "href": "/diensten"
          }
        ],
        "layoutVariant": "hero_background",
        "media": {
          "kind": "video",
          "video": {
            "source": "upload",
            "url": "{{cms}}/assets/frissel-hero-v1.mp4",
            "poster": "{{cms}}/assets/frissel-hero-poster-v1.jpg",
            "autoplay": true,
            "muted": true,
            "loop": true,
            "controls": false
          }
        }
      },
      "adaptiveVariants": [
        {
          "variantKey": "hero_spoed",
          "label": "Spoedzoeker",
          "content": {
            "tag": "Storingsdienst, 24 uur per dag",
            "title": "Storing in uw koeling? Binnen 4 uur staat er een monteur",
            "subtitle": "Bel direct. U krijgt meteen een monteur aan de lijn, geen keuzemenu. Dag en nacht, ook in het weekend.",
            "ctas": [
              {
                "label": "Bel 0318 000 000",
                "href": "tel:+31318000000"
              },
              {
                "label": "Wat we meteen doen",
                "href": "/storingsdienst"
              }
            ],
            "layoutVariant": "hero_background",
            "media": {
              "kind": "image",
              "url": "{{cms}}/assets/frissel-storing-v1.jpg",
              "alt": "Monteur meet de druk van een koelinstallatie",
              "fit": "cover"
            }
          }
        },
        {
          "variantKey": "hero_beheer",
          "label": "Planmatige beheerder",
          "content": {
            "tag": "Meerjarenonderhoud",
            "title": "Onderhoud dat u niet meer hoeft te plannen",
            "subtitle": "Eén contract voor al uw installaties. Wij plannen het onderhoud, houden de wettelijke keuringen bij en u ziet per pand wat er gebeurd is.",
            "ctas": [
              {
                "label": "Plan een opname op locatie",
                "href": "/inspectie-aanvragen"
              },
              {
                "label": "Over onderhoudscontracten",
                "href": "/onderhoud"
              }
            ],
            "layoutVariant": "hero_background",
            "media": {
              "kind": "image",
              "url": "{{cms}}/assets/frissel-onderhoud-v1.jpg",
              "alt": "Monteur met een tekening bij grote koelunits",
              "fit": "cover"
            }
          }
        },
        {
          "variantKey": "hero_duurzaam",
          "label": "Verduurzamer",
          "content": {
            "tag": "Verduurzamen",
            "title": "Minder energie voor hetzelfde klimaat",
            "subtitle": "Een oude koelinstallatie of airco kost vaak meer dan nodig. Wij rekenen uit wat vervangen of bijstellen u oplevert, en hoe snel het zich terugverdient.",
            "ctas": [
              {
                "label": "Plan een adviesgesprek",
                "href": "/adviesgesprek"
              },
              {
                "label": "Bekijk verduurzamingscases",
                "href": "/cases"
              }
            ],
            "layoutVariant": "hero_background",
            "media": {
              "kind": "image",
              "url": "{{cms}}/assets/frissel-verduurzaming-v1.jpg",
              "alt": "Buitenunits van een warmtepompinstallatie",
              "fit": "cover"
            }
          }
        },
        {
          "variantKey": "hero_food",
          "label": "Foodklant",
          "content": {
            "tag": "Voor de voedselindustrie",
            "title": "Koeling waar uw voedselveiligheid op kan rekenen",
            "subtitle": "Koel- en vriescellen, productieruimtes en logistiek. Met temperatuurbewaking, vaste reactietijden en documentatie die klaarligt voor uw audit.",
            "ctas": [
              {
                "label": "Spreek een foodspecialist",
                "href": "/adviesgesprek"
              },
              {
                "label": "Bekijk foodcases",
                "href": "/cases"
              }
            ],
            "layoutVariant": "hero_background",
            "media": {
              "kind": "image",
              "url": "{{cms}}/assets/frissel-koelcel-v1.jpg",
              "alt": "Koelcel met een orderpicker in een distributiecentrum",
              "fit": "cover"
            }
          }
        },
        {
          "variantKey": "hero_mkb",
          "label": "Eenmalige opdrachtgever",
          "content": {
            "tag": "Voor uw pand",
            "title": "We komen kijken, u krijgt een heldere offerte",
            "subtitle": "Airco of koeling voor één pand? Een monteur komt langs, bekijkt de situatie en u krijgt binnen een week een vaste prijs. Zonder kleine lettertjes.",
            "ctas": [
              {
                "label": "Vraag een inspectie aan",
                "href": "/inspectie-aanvragen"
              },
              {
                "label": "Zo werkt het",
                "href": "/diensten"
              }
            ],
            "layoutVariant": "hero_background",
            "media": {
              "kind": "image",
              "url": "{{cms}}/assets/frissel-installatie-v1.jpg",
              "alt": "Monteur bij een rij buitenunits op een dak",
              "fit": "cover"
            }
          }
        },
        {
          "variantKey": "hero_buiten_kantoor",
          "label": "Buiten kantooruren",
          "content": {
            "tag": "Buiten kantooruren",
            "title": "Het juiste klimaat in uw pand, het hele jaar door",
            "subtitle": "Ons kantoor is nu dicht. Laat uw nummer achter, dan bellen we u de volgende werkdag voor tien uur. Bij een storing kunt u ons altijd bellen.",
            "ctas": [
              {
                "label": "Bel mij terug",
                "href": "/terugbellen"
              },
              {
                "label": "Storing? Bel 0318 000 000",
                "href": "tel:+31318000000"
              }
            ],
            "layoutVariant": "hero_background",
            "media": {
              "kind": "video",
              "video": {
                "source": "upload",
                "url": "{{cms}}/assets/frissel-hero-v1.mp4",
                "poster": "{{cms}}/assets/frissel-hero-poster-v1.jpg",
                "autoplay": true,
                "muted": true,
                "loop": true,
                "controls": false
              }
            }
          }
        }
      ]
    },
    {
      "key": "feature_page_home",
      "label": "Home, diensten per doelgroep",
      "isActive": true,
      "defaultVariant": {
        "title": "Wat we voor u doen",
        "subtitle": "Van het eerste ontwerp tot het onderhoud jaren later. U heeft één aanspreekpunt.",
        "items": [
          {
            "title": "Installatie",
            "body": "Koeling, airco en warmtepompen, ontworpen voor uw pand en uw gebruik.",
            "cta": "Lees meer",
            "ctaHref": "/installatie",
            "icon": "fan",
            "imageUrl": "{{cms}}/assets/frissel-installatie-v1.jpg"
          },
          {
            "title": "Onderhoud",
            "body": "Periodiek onderhoud en wettelijke keuringen, gepland en vastgelegd.",
            "cta": "Lees meer",
            "ctaHref": "/onderhoud",
            "icon": "wrench",
            "imageUrl": "{{cms}}/assets/frissel-onderhoud-v1.jpg"
          },
          {
            "title": "Storingsdienst",
            "body": "Dag en nacht bereikbaar, binnen 4 uur ter plaatse.",
            "cta": "Lees meer",
            "ctaHref": "/storingsdienst",
            "icon": "phone",
            "imageUrl": "{{cms}}/assets/frissel-storing-v1.jpg"
          },
          {
            "title": "Verduurzaming",
            "body": "Minder energie en een koudemiddel dat ook over tien jaar nog mag.",
            "cta": "Lees meer",
            "ctaHref": "/verduurzaming",
            "icon": "leaf",
            "imageUrl": "{{cms}}/assets/frissel-verduurzaming-v1.jpg"
          },
          {
            "title": "Koel- en vriescellen",
            "body": "Op maat gebouwd voor horeca, retail en voedselproductie, met temperatuurbewaking.",
            "cta": "Lees meer",
            "ctaHref": "/sectoren",
            "icon": "snowflake",
            "imageUrl": "{{cms}}/assets/frissel-koelcel-v1.jpg"
          },
          {
            "title": "Keuringen",
            "body": "De verplichte F-gassenkeuringen op tijd, met het verslag voor uw administratie.",
            "cta": "Lees meer",
            "ctaHref": "/onderhoud",
            "icon": "shield",
            "imageUrl": "{{cms}}/assets/frissel-onderhoud-v1.jpg"
          }
        ]
      },
      "adaptiveVariants": [
        {
          "variantKey": "hero_spoed",
          "label": "Spoedzoeker",
          "content": {
            "title": "Wat we doen als u belt",
            "items": [
              {
                "title": "U belt",
                "body": "U krijgt direct een monteur aan de lijn, die meteen meedenkt over een noodoplossing.",
                "icon": "phone"
              },
              {
                "title": "Binnen 4 uur ter plaatse",
                "body": "Met de meest gebruikte onderdelen in de bus, zodat we vaak dezelfde dag klaar zijn.",
                "icon": "clock"
              },
              {
                "title": "Daarna",
                "body": "U krijgt een kort verslag van wat er mis was en wat we hebben gedaan.",
                "icon": "check-circle"
              }
            ]
          }
        },
        {
          "variantKey": "hero_beheer",
          "label": "Planmatige beheerder",
          "content": {
            "title": "Meerjarenonderhoud, zo werkt het",
            "items": [
              {
                "title": "Eén contract",
                "body": "Alle installaties in al uw panden in één overzicht, met één vaste prijs per jaar.",
                "icon": "layers"
              },
              {
                "title": "Wij plannen",
                "body": "Onderhoud en F-gassenkeuringen staan op tijd in de planning. U hoeft niets bij te houden.",
                "icon": "calendar"
              },
              {
                "title": "Alles vastgelegd",
                "body": "Per pand en per installatie ziet u wat er gedaan is, en wat eraan komt.",
                "icon": "check-circle"
              },
              {
                "title": "Voorrang bij storing",
                "body": "Met een contract gaat u voor bij de storingsdienst.",
                "icon": "zap"
              }
            ]
          }
        },
        {
          "variantKey": "hero_duurzaam",
          "label": "Verduurzamer",
          "content": {
            "title": "Zo verduurzaamden anderen hun koeling",
            "items": [
              {
                "title": "Kantoorpand, 2.400 m²",
                "body": "Oude airco vervangen door een warmtepomp: 38 procent minder energie, terugverdiend in vijf jaar.",
                "cta": "Lees meer",
                "ctaHref": "/cases/kantoorpand-warmtepomp",
                "icon": "building"
              },
              {
                "title": "Supermarkt",
                "body": "Koelmeubels op een natuurlijk koudemiddel en restwarmte voor de verwarming.",
                "cta": "Lees meer",
                "ctaHref": "/cases/supermarkt-co2-koeling",
                "icon": "snowflake"
              },
              {
                "title": "Distributiecentrum",
                "body": "Vriescel bijgesteld en geïsoleerd: een vijfde minder stroom.",
                "cta": "Lees meer",
                "ctaHref": "/cases/vriescel-distributiecentrum",
                "icon": "box"
              }
            ]
          }
        },
        {
          "variantKey": "hero_food",
          "label": "Foodklant",
          "content": {
            "title": "Koeling voor voedselproductie",
            "items": [
              {
                "title": "Koel- en vriescellen",
                "body": "Ontworpen op uw productie en uw volumes, met reserve voor de piek.",
                "icon": "snowflake"
              },
              {
                "title": "Temperatuurbewaking",
                "body": "Een alarm bij elke afwijking, en een logboek dat u bij een audit zo laat zien.",
                "icon": "thermometer"
              },
              {
                "title": "Vaste reactietijd",
                "body": "Bij een storing in een cel zijn we er binnen 4 uur, dag en nacht.",
                "icon": "clock"
              },
              {
                "title": "Hygiënisch ontwerp",
                "body": "Installaties die goed schoon te houden zijn, passend bij uw voedselveiligheidsplan.",
                "icon": "shield"
              }
            ]
          }
        },
        {
          "variantKey": "hero_mkb",
          "label": "Eenmalige opdrachtgever",
          "content": {
            "title": "In drie stappen geregeld",
            "items": [
              {
                "title": "1. We komen kijken",
                "body": "Een monteur bekijkt uw pand en luistert naar wat u nodig heeft.",
                "icon": "search"
              },
              {
                "title": "2. Een heldere offerte",
                "body": "Binnen een week, met een vaste prijs en een duidelijke planning.",
                "icon": "tag"
              },
              {
                "title": "3. Wij installeren",
                "body": "Op de afgesproken dag, netjes opgeleverd, met uitleg erbij.",
                "icon": "wrench"
              }
            ]
          }
        }
      ]
    },
    {
      "key": "proof_page_home",
      "label": "Home, bewijs per doelgroep",
      "isActive": true,
      "defaultVariant": {
        "title": "Wat klanten zeggen",
        "layoutVariant": "proof_quotes",
        "items": [
          {
            "title": "Twaalf locaties en één aanspreekpunt. Bij een storing staat er binnen een paar uur iemand.",
            "text": "Facilitair manager, zorginstelling",
            "media": {
              "kind": "image",
              "url": "{{cms}}/assets/frissel-klant-facilitair-v1.jpg",
              "alt": "Facilitair manager, zorginstelling",
              "fit": "cover"
            }
          },
          {
            "title": "De nieuwe koeling is in drie nachten geplaatst. We zijn geen dag dicht geweest.",
            "text": "Filiaalmanager, supermarkt",
            "media": {
              "kind": "image",
              "url": "{{cms}}/assets/frissel-klant-filiaal-v1.jpg",
              "alt": "Filiaalmanager, supermarkt",
              "fit": "cover"
            }
          },
          {
            "title": "Een vaste prijs, een duidelijke planning, en ze hielden zich eraan.",
            "text": "Eigenaar, kantoorpand",
            "media": {
              "kind": "image",
              "url": "{{cms}}/assets/frissel-klant-eigenaar-v1.jpg",
              "alt": "Eigenaar, kantoorpand",
              "fit": "cover"
            }
          }
        ]
      },
      "adaptiveVariants": [
        {
          "variantKey": "hero_spoed",
          "label": "Spoedzoeker",
          "content": {
            "title": "",
            "items": []
          }
        },
        {
          "variantKey": "hero_beheer",
          "label": "Planmatige beheerder",
          "content": {
            "title": "Wat beheerders zeggen",
            "layoutVariant": "proof_quotes",
            "items": [
              {
                "title": "Twaalf locaties, één overzicht. Ik weet per pand wat er gedaan is en wat er aankomt.",
                "text": "Facilitair manager, zorginstelling",
                "media": {
                  "kind": "image",
                  "url": "{{cms}}/assets/frissel-klant-facilitair-v1.jpg",
                  "alt": "Facilitair manager, zorginstelling",
                  "fit": "cover"
                }
              },
              {
                "title": "De keuringen zijn nooit meer een verrassing. Frissel plant ze en stuurt het verslag.",
                "text": "Vastgoedbeheerder, kantorenportefeuille",
                "media": {
                  "kind": "image",
                  "url": "{{cms}}/assets/frissel-klant-eigenaar-v1.jpg",
                  "alt": "Vastgoedbeheerder, kantorenportefeuille",
                  "fit": "cover"
                }
              },
              {
                "title": "Bij een storing gaan we voor. Dat merk je op een warme dag in juni.",
                "text": "Technisch beheerder, hogeschool",
                "media": {
                  "kind": "image",
                  "url": "{{cms}}/assets/frissel-klant-filiaal-v1.jpg",
                  "alt": "Technisch beheerder, hogeschool",
                  "fit": "cover"
                }
              }
            ]
          }
        },
        {
          "variantKey": "hero_food",
          "label": "Foodklant",
          "content": {
            "title": "Voedselproducenten die op ons rekenen",
            "layoutVariant": "proof_quotes",
            "items": [
              {
                "title": "Nieuwe koel- en vriescellen tijdens volle productie, zonder één dag stilstand.",
                "text": "Vleesverwerker, Gelderland",
                "media": {
                  "kind": "image",
                  "url": "{{cms}}/assets/frissel-klant-eigenaar-v1.jpg",
                  "alt": "Vleesverwerker, Gelderland",
                  "fit": "cover"
                }
              },
              {
                "title": "Temperatuurbewaking op alle cellen, het logboek ligt klaar voor de audit.",
                "text": "Zuivelproducent",
                "media": {
                  "kind": "image",
                  "url": "{{cms}}/assets/frissel-klant-facilitair-v1.jpg",
                  "alt": "Zuivelproducent",
                  "fit": "cover"
                }
              },
              {
                "title": "Vriescel bijgesteld: minder stroom en een stabielere temperatuur.",
                "text": "Distributiecentrum vers",
                "media": {
                  "kind": "image",
                  "url": "{{cms}}/assets/frissel-klant-filiaal-v1.jpg",
                  "alt": "Distributiecentrum vers",
                  "fit": "cover"
                }
              }
            ]
          }
        },
        {
          "variantKey": "hero_duurzaam",
          "label": "Verduurzamer",
          "content": {
            "title": "Wat verduurzaming oplevert",
            "items": [
              {
                "title": "Tot 40 procent",
                "text": "Minder energie bij vervanging van een installatie ouder dan vijftien jaar."
              },
              {
                "title": "4 tot 7 jaar",
                "text": "De gemiddelde terugverdientijd bij onze verduurzamingsprojecten."
              },
              {
                "title": "Toekomstvast",
                "text": "Koudemiddelen die ook na de Europese F-gassenregels nog mogen."
              }
            ]
          }
        },
        {
          "variantKey": "hero_mkb",
          "label": "Eenmalige opdrachtgever",
          "content": {
            "title": "Ondernemers over Frissel",
            "layoutVariant": "proof_quotes",
            "items": [
              {
                "title": "Binnen een week een offerte, en de prijs bleef de prijs.",
                "text": "Eigenaar, fietsenwinkel",
                "media": {
                  "kind": "image",
                  "url": "{{cms}}/assets/frissel-klant-eigenaar-v1.jpg",
                  "alt": "Eigenaar, fietsenwinkel",
                  "fit": "cover"
                }
              },
              {
                "title": "Ze kwamen kijken, legden uit wat ik nodig had en niet meer dan dat.",
                "text": "Praktijkhouder, fysiotherapie",
                "media": {
                  "kind": "image",
                  "url": "{{cms}}/assets/frissel-klant-facilitair-v1.jpg",
                  "alt": "Praktijkhouder, fysiotherapie",
                  "fit": "cover"
                }
              }
            ]
          }
        }
      ]
    },
    {
      "key": "cta_page_home",
      "label": "Home, afsluiter per doelgroep",
      "isActive": true,
      "defaultVariant": {
        "title": "Benieuwd wat uw pand nodig heeft?",
        "subtitle": "Een monteur komt langs, bekijkt uw installaties en hoe u het pand gebruikt, en zegt eerlijk wat nodig is. U krijgt het advies op papier, met een vaste prijs als er iets moet gebeuren. Vrijblijvend.",
        "ctas": [
          {
            "label": "Vraag een inspectie aan",
            "href": "/inspectie-aanvragen"
          },
          {
            "label": "Bel 0318 000 000",
            "href": "tel:+31318000000"
          }
        ],
        "layoutVariant": "cta_media_split",
        "media": {
          "kind": "image",
          "url": "{{cms}}/assets/frissel-monteur-klant-v1.jpg",
          "alt": "Monteur onderhoudt een plafondunit in een kantoor",
          "fit": "cover"
        }
      },
      "adaptiveVariants": [
        {
          "variantKey": "hero_spoed",
          "label": "Spoedzoeker",
          "content": {
            "title": "Storing in uw koeling of airco?",
            "subtitle": "Bel 0318 000 000. U krijgt meteen een monteur aan de lijn, geen keuzemenu. Hij denkt mee over een noodoplossing en staat binnen vier uur bij u, ook 's nachts en in het weekend.",
            "ctas": [
              {
                "label": "Bel 0318 000 000",
                "href": "tel:+31318000000"
              }
            ],
            "layoutVariant": "cta_media_split",
            "media": {
              "kind": "image",
              "url": "{{cms}}/assets/frissel-storing-dak-v1.jpg",
              "alt": "Monteur repareert een airco-unit vanaf een steiger",
              "fit": "cover"
            }
          }
        },
        {
          "variantKey": "hero_beheer",
          "label": "Planmatige beheerder",
          "content": {
            "title": "Plan een opname op locatie",
            "subtitle": "We lopen al uw installaties langs, ook die van andere installateurs, en leggen per pand vast wat er staat. U krijgt een onderhoudsplan voor meerdere jaren, met de keuringen erin en één vaste prijs per jaar.",
            "ctas": [
              {
                "label": "Plan een opname",
                "href": "/inspectie-aanvragen"
              },
              {
                "label": "Over onderhoud",
                "href": "/onderhoud"
              }
            ],
            "layoutVariant": "cta_media_split",
            "media": {
              "kind": "image",
              "url": "{{cms}}/assets/frissel-opname-v1.jpg",
              "alt": "Monteur neemt een installatie op met een tablet",
              "fit": "cover"
            }
          }
        },
        {
          "variantKey": "hero_duurzaam",
          "label": "Verduurzamer",
          "content": {
            "title": "Wat levert verduurzamen u op?",
            "subtitle": "In een adviesgesprek rekent een engineer het voor uw pand uit: de investering, de besparing per jaar en de terugverdientijd. U hoort ook welke subsidie er is en hoe u die aanvraagt.",
            "ctas": [
              {
                "label": "Plan een adviesgesprek",
                "href": "/adviesgesprek"
              }
            ],
            "layoutVariant": "cta_media_split",
            "media": {
              "kind": "image",
              "url": "{{cms}}/assets/frissel-warmtepomp-pand-v1.jpg",
              "alt": "Twee warmtepompen naast een modern pand",
              "fit": "cover"
            }
          }
        },
        {
          "variantKey": "hero_food",
          "label": "Foodklant",
          "content": {
            "title": "Spreek een foodspecialist",
            "subtitle": "Een engineer met ervaring in de voedselindustrie denkt mee over uw cellen, uw bewaking en uw audit.",
            "ctas": [
              {
                "label": "Plan een gesprek",
                "href": "/adviesgesprek"
              }
            ],
            "layoutVariant": "cta_media_split",
            "media": {
              "kind": "image",
              "url": "{{cms}}/assets/frissel-koelcel-v1.jpg",
              "alt": "Koelcel met een orderpicker in een distributiecentrum",
              "fit": "cover"
            }
          }
        },
        {
          "variantKey": "hero_mkb",
          "label": "Eenmalige opdrachtgever",
          "content": {
            "title": "Vraag een inspectie aan",
            "subtitle": "We komen kijken en u krijgt binnen een week een offerte met een vaste prijs.",
            "ctas": [
              {
                "label": "Vraag een inspectie aan",
                "href": "/inspectie-aanvragen"
              }
            ],
            "layoutVariant": "cta_media_split",
            "media": {
              "kind": "image",
              "url": "{{cms}}/assets/frissel-technische-ruimte-v1.jpg",
              "alt": "Opgeruimde technische ruimte met de warmtepompinstallatie",
              "fit": "cover"
            }
          }
        },
        {
          "variantKey": "hero_buiten_kantoor",
          "label": "Buiten kantooruren",
          "content": {
            "title": "We bellen u terug",
            "subtitle": "Laat alleen uw naam en nummer achter. De volgende werkdag voor tien uur belt een monteur u terug, die meteen meedenkt over uw installatie. Staat uw koeling nu stil? Dan bent u ook vannacht welkom bij de storingsdienst.",
            "ctas": [
              {
                "label": "Bel mij terug",
                "href": "/terugbellen"
              },
              {
                "label": "Storing? Bel 0318 000 000",
                "href": "tel:+31318000000"
              }
            ],
            "layoutVariant": "cta_media_split",
            "media": {
              "kind": "image",
              "url": "{{cms}}/assets/frissel-opname-v1.jpg",
              "alt": "Monteur neemt een installatie op met een tablet",
              "fit": "cover"
            }
          }
        }
      ]
    },
    {
      "key": "hero_page_werken_bij",
      "label": "Werken bij, hero per kandidaat",
      "isActive": true,
      "defaultVariant": {
        "tag": "Werken bij Frissel",
        "title": "Monteur bij een bedrijf dat je kent",
        "subtitle": "Bij Frissel werk je aan koeling en klimaat voor bedrijven in Midden-Nederland. In een vast team, met een eigen bus en ruimte om te groeien.",
        "ctas": [
          {
            "label": "Bekijk de vacatures",
            "href": "/werken-bij#vacatures"
          },
          {
            "label": "Kom kennismaken",
            "href": "/kennismaken"
          }
        ],
        "layoutVariant": "hero_split",
        "media": {
          "kind": "image",
          "url": "{{cms}}/assets/frissel-team-monteurs-v1.jpg",
          "alt": "Monteurs van Frissel voor de werkplaats",
          "fit": "cover"
        }
      },
      "adaptiveVariants": [
        {
          "variantKey": "hero_wb_orienterend",
          "label": "Oriënterende monteur",
          "content": {
            "tag": "Werken bij Frissel",
            "title": "Bij ons ben je geen nummer",
            "subtitle": "Sanne begon zes jaar geleden als leerling-monteur. Nu leidt ze haar eigen projecten. Lees hoe dat ging, en kom eens langs voor een kop koffie.",
            "ctas": [
              {
                "label": "Kom kennismaken",
                "href": "/kennismaken"
              },
              {
                "label": "Lees Sannes verhaal",
                "href": "/werken-bij#verhaal"
              }
            ],
            "layoutVariant": "hero_split",
            "media": {
              "kind": "image",
              "url": "{{cms}}/assets/frissel-team-monteurs-v1.jpg",
              "alt": "Monteurs van Frissel voor de werkplaats",
              "fit": "cover"
            }
          }
        },
        {
          "variantKey": "hero_wb_gericht",
          "label": "Gerichte zoeker",
          "content": {
            "tag": "Servicemonteur koeltechniek",
            "title": "€ 3.100 tot € 4.200, vast rooster en je bus mee naar huis",
            "subtitle": "Maandag tot en met vrijdag, één week op zeven storingsdienst met toeslag. Gemiddeld 35 minuten reistijd, en een opleidingsbudget om door te groeien.",
            "ctas": [
              {
                "label": "Solliciteer direct",
                "href": "/solliciteren"
              },
              {
                "label": "Bekijk de vacatures",
                "href": "/werken-bij#vacatures"
              }
            ],
            "layoutVariant": "hero_split",
            "media": {
              "kind": "image",
              "url": "{{cms}}/assets/frissel-team-monteurs-v1.jpg",
              "alt": "Monteurs van Frissel voor de werkplaats",
              "fit": "cover"
            }
          }
        },
        {
          "variantKey": "hero_wb_regio",
          "label": "Monteur uit de regio",
          "content": {
            "tag": "Werken in je eigen regio",
            "title": "Collega's uit {{region|je regio}} zoeken versterking",
            "subtitle": "Onze monteurs wonen dicht bij hun klanten. Je werkt in je eigen omgeving en bent op tijd thuis.",
            "ctas": [
              {
                "label": "Bekijk de vacatures",
                "href": "/werken-bij#vacatures"
              },
              {
                "label": "Kom kennismaken",
                "href": "/kennismaken"
              }
            ],
            "layoutVariant": "hero_split",
            "media": {
              "kind": "image",
              "url": "{{cms}}/assets/frissel-team-monteurs-v1.jpg",
              "alt": "Monteurs van Frissel voor de werkplaats",
              "fit": "cover"
            }
          }
        },
        {
          "variantKey": "hero_wb_avond",
          "label": "Werken bij, avond en weekend",
          "content": {
            "tag": "Werken bij Frissel",
            "title": "Solliciteren in één minuut",
            "subtitle": "Geen cv nodig. Stuur een appje of laat je nummer achter, dan bellen we je morgen.",
            "ctas": [
              {
                "label": "Stuur een appje",
                "href": "https://wa.me/31318000000"
              },
              {
                "label": "Bel mij terug",
                "href": "/terugbellen"
              }
            ],
            "layoutVariant": "hero_split",
            "media": {
              "kind": "image",
              "url": "{{cms}}/assets/frissel-team-monteurs-v1.jpg",
              "alt": "Monteurs van Frissel voor de werkplaats",
              "fit": "cover"
            }
          }
        }
      ]
    },
    {
      "key": "proof_page_werken_bij",
      "label": "Werken bij, bewijs per kandidaat",
      "isActive": true,
      "defaultVariant": {
        "title": "Wat je bij ons krijgt",
        "items": [
          {
            "title": "Vast team",
            "text": "Je werkt met dezelfde collega's en dezelfde klanten. Je weet wat je aan elkaar hebt."
          },
          {
            "title": "Eigen bus",
            "text": "Goed ingericht, en mee naar huis zodat je direct naar je eerste klus rijdt."
          },
          {
            "title": "Groeien",
            "text": "Van leerling tot projectleider. Opleidingen betalen wij, in werktijd."
          }
        ]
      },
      "adaptiveVariants": [
        {
          "variantKey": "hero_wb_orienterend",
          "label": "Oriënterende monteur",
          "content": {
            "title": "Sanne, servicemonteur",
            "items": [
              {
                "title": "Begonnen als leerling",
                "text": "Ik kwam van het mbo en wist weinig van koeling. Mijn eerste jaar reed ik mee met Henk, die alles uitlegde."
              },
              {
                "title": "Nu eigen projecten",
                "text": "Na drie jaar mocht ik zelf installaties opleveren. Nu plan ik mijn eigen werk bij vaste klanten."
              },
              {
                "title": "Waarom ik blijf",
                "text": "Je bent hier geen nummer. Als het druk is, helpen we elkaar, en op vrijdag eten we samen."
              }
            ]
          }
        },
        {
          "variantKey": "hero_wb_gericht",
          "label": "Gerichte zoeker",
          "content": {
            "title": "De afspraken op een rij",
            "items": [
              {
                "title": "Salaris",
                "text": "€ 3.100 tot € 4.200 bruto per maand bij 40 uur, plus toeslag voor storingsdienst."
              },
              {
                "title": "Rooster",
                "text": "Maandag tot en met vrijdag, één week op zeven storingsdienst."
              },
              {
                "title": "Reistijd",
                "text": "Gemiddeld 35 minuten: je werkt bij klanten in je eigen regio."
              },
              {
                "title": "Doorgroeien",
                "text": "Opleidingsbudget en een vast pad van monteur naar eerste monteur en projectleider."
              }
            ]
          }
        },
        {
          "variantKey": "hero_wb_regio",
          "label": "Monteur uit de regio",
          "content": {
            "title": "Je collega's in de buurt",
            "items": [
              {
                "title": "Ruben, eerste monteur",
                "text": "Woont tien minuten van zijn vaste klanten. Hij leidt het team in de regio."
              },
              {
                "title": "Fatma, servicemonteur",
                "text": "Begon twee jaar geleden en doet nu het onderhoud bij de grote winkels in de regio."
              },
              {
                "title": "Kees, projectleider",
                "text": "Kent elk bedrijfspand in de omgeving, en begeleidt nieuwe collega's."
              }
            ]
          }
        }
      ]
    },
    {
      "key": "cta_page_werken_bij",
      "label": "Werken bij, afsluiter per kandidaat",
      "isActive": true,
      "defaultVariant": {
        "title": "Klinkt dit als jouw werk?",
        "subtitle": "Solliciteer direct, of kom eerst een keer kennismaken. Een cv is niet nodig.",
        "ctas": [
          {
            "label": "Solliciteer",
            "href": "/solliciteren"
          },
          {
            "label": "Kom kennismaken",
            "href": "/kennismaken"
          }
        ],
        "layoutVariant": "cta_media_split",
        "media": {
          "kind": "image",
          "url": "{{cms}}/assets/frissel-team-monteurs-v1.jpg",
          "alt": "Monteurs van Frissel voor de werkplaats",
          "fit": "cover"
        }
      },
      "adaptiveVariants": [
        {
          "variantKey": "hero_wb_orienterend",
          "label": "Oriënterende monteur",
          "content": {
            "title": "Kom eens langs",
            "subtitle": "Een kop koffie, een rondje door de werkplaats en een praatje met het team. Zonder sollicitatiegesprek.",
            "ctas": [
              {
                "label": "Plan een kennismaking",
                "href": "/kennismaken"
              }
            ],
            "layoutVariant": "cta_media_split",
            "media": {
              "kind": "image",
              "url": "{{cms}}/assets/frissel-team-monteurs-v1.jpg",
              "alt": "Monteurs van Frissel voor de werkplaats",
              "fit": "cover"
            }
          }
        },
        {
          "variantKey": "hero_wb_gericht",
          "label": "Gerichte zoeker",
          "content": {
            "title": "Solliciteer direct",
            "subtitle": "Vul je gegevens in, we bellen je binnen twee werkdagen.",
            "ctas": [
              {
                "label": "Solliciteer direct",
                "href": "/solliciteren"
              }
            ],
            "layoutVariant": "cta_media_split",
            "media": {
              "kind": "image",
              "url": "{{cms}}/assets/frissel-team-monteurs-v1.jpg",
              "alt": "Monteurs van Frissel voor de werkplaats",
              "fit": "cover"
            }
          }
        },
        {
          "variantKey": "hero_wb_avond",
          "label": "Werken bij, avond en weekend",
          "content": {
            "title": "Solliciteren in één minuut",
            "subtitle": "Geen cv en geen brief. Stuur een appje met je naam en wat voor werk je zoekt, of laat je nummer achter. Morgen voor tien uur bellen we je. We vertellen over het team, het salaris en je eerste week, en daarna rij je een ochtend mee met een van onze monteurs.",
            "ctas": [
              {
                "label": "Stuur een appje",
                "href": "https://wa.me/31318000000"
              },
              {
                "label": "Bel mij terug",
                "href": "/terugbellen"
              }
            ],
            "layoutVariant": "cta_media_split",
            "media": {
              "kind": "image",
              "url": "{{cms}}/assets/frissel-team-monteurs-v1.jpg",
              "alt": "Monteurs van Frissel voor de werkplaats",
              "fit": "cover"
            }
          }
        }
      ]
    },
    {
      "key": "hero_page_diensten",
      "label": "Pagina Diensten",
      "isActive": true,
      "defaultVariant": {
        "tag": "Diensten",
        "title": "Alles voor koeling en klimaat, onder één dak",
        "subtitle": "Van ontwerp en installatie tot onderhoud en storingen. U heeft één aanspreekpunt, voor al uw panden.",
        "ctas": [
          {
            "label": "Vraag een inspectie aan",
            "href": "/inspectie-aanvragen"
          }
        ],
        "layoutVariant": "hero_page_banner",
        "media": {
          "kind": "image",
          "url": "{{cms}}/assets/frissel-monteur-dak-v1.jpg",
          "alt": "Monteur met tablet tussen de koelinstallaties op een dak",
          "fit": "cover"
        }
      },
      "adaptiveVariants": []
    },
    {
      "key": "hero_page_installatie",
      "label": "Pagina Installatie",
      "isActive": true,
      "defaultVariant": {
        "tag": "Installatie",
        "title": "Een installatie die past bij uw pand",
        "subtitle": "We ontwerpen op wat u werkelijk nodig heeft. Niet groter dan nodig, wel met reserve voor de warme dagen.",
        "ctas": [
          {
            "label": "Vraag een inspectie aan",
            "href": "/inspectie-aanvragen"
          }
        ],
        "layoutVariant": "hero_page_banner",
        "media": {
          "kind": "image",
          "url": "{{cms}}/assets/frissel-installatie-v1.jpg",
          "alt": "Monteur bij een rij buitenunits op een dak",
          "fit": "cover"
        }
      },
      "adaptiveVariants": []
    },
    {
      "key": "hero_page_onderhoud",
      "label": "Pagina Onderhoud",
      "isActive": true,
      "defaultVariant": {
        "tag": "Onderhoud",
        "title": "Meerjarenonderhoud zonder omkijken",
        "subtitle": "Wij plannen het onderhoud en de wettelijke keuringen voor al uw installaties, en u ziet per pand wat er gebeurd is.",
        "ctas": [
          {
            "label": "Plan een opname op locatie",
            "href": "/inspectie-aanvragen"
          }
        ],
        "layoutVariant": "hero_page_banner",
        "media": {
          "kind": "image",
          "url": "{{cms}}/assets/frissel-onderhoud-v1.jpg",
          "alt": "Monteur met een tekening bij grote koelunits",
          "fit": "cover"
        }
      },
      "adaptiveVariants": []
    },
    {
      "key": "hero_page_storingsdienst",
      "label": "Pagina Storingsdienst",
      "isActive": true,
      "defaultVariant": {
        "tag": "Storingsdienst, 24 uur per dag",
        "title": "Storing? Binnen 4 uur ter plaatse",
        "subtitle": "Bel 0318 000 000. Dag en nacht, ook in het weekend. U krijgt direct een monteur aan de lijn.",
        "ctas": [
          {
            "label": "Bel 0318 000 000",
            "href": "tel:+31318000000"
          }
        ],
        "layoutVariant": "hero_page_banner",
        "media": {
          "kind": "image",
          "url": "{{cms}}/assets/frissel-storing-v1.jpg",
          "alt": "Monteur meet de druk van een koelinstallatie",
          "fit": "cover"
        }
      },
      "adaptiveVariants": []
    },
    {
      "key": "hero_page_verduurzaming",
      "label": "Pagina Verduurzaming",
      "isActive": true,
      "defaultVariant": {
        "tag": "Verduurzaming",
        "title": "Minder energie, zelfde klimaat",
        "subtitle": "We rekenen uit wat vervangen of bijstellen oplevert, met de investering en de terugverdientijd erbij.",
        "ctas": [
          {
            "label": "Plan een adviesgesprek",
            "href": "/adviesgesprek"
          }
        ],
        "layoutVariant": "hero_page_banner",
        "media": {
          "kind": "image",
          "url": "{{cms}}/assets/frissel-verduurzaming-v1.jpg",
          "alt": "Buitenunits van een warmtepompinstallatie",
          "fit": "cover"
        }
      },
      "adaptiveVariants": []
    },
    {
      "key": "hero_page_sectoren",
      "label": "Pagina Sectoren",
      "isActive": true,
      "defaultVariant": {
        "tag": "Sectoren",
        "title": "Voor elk pand een eigen aanpak",
        "subtitle": "Een kantoor vraagt iets anders dan een supermarkt of een vleesverwerker. We kennen de verschillen.",
        "ctas": [
          {
            "label": "Vraag een inspectie aan",
            "href": "/inspectie-aanvragen"
          }
        ],
        "layoutVariant": "hero_page_banner"
      },
      "adaptiveVariants": []
    },
    {
      "key": "hero_page_cases",
      "label": "Pagina Cases",
      "isActive": true,
      "defaultVariant": {
        "tag": "Cases",
        "title": "Projecten waar we trots op zijn",
        "subtitle": "Wat we voor anderen deden, en wat het opleverde.",
        "ctas": [],
        "layoutVariant": "hero_page_banner"
      },
      "adaptiveVariants": []
    },
    {
      "key": "hero_page_over_ons",
      "label": "Pagina Over ons",
      "isActive": true,
      "defaultVariant": {
        "tag": "Over ons",
        "title": "Dertig jaar het juiste klimaat",
        "subtitle": "Begonnen als eenmanszaak, nu een team van 48 monteurs en engineers. Nog steeds met korte lijnen.",
        "ctas": [
          {
            "label": "Werken bij Frissel",
            "href": "/werken-bij"
          }
        ],
        "layoutVariant": "hero_page_banner",
        "media": {
          "kind": "image",
          "url": "{{cms}}/assets/frissel-team-monteurs-v1.jpg",
          "alt": "Monteurs van Frissel voor de werkplaats",
          "fit": "cover"
        }
      },
      "adaptiveVariants": []
    },
    {
      "key": "hero_page_contact",
      "label": "Pagina Contact",
      "isActive": true,
      "defaultVariant": {
        "tag": "Contact",
        "title": "Hoe kunnen we helpen?",
        "subtitle": "Bij een storing belt u 0318 000 000, dag en nacht. Voor al het andere kunt u ons mailen of het formulier invullen.",
        "ctas": [
          {
            "label": "Bel 0318 000 000",
            "href": "tel:+31318000000"
          }
        ],
        "layoutVariant": "hero_page_banner",
        "media": {
          "kind": "image",
          "url": "{{cms}}/assets/frissel-kantoor-v1.jpg",
          "alt": "Klimaatinstallaties op het dak van een kantoorpand",
          "fit": "cover"
        }
      },
      "adaptiveVariants": []
    },
    {
      "key": "hero_page_inspectie_aanvragen",
      "label": "Pagina Inspectie aanvragen",
      "isActive": true,
      "defaultVariant": {
        "tag": "Inspectie aanvragen",
        "title": "We komen kijken",
        "subtitle": "Een monteur bekijkt uw pand en installaties. Binnen een week krijgt u een helder advies met een vaste prijs.",
        "ctas": [],
        "layoutVariant": "hero_page_banner"
      },
      "adaptiveVariants": []
    },
    {
      "key": "hero_page_adviesgesprek",
      "label": "Pagina Adviesgesprek",
      "isActive": true,
      "defaultVariant": {
        "tag": "Adviesgesprek",
        "title": "Plan een gesprek met een specialist",
        "subtitle": "Over verduurzaming, koeling voor voedselproductie of een complex project. Op locatie of online.",
        "ctas": [],
        "layoutVariant": "hero_page_banner"
      },
      "adaptiveVariants": []
    },
    {
      "key": "hero_page_terugbellen",
      "label": "Pagina Terugbellen",
      "isActive": true,
      "defaultVariant": {
        "tag": "Terugbellen",
        "title": "We bellen u terug",
        "subtitle": "Laat uw naam en nummer achter. We bellen de volgende werkdag voor tien uur. Bij een storing kunt u ons altijd bellen: 0318 000 000.",
        "ctas": [],
        "layoutVariant": "hero_page_banner"
      },
      "adaptiveVariants": []
    },
    {
      "key": "hero_page_solliciteren",
      "label": "Pagina Solliciteren",
      "isActive": true,
      "defaultVariant": {
        "tag": "Solliciteren",
        "title": "Solliciteer bij Frissel",
        "subtitle": "Een cv is niet nodig. Vul je gegevens in, dan bellen we je binnen twee werkdagen.",
        "ctas": [
          {
            "label": "Liever een appje?",
            "href": "https://wa.me/31318000000"
          }
        ],
        "layoutVariant": "hero_page_banner"
      },
      "adaptiveVariants": []
    },
    {
      "key": "hero_page_kennismaken",
      "label": "Pagina Kennismaken",
      "isActive": true,
      "defaultVariant": {
        "tag": "Kennismaken",
        "title": "Kom eens langs",
        "subtitle": "Een kop koffie, een rondje door de werkplaats en een praatje met het team. Zonder sollicitatiegesprek.",
        "ctas": [],
        "layoutVariant": "hero_page_banner"
      },
      "adaptiveVariants": []
    },
    {
      "key": "notification_default",
      "label": "Melding, standaard",
      "isActive": true,
      "defaultVariant": {
        "title": "Storing in uw koeling?",
        "subtitle": "We zijn 24 uur per dag bereikbaar en binnen 4 uur ter plaatse.",
        "ctas": [
          {
            "label": "Bel 0318 000 000",
            "href": "tel:+31318000000"
          }
        ],
        "notifPosition": "bottom-right",
        "notifDismissible": true,
        "notifFrequency": "once_per_session"
      },
      "adaptiveVariants": []
    },
    {
      "key": "notification_urgency",
      "label": "Melding, spoed",
      "isActive": true,
      "defaultVariant": {
        "title": "Direct een monteur aan de lijn",
        "subtitle": "Bel 0318 000 000. Geen keuzemenu, dag en nacht.",
        "ctas": [
          {
            "label": "Bel nu",
            "href": "tel:+31318000000"
          }
        ],
        "notifPosition": "bottom",
        "notifDismissible": true,
        "notifFrequency": "always"
      },
      "adaptiveVariants": []
    },
    {
      "key": "notification_offer",
      "label": "Melding, opname",
      "isActive": true,
      "defaultVariant": {
        "title": "Gratis opname bij een onderhoudscontract",
        "subtitle": "We brengen uw installaties in kaart, zonder kosten.",
        "ctas": [
          {
            "label": "Plan een opname",
            "href": "/inspectie-aanvragen"
          }
        ],
        "notifPosition": "bottom-right",
        "notifDismissible": true,
        "notifFrequency": "once_per_session"
      },
      "adaptiveVariants": []
    },
    {
      "key": "notification_returning",
      "label": "Melding, terugbellen",
      "isActive": true,
      "defaultVariant": {
        "title": "Liever even bellen?",
        "subtitle": "Laat uw nummer achter, we bellen u de volgende werkdag terug.",
        "ctas": [
          {
            "label": "Bel mij terug",
            "href": "/terugbellen"
          }
        ],
        "notifPosition": "bottom-right",
        "notifDismissible": true,
        "notifFrequency": "once_per_session"
      },
      "adaptiveVariants": []
    }
  ],
  "rules": [
    {
      "id": "frissel.wb_avond",
      "label": "Werken bij, avond en weekend",
      "reason": "Kandidaat op werken bij buiten kantooruren of in het weekend.",
      "priority": 20,
      "enabled": true,
      "source": "tenant",
      "condition": {
        "type": "group",
        "logic": "and",
        "conditions": [
          {
            "type": "field",
            "field": "pathname",
            "operator": "contains",
            "value": "/werken-bij"
          },
          {
            "type": "field",
            "field": "isWorkHours",
            "operator": "equals",
            "value": false
          }
        ]
      },
      "plan": {
        "heroKey": "hero_wb_avond",
        "proofKey": "proof_default",
        "ctaKey": "cta_default",
        "reason": "Werken bij buiten kantooruren: korte sollicitatie."
      }
    },
    {
      "id": "frissel.wb_gericht",
      "label": "Werken bij, gerichte zoeker",
      "reason": "Kandidaat komt van een vacaturesite.",
      "priority": 30,
      "enabled": true,
      "source": "tenant",
      "condition": {
        "type": "group",
        "logic": "and",
        "conditions": [
          {
            "type": "field",
            "field": "pathname",
            "operator": "contains",
            "value": "/werken-bij"
          },
          {
            "type": "field",
            "field": "utmSource",
            "operator": "in",
            "value": [
              "indeed",
              "Indeed",
              "nationalevacaturebank",
              "Nationalevacaturebank",
              "nationale-vacaturebank",
              "Nationale-vacaturebank",
              "werkzoeken",
              "Werkzoeken",
              "jobbird",
              "Jobbird",
              "monsterboard",
              "Monsterboard",
              "werk.nl",
              "Werk.nl",
              "jobbsy",
              "Jobbsy"
            ]
          }
        ]
      },
      "plan": {
        "heroKey": "hero_wb_gericht",
        "proofKey": "proof_default",
        "ctaKey": "cta_default",
        "reason": "Gerichte zoeker: loon, rooster, reistijd, direct solliciteren."
      }
    },
    {
      "id": "frissel.wb_orienterend",
      "label": "Werken bij, oriënterende monteur",
      "reason": "Kandidaat komt via social media.",
      "priority": 40,
      "enabled": true,
      "source": "tenant",
      "condition": {
        "type": "group",
        "logic": "and",
        "conditions": [
          {
            "type": "field",
            "field": "pathname",
            "operator": "contains",
            "value": "/werken-bij"
          },
          {
            "type": "field",
            "field": "channelGroup",
            "operator": "in",
            "value": [
              "organic-social",
              "paid-social"
            ]
          }
        ]
      },
      "plan": {
        "heroKey": "hero_wb_orienterend",
        "proofKey": "proof_default",
        "ctaKey": "cta_default",
        "reason": "Oriënterende monteur: sfeer, team, medewerkersverhaal, kennismaken."
      }
    },
    {
      "id": "frissel.wb_regio",
      "label": "Werken bij, monteur uit de regio",
      "reason": "Kandidaat uit het werkgebied.",
      "priority": 50,
      "enabled": true,
      "source": "tenant",
      "condition": {
        "type": "group",
        "logic": "and",
        "conditions": [
          {
            "type": "field",
            "field": "pathname",
            "operator": "contains",
            "value": "/werken-bij"
          },
          {
            "type": "field",
            "field": "region",
            "operator": "in",
            "value": [
              "Utrecht",
              "Gelderland",
              "Flevoland"
            ]
          }
        ]
      },
      "plan": {
        "heroKey": "hero_wb_regio",
        "proofKey": "proof_default",
        "ctaKey": "cta_default",
        "reason": "Monteur uit de regio: collega's uit de buurt."
      }
    },
    {
      "id": "frissel.spoed",
      "label": "Spoedzoeker",
      "reason": "Komt binnen op een zoekterm met spoed, storing of uitval, of via de storingsdienstpagina.",
      "priority": 55,
      "enabled": true,
      "source": "tenant",
      "condition": {
        "type": "group",
        "logic": "or",
        "conditions": [
          {
            "type": "field",
            "field": "utmTerm",
            "operator": "contains",
            "value": "spoed"
          },
          {
            "type": "field",
            "field": "utmTerm",
            "operator": "contains",
            "value": "Spoed"
          },
          {
            "type": "field",
            "field": "utmTerm",
            "operator": "contains",
            "value": "storing"
          },
          {
            "type": "field",
            "field": "utmTerm",
            "operator": "contains",
            "value": "Storing"
          },
          {
            "type": "field",
            "field": "utmTerm",
            "operator": "contains",
            "value": "uitval"
          },
          {
            "type": "field",
            "field": "utmTerm",
            "operator": "contains",
            "value": "Uitval"
          },
          {
            "type": "field",
            "field": "adKeyword",
            "operator": "contains",
            "value": "spoed"
          },
          {
            "type": "field",
            "field": "adKeyword",
            "operator": "contains",
            "value": "Spoed"
          },
          {
            "type": "field",
            "field": "adKeyword",
            "operator": "contains",
            "value": "storing"
          },
          {
            "type": "field",
            "field": "adKeyword",
            "operator": "contains",
            "value": "Storing"
          },
          {
            "type": "field",
            "field": "adKeyword",
            "operator": "contains",
            "value": "uitval"
          },
          {
            "type": "field",
            "field": "adKeyword",
            "operator": "contains",
            "value": "Uitval"
          },
          {
            "type": "field",
            "field": "entryPath",
            "operator": "contains",
            "value": "storingsdienst"
          }
        ]
      },
      "plan": {
        "heroKey": "hero_spoed",
        "proofKey": "proof_default",
        "ctaKey": "cta_default",
        "reason": "Spoedzoeker: direct bellen, bedrijfsverhaal weg.",
        "notificationKey": "notification_urgency"
      }
    },
    {
      "id": "frissel.beheer",
      "label": "Planmatige beheerder",
      "reason": "Komt binnen op onderhoud of onderhoudscontract.",
      "priority": 60,
      "enabled": true,
      "source": "tenant",
      "condition": {
        "type": "group",
        "logic": "or",
        "conditions": [
          {
            "type": "field",
            "field": "utmTerm",
            "operator": "contains",
            "value": "onderhoud"
          },
          {
            "type": "field",
            "field": "utmTerm",
            "operator": "contains",
            "value": "Onderhoud"
          },
          {
            "type": "field",
            "field": "adKeyword",
            "operator": "contains",
            "value": "onderhoud"
          },
          {
            "type": "field",
            "field": "adKeyword",
            "operator": "contains",
            "value": "Onderhoud"
          },
          {
            "type": "field",
            "field": "entryPath",
            "operator": "contains",
            "value": "onderhoud"
          }
        ]
      },
      "plan": {
        "heroKey": "hero_beheer",
        "proofKey": "proof_default",
        "ctaKey": "cta_default",
        "reason": "Planmatige beheerder: meerjarenonderhoud, referenties, opname op locatie.",
        "notificationKey": "notification_offer"
      }
    },
    {
      "id": "frissel.duurzaam",
      "label": "Verduurzamer",
      "reason": "Komt binnen op energie of duurzaamheid.",
      "priority": 70,
      "enabled": true,
      "source": "tenant",
      "condition": {
        "type": "group",
        "logic": "or",
        "conditions": [
          {
            "type": "field",
            "field": "utmTerm",
            "operator": "contains",
            "value": "energie"
          },
          {
            "type": "field",
            "field": "utmTerm",
            "operator": "contains",
            "value": "Energie"
          },
          {
            "type": "field",
            "field": "utmTerm",
            "operator": "contains",
            "value": "duurza"
          },
          {
            "type": "field",
            "field": "utmTerm",
            "operator": "contains",
            "value": "Duurza"
          },
          {
            "type": "field",
            "field": "utmTerm",
            "operator": "contains",
            "value": "warmtepomp"
          },
          {
            "type": "field",
            "field": "utmTerm",
            "operator": "contains",
            "value": "Warmtepomp"
          },
          {
            "type": "field",
            "field": "adKeyword",
            "operator": "contains",
            "value": "energie"
          },
          {
            "type": "field",
            "field": "adKeyword",
            "operator": "contains",
            "value": "Energie"
          },
          {
            "type": "field",
            "field": "adKeyword",
            "operator": "contains",
            "value": "duurza"
          },
          {
            "type": "field",
            "field": "adKeyword",
            "operator": "contains",
            "value": "Duurza"
          },
          {
            "type": "field",
            "field": "adKeyword",
            "operator": "contains",
            "value": "warmtepomp"
          },
          {
            "type": "field",
            "field": "adKeyword",
            "operator": "contains",
            "value": "Warmtepomp"
          },
          {
            "type": "field",
            "field": "entryPath",
            "operator": "contains",
            "value": "verduurzaming"
          }
        ]
      },
      "plan": {
        "heroKey": "hero_duurzaam",
        "proofKey": "proof_default",
        "ctaKey": "cta_default",
        "reason": "Verduurzamer: besparing, cases, adviesgesprek."
      }
    },
    {
      "id": "frissel.food",
      "label": "Foodklant",
      "reason": "Bedrijf herkend als voedselproducent (SBI 10 en 11).",
      "priority": 80,
      "enabled": true,
      "source": "tenant",
      "condition": {
        "type": "group",
        "logic": "or",
        "conditions": [
          {
            "type": "field",
            "field": "leadinfoBranchCode",
            "operator": "in",
            "value": [
              "10110",
              "10120",
              "10130",
              "10200",
              "10310",
              "10320",
              "10390",
              "10411",
              "10412",
              "10420",
              "10511",
              "10512",
              "10519",
              "10520",
              "10611",
              "10612",
              "10620",
              "10710",
              "10720",
              "10730",
              "10810",
              "10821",
              "10822",
              "10831",
              "10832",
              "10840",
              "10850",
              "10860",
              "10890",
              "10910",
              "10920",
              "11010",
              "11020",
              "11030",
              "11040",
              "11050",
              "11060",
              "11070"
            ]
          },
          {
            "type": "field",
            "field": "companyIndustry",
            "operator": "contains",
            "value": "food"
          },
          {
            "type": "field",
            "field": "companyIndustry",
            "operator": "contains",
            "value": "Food"
          },
          {
            "type": "field",
            "field": "companyIndustry",
            "operator": "contains",
            "value": "voeding"
          },
          {
            "type": "field",
            "field": "companyIndustry",
            "operator": "contains",
            "value": "Voeding"
          }
        ]
      },
      "plan": {
        "heroKey": "hero_food",
        "proofKey": "proof_default",
        "ctaKey": "cta_default",
        "reason": "Foodklant: voedselveiligheid, foodcases, gesprek met specialist."
      }
    },
    {
      "id": "frissel.buiten_kantoor",
      "label": "Buiten kantooruren",
      "reason": "Klantkant buiten kantooruren: korte terugbelvraag.",
      "priority": 90,
      "enabled": true,
      "source": "tenant",
      "condition": {
        "type": "group",
        "logic": "and",
        "conditions": [
          {
            "type": "field",
            "field": "isWorkHours",
            "operator": "equals",
            "value": false
          },
          {
            "type": "field",
            "field": "pathname",
            "operator": "not_contains",
            "value": "/werken-bij"
          }
        ]
      },
      "plan": {
        "heroKey": "hero_buiten_kantoor",
        "proofKey": "proof_default",
        "ctaKey": "cta_default",
        "reason": "Buiten kantooruren: terugbelvraag in plaats van formulier.",
        "notificationKey": "notification_returning"
      }
    },
    {
      "id": "frissel.mkb",
      "label": "Eenmalige opdrachtgever",
      "reason": "Mkb met minder dan 50 medewerkers.",
      "priority": 100,
      "enabled": true,
      "source": "tenant",
      "condition": {
        "type": "group",
        "logic": "and",
        "conditions": [
          {
            "type": "field",
            "field": "leadinfoEmployeesTotal",
            "operator": "greater_than",
            "value": 0
          },
          {
            "type": "field",
            "field": "leadinfoEmployeesTotal",
            "operator": "less_than",
            "value": 50
          }
        ]
      },
      "plan": {
        "heroKey": "hero_mkb",
        "proofKey": "proof_default",
        "ctaKey": "cta_default",
        "reason": "Eenmalige opdrachtgever: kom kijken, heldere offerte."
      }
    }
  ]
};

export default data;
