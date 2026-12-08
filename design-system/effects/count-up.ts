/**
 * Count-up effect: the number in a marked element ([data-mc-count]) counts up
 * from zero when its block scrolls into view.
 *
 * The text keeps everything around the number: "1.200+" counts to 1.200 and
 * keeps the plus, "30 jaar" keeps " jaar", "€ 2,5 mln" keeps its prefix, comma
 * decimal and suffix. A thousands separator (dot, comma or space) is kept as
 * written. Text without a number is left alone.
 *
 * Pure: the platform runtime imports these; the snippet player inlines the
 * same logic as ES5 (effect-runtime.ts), and a test runs both on the same
 * values.
 */

export interface CountValue {
  prefix:   string;
  suffix:   string;
  target:   number;
  decimals: number;
  /** Thousands separator as written ("." "," " "), or "" when none. */
  group:    string;
  /** Decimal mark as written ("," or "."), or "" when none. */
  mark:     string;
}

/**
 * The pattern as a string, so the snippet player (ES5) uses the very same one:
 * prefix, integer (optionally grouped by dot, comma, space or no-break space),
 * optional decimals, suffix.
 */
export const COUNT_VALUE_PATTERN = "^([^0-9]*?)(\\d{1,3}(?:([.,\\u00a0 ])\\d{3})+|\\d+)(?:([.,])(\\d+))?([\\s\\S]*)$";

/** Split a display value into prefix, number and suffix; null when there is no number. */
export function parseCountValue(text: string): CountValue | null {
  const m = new RegExp(COUNT_VALUE_PATTERN).exec(text);
  if (!m) return null;
  const [, prefix, intPart, group = "", mark = "", frac = "", suffix] = m;
  // "1.200" with a dot and three digits is a thousands group, not a decimal.
  if (group && mark === group) return null;
  const digits = group ? intPart.split(group).join("") : intPart;
  const target = Number(frac ? `${digits}.${frac}` : digits);
  if (!Number.isFinite(target)) return null;
  return { prefix, suffix, target, decimals: frac.length, group, mark: frac ? mark : "" };
}

/** Write a number back in the shape it was parsed from. */
export function formatCountValue(v: CountValue, n: number): string {
  const fixed = n.toFixed(v.decimals);
  const [int, frac] = fixed.split(".");
  const grouped = v.group ? int.replace(/\B(?=(\d{3})+(?!\d))/g, v.group) : int;
  return `${v.prefix}${grouped}${frac ? `${v.mark || "."}${frac}` : ""}${v.suffix}`;
}

/** Ease-out cubic, so the count slows down near the end. */
export function countEase(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return 1 - Math.pow(1 - c, 3);
}

/** Default length of the count, in ms. */
export const COUNT_UP_DURATION_MS = 1400;
