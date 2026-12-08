/**
 * "View as": the admin opens a page of the site as if one rule matched, so an
 * operator sees what that rule's audience reads (Pages × audiences, rules).
 *
 * The admin runs on another host than the site, so it cannot set the site's
 * cookie. It links to /api/view-as on the site instead, which writes the
 * scenario cookie with `_viewAsRule` and sends the browser on to the page. The
 * decision engine then serves that rule (rules-decision-provider, viewAsRuleId)
 * without counting a fire or sending a webhook, and the bar on the site
 * (ViewAsBar) says what is shown and switches it off.
 *
 * Pure: no server or client imports.
 */

export const VIEW_AS_COOKIE = "mc_scenario";

const RULE_ID = /^[\w.:-]{1,120}$/;

export function isViewAsRuleId(id: unknown): id is string {
  return typeof id === "string" && RULE_ID.test(id);
}

/**
 * The page to go to: a path on this site, never another host ("//x", "/\x",
 * a scheme). Anything else goes to the home page.
 */
export function viewAsTarget(path: string | null | undefined): string {
  if (!path || !path.startsWith("/") || path.startsWith("//") || path.startsWith("/\\")) return "/";
  if (/[\u0000-\u001f]/.test(path)) return "/";
  return path;
}

/** The cookie value: the scenario overrides JSON, URI-encoded like the panel writes it. */
export function viewAsCookieValue(ruleId: string, label: string | null | undefined): string {
  const name = (label ?? "").trim().slice(0, 80);
  return encodeURIComponent(JSON.stringify({ _viewAsRule: ruleId, ...(name ? { _viewAsLabel: name } : {}) }));
}

/** The admin's link to one page of the site, seen as one rule's audience. */
export function viewAsHref(siteOrigin: string, ruleId: string, label: string, path = "/"): string {
  const q = new URLSearchParams({ rule: ruleId, label, path });
  return `${siteOrigin.replace(/\/+$/, "")}/api/view-as?${q.toString()}`;
}
