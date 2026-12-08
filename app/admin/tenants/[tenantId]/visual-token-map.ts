/**
 * Which tokenOverrides group and key each visual-token form field writes.
 *
 * saveVisualTokensAction used to handle a fixed subset (5 colours, a few
 * component and spacing keys), so the Advanced token editor's radius, border,
 * shadow, motion and most colour fields were dropped while the save reported
 * success. One table now covers every field the editors send, and every set
 * value goes through the same validator as a JSON upload (layout included).
 *
 * Pure: no server imports, so tests can load it.
 */

export type TokenGroupName =
  | "color" | "typography" | "radius" | "spacing" | "border"
  | "shadow" | "motion" | "component" | "layout";

export const VISUAL_TOKEN_FIELD_MAP: Readonly<Record<string, readonly [TokenGroupName, string]>> = {
  // color
  colorPrimary:           ["color", "primary"],
  colorPrimaryHover:      ["color", "primaryHover"],
  colorSecondary:         ["color", "secondary"],
  colorAccent:            ["color", "accent"],
  colorBackground:        ["color", "background"],
  colorForeground:        ["color", "foreground"],
  colorMuted:             ["color", "muted"],
  colorMutedForeground:   ["color", "mutedForeground"],
  colorBorder:            ["color", "border"],
  colorRing:              ["color", "ring"],
  colorDestructive:       ["color", "destructive"],
  colorCard:              ["color", "card"],
  colorCardForeground:    ["color", "cardForeground"],
  colorPopover:           ["color", "popover"],
  colorPopoverForeground: ["color", "popoverForeground"],
  // typography
  fontSans:          ["typography", "fontSans"],
  fontMono:          ["typography", "fontMono"],
  fontSerif:         ["typography", "fontSerif"],
  baseFontSize:      ["typography", "baseFontSize"],
  lineHeightBase:    ["typography", "lineHeightBase"],
  fontSansSource:    ["typography", "fontSansSource"],
  fontSerifSource:   ["typography", "fontSerifSource"],
  fontMonoSource:    ["typography", "fontMonoSource"],
  fontHeading:       ["typography", "fontHeading"],
  fontBody:          ["typography", "fontBody"],
  fontUI:            ["typography", "fontUI"],
  fontCode:          ["typography", "fontCode"],
  fontHeadingSource: ["typography", "fontHeadingSource"],
  // radius
  radiusInteractive: ["radius", "interactive"],
  radiusCard:        ["radius", "card"],
  radiusPopover:     ["radius", "popover"],
  radiusSm:          ["radius", "sm"],
  radiusMd:          ["radius", "md"],
  radiusLg:          ["radius", "lg"],
  radiusFull:        ["radius", "full"],
  // spacing
  spacingBase: ["spacing", "base"],
  spacingXs:   ["spacing", "xs"],
  spacingSm:   ["spacing", "sm"],
  spacingMd:   ["spacing", "md"],
  spacingLg:   ["spacing", "lg"],
  spacingXl:   ["spacing", "xl"],
  spacing2xl:  ["spacing", "2xl"],
  // border
  borderWidth:   ["border", "width"],
  borderWidthSm: ["border", "widthSm"],
  borderWidthLg: ["border", "widthLg"],
  borderColor:   ["border", "color"],
  // shadow
  shadowSm:   ["shadow", "sm"],
  shadowMd:   ["shadow", "md"],
  shadowLg:   ["shadow", "lg"],
  shadowXl:   ["shadow", "xl"],
  shadowNone: ["shadow", "none"],
  // motion
  motionDurationFast:  ["motion", "durationFast"],
  motionDurationBase:  ["motion", "durationBase"],
  motionDurationSlow:  ["motion", "durationSlow"],
  motionEasingDefault: ["motion", "easingDefault"],
  motionEasingIn:      ["motion", "easingIn"],
  motionEasingOut:     ["motion", "easingOut"],
  motionEasingInOut:   ["motion", "easingInOut"],
  // component
  buttonRadius:   ["component", "buttonRadius"],
  buttonPaddingX: ["component", "buttonPaddingX"],
  buttonPaddingY: ["component", "buttonPaddingY"],
  cardPadding:    ["component", "cardPadding"],
  cardRadius:     ["component", "cardRadius"],
  inputRadius:    ["component", "inputRadius"],
  inputHeight:    ["component", "inputHeight"],
  badgeRadius:    ["component", "badgeRadius"],
  // layout: header/footer shell and navigation typography
  headerBg:            ["layout", "headerBg"],
  headerBgScrolled:    ["layout", "headerBgScrolled"],
  headerFg:            ["layout", "headerFg"],
  headerBorder:        ["layout", "headerBorder"],
  footerBg:            ["layout", "footerBg"],
  footerFg:            ["layout", "footerFg"],
  footerBorder:        ["layout", "footerBorder"],
  navLinkSize:         ["layout", "navLinkSize"],
  navLinkWeight:       ["layout", "navLinkWeight"],
  navLinkTracking:     ["layout", "navLinkTracking"],
  navDropdownItemSize: ["layout", "navDropdownItemSize"],
  footerNavSize:       ["layout", "footerNavSize"],
};

export interface TokenFieldChanges {
  /** Non-empty values to write, per group. */
  set:   Partial<Record<TokenGroupName, Record<string, string>>>;
  /** Keys to remove, per group (the form sent ""). */
  clear: Partial<Record<TokenGroupName, string[]>>;
}

/**
 * Split form fields into per-group sets and clears: a non-empty string sets,
 * an empty string clears, undefined (or a field not in the map) is left alone.
 */
export function splitTokenFields(fields: Readonly<Record<string, unknown>>): TokenFieldChanges {
  const out: TokenFieldChanges = { set: {}, clear: {} };
  for (const [field, [group, key]] of Object.entries(VISUAL_TOKEN_FIELD_MAP)) {
    const value = fields[field];
    if (typeof value !== "string") continue;
    const trimmed = value.trim();
    if (trimmed) (out.set[group] ??= {})[key] = trimmed;
    else (out.clear[group] ??= []).push(key);
  }
  return out;
}
