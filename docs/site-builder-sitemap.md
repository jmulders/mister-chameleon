# Site builder: the sitemap format

After the functional design (step 4 of the site process) the sitemap is known:
the pages, their place in the menu, the blocks per page, the functionality
modules and the images. Admin → tenant → Setup → step 4 → **Build from your own
sitemap** reads it as indented text or as a spreadsheet, checks it, and writes
the pages, the page tree and the menus to the tenant's CMS repo in one commit.
Every page with a hero gets a hero block on the platform (`hero_page_<page>`),
unless one exists already.

Nothing is deleted. A page with the same address is replaced; a page the
sitemap leaves out stays and keeps its place in the page tree. The site shows
the pages after the CMS deploys (Ploi), then **Refresh CMS cache**.

## Text

```
# a comment
Home /                       [hero:video beeld=hero.mp4] [features] [stats] [testimonials] [cta]
Diensten /diensten           [hero:banner] [features:feature_grid_cards] [cta]
  Installatie /installatie   [hero:banner beeld=installatie.jpg] [text+image beeld=werk.jpg] [faq] [cta]
  Onderhoud /diensten/onderhoud [hero:banner] [text] [steps]
Werken bij                   [hero:split] [listing:vacatures] [cta]   {vacatures}
Contact /contact             [form:contact] [contact]   {contactformulier, kaart}
-- footer
Privacy /privacy             [text]   seo_title="Privacybeleid" seo_description="Hoe we met uw gegevens omgaan."
```

- **One line per page.** Two spaces (or a tab) more puts a page under the one
  above it in the menu.
- **Address** (optional): without one it comes from the title (`Werken bij` →
  `/werken-bij`, `Home` → `/`). A nested address (`/diensten/onderhoud`) nests
  the page in the page tree too; a flat one (`/installatie`) only in the menu.
- **Blocks** between `[ ]`, in page order: `[name]`, `[name:variant]`, plus
  `key=value` options. `beeld=` names an image or video from the asset set.
- **Modules** between `{ }`.
- **SEO**: `seo_title="…"` and `seo_description="…"` at the end of the line.
- **Menus**: a line `-- footer` starts the footer pages, `-- verborgen` pages
  in no menu (a thank-you page). The home page is left out of the main menu.

## Spreadsheet (CSV)

One row per page, a header row, comma or semicolon separated:

| niveau | titel | adres | menu | blokken | modules | seo_titel | seo_omschrijving |
|---|---|---|---|---|---|---|---|
| 0 | Home | / | hoofdmenu | hero:video beeld=hero.mp4, features, cta | | | Koeling en klimaat |
| 1 | Installatie | /installatie | hoofdmenu | hero:banner, text+image beeld=werk.jpg | | | |

English column names work too (level, title, path, menu, blocks, modules,
seo_title, seo_description). Blocks as in the text format, with or without
`[ ]`; without, separated by commas.

## Blocks

| Write | Block | `:variant` |
|---|---|---|
| `hero`, `banner` | the page's hero | style: `banner`, `video`, `split`, `standaard` |
| `text`, `tekst` | text section | |
| `text+image`, `tekst+beeld`, `beeld` | text next to an image | `text_media_left`, `text_media_right`, … |
| `features`, `usps`, `diensten` | feature grid | `feature_grid_3up`, `feature_grid_4up`, `feature_grid_cards`, … |
| `stats`, `cijfers` | numbers | |
| `testimonials`, `referenties` | testimonials | |
| `quote`, `citaat` | a quote | |
| `logos` | logo strip | |
| `faq`, `vragen` | FAQ | |
| `team` | team | |
| `steps`, `stappen`, `werkwijze` | process steps | |
| `timeline`, `tijdlijn` | timeline | |
| `cta`, `afsluiter` | closer | |
| `form`, `formulier` | form | the form: `contact`, `afspraak`, `sollicitatie`, `nieuwsbrief` |
| `contact` | contact details | |
| `listing`, `overzicht` | collection listing | the collection: `vacatures`, `cases`, `blog`, `team` |
| `video` | video | `contained`, `full-width` |
| `galerij`, `slider` | photo and video slider | `listing_slider`, `listing_cards`, … |
| `prijzen`, `pakketten` | pricing tiers | |
| `related`, `gerelateerd` | related cases or pages | |
| `zwevend-contact` | floating contact button | |
| `adaptief`, `adaptive` | an adaptive block on another place than the hero | the place: `features`, `testimonials` (`citaten`), `cta` (`afsluiter`); `blok=<key>` names the block, else `<place>_page_<page>` |

The Statamic set handles (`feature_grid`, `process_steps`, …) work as written.

## Modules

`vacatures`, `afspraken`, `webshop`, `contactformulier`, `kaart`, `zoeken`,
`blog`, `nieuwsbrief`, `leads`, or the module keys (`vacancy_apply`, …). A
block that needs a module adds it (a vacancy listing adds `vacancy_apply`).
The modules are added to the tenant.

## Images

The check lists every file named with `beeld=`. Upload them under that name in
Setup → step 4 → **Upload the photos the sitemap names**: choose the files or a
folder, optionally paste the sitemap and the copy so only the images they name
go up. Photos are shrunk to 2400 px in the browser and written to the CMS's
`public/assets/` in one commit per batch (at most 3 MB a file, 200 MB per site).
Videos go to the platform's asset library instead, never into the CMS repo. Use
a new name for a changed file (`hero-v2.jpg`): assets are cached for a year.

## Copy

After the sitemap, Setup → step 4 → **Upload the copy per page** writes the
text of the blocks. Pick the copy folder or its files (YAML):

- `paginas/<nn>-<page>.yaml`: `title`, `uri`, `excerpt`, `overview_image`,
  `seo_title`, `seo_description` and `page_blocks` (the blocks in page order,
  with their fields as in Statamic). Matched to the sitemap's page by `uri`;
  a page the sitemap did not make is created, without a menu place.
- `collecties/<collection>/<entry>.yaml`: one entry (case, vacancy, team member).
- `site_settings.yaml`, `footer.yaml`: merged key by key. The logos and the
  favicon stay as set in House style.

Everything goes into one commit. `tools/frissel/uitrol.py` in the Frissel CMS
repo writes this format from a site as built.
