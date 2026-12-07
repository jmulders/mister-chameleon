# One-click Statamic rollout

Admin → **Tenants** → *Nieuwe Statamic-site*. Type a name, pick **Demo** or
**Leeg**, press the button, wait a couple of minutes, copy the credentials it
hands back. That is the whole process — provided the one-time setup below is in
place.

## Demo or Leeg

|  | **Demo** | **Leeg** |
| --- | --- | --- |
| Pages | 7 — home, diensten, prijzen, cases, over ons, contact, bedankt | 3 — home, contact, showcase |
| Blocks | every block type the CMS declares, filled in | the neutral starter set |
| Collections | 3 cases, 3 testimonials, 4 features, 3 plans, 3 team members, 4 FAQ items, 2 blog posts | empty |
| Navigation | Home · Diensten · Prijzen · Cases · Over ons · Contact | Home · Contact |
| Personalisation | an adaptive block + a rule, so the hero visibly switches | slots render their default |
| Forms | a contact form on two pages, one showing a thank-you message and one redirecting | one contact form |

Both modes are otherwise identical: same repo, same deploy key, same super-user,
same `<slug>.demo.misterchameleon.nl` URL scheme. The mode only picks which seed
directory the provisioner applies (`demo-seed/` or `seed/` in the template repo)
and, for Demo, whether the platform-side adaptive data is seeded too.

**A demo carries the name you typed.** The rollout writes the site name into
the CMS's site settings and into the platform's hero copy, so both agree.
*Acme* (`DEMO_BRAND` in `lib/provisioning/demo-platform-seed.ts`) is only the
fallback when there is no name. The rest of the copy is brand-free.

## Does the personalisation actually fire?

Yes, and this is the part that used to be missing. A demo rollout writes two
things on the platform side for the new tenant:

- three **adaptive blocks**, one per variant key the demo home resolves
  (`hero_default`, `hero_enterprise`, `feature_default`);
- a **rule** `demo_hero_linkedin` in `rules_config` (`homepage_<tenantId>`): a
  visitor arriving from LinkedIn gets the organisation-facing hero.

The rollout also marks the CMS as provisioned, because the seed already put the
content there. Don't press **Sync CMS** on a rolled-out site: it writes the
platform's starter home page over the seeded one.

To show it: open the site, then set the traffic source to LinkedIn in the
scenario console (bottom right). The hero changes. `source` was chosen over
device or UTM precisely because the console can set it directly, so the switch
is demonstrable on demand rather than dependent on real traffic.

Both variant keys are platform keys (`hero_default`, `hero_enterprise`). A
Statamic tenant contributes no `extraKeys`, so a rule naming a CMS-invented key
would be rejected by `validateStoredConfig` — and that check is all-or-nothing,
so it would take the tenant's whole rule set down with it.

If the adaptive seed fails, the rollout still succeeds with a warning: the site
works, its slots just render their defaults.

## DNS: one CNAME per demo (no wildcard)

**There is no wildcard.** Strato — where `misterchameleon.nl` is hosted — does
not support wildcard DNS, and its only "own nameservers" option is domain-wide,
which would move DNS away from Strato and **break the Strato-hosted
`@misterchameleon.nl` mail**. So we deliberately run a per-demo model: each demo
gets its own subdomain and one CNAME record.

**The mail is untouched.** The nameservers stay at Strato; only a single CNAME
record is added per demo. Nothing about the MX / mail setup changes.

**The Vercel side is automatic.** Each rollout registers
`<slug>.demo.misterchameleon.nl` on the platform's Vercel project itself and
reads back the CNAME target Vercel recommends for it.

So per demo the operator does **one** thing — set one CNAME at Strato:

| Type | Host | Value |
| --- | --- | --- |
| CNAME | `<slug>.demo` | *the value the rollout card shows* |

