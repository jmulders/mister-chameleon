"use client";

/**
 * The bell next to the "?" in a tenant's admin: notifications such as a
 * printed letter scanned for the first time, with the unread count. Opening
 * the list marks them read. Asks again every minute while the tab is visible.
 * Server side: lib/notifications/admin-notifications.ts.
 */

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ADMIN_LOCALE, ADMIN_TIME_ZONE } from "@/lib/admin-date";
import type { AdminNotification } from "@/lib/notifications/admin-notifications";
import { listNotificationsAction, markNotificationsReadAction } from "@/app/admin/tenants/[tenantId]/notifications/actions";

function when(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(ADMIN_LOCALE, { timeZone: ADMIN_TIME_ZONE, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function NotificationBell({ tenantId }: { tenantId: string }) {
  const [items, setItems]   = useState<AdminNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen]     = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await listNotificationsAction(tenantId);
      setItems(res.items); setUnread(res.unread);
    } catch { /* the bell stays quiet */ }
  }, [tenantId]);

  useEffect(() => {
    void load();
    const t = setInterval(() => { if (document.visibilityState === "visible") void load(); }, 60_000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey  = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && unread > 0) {
      setUnread(0);
      void markNotificationsReadAction(tenantId).catch(() => undefined);
    }
  }

  return (
    <div ref={ref} className="relative" data-testid="notification-bell">
      <button
        type="button"
        onClick={toggle}
        aria-label={unread ? `Notifications, ${unread} new` : "Notifications"}
        aria-expanded={open}
        className="relative inline-flex size-7 shrink-0 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-brand-50 hover:text-brand-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-[18px]" aria-hidden="true">
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 min-w-[16px] rounded-full bg-red-500 px-1 text-center text-[10px] font-semibold leading-4 text-white ring-2 ring-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg border border-neutral-200 bg-white shadow-lg">
          <p className="border-b border-neutral-100 px-4 py-2.5 text-sm font-semibold text-neutral-900">Notifications</p>
          {items.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-neutral-500">Nothing yet. A scanned letter shows up here.</p>
          ) : (
            <ul className="max-h-96 divide-y divide-neutral-100 overflow-y-auto">
              {items.map((n) => {
                const inner = (
                  <>
                    <span className="flex items-start gap-2">
                      {!n.read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-indigo-500" aria-label="new" />}
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-neutral-900">{n.title}</span>
                        {n.body && <span className="mt-0.5 block text-xs text-neutral-600">{n.body}</span>}
                        <span className="mt-1 block text-[11px] text-neutral-400">{when(n.createdAt)}</span>
                      </span>
                    </span>
                  </>
                );
                return (
                  <li key={n.id}>
                    {n.href
                      ? <Link href={n.href} onClick={() => setOpen(false)} className="block px-4 py-3 hover:bg-neutral-50">{inner}</Link>
                      : <div className="px-4 py-3">{inner}</div>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
