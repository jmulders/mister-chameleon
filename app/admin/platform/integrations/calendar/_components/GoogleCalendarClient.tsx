"use client";

import { confirmDialog } from "@/components/admin/DialogHost";
import { useState, useTransition }         from "react";
import type {
  SafeGoogleCalendarConfig,
  GoogleCalendarFormInput,
}                                           from "../actions";
import { useFieldLabel } from "@/components/admin/use-field-label";
import { ADMIN_LOCALE, ADMIN_TIME_ZONE } from "@/lib/admin-date";

interface Props {
  initialConfig: SafeGoogleCalendarConfig;
  onSave:  (input: GoogleCalendarFormInput) => Promise<{ ok: true } | { ok: false; error: string }>;
  onClear: ()                              => Promise<{ ok: true } | { ok: false; error: string }>;
}

export function GoogleCalendarClient({ initialConfig, onSave, onClear }: Props) {
  const [email,        setEmail]        = useState(initialConfig.serviceAccountEmail);
  const [privateKey,   setPrivateKey]   = useState("");
  const [showKey,      setShowKey]      = useState(!initialConfig.hasPrivateKey);
  const [hasKey,       setHasKey]       = useState(initialConfig.hasPrivateKey);
  const [calendarId,   setCalendarId]   = useState(initialConfig.calendarId);
  const [timezone,     setTimezone]     = useState(initialConfig.bookingTimezone);
  const [hoursStart,   setHoursStart]   = useState(initialConfig.bookingHoursStart);
  const [hoursEnd,     setHoursEnd]     = useState(initialConfig.bookingHoursEnd);

  const [isDirty,      setIsDirty]      = useState(false);
  const [saveStatus,   setSaveStatus]   = useState<"idle" | "saved" | "error">("idle");
  const [errorMsg,     setErrorMsg]     = useState<string | null>(null);
  const [isPending,    startTransition] = useTransition();

  const dirty = () => { setIsDirty(true); setSaveStatus("idle"); };

  function handleSave() {
    startTransition(async () => {
      setSaveStatus("idle");
      setErrorMsg(null);

      const result = await onSave({
        serviceAccountEmail:      email.trim(),
        serviceAccountPrivateKey: showKey ? privateKey.trim() : "",
        calendarId:               calendarId.trim(),
        bookingTimezone:          timezone.trim(),
        bookingHoursStart:        hoursStart,
        bookingHoursEnd:          hoursEnd,
      });

      if (result.ok) {
        setSaveStatus("saved");
        setIsDirty(false);
        if (showKey && privateKey.trim()) {
          setHasKey(true);
          setShowKey(false);
          setPrivateKey("");
        }
      } else {
        setSaveStatus("error");
        setErrorMsg(result.error);
      }
    });
  }

  async function handleClear() {
    if (!(await confirmDialog("Delete all Google Calendar settings?", { confirmLabel: "Delete", danger: true }))) return;
    startTransition(async () => {
      const result = await onClear();
      if (result.ok) {
        setEmail(""); setCalendarId(""); setPrivateKey("");
        setHasKey(false); setShowKey(true);
        setTimezone("Europe/Amsterdam"); setHoursStart(9); setHoursEnd(17);
        setIsDirty(false); setSaveStatus("idle");
      } else {
        setErrorMsg(result.error);
      }
    });
  }

  return (
    <div className="space-y-5">

      {/* Service Account */}
      <Section title="Service Account">
        <div className="space-y-4">
          <Field label="Service Account Email" hint="From the JSON file: client_email">
            <input
              type="email"
              value={email}
              onChange={(e) => { setEmail(e.target.value); dirty(); }}
              placeholder="demo-booking@my-project.iam.gserviceaccount.com"
              className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
            />
          </Field>

          <Field label="Private Key" hint="From the JSON file: private_key (stored encrypted)">
            {hasKey && !showKey ? (
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-green-50 border border-green-200 px-3 py-1 text-xs font-medium text-green-700">
                  ✓ Key saved
                </span>
                <button
                  type="button"
                  onClick={() => { setShowKey(true); dirty(); }}
                  className="text-xs text-neutral-500 underline hover:text-neutral-700"
                >
                  Replace
                </button>
              </div>
            ) : (
              <textarea
                value={privateKey}
                onChange={(e) => { setPrivateKey(e.target.value); dirty(); }}
                placeholder={"-----BEGIN PRIVATE KEY-----\nMIIEvg...\n-----END PRIVATE KEY-----"}
                rows={4}
                className="w-full rounded-md border border-neutral-300 px-3 py-2 text-xs font-mono"
              />
            )}
          </Field>
        </div>
      </Section>

      {/* Calendar */}
      <Section title="Calendar">
        <Field label="Calendar ID" hint="Usually your email address. Found via Google Calendar &rsaquo; Settings &rsaquo; [Calendar] &rsaquo; Calendar ID">
          <input
            type="text"
            value={calendarId}
            onChange={(e) => { setCalendarId(e.target.value); dirty(); }}
            placeholder="your-email@gmail.com"
            className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
          />
        </Field>
      </Section>

      {/* Booking window */}
      <Section title="Availability window">
        <div className="space-y-4">
          <Field label="Timezone">
            <input
              type="text"
              value={timezone}
              onChange={(e) => { setTimezone(e.target.value); dirty(); }}
              placeholder="Europe/Amsterdam"
              className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm font-mono"
            />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Start time (hour)">
              <input
                type="number" min={0} max={23}
                value={hoursStart}
                onChange={(e) => { setHoursStart(Number(e.target.value)); dirty(); }}
                className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
              />
            </Field>
            <Field label="End time (hour, exclusive)">
              <input
                type="number" min={1} max={24}
                value={hoursEnd}
                onChange={(e) => { setHoursEnd(Number(e.target.value)); dirty(); }}
                className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
              />
            </Field>
          </div>
          <p className="text-xs text-neutral-400">
            Slots are generated from {String(hoursStart).padStart(2,"0")}:00 to {String(hoursEnd - 1).padStart(2,"0")}:30, Monday to Friday.
          </p>
        </div>
      </Section>

      {/* Last updated */}
      {initialConfig.updatedAt && (
        <p className="text-xs text-neutral-400">
          Last updated: {new Date(initialConfig.updatedAt).toLocaleString(ADMIN_LOCALE, { timeZone: ADMIN_TIME_ZONE })}
        </p>
      )}

      {/* Save bar */}
      <div className="flex items-center justify-between gap-4 border-t border-neutral-200 pt-4">
        <div className="flex-1 text-sm">
          {saveStatus === "error"  && <p className="text-red-600">{errorMsg}</p>}
          {saveStatus === "saved"  && <p className="text-green-600">✓ Settings saved.</p>}
          {isDirty && saveStatus === "idle" && <p className="text-xs text-amber-600">Unsaved changes</p>}
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleClear}
            disabled={isPending}
            className="rounded-md border border-neutral-300 px-3 py-1.5 text-xs text-neutral-600 hover:bg-neutral-50 disabled:opacity-40"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isPending || !isDirty}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40"
          >
            {isPending ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-white p-5">
      <h3 className="mb-4 text-sm font-semibold text-neutral-900">{title}</h3>
      {children}
    </div>
  );
}

function Field({ label, hint, children: rawChildren }: { label: string; hint?: string; children: React.ReactNode }) {
  const { htmlFor, children } = useFieldLabel(rawChildren);
  return (
    <div>
      <label htmlFor={htmlFor} className="block text-xs font-medium text-neutral-700 mb-1">{label}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-neutral-400">{hint}</p>}
    </div>
  );
}
