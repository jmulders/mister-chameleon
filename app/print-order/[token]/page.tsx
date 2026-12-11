/**
 * /print-order/{token} — a print shop's page for one Mister Chameleon print
 * order: download the PDF, report "printing started" and "posted". No login:
 * the token in the link is the key (only its SHA-256 is stored), it expires
 * after SHOP_LINK_DAYS, and it stops working when the order is cancelled or
 * another shop gets it. Not indexed, no referrer (the token is in the URL).
 * See lib/abm/letters/print-shop-service.ts.
 */

import type { Metadata } from "next";
import { orderForShopToken } from "@/lib/abm/letters/print-shop-service";
import { partOf } from "@/lib/abm/letters/print-orders";
import { PDF_PART_SIZE } from "@/lib/abm/letters/letter-core";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title:    "Printopdracht",
  robots:   { index: false, follow: false },
  referrer: "no-referrer",
};

const STATUS_NL = { ordered: "Nieuw", printing: "Printen gestart", posted: "Gepost", cancelled: "Geannuleerd" } as const;

function datum(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Amsterdam" });
}

export default async function PrintOrderPage({
  params, searchParams,
}: {
  params:       Promise<{ token: string }>;
  searchParams: Promise<{ done?: string; error?: string }>;
}) {
  const { token } = await params;
  const { done, error } = await searchParams;
  const found = await orderForShopToken(token);

  return (
    <main className="min-h-screen bg-neutral-50 px-4 py-10 text-neutral-900">
      <div className="mx-auto w-full max-w-xl space-y-6 rounded-xl border border-neutral-200 bg-white p-6 shadow-sm">
        {!found ? (
          <>
            <h1 className="text-lg font-semibold">Deze link werkt niet meer</h1>
            <p className="text-sm text-neutral-600">
              De link is verlopen, de opdracht is geannuleerd of naar een andere drukkerij gegaan. Neem contact op met Mister Chameleon als je denkt dat dit niet klopt.
            </p>
          </>
        ) : (() => {
          const { order, shop } = found;
          const parts = partOf(Array.from({ length: order.letters }), 1, PDF_PART_SIZE).parts;
          const open = order.status === "ordered" || order.status === "printing";
          return (
            <>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">Printopdracht Mister Chameleon{shop ? ` · ${shop.name}` : ""}</p>
                <h1 className="mt-1 text-lg font-semibold">{order.letters} brie{order.letters === 1 ? "f" : "ven"} printen en posten</h1>
                <p className="mt-1 text-sm text-neutral-600">Status: <strong>{STATUS_NL[order.status]}</strong>{order.status === "posted" && order.postedAt ? ` op ${datum(order.postedAt)}` : ""}</p>
              </div>

              {done === "printing" && <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Genoteerd: het printen is gestart.</p>}
              {done === "posted" && <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Dank je wel. De brieven staan als gepost genoteerd.</p>}
              {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">Dat lukte niet. Probeer het opnieuw of neem contact op met Mister Chameleon.</p>}

              <ul className="list-disc space-y-1 pl-5 text-sm text-neutral-700">
                <li>A4, enkelzijdig, één pagina per brief.</li>
                <li>Vensterenvelop C5 of DL met het venster links: het adres valt op de plek van het venster.</li>
                <li>De brieven bevatten namen en adressen. Gebruik ze alleen voor deze opdracht en verwijder de PDF na het posten.</li>
              </ul>

              {open ? (
                <>
                  <div className="space-y-2">
                    <p className="text-sm font-medium">PDF downloaden</p>
                    <div className="flex flex-wrap gap-2">
                      {Array.from({ length: parts }, (_, i) => i + 1).map((p) => (
                        <a key={p} href={`/api/print-order/${encodeURIComponent(token)}/pdf?part=${p}`} rel="noreferrer"
                           className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-neutral-50">
                          {parts === 1 ? "Download PDF" : `Deel ${p} (${(p - 1) * PDF_PART_SIZE + 1}–${Math.min(p * PDF_PART_SIZE, order.letters)})`}
                        </a>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3 border-t border-neutral-100 pt-4">
                    {order.status === "ordered" && (
                      <form method="post" action={`/api/print-order/${encodeURIComponent(token)}/status`}>
                        <input type="hidden" name="step" value="printing" />
                        <button type="submit" className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium hover:bg-neutral-50">Printen gestart</button>
                      </form>
                    )}
                    <form method="post" action={`/api/print-order/${encodeURIComponent(token)}/status`}>
                      <input type="hidden" name="step" value="posted" />
                      <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700">Gepost</button>
                    </form>
                  </div>
                  <p className="text-xs text-neutral-500">Deze link werkt tot {datum(order.shopLinkExpiresAt)}.</p>
                </>
              ) : (
                <p className="text-sm text-neutral-600">Deze opdracht is afgerond. De PDF is niet meer te downloaden.</p>
              )}
            </>
          );
        })()}
      </div>
    </main>
  );
}