That value is Vercel's project-specific target (e.g.
`xxxxxxxx.vercel-dns-0NN.com`); `cname.vercel-dns.com` is a legacy fallback that
Vercel still accepts, and the card shows it (flagged as fallback) when Vercel
could not return a project-specific value. Verify once the record has propagated:

```bash
dig +short <slug>.demo.misterchameleon.nl
```

A CNAME to a `vercel-dns` host means you are done.

**If Vercel is unreachable or unconfigured**, the rollout still produces a
working CP, repo and content, and still shows the CNAME to set (with the legacy
fallback value) — it just could not register the Vercel domain for you, so add
`<slug>.demo.misterchameleon.nl` in the Vercel project by hand. The rollout never
fails on a Vercel hiccup.

## Also needed

Both are already configured if any tenant has been provisioned before —
Platform → Integrations → Provisioning:

- a **GitHub token** with admin rights on the repo owner. Repo-admin is what
  lets the rollout add the write deploy key; a token without it still completes,
  with a warning (see *Deploy key* below).
- a **Ploi Cloud token** and team.

## What the button actually does

1. **Tenant** — via the normal onboarding path, so the siteKey is generated the
   same way it is for any other tenant. Slug comes from the name.
2. **Repo** — generated from the template, private.
3. **Content** — the chosen seed (`demo-seed/` or `seed/`) applied over the
   copy, and every collection entry that seed does not provide deleted. No
   previous tenant's content, and none of ours. See each seed's own README in
   the template repo.
4. **Write deploy key** — an ed25519 pair generated here; the public half goes
   on the repo with write access, the private half becomes the
   `STATAMIC_GIT_SSH_KEY` secret. This is what makes CP edits survive a
   redeploy.
5. **Ploi application** — with `php artisan mc:ensure-super-user` in the build
   commands and `CP_ADMIN_EMAIL` / a generated `CP_ADMIN_PASSWORD` as secrets,
   so there is an account to log in with.
6. **Wait for the host** Ploi assigns, then set `statamicBaseUrl`, correct
   `APP_URL` to that host and redeploy.
7. **Public URL** — a `tenant_domains` row for `<slug>.demo.misterchameleon.nl`
   AND the same host registered on the platform's Vercel project. The result card
   then shows the one CNAME to set at Strato (`<slug>.demo` → Vercel's recommended
   value). Fail-open: a Vercel error becomes a warning, not a failed rollout.
8. **Adaptive data** — demo mode only; see above.

The Ploi app's build commands also carry the `cms-content` overlay, so CP edits
survive every redeploy without a dashboard step — see below.

You get back the site URL, the CP URL, the CP e-mail and the password.

## CP edits survive a redeploy — automatically

A rolled-out tenant is content-persistent out of the box. Nothing to configure in
the Ploi dashboard.

