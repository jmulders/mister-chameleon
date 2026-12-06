"use client";

/**
 * Import a JSON bundle of adaptive blocks and rules (see lib/adaptive-blocks/import-bundle.ts).
 *
 * Check first, then import: the Import button only works for the exact text
 * that passed the last check, and asks for confirmation, because the rules in
 * the bundle replace the tenant's rules.
 */

import { useState, useTransition } from "react";
import { confirmDialog } from "@/components/admin/DialogHost";
import { importTenantBundleAction, type ImportBundleResult } from "../import-actions";

export function ImportBundlePanel({ tenantId }: { tenantId: string }) {
  const [text, setText]       = useState("");
  const [checked, setChecked] = useState<string | null>(null);
  const [result, setResult]   = useState<ImportBundleResult | null>(null);
  const [isPending, startTransition] = useTransition();

  async function run(mode: "check" | "import") {
    if (mode === "import" && !(await confirmDialog(
      "Import these blocks and rules? Blocks with the same key are replaced, and the rules in the bundle replace this tenant's rules.",
      { confirmLabel: "Import" },
    ))) return;
    startTransition(async () => {
      const res = await importTenantBundleAction(tenantId, text, mode);
      setResult(res);
      setChecked(res.ok ? text : null);
    });
  }

  async function loadFile(file: File | undefined) {
    if (!file) return;
    setText(await file.text());
    setChecked(null);
    setResult(null);
  }

  const canImport = checked !== null && checked === text && !isPending;

  return (
    <details className="rounded-lg border border-neutral-200 bg-white">
      <summary className="cursor-pointer select-none px-4 py-3 text-sm font-medium text-neutral-800">
        Import blocks and rules (JSON)
      </summary>
      <div className="space-y-3 border-t border-neutral-100 px-4 py-4">
        <p className="text-xs text-neutral-500 max-w-3xl">
          A bundle with <code className="font-mono">blocks</code> and/or <code className="font-mono">rules</code>,
          for setting up a tenant without SQL. Blocks are added or replaced by key; other blocks stay.
          The rules replace this tenant&apos;s rules as a whole, like a save in the rules editor.
        </p>
        <input
          type="file"
          accept="application/json,.json"
          onChange={(e) => loadFile(e.target.files?.[0])}
          className="block text-xs text-neutral-600"
        />
        <textarea
          value={text}
          onChange={(e) => { setText(e.target.value); setResult(null); }}
          rows={8}
          spellCheck={false}
          placeholder='{ "blocks": [ … ], "rules": { … } }'
          className="w-full rounded-md border border-neutral-300 p-2 font-mono text-xs"
          aria-label="Bundle JSON"
        />
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => run("check")}
            disabled={isPending || text.trim() === ""}
            className="inline-flex h-8 items-center rounded-md border border-neutral-300 bg-white px-3 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
          >
            {isPending ? "Working…" : "Check"}
          </button>
          <button
            type="button"
            onClick={() => run("import")}
            disabled={!canImport}
            title={canImport ? undefined : "Check the bundle first"}
            className="inline-flex h-8 items-center rounded-md bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            Import
          </button>
        </div>
        {result && <ImportResult result={result} />}
      </div>
    </details>
  );
}

function ImportResult({ result }: { result: ImportBundleResult }) {
  return (
    <div role="status" className="space-y-2 text-xs">
      {result.ok ? (
        <p className="text-emerald-700">
          {result.imported ? "Imported" : "Looks good"}: {result.blocks.length} block{result.blocks.length === 1 ? "" : "s"}
          {result.rules !== null ? `, ${result.rules} rule${result.rules === 1 ? "" : "s"}` : ", no rules"}.
          {!result.imported && " Press Import to write them."}
        </p>
      ) : (
        <ul className="list-disc space-y-0.5 pl-5 text-red-700">
          {result.errors.map((e) => <li key={e}>{e}</li>)}
        </ul>
      )}
      {result.ok && result.failed.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-red-700">
          {result.failed.map((e) => <li key={e}>{e}</li>)}
        </ul>
      )}
      {result.warnings.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-amber-700">
          {result.warnings.map((w) => <li key={w}>{w}</li>)}
        </ul>
      )}
    </div>
  );
}
