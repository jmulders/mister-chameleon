"use client";

/**
 * PageAudienceMatrix
 *
 * The "Pages × audiences" view of the Adaptive blocks page: per set of pages
 * that share audiences, a grid with a row per page and a column per audience.
 * A cell holds a chip per page section (Hero, Feature, CTA, …) that has its
 * own text for that audience; a chip opens that variant in the block editor.
 * The "+" in a cell adds a variant for a section that has none for that
 * audience yet (it starts as a copy of the default text). The chips next to a
 * page name edit the text everyone else reads. Clicking an audience's heading
 * lists the rules that pick it, with their picks and whether they are on.
 * Built by lib/adaptive-blocks/page-audience-matrix.ts.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import type { AdaptiveBlockData } from "@/cms/types";
import type { RuleUsageRef } from "@/lib/adaptive-blocks/rules-usage";
import { buildPageAudienceMatrix, type MatrixAudience, type MatrixGroup, type MatrixPage } from "@/lib/adaptive-blocks/page-audience-matrix";
import { viewAsHref } from "@/lib/scenario/view-as";

/** Where "view as" links go: the site, and the path of each page by slug. */
interface ViewAsTarget {
  siteOrigin: string | null;
  pagePaths:  Record<string, string>;
}

/** The path of a matrix page: its id is the slug, with "_" for "-". */
function pagePath(id: string, pagePaths: Record<string, string>): string | null {
  return pagePaths[id] ?? pagePaths[id.replace(/_/g, "-")] ?? null;
}

/**
 * A link that opens the site as this audience sees it: as its first rule that
 * is on (else its first rule) would show it. Null without a site or a rule.
 */
function viewAsLink(target: ViewAsTarget, audience: MatrixAudience, path: string | null): string | null {
  const rule = audience.rules.find((r) => r.enabled) ?? audience.rules[0];
  if (!target.siteOrigin || !rule || !path) return null;
  return viewAsHref(target.siteOrigin, rule.ruleId, `${audience.label} (${rule.label})`, path);
}

function ViewAsLink({ href, title, hidden = false }: { href: string | null; title: string; hidden?: boolean }) {
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      title={title}
      aria-label={title}
      className={`inline-flex h-5 min-w-5 items-center justify-center rounded text-[11px] leading-none text-neutral-400 hover:bg-indigo-50 hover:text-indigo-700 focus:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 ${hidden ? "opacity-0 group-hover/cell:opacity-100" : ""}`}
    >
      ↗
    </a>
  );
}

/** What the editor opens: a block, and the audience variant when one is meant. */
export interface MatrixEditTarget {
  block:    AdaptiveBlockData;
  variant?: { key: string; label: string };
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

function SlotChip({ slot, title, onClick, ghost = false }: { slot: string; title: string; onClick: () => void; ghost?: boolean }) {
  const chip = chipFor(slot);
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className={`inline-flex h-5 min-w-5 items-center justify-center rounded px-1 text-[10px] font-semibold transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 ${
        ghost ? "border border-dashed border-neutral-300 bg-white text-neutral-500" : `ring-1 ${chip.cls}`
      }`}
    >
      {chip.letter}
    </button>
  );
}

function PageChips({ page, blocksByKey, onEdit }: {
  page:        MatrixPage;
  blocksByKey: Map<string, AdaptiveBlockData>;
  onEdit:      (t: MatrixEditTarget) => void;
}) {
  return (
    <span className="flex flex-wrap gap-1">
      {page.blocks.map(({ slot, blockKey }) => {
        const block = blocksByKey.get(blockKey);
        return (
          <SlotChip
            key={blockKey}
            slot={slot}
            title={`${page.name} · ${chipFor(slot).name} · edit what everyone else reads`}
            onClick={() => block && onEdit({ block })}
          />
        );
      })}
    </span>
  );
}

