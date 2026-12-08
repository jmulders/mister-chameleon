"use client";

/**
 * SeedPresetRulesButton
 *
 * Calls seedPresetRulesAction() and shows a brief success/error toast.
 * Preserves tenant-authored rules — only adds/refreshes blueprint-sourced
 * preset rules.  After a successful seed the page revalidates automatically
 * via the server action's revalidatePath() call.
 */

import { BoltIcon } from "@/components/admin/icons";
import { useState, useTransition } from "react";
import { confirmDialog } from "@/components/admin/DialogHost";

interface Props {
  seedAction: () => Promise<{ ok: true; count: number } | { ok: false; error: string }>;
}

export function SeedPresetRulesButton({ seedAction }: Props) {
  const [isPending, startTransition] = useTransition();
  const [status, setStatus] = useState<
    | { kind: "idle" }
    | { kind: "ok";    count: number }
    | { kind: "error"; message: string }
  >({ kind: "idle" });

  async function handleClick() {
    const go = await confirmDialog(
      "Seed the preset rules? Preset rules already in the list are replaced by the current presets and they start running at once. Rules you made or changed yourself are kept.",
      { confirmLabel: "Seed presets" },
    );
    if (!go) return;
    setStatus({ kind: "idle" });
    startTransition(async () => {
      const result = await seedAction();
      if (result.ok) {
        setStatus({ kind: "ok", count: result.count });
      } else {
        setStatus({ kind: "error", message: result.error });
      }
    });
  }

  return (
    <div className="flex items-center gap-3">
      <button
        onClick={handleClick}
        disabled={isPending}
        className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        {isPending ? (
          <>
            <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
            Seeding…
          </>
        ) : (
          <>
            <BoltIcon />
            Seed preset rules
          </>
        )}
      </button>

      {status.kind === "ok" && (
        <span className="text-sm text-green-700">
          ✓ Seeded, the rule set now has {status.count} rules. Reload to see them.
        </span>
      )}

      {status.kind === "error" && (
        <span className="text-sm text-red-700">
          ✗ {status.message}
        </span>
      )}
    </div>
  );
}
