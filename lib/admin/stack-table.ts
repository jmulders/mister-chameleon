/**
 * Column names for tables shown as cards on a phone (globals.css, mc-stack).
 * Pure DOM helpers, used by components/admin/StackTableLabels.tsx.
 */

/** The visible header text of a th: without screen-reader-only parts. */
export function headerLabel(th: Element): string {
  const clone = th.cloneNode(true) as Element;
  clone.querySelectorAll(".sr-only, [aria-hidden='true'], svg").forEach((n) => n.remove());
  return (clone.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** Labels per column index, expanding colSpan. */
export function columnLabels(headRow: { cells: ArrayLike<Element & { colSpan?: number }> } | null | undefined): string[] {
  const out: string[] = [];
  if (!headRow) return out;
  for (const cell of Array.from(headRow.cells)) {
    const label = headerLabel(cell);
    const span = Math.max(1, Number(cell.colSpan) || 1);
    for (let i = 0; i < span; i++) out.push(i === 0 ? label : "");
  }
  return out;
}

export function labelTable(table: HTMLTableElement): void {
  const head = table.tHead?.rows[table.tHead.rows.length - 1];
  const labels = columnLabels(head);
  if (labels.length === 0) return;
  for (const body of Array.from(table.tBodies)) {
    for (const row of Array.from(body.rows)) {
      let col = 0;
      for (const cell of Array.from(row.cells)) {
        const label = labels[col] ?? "";
        if (cell.getAttribute("data-label") !== label) cell.setAttribute("data-label", label);
        col += Math.max(1, cell.colSpan || 1);
      }
    }
  }
}