/** The rules that pick one audience, shown above the grid when its heading is clicked. */
function AudienceRules({ audience, windowDays, rulesHref, panelId, onClose, siteOrigin }: {
  siteOrigin: string | null;
  audience:   MatrixAudience;
  windowDays: number;
  rulesHref:  string;
  panelId:    string;
  onClose:    () => void;
}) {
  const on  = audience.rules.filter((r) => r.enabled);
  const off = audience.rules.length - on.length;
  return (
    <div id={panelId} className="rounded-lg border border-indigo-100 bg-indigo-50/50 px-4 py-3 text-xs text-neutral-600">
      <div className="flex items-start justify-between gap-3">
        <p className="font-medium text-neutral-800">
          {audience.label}
          <span className="font-normal text-neutral-500">
            {" "}is picked by {on.length} rule{on.length === 1 ? "" : "s"}
            {off > 0 && <>, and {off} that {off === 1 ? "is" : "are"} off</>}
            {audience.inDefaultPlan && <>, and by the default plan</>}
            {audience.picked !== null && <> · {countFormat.format(audience.picked)}× in {windowDays} days</>}
          </span>
        </p>
        <button type="button" onClick={onClose} aria-label="Close" className="shrink-0 rounded px-1 text-neutral-400 hover:bg-white hover:text-neutral-700">
          ×
        </button>
      </div>
      {audience.rules.length === 0 ? (
        <p className="mt-1 text-neutral-500">
          No rule picks this audience{audience.inDefaultPlan ? ": visitors no rule matched get it" : ", so its texts are never shown"}.
        </p>
      ) : (
        <ul className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {audience.rules.map((r) => (
            <li key={r.ruleId} className={`flex items-center gap-2 ${r.enabled ? "" : "text-neutral-400"}`}>
              <span className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${r.enabled ? "bg-indigo-400" : "bg-neutral-300"}`} />
              <a
                href={`${rulesHref}?rule=${encodeURIComponent(r.ruleId)}`}
                className={`min-w-0 truncate hover:text-indigo-700 hover:underline ${r.enabled ? "font-medium text-neutral-700" : "line-through decoration-neutral-300"}`}
                title={`Open "${r.label}" in the rules (${r.ruleId})`}
              >
                {r.label}
              </a>
              {siteOrigin && (
                <a
                  href={viewAsHref(siteOrigin, r.ruleId, `${audience.label} (${r.label})`, "/")}
                  target="_blank"
                  rel="noopener"
                  className="shrink-0 text-[10px] font-medium text-indigo-600 hover:underline"
                  title={`Open the site as "${r.label}" shows it`}
                >
                  View ↗
                </a>
              )}
              {r.enabled ? (
                r.picked !== null && (
                  <span className={`shrink-0 rounded px-1 text-[10px] font-semibold tabular-nums ${r.picked > 0 ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                    {countFormat.format(r.picked)}×
                  </span>
                )
              ) : (
                <span className="shrink-0 rounded bg-neutral-100 px-1 text-[9px] font-semibold uppercase tracking-wide text-neutral-500 ring-1 ring-neutral-200">
                  off
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <a href={rulesHref} className="mt-2 inline-block font-medium text-indigo-600 hover:text-indigo-700">
        Edit rules →
      </a>
    </div>
  );
}

function MatrixTable({ group, index, windowDays, blocksByKey, rulesHref, initialAudience, onEdit, viewAs }: {
  viewAs:      ViewAsTarget;
  group:       MatrixGroup;
  index:       number;
  windowDays:  number;
  blocksByKey: Map<string, AdaptiveBlockData>;
  rulesHref:   string;
  initialAudience?: string;
  onEdit:      (t: MatrixEditTarget) => void;
}) {
  // The audience whose rules are listed above the grid; its column is highlighted.
  // A link from the rules editor opens one (`?audience=`), and scrolls to it.
  const startsOpen = !!initialAudience && group.audiences.some((a) => a.key === initialAudience);
  const [ruleAudience, setRuleAudience] = useState<string | null>(startsOpen ? initialAudience! : null);
  const sectionRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!startsOpen) return;
    // After the router's own scroll to the top of a new page, which runs after
    // this mount and used to undo an immediate scroll (checked live, 4 Dec 2026).
    const t = window.setTimeout(() => sectionRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 300);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const shownAudience = group.audiences.find((a) => a.key === ruleAudience) ?? null;
  const panelId = `matrix-${index}-rules`;
  const colTint = (key: string) => (key === ruleAudience ? "bg-indigo-50/70" : "");
  // The cell whose "+" is open, as "<pageId>|<audienceKey>": it then lists the
  // sections that can still get a variant for that audience.
  const [adding, setAdding] = useState<string | null>(null);

  const total = group.pages.length * group.audiences.length;
  // Named after the pages with the most own text, so the title says what the grid is about.
  const filledOf = (id: string) => Object.keys(group.cells[id] ?? {}).length;
  const names = [...group.pages].sort((a, b) => filledOf(b.id) - filledOf(a.id)).slice(0, 3).map((p) => p.name).join(", ");
  const more  = group.pages.length > 3 ? ` +${group.pages.length - 3}` : "";

  return (
    <section ref={sectionRef} className="scroll-mt-16 space-y-2" aria-labelledby={`matrix-${index}`}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 id={`matrix-${index}`} className="text-sm font-semibold text-neutral-900">{names}{more}</h3>
        <span className="text-xs text-neutral-400">
          {group.pages.length} pages × {group.audiences.length} audiences · {group.filled} of {total} filled
        </span>
        <span className="text-[11px] text-neutral-400">Click an audience to see the rules that pick it.</span>
      </div>

      {shownAudience && (
        <AudienceRules
          audience={shownAudience}
          windowDays={windowDays}
          rulesHref={rulesHref}
          panelId={panelId}
          siteOrigin={viewAs.siteOrigin}
          onClose={() => setRuleAudience(null)}
        />
      )}

      <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
        <table className="border-collapse text-xs">
          <thead>
            <tr className="align-bottom">
              <th scope="col" className="sticky left-0 z-[1] bg-white px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                Page
              </th>
              {group.audiences.map((a) => (
                <th key={a.key} scope="col" className={`border-l border-neutral-100 px-1 pb-2 pt-3 font-medium text-neutral-600 ${colTint(a.key)}`}>
                  <div className="flex flex-col items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRuleAudience((cur) => (cur === a.key ? null : a.key))}
                      aria-expanded={ruleAudience === a.key}
                      aria-controls={ruleAudience === a.key ? panelId : undefined}
                      title={`${a.label} (${a.key}): show the rules that pick it`}
                      className={`max-h-40 overflow-hidden whitespace-nowrap rounded text-[11px] [writing-mode:vertical-rl] rotate-180 hover:text-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 ${
                        ruleAudience === a.key ? "font-semibold text-indigo-700" : ""
                      }`}
                    >
                      {a.label}
                    </button>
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
            {Object.keys(group.home).length > 0 && (
              <tr className="border-t border-neutral-100 bg-neutral-50/40 hover:bg-neutral-50/80" data-testid="matrix-home-row">
                <th scope="row" className="sticky left-0 z-[1] bg-white px-3 py-1.5 text-left font-normal">
                  <span className="whitespace-nowrap font-semibold text-neutral-800" title="The home page shows the blocks the rules for an audience pick themselves">Home</span>
                </th>
                {group.audiences.map((a) => {
                  const list = group.home[a.key] ?? [];
                  return (
                    <td key={a.key} className={`group/cell border-l border-neutral-100 px-1 py-1.5 text-center ${colTint(a.key)}`}>
                      <span className="inline-flex flex-col items-center gap-0.5">
                        {list.map((c) => (
                          <SlotChip
                            key={c.blockKey}
                            slot={c.slot}
                            title={`Home · ${chipFor(c.slot).name} · ${c.blockKey} · edit the block for ${a.label}`}
                            onClick={() => { const block = blocksByKey.get(c.blockKey); if (block) onEdit({ block }); }}
                          />
                        ))}
                        {list.length === 0 && <span className="text-neutral-200">·</span>}
                        {list.length > 0 && (
                          <ViewAsLink hidden href={viewAsLink(viewAs, a, "/")} title={`Open the home page as ${a.label} sees it`} />
                        )}
                      </span>
                    </td>
                  );
                })}
              </tr>
            )}
            {group.pages.map((page) => (
              <tr key={page.id} className="border-t border-neutral-100 hover:bg-neutral-50/60">
                <th scope="row" className="sticky left-0 z-[1] bg-white px-3 py-1.5 text-left font-normal">
                  <div className="flex items-center justify-between gap-3">
                    <span className="whitespace-nowrap font-semibold text-neutral-800">{page.name}</span>
                    <PageChips page={page} blocksByKey={blocksByKey} onEdit={onEdit} />
                  </div>
                </th>
                {group.audiences.map((a) => {
                  const list    = group.cells[page.id]?.[a.key] ?? [];
                  const have    = new Set(list.map((c) => c.blockKey));
                  const missing = page.blocks.filter((b) => !have.has(b.blockKey) && blocksByKey.has(b.blockKey));
                  const cellId  = `${page.id}|${a.key}`;
                  const open    = adding === cellId;
                  const edit    = (blockKey: string) => {
                    const block = blocksByKey.get(blockKey);
                    if (block) onEdit({ block, variant: { key: a.key, label: a.label } });
                    setAdding(null);
                  };
                  return (
                    <td key={a.key} className={`group/cell border-l border-neutral-100 px-1 py-1.5 text-center ${colTint(a.key)}`}>
                      <span className="inline-flex flex-col items-center gap-0.5">
                        {list.map((c) => (
                          <SlotChip
                            key={c.blockKey}
                            slot={c.slot}
                            title={`${page.name} · ${chipFor(c.slot).name} · edit the text for ${a.label}`}
                            onClick={() => edit(c.blockKey)}
                          />
                        ))}
                        {open && missing.map((b) => (
                          <SlotChip
                            key={b.blockKey}
                            slot={b.slot}
                            ghost
                            title={`${page.name} · ${chipFor(b.slot).name} · add a text for ${a.label}`}
                            onClick={() => edit(b.blockKey)}
                          />
                        ))}
                        {missing.length > 0 && (
                          <button
                            type="button"
                            onClick={() => (missing.length === 1 && list.length === 0 ? edit(missing[0].blockKey) : setAdding(open ? null : cellId))}
                            title={open ? "Close" : `Add a text for ${a.label} on ${page.name}`}
                            aria-label={open ? "Close" : `Add a text for ${a.label} on ${page.name}`}
                            aria-expanded={missing.length > 1 || list.length > 0 ? open : undefined}
                            className={`h-5 min-w-5 rounded text-[11px] leading-none text-neutral-300 hover:bg-neutral-100 hover:text-neutral-700 focus:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 ${
                              open || list.length === 0 ? "" : "opacity-0 group-hover/cell:opacity-100"
                            }`}
                          >
                            {open ? "×" : list.length === 0 ? <span className="group-hover/cell:hidden">·</span> : "+"}
                            {!open && list.length === 0 && <span className="hidden group-hover/cell:inline">+</span>}
                          </button>
                        )}
                        {missing.length === 0 && list.length === 0 && (
                          <span className="text-neutral-200">·</span>
                        )}
                        {list.length > 0 && !open && (
                          <ViewAsLink hidden href={viewAsLink(viewAs, a, pagePath(page.id, viewAs.pagePaths))} title={`Open ${page.name} as ${a.label} sees it`} />
                        )}
                      </span>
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

export function PageAudienceMatrix({ tenantId, slotOrder, allBlocks, ruleUsage, ruleFires, windowDays, initialAudience, onEdit, siteOrigin = null, pagePaths = {} }: {
  /** The site, for "view as" links. Null: no links (a customer's own site). */
  siteOrigin?: string | null;
  /** Page slug → path on the site. */
  pagePaths?:  Record<string, string>;
  tenantId:   string;
  slotOrder:  readonly string[];
  allBlocks:  readonly AdaptiveBlockData[];
  ruleUsage:  Record<string, RuleUsageRef[]>;
  ruleFires:  Record<string, number> | null;
  windowDays: number;
  initialAudience?: string;
  onEdit:     (t: MatrixEditTarget) => void;
}) {
  // The block each key resolves to for this tenant: its own row, else the
  // platform's as an unsaved tenant copy (no id), so saving creates the
  // tenant's row instead of changing the platform block.
  const blocksByKey = useMemo(() => {
    const map = new Map<string, AdaptiveBlockData>();
    for (const b of allBlocks) if (!b.tenantId && !map.has(b.key)) map.set(b.key, { ...b, id: "", tenantId });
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
        <p className="text-xs text-neutral-500">
          Which page has its own text for which audience. A page&apos;s sections keep their place for everyone; a rule
          decides who the visitor is, and a section with a variant for that audience shows it. Click a chip to edit
          that text, or the + in a cell to add one. The chips next to a page name edit what everyone else reads.
          The Home row shows the blocks the rules for an audience pick themselves.
          {siteOrigin && " The ↗ in a cell opens that page on the site as the audience sees it."}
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
        <MatrixTable key={g.pages[0]?.id ?? i} group={g} index={i} windowDays={windowDays} blocksByKey={blocksByKey} rulesHref={`/admin/tenants/${tenantId}/rules`} initialAudience={initialAudience} onEdit={onEdit} viewAs={{ siteOrigin, pagePaths }} />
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
                <PageChips page={p} blocksByKey={blocksByKey} onEdit={onEdit} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