Statamic's git automation pushes CP saves to a disposable `cms-content` branch
(never the deploy branch — see the template's DEPLOY.md for why). Something then
has to read that branch back onto the pod, or a redeploy serves the image's
content and the edits look like they vanished. On a classic Ploi server
`deploy.sh` does it; **Ploi Cloud never runs `deploy.sh`**, only the commands in
the IaC. So the provisioner now emits those steps as build commands:

```
composer install …
git config --global --add safe.directory …
install $STATAMIC_GIT_SSH_KEY, switch the remote to SSH
git fetch origin --prune (--unshallow first, for a shallow clone)
restore from cms-content only the files the CP changed since it last branched off main
  (fallback without a common commit: git checkout origin/cms-content -- <each content path>)
php artisan mc:ensure-super-user
```

**Only what the CP changed comes back.** `cms-content` is the CP's commit on top
of the commit it was deployed from, so it also holds every file the CP never
touched, as it was at the last save. Restoring whole paths put that old state
back over everything merged to main since: on the Frissel demo one CP save on
the template's content made every later content commit lose. The build now
takes `git merge-base HEAD origin/cms-content` and restores only the files the
CP changed or deleted since then. A file changed on both sides keeps the CP's
version. See `buildSelectiveOverlayCommands` and its test, which runs the real
commands against real repositories.

The paths are content-only and mirror `config/statamic/git.php` exactly:
`content`, `users`, `resources/forms`, `resources/users`,
`resources/preferences.yaml`, `storage/forms`, `public/assets`. Fieldsets,
blueprints and addons deliberately come from the image — a CP push of a drifted
fieldset is what corrupted replicator content in the past.

**Every step is fail-open.** If the fetch or a checkout can't run, the deploy
carries on and serves the image's content, which is what happened before this
existed. The overlay can improve on that; it can't break a deploy.

**Existing tenants are unaffected.** `cms.misterchameleon.nl` keeps
the build commands it was configured with by hand — this does not rewrite
already-applied infrastructure. It only changes what a *new* rollout gets. To
give an existing tenant the same thing, either re-apply its infra or paste the
block from its own DEPLOY.md.

## After the rollout: real content live, without surprises

What the Frissel demo (6 Dec 2026) ran into, and what to do now.

1. **Content through the repo.** Commit pages, globals and assets to `main` of
   the tenant's CMS repo. A merge goes live only after a deployment in Ploi
   Cloud, unless the app deploys on push. The build keeps main's newer files
   (see above), so there is no need to touch `cms-content` any more.
2. **After a CMS deploy, refresh the cache.** The platform is not told about a
   deploy and keeps the old content through three cache layers for up to some
   twenty minutes. Admin → tenant → Content (the CMS tab) → **Refresh CMS cache**
   clears the shared layers at once; every server is current within five
   minutes.
3. **Blocks and rules without SQL.** Admin → tenant → Personalization → Blocks
   → **Import blocks and rules (JSON)**. Check first: it reports structure
   errors and warns about a rule whose hero, proof, cta or notification key has
   no block or variant to show. Import replaces the tenant's rules as a whole.
4. **A page that fills a slot from its own block** (`hero_page_home`,
   `cta_page_werken_bij`, …) keeps that block; the rule's hero key only names
   the audience, and the block files a variant under that same key
   (`hero_spoed`). No standalone `hero_spoed` block is needed, on the home page
   either.
5. **Language.** A new rollout gets the template's languages (Dutch), so dates
   and platform texts are Dutch. A tenant created before that needs its
   `languages` set (one default language) or it renders as an English site.
6. **A changed asset needs a new file name.** The CMS serves assets with a
   one-year immutable cache header. A visitor who saw `logo.svg` keeps the old
   one for a year; publish the new version as `logo-v2.svg` and point to that.
7. **Seeing the variants yourself.** Rules only run with personalisation
   consent: choose *Personalization* in the cookie settings. The search term of
   the first visit sticks to the session, so open each audience link in a new
   private window. After a rules change the first request may still be served
   the old rules while the cache refreshes; reload once.
8. **Rule order.** The first matching rule wins. Put rules that only apply on
   one page (a `pathname` condition, like the werken-bij candidates) before the
   audience rules, because an audience signal from an earlier page view (a
   sticky search term) would otherwise win on that page too, and the page may
   have no variant for that audience. Time-based rules (`isWorkHours`) go last,
   so a known audience keeps its own variant in the evening.
9. **The header cart** shows only for a tenant with site type `shop` or the
   `cart_checkout` module, or once the visitor's cart holds something.

What the second Frissel round (7 Dec 2026) added:

10. **Only blueprint fields reach the site.** The CMS API returns the fields a
    blueprint defines and drops the rest. A key you add to a block by hand
    (inline `tokens:`) works locally, where the platform reads the files, and
    disappears live. To restyle one block, use `token_set`: the built-in
    `soft-cards` (a light brand tint), `dark-section` (the dark hero colour)
    and `brand-cta` work on every tenant without a token set of its own.
11. **Rhythm instead of white.** Alternate plain blocks with a `soft-cards`
    block, put one `dark-section` band in a long page, and end a page with a
    closer that has a photo (`cta_media_split` with media). A page of plain
    white blocks reads as empty, even with good copy.
12. **Customer quotes are `proof_quotes`.** The quote is the item title, the
    person the text, and an image on the item shows as a round portrait.
    `proof_stats` (the default) is for numbers: it sets the title large and an
    image as a picture above it.
13. **Vacancies as cards.** A `collection_listing` of vacancies in
    `listing_cards` shows the vacancy's `overview_image`, its location,
    employment type and salary as chips, and a button to the vacancy.
14. **Terms fields need terms.** Location, employment type and education level
    on a vacancy are taxonomy terms. Free text in such a field arrives as an
    empty list, and the vacancy then has no location in its JobPosting. The
    template ships the common employment types and education levels; add the
    locations under Taxonomies.
15. **Structured data comes from the site settings.** Every page carries a
    LocalBusiness (or the type picked under business type) from the site
    settings: phone, address, opening hours, logo and social profiles. A
    vacancy carries a JobPosting; fill salary min, max and period for Google for
    Jobs. Leave a field empty and it is left out, so fill them in the first
    week.
16. **Logo and favicon.** The rollout writes a stand-in logo with the tenant's
    name (tile with the initial). It is live SVG text, which an `<img>` shows in
    the visitor's own font, so replace it with the client's logo, with its
    letters as outlines. Upload a favicon in the site settings (favicon field);
    without one the site shows the platform's icon.
17. **Platform blocks point at the CMS host.** Images in adaptive blocks are
    absolute addresses on the tenant's CMS host. After a new rollout that host
    changes, so regenerate an import bundle with the new host.
18. **Checking a variant in a browser that already has one.** The audience of
    the first visit sticks in a cookie the page cannot see. Withdraw
    personalisation consent once (cookie settings), load a page, and give it
    again: the cookie is gone and the next visit is assigned afresh.

## The password is shown once

It is generated during the rollout and stored only as a Ploi secret, which the
admin cannot read back. Copy it from the result card. If you lose it, add a user
by hand in Ploi's console (`php please make:user`) or change `CP_ADMIN_PASSWORD`
in Ploi, delete the user, and redeploy — `mc:ensure-super-user` deliberately
does **not** reset an existing user's password, so changing the secret alone
does nothing.

## When it says "host pending"

Ploi assigns a hostname asynchronously and occasionally takes longer than the
polling window. Everything else is built; the rollout returns the credentials
and the repo, and says so.

To finish: wait for the host to appear in Ploi, then open the tenant's **Setup**
tab and run **Finalize** with it. That sets `statamicBaseUrl` and `APP_URL`.

## Deploy key

If the result card warns that the deploy key could not be placed, CP edits will
commit inside the container and be **lost on the next redeploy**. Fix it by
adding a key by hand:

1. GitHub → the tenant repo → Settings → Deploy keys → Add
2. tick **Allow write access**
3. put the private half in Ploi as `STATAMIC_GIT_SSH_KEY`

Then re-run the rollout — it is idempotent and will reuse what already exists.

The usual cause is a GitHub token without admin rights on the repo. A key that
is already there but **read-only** is reported explicitly rather than accepted:
delete it in GitHub and re-run.

## Deleting a tenant

The full teardown — the admin **Delete tenant** flow plus the four manual infra
removals (Ploi app, GitHub repo, Vercel domain, Strato CNAME) — is documented in
[`tenant-teardown.md`](tenant-teardown.md). In short: the admin delete removes the
**entire** platform-data half — every tenant-scoped table (`tenant_domains`,
`rules_config`, `adaptive_blocks`, visitor data, billing, …) plus admin links and
orphaned admins — so a reused slug starts clean; Ploi, GitHub, Vercel and Strato
are manual.
