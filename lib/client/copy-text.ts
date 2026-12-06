/**
 * Copy text to the clipboard, also where the Clipboard API is refused.
 *
 * `navigator.clipboard.writeText` needs a secure context and permission, and
 * some embedded browsers (the in-app browser pane) refuse it. The copy buttons
 * in the setup route silently did nothing there (owner, 6 Dec 2026). This tries
 * the API first, then the old execCommand route with a hidden textarea.
 *
 * Browser only. Returns whether the text was copied.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* refused: try the fallback */ }

  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "0";
    ta.style.left = "0";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/** Select an element's text, so the user can copy it by hand when copying failed. */
export function selectText(el: HTMLElement | null): void {
  if (!el || typeof window === "undefined") return;
  const range = document.createRange();
  range.selectNodeContents(el);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}
