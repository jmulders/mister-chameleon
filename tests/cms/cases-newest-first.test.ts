/**
 * A cases listing shows the newest case first.
 *
 * The CMS returns case_studies in its own order (by title on an undated
 * collection), so a "recent projects" block on the Frissel demo showed an old
 * case before a new one, and with a limit could miss the newest altogether.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { StatamicProvider } from "@/cms/providers/statamic-provider";

// As the CMS returns them: alphabetical, not by date.
const entries = [
  { id: "a", slug: "bakkerij",   title: "Bakkerij",   date: "2025-03-10" },
  { id: "b", slug: "distributie", title: "Distributie", date: "2026-10-02" },
  { id: "c", slug: "kantoor",    title: "Kantoor",    date: "2026-06-15" },
  { id: "d", slug: "zonder",     title: "Zonder datum" },
];

let askedLimit = 0;
const client = {
  fetchAll: async (collection: string, limit: number) => {
    if (collection !== "case_studies") return [];
    askedLimit = limit;
    return entries;
  },
  resolveAssetUrl: () => null,
};
const provider = new StatamicProvider(client as unknown as ConstructorParameters<typeof StatamicProvider>[0], [], null);
const titles = async (sortDir: "asc" | "desc", limit?: number) =>
  (await provider.resolveCollection({ source: "collection", collection: "cases", mode: "recent", sortDir, limit }))
    .map((item) => item.title);

describe("cases listing: newest first", () => {
  it("orders by date, newest first, an undated case last", async () => {
    assert.deepEqual(await titles("desc"), ["Distributie", "Kantoor", "Bakkerij", "Zonder datum"]);
  });

  it("picks the newest before cutting off at the limit", async () => {
    assert.deepEqual(await titles("desc", 2), ["Distributie", "Kantoor"]);
    assert.ok(askedLimit >= 100, "all cases must come in before the limit is applied");
  });

  it("turns around for ascending", async () => {
    assert.deepEqual(await titles("asc"), ["Zonder datum", "Bakkerij", "Kantoor", "Distributie"]);
  });
});
