/**
 * lib/site-builder/svg-safety.ts
 *
 * Whether an uploaded SVG is safe to publish on the CMS host.
 */

/**
 * An SVG with script, an event handler, a javascript: link or embedded HTML
 * is refused: opened on its own (the CMS serves assets from its own host) it
 * would run that code there.
 */
export function unsafeSvgReason(svg: string): string | null {
  if (/<script[\s>]/i.test(svg)) return "it contains a script";
  if (/\son[a-z]+\s*=/i.test(svg)) return "it contains an event handler (on…=)";
  if (/javascript:/i.test(svg)) return "it contains a javascript: link";
  if (/<foreignObject[\s>]/i.test(svg)) return "it embeds HTML (foreignObject)";
  return null;
}
