"use client";

/**
 * The bar on the site while an operator views it as one rule's audience
 * (lib/scenario/view-as.ts). It says which rule is shown and switches the
 * preview off. Renders nothing for everyone else.
 */

import { useSyncExternalStore } from "react";
import { VIEW_AS_COOKIE, isViewAsRuleId } from "@/lib/scenario/view-as";

// The cookie only changes by a reload (Stop reloads), so nothing to subscribe to.
const subscribe = () => () => {};

function readViewAs(cookie: string): { rule: string; label: string } | null {
  const raw = cookie.split("; ").find((c) => c.startsWith(`${VIEW_AS_COOKIE}=`));
  if (!raw) return null;
  try {
    const o = JSON.parse(decodeURIComponent(raw.slice(VIEW_AS_COOKIE.length + 1))) as Record<string, unknown>;
    if (!isViewAsRuleId(o._viewAsRule)) return null;
    return { rule: o._viewAsRule, label: typeof o._viewAsLabel === "string" ? o._viewAsLabel : o._viewAsRule };
  } catch {
    return null;
  }
}

export function ViewAsBar() {
  // Server render: no cookie read, so the bar appears after hydration only.
  const cookie = useSyncExternalStore(subscribe, () => document.cookie, () => "");
  const view = readViewAs(cookie);
  if (!view) return null;

  function stop() {
    document.cookie = `${VIEW_AS_COOKIE}=; path=/; SameSite=Lax; max-age=0`;
    window.location.reload();
  }

  return (
    <div
      role="status"
      data-testid="view-as-bar"
      style={{
        position: "fixed", left: "50%", bottom: 16, transform: "translateX(-50%)", zIndex: 2147483000,
        display: "flex", alignItems: "center", gap: 12, maxWidth: "calc(100vw - 32px)",
        padding: "8px 8px 8px 14px", borderRadius: 999, background: "#1e1b4b", color: "#fff",
        font: "500 13px/1.3 system-ui, sans-serif", boxShadow: "0 6px 24px rgba(0,0,0,.25)",
      }}
    >
      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        Viewing as: <strong>{view.label}</strong>
      </span>
      <button
        type="button"
        onClick={stop}
        style={{ flexShrink: 0, border: 0, borderRadius: 999, padding: "5px 12px", background: "#fff", color: "#1e1b4b", font: "inherit", cursor: "pointer" }}
      >
        Stop
      </button>
    </div>
  );
}
