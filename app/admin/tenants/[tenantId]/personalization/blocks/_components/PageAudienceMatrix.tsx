"use client";

/**
 * PageAudienceMatrix
 *
 * The "Pages × audiences" view of the Adaptive blocks page: per set of pages
 * that share audiences, a grid with a row per page and a column per audience.
 * A cell holds a chip per page section (Hero, Feature, CTA, …) that has its
 * own text for that audience; a chip opens a read-only preview of that
 * variant. The chips next to a page name preview the text everyone else reads.
 * Built by lib/adaptive-blocks/page-audience-matrix.ts.
 */

import { useMemo } from "react";
import type { AdaptiveBlockData } from "@/cms/types";
import type { RuleUsageRef } from "@/lib/adaptive-blocks/rules-usage";
import { buildPageAudienceMatrix, type MatrixGroup, type MatrixPage } from "@/lib/adaptive-blocks/page-audience-matrix";

interface PreviewTarget {
  blockKey:    string;
  variant:     AdaptiveBlockData["defaultVariant"];
  statusLabel: string;
}

const SLOT_CHIP: Record<string, { letter: string; name: string; cls: string }> = {
  hero:         { letter: "H",  name: "Hero",         cls: "bg-brand-50 text-brand-700 ring-brand-200" },
  feature:      { letter: "F",  name: "Feature",      cls: "bg-purple-50 text-purple-700 ring-purple-200" },
  cta:          { letter: "C",  name: "CTA",          cls: "bg-amber-50 text-amber-700 ring-amber-200" },
  proof:        { letter: "P",  name: "Proof",        cls: "bg-teal-50 text-teal-700 ring-teal-200" },
  conversion:   { letter: "Cv", name: "Conversion",   cls: "bg-green-50 text-green-700 ring-green-200" },
  notification: { letter: "N",  name: "Notification", cls: "bg-red-50 text-red-700 ring-red-200" },
};
const chipFor = (slot: string) =>
  SLOT_CHIP[slot] ?? { letter: slot.charAt(0).toUpperCase(), name: slot, cls: "bg-neutral-100 text-neutral-600 ring-neutral-200" };

const countFormat = new Intl.NumberFormat("en-US");

function SlotChip({ slot, title, onClick }: { slot: string; title: string; onClick: () => void }) {
  const chip = chipFor(slot);
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className={`inline-flex h-5 min-w-5 items-center justify-center rounded px-1 text-[10px] font-semibold ring-1 transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 ${chip.cls}`}
    >
      {chip.letter}
    </button>
  );
}

function PageChips({ page, blocksByKey, onPreview }: {
  page:        MatrixPage;
  blocksByKey: Map<string, AdaptiveBlockData>;
  onPreview:   (t: PreviewTarget) => void;
}) {
  return (
    <span className="flex flex-wrap gap-1">
      {page.blocks.map(({ slot, blockKey }) => {
        const block = blocksByKey.get(blockKey);
        return (
          <SlotChip
            key={blockKey}
            slot={slot}
            title={`${page.name} · ${chipFor(slot).name} · what everyone else reads`}
            onClick={() => block && onPreview({ blockKey, variant: block.defaultVariant, statusLabel: "default for everyone" })}
          />
        );
      })}
    </span>
  );
}

