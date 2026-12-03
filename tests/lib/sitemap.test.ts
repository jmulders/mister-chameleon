/**
 * /sitemap.xml and /robots.txt: the pure builders, and the Statamic provider's
 * list of indexable paths (which must match the routes the site serves).
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";

import { toSitemapEntries, robotsFor, sitemapPathsFor } from "@/lib/seo/sitemap";
import { StatamicProvider }            from "@/cms/providers/statamic-provider";
import type { StatamicClient }         from "@/cms/providers/statamic-client";

const ORIGIN = "https://www.misterchameleon.nl";

describe("toSitemapEntries", () => {
  it("always lists the homepage first", () => {
    const out = toSitemapEntries(ORIGIN, [{ path: "/pricing" }]);
    assert.deepEqual(out.map((e) => e.url), [`${ORIGIN}/`, `${ORIGIN}/pricing`]);
  });

  it("lists each path once and keeps the newest date", () => {
    const out = toSitemapEntries(ORIGIN, [
      { path: "/blog/a", lastModified: "2026-10-01T00:00:00Z" },
      { path: "/blog/a/", lastModified: "2026-10-20T00:00:00Z" },
      { path: "/", lastModified: "2026-10-05T00:00:00Z" },
    ]);
    assert.equal(out.length, 2);
    assert.equal((out[1].lastModified as Date).toISOString(), "2026-10-20T00:00:00.000Z");
    assert.equal((out[0].lastModified as Date).toISOString(), "2026-10-05T00:00:00.000Z");
  });

  it("drops paths that are not clean absolute paths", () => {
    const out = toSitemapEntries(ORIGIN, [
      { path: "https://evil.example/x" }, { path: "relative" }, { path: "//x" },
      { path: "/a b" }, { path: "/ok-path_1" },
    ]);
    assert.deepEqual(out.map((e) => e.url), [`${ORIGIN}/`, `${ORIGIN}/ok-path_1`]);
  });

  it("ignores an unparseable date", () => {
    const out = toSitemapEntries(ORIGIN, [{ path: "/x", lastModified: "gisteren" }]);
    assert.equal(out[1].lastModified, undefined);
  });
});

describe("robotsFor", () => {
  it("allows the site, keeps app areas out and points at this host's sitemap", () => {
    const r = robotsFor(ORIGIN);
    assert.equal(r.sitemap, `${ORIGIN}/sitemap.xml`);
    const rule = Array.isArray(r.rules) ? r.rules[0] : r.rules;
    assert.equal(rule.allow, "/");
    for (const p of ["/admin", "/dashboard", "/api/", "/checkout"]) {
      assert.ok((rule.disallow as string[]).includes(p), p);
    }
  });

  it("closes Vercel deployment hosts entirely", () => {
    const r = robotsFor("https://mister-chameleon-git-x-jmulders-projects.vercel.app");
    const rule = Array.isArray(r.rules) ? r.rules[0] : r.rules;
    assert.equal(rule.disallow, "/");
    assert.equal(r.sitemap, undefined);
  });
});

describe("StatamicProvider.listIndexablePaths", () => {
  function provider(collections: Record<string, unknown[] | Error>) {
    const client = {
      fetchAll: async (collection: string) => {
        const v = collections[collection];
        if (v instanceof Error) throw v;
        return v ?? [];
      },
    } as unknown as StatamicClient;
    return new StatamicProvider(client, undefined, null);
  }

  it("maps pages and collections to the routes the site serves", async () => {
    const paths = await provider({
      pages:        [{ id: "1", slug: "home" }, { id: "2", slug: "pricing", updated_at: 1760000000 }],
      blog:         [{ id: "3", slug: "eerste-post", updated_at: "2026-10-01T10:00:00+02:00" }],
      case_studies: [{ id: "4", slug: "acme" }],
      team_members: [{ id: "5", slug: "jasper" }],
      vacancies:    [{ id: "6", slug: "developer" }],
      events:       [{ id: "7", slug: "webinar" }],
    }).listIndexablePaths();
    assert.deepEqual(paths.map((p) => p.path).sort(), [
      "/", "/blog/eerste-post", "/cases/acme", "/events/webinar", "/pricing", "/team/jasper", "/vacancies/developer",
    ]);
    assert.equal(paths.find((p) => p.path === "/pricing")?.lastModified, new Date(1760000000 * 1000).toISOString());
    assert.equal(paths.find((p) => p.path === "/blog/eerste-post")?.lastModified, "2026-10-01T10:00:00+02:00");
  });

  it("lists a page under another page at its place in the tree", async () => {
    const paths = await provider({
      pages: [
        { id: "1", slug: "werken-bij", uri: "/werken-bij" },
        { id: "2", slug: "missie-en-waarden", uri: "/werken-bij/missie-en-waarden" },
        { id: "3", slug: "contact" },
      ],
    }).listIndexablePaths();
    assert.deepEqual(paths.map((p) => p.path), ["/werken-bij", "/werken-bij/missie-en-waarden", "/contact"]);
  });

  it("leaves out noindex, unpublished and slugless entries", async () => {
    const paths = await provider({
      pages: [
        { id: "1", slug: "bedankt", robots_noindex: true },
        { id: "2", slug: "concept", published: false },
        { id: "3", slug: "" },
        { id: "4", slug: "contact" },
      ],
    }).listIndexablePaths();
    assert.deepEqual(paths.map((p) => p.path), ["/contact"]);
  });

  it("skips a collection that keeps failing, not the whole list", async () => {
    const paths = await provider({ pages: [{ id: "1", slug: "contact" }], blog: new Error("500") }).listIndexablePaths();
    assert.deepEqual(paths.map((p) => p.path), ["/contact"]);
  });

  // A client whose first calls for every collection fail. On 23 Nov 2026 the
  // live sitemap came back with 4 addresses instead of 34 on the first request
  // after a quiet half minute. A call that fails once is one way that happens.
  function flaky(collections: Record<string, unknown[]>, failures: number) {
    const calls: Record<string, number> = {};
    const client = {
      fetchAll: async (collection: string) => {
        calls[collection] = (calls[collection] ?? 0) + 1;
        if (calls[collection]! <= failures) throw new Error("other side closed");
        return collections[collection] ?? [];
      },
    } as unknown as StatamicClient;
    return { provider: new StatamicProvider(client, undefined, null), calls };
  }

  it("asks a collection once more when the first call fails", async () => {
    const { provider: p, calls } = flaky({ pages: [{ id: "1", slug: "home" }, { id: "2", slug: "contact" }], blog: [{ id: "3", slug: "een-artikel" }] }, 1);
    const paths = await p.listIndexablePaths();
    assert.deepEqual(paths.map((x) => x.path).sort(), ["/", "/blog/een-artikel", "/contact"]);
    assert.equal(calls.pages, 2);
    assert.equal(calls.blog, 2);
  });

  it("fails as a whole when the pages cannot be read, so no short list goes out", async () => {
    const { provider: p } = flaky({ pages: [{ id: "1", slug: "home" }] }, 2);
    await assert.rejects(() => p.listIndexablePaths(), /pages of the CMS cannot be read/);
  });

  it("the sitemap route does not answer with the homepage alone when the CMS fails", () => {
    const route = readFileSync("app/sitemap.ts", "utf8");
    const guarded = route.slice(route.indexOf("} catch (err) {"), route.indexOf("return toSitemapEntries("));
    assert.match(guarded, /throw err;/, "a failing CMS gives a short sitemap with status 200 again");
    assert.match(route, /if \(!settings\) throw new Error/, "unreadable tenant settings give a homepage-only sitemap again");
  });
  it("multisite: lists only the primary site's copy (the one with home)", async () => {
    const paths = await provider({
      pages: [
        { id: "a", slug: "casescase", site: "de" },
        { id: "b", slug: "compare",   site: "de" },
        { id: "c", slug: "news",      site: "en-gb" },
        { id: "home", slug: "home",   site: "nl" },
        { id: "d", slug: "compare",   site: "nl", robots_noindex: true },
        { id: "e", slug: "nieuws",    site: "nl" },
      ],
      blog: [
        { id: "f", slug: "nl-post", site: "nl" },
        { id: "g", slug: "de-post", site: "de" },
      ],
    }).listIndexablePaths();
    assert.deepEqual(paths.map((p) => p.path).sort(), ["/", "/blog/nl-post", "/nieuws"],
      "the German-only page is out, and the noindex in nl is not undone by the de copy");
  });

  it("multisite: falls back to the site with the most pages without a home page", async () => {
    const paths = await provider({
      pages: [
        { id: "1", slug: "a", site: { handle: "nl" } },
        { id: "2", slug: "b", site: { handle: "nl" } },
        { id: "3", slug: "c", site: { handle: "de" } },
      ],
    }).listIndexablePaths();
    assert.deepEqual(paths.map((p) => p.path).sort(), ["/a", "/b"]);
  });
});

it("the marketing site lists its coded pages and drops moved addresses", () => {
  const cms = [{ path: "/pricing" }, { path: "/cases" }, { path: "/book-demo" }];
  for (const origin of ["https://www.misterchameleon.nl", "https://misterchameleon.nl"]) {
    const paths = sitemapPathsFor(origin, cms).map((p) => p.path);
    assert.deepEqual(paths, ["/cases", "/prijzen", "/demo", "/cookies"], origin);
  }
});

it("another host keeps its own pricing page in the sitemap", () => {
  const cms = [{ path: "/pricing" }, { path: "/cases" }];
  assert.deepEqual(sitemapPathsFor("https://www.example.com", cms), cms);
});

it("the marketing site leaves out every address that only redirects", () => {
  const old = ["/features", "/about", "/werkenbij", "/blog", "/nieuws", "/news", "/services", "/compare", "/sector", "/landing", "/eventsevent", "/casescase", "/signup", "/faq"];
  const cms = [...old.map((path) => ({ path })), { path: "/functies" }, { path: "/blog/een-artikel" }];
  const paths = sitemapPathsFor("https://www.misterchameleon.nl", cms).map((p) => p.path);
  assert.deepEqual(paths, ["/functies", "/blog/een-artikel", "/prijzen", "/demo", "/cookies"]);
});

describe("the sitemap reads its lists fresh", () => {
  it("asks every collection past the data cache", async () => {
    const asked: Array<{ collection: string; fresh: unknown }> = [];
    const client = {
      fetchAll: async (collection: string, _limit: number, options?: { fresh?: boolean }) => {
        asked.push({ collection, fresh: options?.fresh });
        return collection === "pages" ? [{ id: "1", slug: "home" }] : [];
      },
    } as unknown as StatamicClient;
    await new StatamicProvider(client, undefined, null).listIndexablePaths();
    assert.ok(asked.length >= 6, "pages and the five collections");
    assert.deepEqual([...new Set(asked.map((a) => a.fresh))], [true]);
  });

  it("falls back on the cached list when the fresh read fails", async () => {
    const client = {
      fetchAll: async (collection: string, _limit: number, options?: { fresh?: boolean }) => {
        if (options?.fresh) throw new Error("fetch failed");
        return collection === "pages" ? [{ id: "1", slug: "home" }, { id: "2", slug: "prijzen" }] : [];
      },
    } as unknown as StatamicClient;
    const paths = await new StatamicProvider(client, undefined, null).listIndexablePaths();
    assert.deepEqual(paths.map((p) => p.path), ["/", "/prijzen"]);
  });

  it("the client then skips the cache that answers first and refreshes afterwards", () => {
    const source = readFileSync("cms/providers/statamic-client.ts", "utf8");
    assert.match(source, /options\.fresh\s*\? \{ headers, cache: "no-store" \}/);
    // A page render keeps the cache: only a caller that asks for it reads fresh.
    assert.match(source, /options: \{ fresh\?: boolean \} = \{\}/);
  });
});

