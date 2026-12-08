"use client";

/**
 * Lifting a suppression means marketing to someone who opted out may start
 * again, so it asks first instead of acting on one click.
 */

import { useRef } from "react";
import { confirmDialog } from "@/components/admin/DialogHost";

export function RemoveSuppressionButton({
  email,
  action,
}: {
  email:  string;
  action: (formData: FormData) => Promise<void>;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <form ref={formRef} action={action}>
      <input type="hidden" name="email" value={email} />
      <button
        type="button"
        data-tour="suppression-remove"
        className="text-xs text-red-700 hover:underline"
        onClick={async () => {
          const ok = await confirmDialog(
            `Lift the suppression for ${email}? Only do this when the person opted in again: they can then be added to retargeting audiences and mailed.`,
            { confirmLabel: "Lift suppression", danger: true },
          );
          if (ok) formRef.current?.requestSubmit();
        }}
      >
        Remove
      </button>
    </form>
  );
}