function MatrixTable({ group, index, windowDays, blocksByKey, onPreview }: {
  group:       MatrixGroup;
  index:       number;
  windowDays:  number;
  blocksByKey: Map<string, AdaptiveBlockData>;
  onPreview:   (t: PreviewTarget) => void;
}) {
  const total = group.pages.length * group.audiences.length;
  // Named after the pages with the most own text, so the title says what the grid is about.
  const filledOf = (id: string) => Object.keys(group.cells[id] ?? {}).length;
  const names = [...group.pages].sort((a, b) => filledOf(b.id) - filledOf(a.id)).slice(0, 3).map((p) => p.name).join(", ");
  const more  = group.pages.length > 3 ? ` +${group.pages.length - 3}` : "";

  return (
    <section className="space-y-2" aria-labelledby={`matrix-${index}`}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 id={`matrix-${index}`} className="text-sm font-semibold text-neutral-900">{names}{more}</h3>
        <span className="text-xs text-neutral-400">
          {group.pages.length} pages × {group.audiences.length} audiences · {group.filled} of {total} filled
        </span>
      </div>

      <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
        <table className="border-collapse text-xs">
          <thead>
            <tr className="align-bottom">
              <th scope="col" className="sticky left-0 z-10 bg-white px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                Page
              </th>
              {group.audiences.map((a) => (
                <th key={a.key} scope="col" className="border-l border-neutral-100 px-1 pb-2 pt-3 font-medium text-neutral-600">
                  <div className="flex flex-col items-center gap-1.5">
                    <span
                      title={a.key}
                      className="max-h-40 overflow-hidden whitespace-nowrap text-[11px] [writing-mode:vertical-rl] rotate-180"
                    >
                      {a.label}
                    </span>
                    {a.picked !== null && (
                      <span
                        title={`Times a rule picked this audience in the last ${windowDays} days. AI picks are not counted.`}
                        className={`rounded px-1 text-[9px] font-semibold tabular-nums ${
                          a.picked > 0 ? "bg-emerald-50 text-emerald-700" : a.inDefaultPlan ? "bg-neutral-100 text-neutral-500" : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {a.picked > 0 ? `${countFormat.format(a.picked)}×` : a.inDefaultPlan ? "default" : "0×"}
                      </span>
                    )}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {group.pages.map((page) => (
              <tr key={page.id} className="border-t border-neutral-100 hover:bg-neutral-50/60">
                <th scope="row" className="sticky left-0 z-10 bg-white px-3 py-1.5 text-left font-normal">
                  <div className="flex items-center justify-between gap-3">
                    <span className="whitespace-nowrap font-semibold text-neutral-800">{page.name}</span>
                    <PageChips page={page} blocksByKey={blocksByKey} onPreview={onPreview} />
                  </div>
                </th>
                {group.audiences.map((a) => {
                  const list = group.cells[page.id]?.[a.key] ?? [];
                  return (
                    <td key={a.key} className="border-l border-neutral-100 px-1 py-1.5 text-center">
                      {list.length === 0 ? (
                        <span className="text-neutral-200" title={`${page.name} has no own text for ${a.label}`}>·</span>
                      ) : (
                        <span className="inline-flex flex-col items-center gap-0.5">
                          {list.map((c) => (
                            <SlotChip
                              key={c.blockKey}
                              slot={c.slot}
                              title={`${page.name} · ${chipFor(c.slot).name} · ${a.label}`}
                              onClick={() => onPreview({
                                blockKey:    c.blockKey,
                                variant:     c.variant.content,
                                statusLabel: `variant for ${a.label}`,
                              })}
                            />
                          ))}
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function PageAudienceMatrix({ tenantId, slotOrder, allBlocks, ruleUsage, ruleFires, windowDays, onPreview }: {
  tenantId:   string;
  slotOrder:  readonly string[];
  allBlocks:  readonly AdaptiveBlockData[];
  ruleUsage:  Record<string, RuleUsageRef[]>;
  ruleFires:  Record<string, number> | null;
  windowDays: number;
  onPreview:  (t: PreviewTarget) => void;
}) {
  // The block each key resolves to for this tenant: its own row, else the platform's.
  const blocksByKey = useMemo(() => {
    const map = new Map<string, AdaptiveBlockData>();
    for (const b of allBlocks) if (!b.tenantId && !map.has(b.key)) map.set(b.key, b);
    for (const b of allBlocks) if (b.tenantId === tenantId) map.set(b.key, b);
    return map;
  }, [allBlocks, tenantId]);

  const matrix = useMemo(
    () => buildPageAudienceMatrix(slotOrder, [...blocksByKey.values()], ruleUsage, ruleFires),
    [slotOrder, blocksByKey, ruleUsage, ruleFires],
  );

  const present   = new Set([...matrix.groups.flatMap((g) => g.pages), ...matrix.bare].flatMap((p) => p.blocks.map((b) => b.slot)));
  const usedSlots = slotOrder.filter((s) => present.has(s));

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <p className="max-w-5xl text-xs text-neutral-500">
          Which page has its own text for which audience. A page&apos;s sections keep their place for everyone; a rule
          decides who the visitor is, and a section with a variant for that audience shows it. Click a chip to preview
          the text. The chips next to a page name show what everyone else reads.
        </p>
        {usedSlots.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-neutral-500">
            {usedSlots.map((slot) => {
              const chip = chipFor(slot);
              return (
                <span key={slot} className="inline-flex items-center gap-1">
                  <span className={`inline-flex h-4 min-w-4 items-center justify-center rounded px-0.5 text-[9px] font-semibold ring-1 ${chip.cls}`}>{chip.letter}</span>
                  {chip.name}
                </span>
              );
            })}
          </div>
        )}
      </div>

      {matrix.groups.length === 0 && (
        <p className="rounded-md border border-dashed border-neutral-200 px-3 py-6 text-center text-xs text-neutral-400">
          No page section has a variant for an audience yet.
        </p>
      )}

      {matrix.groups.map((g, i) => (
        <MatrixTable key={g.pages[0]?.id ?? i} group={g} index={i} windowDays={windowDays} blocksByKey={blocksByKey} onPreview={onPreview} />
      ))}

      {matrix.bare.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-neutral-900">
            Same for everyone <span className="font-normal text-neutral-400">· {matrix.bare.length} pages without variants</span>
          </h3>
          <ul className="flex flex-wrap gap-2">
            {matrix.bare.map((p) => (
              <li key={p.id} className="inline-flex items-center gap-2 rounded-md border border-neutral-200 bg-white px-2 py-1 text-xs">
                <span className="font-medium text-neutral-700">{p.name}</span>
                <PageChips page={p} blocksByKey={blocksByKey} onPreview={onPreview} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
