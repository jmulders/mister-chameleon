// @ts-check

import { createRequire } from "module";
import { fileURLToPath }  from "url";
import path               from "path";

const _require  = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ── Optional R2 SDK — build-time detection ────────────────────────────────────
//
// @aws-sdk/client-s3 is optional: needed only when Cloudflare R2 is the active
// storage provider.  When the package is absent we alias it to a local stub so
// that `next build` and `next dev` succeed without the SDK installed.
//
// The stub (lib/assets/stubs/aws-sdk-client-s3.js) exports the same class
// names as the real SDK.  Each class throws a clear "install the package"
// error if invoked at runtime while the provider is set to cloudflare_r2.
//
// Once `npm install @aws-sdk/client-s3` is run and `.next` is cleared, the
// real SDK is used automatically — the alias is not added when the package is
// present.
const R2_SDK_STUB = (() => {
  try {
    _require.resolve("@aws-sdk/client-s3");
    return null; // package installed — no alias needed
  } catch {
    return path.resolve(__dirname, "lib/assets/stubs/aws-sdk-client-s3.js");
  }
})();

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  // ── Provisioning fieldsets — file tracing ───────────────────────────────────
  //
  // The provisioning manifest route reads the canonical content-block fieldsets
  // (provisioning/statamic/fieldsets/*.yaml) from disk at request time. Next.js
  // only bundles files it can statically see being imported, so these data
  // files must be explicitly traced into the serverless function — otherwise
  // fs.readdirSync returns ENOENT on Vercel and the mrc_* fieldsets are omitted.
  outputFileTracingIncludes: {
    "/api/v1/provision/manifest": ["./provisioning/statamic/fieldsets/**/*"],
    // The admin docs viewer reads docs/*.md at runtime — bundle them so the
    // serverless function can find them on Vercel.
    "/admin/platform/docs/**": ["./docs/**/*.md"],
    // The "?" help panel and the tenant manual page read docs/handleiding.md.
    "/api/admin/help": ["./docs/handleiding.md"],
    "/admin/tenants/[tenantId]/help": ["./docs/handleiding.md"],
  },

  // ── Server Actions ──────────────────────────────────────────────────────────
  //
  // The default body size limit for Server Actions is 1 MB.  Asset uploads via
  // the picker modal send file bytes directly in the FormData payload, so we
  // raise the limit to match the 10 MB per-file cap enforced in
  // upload-for-picker-action.ts.  The +1 MB headroom covers multipart framing
  // and any additional form fields (tenantId, altText).
  //
  // ─── Waarom dit onder `experimental` staat en niet top-level ────────────────
  //
  // Hier stond `serverActions` als top-level key, met de comment "In Next.js 15+
  // this is a top-level key (moved out of experimental)". Dat klopte niet. Next 16
  // herkent de top-level key niet en negeerde hem stilzwijgend:
  //
  //     ⚠ Unrecognized key(s) in object: 'serverActions'
  //
  // Gevolg: de limiet viel terug op de standaard 1 MB, en elke asset-upload groter
  // dan dat faalde — zonder dat de config een fout gaf. `bodySizeLimit` hoort in
  // Next 15/16 onder `experimental`. Ontdekt op 17 juli 2026 in de build-log van
  // de eerste productie-deploy die echt draaide.
  experimental: {
    serverActions: {
      bodySizeLimit: "11mb",
    },
  },

  // ── Optional Node.js-only packages ─────────────────────────────────────────
  //
  // `serverExternalPackages` tells Next.js / Turbopack to treat these packages
  // as Node.js externals rather than bundling them.  At runtime Node.js resolves
  // them natively from node_modules — exactly like a plain `require()` call.
  //
  // Without this, Turbopack's static analyser attempts to pre-bundle
  // `import("nodemailer")` at build time.  If the package was absent during an
  // earlier build, Turbopack may cache a "not found" error that persists even
  // after `npm install nodemailer` — until `.next/` is fully cleared.  Marking
  // it external bypasses bundler analysis entirely and resolves it at runtime.
  //
  // nodemailer is used only when the SMTP transport is configured.
  // @types/nodemailer is optional — install for TypeScript autocomplete only.
  serverExternalPackages: [
    "nodemailer",
    // AWS SDK v3 — used for Cloudflare R2 (S3-compatible) asset storage.
    // Marked external so Turbopack/Webpack don't attempt to bundle the CJS
    // sub-packages inside @aws-sdk/client-s3 that use Node.js crypto APIs.
    "@aws-sdk/client-s3",
    "@aws-sdk/credential-provider-node",
    "@smithy/node-http-handler",
    // Headless Chrome for the letter PDFs (lib/abm/letters/letter-pdf.ts) and
    // the demo importer's render. @sparticuz/chromium-min downloads and unpacks
    // its Chromium at runtime from paths relative to its own files; bundled,
    // that breaks and Chrome never starts. Next's built-in external list has
    // @sparticuz/chromium but not the -min package.
    "@sparticuz/chromium-min",
    "puppeteer-core",
  ],

  // ── TypeScript ──────────────────────────────────────────────────────────────
  // ── Why there is no typescript.ignoreBuildErrors here ───────────────────────
  //
  // There was: `typescript: { ignoreBuildErrors: true }`, added for TS2769/TS2345
  // in tenant/domain-store.ts and tenant/tenant-store.ts from stale generated
  // Supabase types. Those files typecheck clean now, so the stated reason is
  // gone — but the flag was global and permanent, and it is what let each of
  // these ship without a word:
  //
  //   • cms-page-decision.ts calling checkSessionSoftCap(tenantConfig.tenantId)
  //     in a file that has no tenantConfig — in the billing path.
  //   • cancel-subscription importing a `getStripe` that never existed.
  //   • blueprints/write-cms-pages.ts reading tenant.id (undefined) and scoping
  //     a CMS provider to no tenant while writing that tenant's pages.
  //   • Two blocks whose props silently became `any` because the @/page-config
  //     barrel did not export the types they imported.
  //
  // Webpack downgrades a bad import to a warning, so "Compiled successfully" was
  // never evidence of much. If a deploy now fails on a type error: that is the
  // feature. Fix the error rather than restoring the flag, and run
  // `npm run verify` first — the same three gates CI applies.
  //
  // If the generated Supabase types drift again:
  //   npx supabase gen types typescript --linked > types/supabase.ts
  // typescript.ignoreBuildErrors is deliberately NOT set. See the note above.

  images: {
    // ── Sanity CDN ──────────────────────────────────────────────────────────
    //
    // Allow next/image to proxy and optimize images from cdn.sanity.io.
    // The Sanity CDN already supports URL-based transformations (w, h, auto,
    // fit, q) which are baked into GROQ projections in our queries.
    // next/image adds a second optimization layer: it serves correctly-sized
    // images for each breakpoint and converts to WebP/AVIF where not already
    // done at the CDN level.
    //
    // formats: prefer AVIF (smaller than WebP) where the browser supports it.
    // deviceSizes / imageSizes: constrain srcset slots so Next.js doesn't
    //   generate dozens of variants.  The narrow set here covers logo (160),
    //   thumbnail (480), hero (1200), and 2× retina (2400).
    formats: ["image/avif", "image/webp"],
    deviceSizes: [160, 320, 480, 640, 768, 1024, 1200, 1920],
    imageSizes:  [16, 32, 48, 64, 96, 128, 160, 256, 480],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn.sanity.io",
        // Allow all paths under cdn.sanity.io — images live at
        // /images/{projectId}/{dataset}/{id}-{hash}.{ext}
        pathname: "/**",
      },
      // ── Statamic CMS assets (per-tenant) ──────────────────────────────────────
      //
      // Tenant CMS instances serve assets at https://cms.<tenant>/assets/*.
      // Authors frequently upload full-resolution images (e.g. a 2012×2012 photo
      // shown as a 70px avatar), so routing them through next/image to resize +
      // serve AVIF/WebP is a major payload + LCP win.  Add new tenant CMS hosts
      // here as they go live.
      { protocol: "https", hostname: "cms.misterchameleon.nl", pathname: "/assets/**" },
      // ── Cloudflare R2 ───────────────────────────────────────────────────────
      //
      // Allow next/image to serve assets from the configured R2 public URL.
      // The hostname is derived from R2_PUBLIC_URL at build time.
      //
      // Built-in R2 public URL pattern: pub-<hash>.r2.dev
      // Custom domain: any hostname you configure on your R2 bucket.
      //
      // If R2_PUBLIC_URL is not set, this entry is simply omitted.
      ...(process.env.R2_PUBLIC_URL
        ? (() => {
            try {
              return [{ protocol: "https", hostname: new URL(process.env.R2_PUBLIC_URL).hostname, pathname: "/**" }];
            } catch {
              return [];
            }
          })()
        : []),
      // Wildcard for Cloudflare R2 built-in public domains — covers all
      // pub-*.r2.dev URLs without requiring the exact hash in the config.
      {
        protocol: "https",
        hostname: "*.r2.dev",
        pathname: "/**",
      },
    ],
    // minimumCacheTTL: how long Next.js caches the optimized image on disk
    // (seconds).  604800 = 7 days.  Sanity assets are content-addressed
    // (the URL encodes the file hash) so they never change — 7-day cache is safe.
    minimumCacheTTL: 604800,
  },

  // ── Statamic asset proxy ───────────────────────────────────────────────────
  //
  // Rich-text blocks in Statamic store images as `statamic://asset::` protocol
  // URLs, which the mapper converts to root-relative `/assets/:path` paths.
  //
  // Routing strategy:
  //
  //   When STATAMIC_CMS_PATH is set (file-based / local dev mode):
  //     → app/assets/[...path]/route.ts handles the request.
  //       It reads the file directly from disk — no PHP server required.
  //       The rewrite must be SKIPPED in this case because Next.js processes
  //       "afterFiles" rewrites BEFORE App Router dynamic routes.  A rewrite
  //       that points to a PHP server that isn't running would return 502 and
  //       the App Router route would never be reached.
  //
  //   When only STATAMIC_API_URL is set (HTTP-only / production mode):
  //     → This rewrite proxies `/assets/:path*` → STATAMIC_API_URL/assets/:path*.
  //       The App Router route is unreachable because the rewrite fires first,
  //       but in production the PHP server is expected to be running.
  //
  // ── Admin nav URL refactor (phase 1: Personalization) ─────────────────────
  //
  //   The tenant-workspace Personalization pages moved from scattered paths
  //   (/behavior/slots, /variants, /blocks, /rules, /experiments, /ai, /ai-logs,
  //   /behavior/ai-policy, /behavior/field-fill, /context, /forms/context) to a
  //   single /personalization/* namespace. These permanent redirects keep old
  //   bookmarks, external links, and any not-yet-updated internal link working.
  //   `:path*` matches the base path and every sub-route (e.g. blocks/generate).
  async redirects() {
    const t = "/admin/tenants/:tenantId";
    const moves = [
      // Slot selection mode merged into the Adaptive Blocks page; the standalone
      // Slots page is retired. Old paths land on blocks (behavior/slots first,
      // then the interim /personalization/slots).
      ["behavior/slots",      "personalization/blocks"],
      ["personalization/slots", "personalization/blocks"],
      ["behavior/ai-policy",  "personalization/ai-policy"],
      ["behavior/field-fill", "personalization/field-fill"],
      ["variants",            "personalization/variants"],
      ["blocks",              "personalization/blocks"],
      // Phase 4: Rules split out of Personalization into its own /rules/* group.
      // rules/attributes/variables/stats moved out; stats renamed → firings. The
      // old bare "rules" → "personalization/rules" redirect is REMOVED (rules now
      // lives at /rules), replaced by the reverse redirects below. These must
      // precede nothing conflicting; no earlier move matches /personalization/*.
      ["personalization/rules",       "rules"],
      ["personalization/attributes",  "rules/attributes"],
      ["personalization/variables",   "rules/variables"],
      ["personalization/stats",       "rules/firings"],
      ["experiments",         "personalization/experiments"],
      ["ai",                  "personalization/ai"],
      ["ai-logs",             "personalization/ai-logs"],
      ["context",             "personalization/context-variables"],
      // Contextual forms retired: forms now carry variants (per-form Variants
      // editor) and a rule targets one via plan.formVariants. Old paths land on
      // the forms overview (now under /content/forms). `forms/context` first
      // (older), then the interim /personalization/contextual-forms path — both
      // MUST precede the bare "forms" move below (first matching redirect wins).
      ["forms/context",                    "content/forms"],
      ["personalization/contextual-forms", "content/forms"],
      // Phase 3: Content pages consolidated under /content/* (CMS stays at
      // /content as the group root).
      ["pages",          "content/pages"],
      ["blueprints",     "content/blueprints"],
      ["forms",          "content/forms"],
      ["email",          "content/email"],
      ["assets",         "content/assets"],
      ["content-status", "content/status"],
      // Phase 2: Audience under /audience/*. behavior/journey MUST precede the
      // bare "behavior" catch-all (first matching redirect wins).
      // Personalization performance report moved out of Leads into the
      // Personalization group (next to Stats). Keeps old bookmarks working.
      ["audience/leads/performance", "personalization/performance"],
      // Webhooks moved out of Audience into Integrations (next to Pipeline/Calendar).
      // Leads + Suppression stay in Audience; this keeps old bookmarks working.
      ["audience/leads/webhooks", "integrations/webhooks"],
      ["behavior/journey",    "audience/journey"],
      ["interest-profiles",   "audience/interests"],
      ["audience-segments",   "audience/segments"],
      ["abm",                 "audience/accounts"],
      ["leads",               "audience/leads"],
      ["ad-sync",             "audience/retargeting"],
      ["behavior",            "audience/scoring"],
    ];
    const adminMoves = [
      ...moves.map(([from, to]) => ({
        source:      `${t}/${from}/:path*`,
        destination: `${t}/${to}/:path*`,
        permanent:   true,
      })),
      // The group roots have no page of their own (a typed or shortened URL
      // gave a 404): they open the group's first page, as the tab does.
      { source: `${t}/personalization`, destination: `${t}/personalization/blocks`, permanent: false },
      { source: `${t}/audience`,        destination: `${t}/audience/interests`,     permanent: false },
    ];

    // ── The marketing site ────────────────────────────────────────────────────
    //
    // misterchameleon.nl got Dutch addresses. Each old address redirects for
    // good, so links and search results keep working. These are tied to the
    // host: another tenant on this platform may have its own page on /pricing.
    const marketingHost = [{ type: "host", value: "(www\\.)?misterchameleon\\.nl" }];
    const siteMoves = [
      ["/pricing",   "/prijzen"],
      ["/book-demo", "/demo"],
      // The cases became use cases on 21 Nov 2026: no invented customer, quote
      // or figure, and no "(voorbeeld)" in the title. First they lost the name of
      // an existing company, then the word "voorbeeld". Both old addresses go
      // straight to the new one, without a second hop.
      ["/cases/case-payt",                  "/cases/drie-titels-voor-drie-doelgroepen"],
      ["/cases/voorbeeld-saas-facturatie",  "/cases/drie-titels-voor-drie-doelgroepen"],
      ["/cases/case-sendcloud",             "/cases/testen-zonder-developer"],
      ["/cases/voorbeeld-verzendplatform",  "/cases/testen-zonder-developer"],
      ["/cases/case-indie-agency",          "/cases/klantsites-in-een-omgeving"],
      ["/cases/voorbeeld-bureau",           "/cases/klantsites-in-een-omgeving"],
      // An article that was replaced the day it went live.
      ["/blog/de-bedrijfsnaam-in-je-titel", "/blog/van-bezoeker-naar-lead"],
      // Pages that got a Dutch address. Only the exact path: /blog/<article>
      // keeps working.
      ["/features",  "/functies"],
      ["/about",     "/over-ons"],
      ["/werkenbij", "/werken-bij"],
      ["/blog",      "/kennisbank"],
      ["/nieuws",    "/kennisbank"],
      ["/news",      "/kennisbank"],
      // Template pages that were never real content. Each goes to the page
      // that answers the same question, so an old link is not a dead end.
      ["/services",    "/functies"],
      ["/compare",     "/functies"],
      ["/sector",      "/functies"],
      ["/landing",     "/"],
      ["/eventsevent", "/"],
      ["/casescase",   "/cases"],
      // Addresses that blocks and variants link to but that never existed here.
      ["/signup", "/prijzen"],
      ["/faq",    "/functies"],
    ].map(([source, destination]) => ({ source, destination, permanent: true, has: marketingHost }));

    // The Dutch booking page used to be /nl/book-demo. That page is gone on
    // every host, and the snippet put its address in buttons on customer sites.
    const everywhere = [
      { source: "/nl/book-demo", destination: "/demo", permanent: true },
    ];

    // The page with the use cases is called "Toepassingen" and lives on /cases.
    // Someone who types the name as an address lands there. Not for good: a
    // browser keeps a permanent redirect, and /toepassingen may one day become
    // the address of the page itself, as /prijzen and /functies did.
    const aliases = [
      { source: "/toepassingen", destination: "/cases", permanent: false, has: marketingHost },
    ];

    return [...adminMoves, ...siteMoves, ...everywhere, ...aliases];
  },

  async rewrites() {
    // Skip when running in file-based mode — app/assets/[...path]/route.ts
    // serves assets directly from disk, no proxy needed.
    if (process.env.STATAMIC_CMS_PATH) return [];

    const statamicBase = (process.env.STATAMIC_API_URL ?? "").replace(/\/$/, "");
    if (!statamicBase) return [];
    return [
      {
        source:      "/assets/:path*",
        destination: `${statamicBase}/assets/:path*`,
      },
    ];
  },

  async headers() {
    // ── Content-Security-Policy lives in middleware.ts ─────────────────────────
    //
    // The full CSP (incl. frame-ancestors for the Statamic CP Live Preview iframe)
    // is built PER REQUEST in middleware.ts, because inline scripts (Next
    // hydration + the GTM snippet) are authorised via a per-request nonce. Setting
    // any Content-Security-Policy here as well would emit a SECOND CSP header, and
    // browsers enforce the intersection of all CSP headers — so the static one
    // would silently override/negate the nonce'd one. Keep CSP in exactly one
    // place. The static, non-nonce security headers below stay here.
    //
    // X-Frame-Options is intentionally omitted: it cannot express the cross-origin
    // CP allow-list, and modern browsers use CSP frame-ancestors (middleware).
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-XSS-Protection", value: "1; mode=block" },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
      {
        // The Statamic CP Live Preview iframe reloads /mc-preview with a fresh
        // token on every edit. Make sure neither the browser nor any CDN serves
        // a cached render, otherwise the iframe keeps showing an earlier token's
        // (stale) content while the editor expects their latest unsaved change.
        source: "/mc-preview",
        headers: [
          { key: "Cache-Control", value: "no-store, max-age=0, must-revalidate" },
          // Statamic's Live Preview hot-reload FETCHES this URL from the CP
          // origin (cross-origin) to refresh the iframe on each edit. Without
          // CORS that fetch is blocked and the preview never updates pre-save.
          { key: "Access-Control-Allow-Origin", value: "*" },
        ],
      },
    ];
  },

  // ── Webpack alias — @aws-sdk/client-s3 stub ───────────────────────────────
  //
  // When @aws-sdk/client-s3 is not installed, alias every reference to it
  // (even inside dynamic `import()` calls followed by the bundle analyser)
  // to the local stub.  The stub exports the same class names and throws a
  // clear "install the package" error if Cloudflare R2 is actually invoked.
  //
  // The alias is added ONLY to the server webpack config (the package is
  // server-only anyway).  The client bundle never reaches r2-storage.ts
  // because storage-adapter.ts is marked `server-only`.
  //
  // R2_SDK_STUB is null when the real package is installed — in that case
  // this function is not added to the config at all.
  ...(R2_SDK_STUB
    ? {
        webpack(config, { isServer }) {
          if (isServer) {
            config.resolve.alias = {
              ...config.resolve.alias,
              "@aws-sdk/client-s3": R2_SDK_STUB,
            };
          }
          return config;
        },

        // ── Turbopack alias (next dev in Next.js 15 +) ──────────────────────
        //
        // `next dev` in Next.js 15/16 uses Turbopack by default.  Turbopack
        // reads `turbopack.resolveAlias` for module aliases (equivalent to
        // webpack's `resolve.alias`).
        //
        // IMPORTANT: Turbopack does NOT accept absolute paths in resolveAlias.
        // It requires paths relative to the project root (where next.config.mjs
        // lives).  Passing the absolute R2_SDK_STUB path causes Turbopack to
        // mangle it into a broken "./Users/..." relative import.
        turbopack: {
          resolveAlias: {
            "@aws-sdk/client-s3": "./lib/assets/stubs/aws-sdk-client-s3.js",
          },
        },
      }
    : {}),
};

export default nextConfig;
