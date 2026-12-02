/**
 * The customer manual (docs/handleiding.md), cut into sections.
 *
 * Every heading that a help icon can open carries a fixed anchor:
 *
 *     ### Rules {#rules}
 *
 * The anchor stays the same when the title changes, so a "?" in the admin
 * keeps opening the right section. tests/help/help-sections.test.ts checks
 * that every anchor the admin links to exists here.
 *
 * Pure: no I/O. Reading the file is lib/help/read-manual.ts.
 */

export interface ManualSection {
  id:       string;
  title:    string;
  level:    number;
  /** The section's own markdown: its heading (anchor removed) and everything up to the next heading of the same or a higher level. */
  markdown: string;
}

export interface ParsedManual {
  title:    string;
  sections: ManualSection[];
  byId:     Map<string, ManualSection>;
}

const HEADING = /^(#{1,6})\s+(.*?)\s*$/;
const ANCHOR  = /\s*\{#([a-z0-9][a-z0-9-]*)\}\s*$/;

/** "Rules {#rules}" → { text: "Rules", id: "rules" }; no anchor → id null. */
export function splitAnchor(text: string): { text: string; id: string | null } {
  const m = text.match(ANCHOR);
  if (!m) return { text: text.trim(), id: null };
  return { text: text.slice(0, m.index).trim(), id: m[1]! };
}

/** Removes the {#id} anchors from every heading, for rendering as plain markdown. */
export function stripAnchors(markdown: string): string {
  return markdown
    .split("\n")
    .map((line) => {
      const h = line.match(HEADING);
      if (!h) return line;
      return `${h[1]} ${splitAnchor(h[2]!).text}`;
    })
    .join("\n");
}

export function parseManual(markdown: string): ParsedManual {
  const lines = markdown.split("\n");
  const heads: { line: number; level: number; title: string; id: string | null }[] = [];
  let inFence = false;
  lines.forEach((line, i) => {
    if (/^\s*```/.test(line)) inFence = !inFence;
    if (inFence) return;
    const h = line.match(HEADING);
    if (!h) return;
    const { text, id } = splitAnchor(h[2]!);
    heads.push({ line: i, level: h[1]!.length, title: text, id });
  });

  const title = heads.find((h) => h.level === 1)?.title ?? "Handleiding";
  const sections: ManualSection[] = [];
  heads.forEach((h, idx) => {
    if (!h.id) return;
    let end = lines.length;
    for (const next of heads.slice(idx + 1)) {
      if (next.level <= h.level) { end = next.line; break; }
    }
    const body = lines.slice(h.line, end);
    body[0] = `${"#".repeat(h.level)} ${h.title}`;
    sections.push({ id: h.id, title: h.title, level: h.level, markdown: stripAnchors(body.join("\n")).trim() });
  });

  return { title, sections, byId: new Map(sections.map((s) => [s.id, s])) };
}
