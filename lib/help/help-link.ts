/**
 * What the round "?" HelpLink shows: its label and whether it carries the
 * "new tour" dot.
 *
 * Seen tours live in localStorage, so the server cannot know them. While they
 * are not loaded (seen = null: on the server and while the link hydrates) the
 * link must render exactly what the server rendered: the plain label and no
 * dot. Only after that can the browser value show.
 */
import { isTourSeen, tourForSection, type SeenMap } from "./tours";

/** The section has a tour the viewer has not seen; false while seen is unknown. */
export function hasUnseenTour(seen: SeenMap | null, sectionId: string): boolean {
  const tour = tourForSection(sectionId);
  return !!tour && seen !== null && !isTourSeen(seen, tour);
}

export interface HelpLinkView {
  label: string;
  dot:   boolean;
}

export function helpLinkView(opts: {
  label:      string;
  /** The link asked for a dot (the "?" in the tab bar). */
  tourDot:    boolean;
  /** The section has a tour the viewer has not seen yet. */
  hasNewTour: boolean;
}): HelpLinkView {
  const dot = opts.tourDot && opts.hasNewTour;
  return { dot, label: dot ? `${opts.label}, met een nieuwe rondleiding` : opts.label };
}
