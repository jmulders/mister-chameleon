"use client";

/**
 * SiteDesignTokensEditor
 *
 * Edits the SITE-WIDE default design tokens (design.defaultTokens) — the central
 * design-token system. One grouped editor for all curated tokens; whatever you
 * set here is emitted as CSS custom properties at the page root, so EVERY content
 * block and adaptive/context slot inherits it automatically — no per-component
 * assignment needed. Per-block token sets remain available as optional overrides.
 *
 * Saved in one shot via saveDefaultTokensAction. Includes colour pickers, a
 * "Start from a token set" convenience, and JSON import/export.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { BlockTokenSet, CuratedBlockTokens } from "@/design-system/theme/block-token-set";
import { BLOCK_TOKEN_GROUPS, VALID_SURFACE_ROLES, type BlockTokenGroup } from "@/design-system/theme/block-token-set";
import { EXAMPLE_SITE_DESIGN_TOKENS } from "@/design-system/theme/block-token-set-examples";
import { detectTokenPayloadKind, wrongBoxMessage } from "@/design-system/theme/token-import-detect";
import { saveDefaultTokensAction } from "@/app/admin/tenants/[tenantId]/actions";

const SURFACE_OPTIONS = ["", ...VALID_SURFACE_ROLES] as const;

function isColorish(v: string): boolean {
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim());
}

export interface SiteDesignTokensEditorProps {
  tenantId: string;
  initialTokens?: CuratedBlockTokens;
  /** Existing named sets — offered as a starting point ("Start from …"). */
  tokenSets?: readonly BlockTokenSet[];
}

export function SiteDesignTokensEditor({ tenantId, initialTokens, tokenSets }: SiteDesignTokensEditorProps) {
  const router = useRouter();
  const [tokens, setTokens] = useState<Record<string, string>>(() => ({ ...(initialTokens ?? {}) } as Record<string, string>));
  const [pending, startTransition] = useTransition();
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [showJson, setShowJson] = useState(false);
  const [jsonText, setJsonText] = useState("");

  function updateToken(field: string, value: string) {
    setTokens((prev) => {
      const next = { ...prev };
      if (value.trim()) next[field] = value;
      else delete next[field];
      return next;
    });
    setMsg(null);
  }

  function startFromSet(key: string) {
    const set = tokenSets?.find((s) => s.key === key);
    if (!set) return;
    setTokens({ ...(set.tokens as Record<string, string>) });
    setMsg({ text: `Loaded tokens from "${set.name}". Review and Save to apply site-wide.`, ok: true });
  }

  function loadExample() {
    setTokens({ ...(EXAMPLE_SITE_DESIGN_TOKENS as Record<string, string>) });
    setMsg({ text: "Loaded “Aurora Purple Gold” tokens into the editor. Review and Save to apply site-wide.", ok: true });
  }

  function clearAll() {
    setTokens({});
    setMsg({ text: "Cleared. Save to remove the site default (blocks fall back to the preset).", ok: true });
  }

  function applyImportedText(text: string, source: string) {
    try {
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        const hint = wrongBoxMessage(detectTokenPayloadKind(parsed), "tokens");
        throw new Error(hint ?? "JSON must be a single tokens object: { primary: \"#…\", … }.");
      }
      // Reject grouped presets pasted here (they need the preset import path).
      const kind = detectTokenPayloadKind(parsed);
      if (kind === "preset") {
        throw new Error(
          "This looks like a grouped theme preset (a theme plus color/typography groups). " +
          "Import it on the Customize tab (Import theme preset or Token sets). " +
          "This box expects a single flat tokens object: { \"primary\": \"#...\", ... }.",
        );
      }
      setTokens({ ...(parsed as Record<string, string>) });
      setShowJson(false);
      setMsg({ text: `Imported tokens from ${source}. Review and Save to apply.`, ok: true });
    } catch (e) {
      setMsg({ text: `Import failed: ${e instanceof Error ? e.message : String(e)}`, ok: false });
    }
  }
  function importFromFile(file: File | null | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => applyImportedText(String(reader.result ?? ""), file.name);
    reader.onerror = () => setMsg({ text: "Could not read the file.", ok: false });
    reader.readAsText(file);
  }

  function save() {
    setMsg(null);
    startTransition(async () => {
      const r = await saveDefaultTokensAction(tenantId, tokens);
      if (r.ok) {
        setMsg({ text: "Saved. Every block uses these values now.", ok: true });
        router.refresh();
      } else {
        setMsg({ text: r.errors.join(" "), ok: false });
      }
    });
  }

  const [typeGroup, setTypeGroup] = useState<string>(TYPE_GROUPS[0]?.title ?? "");
  const countSet = (group: BlockTokenGroup) => group.fields.filter((f) => (tokens[f.key] ?? "") !== "").length;

  const renderFields = (group: BlockTokenGroup) => (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", gap: "0.625rem", marginTop: "0.625rem" }}>
      {group.fields.map((f) => {
        const raw = tokens[f.key] ?? "";
        return (
          <label key={f.key} style={{ display: "flex", flexDirection: "column", gap: "0.2rem" }}>
            <span style={{ fontSize: "0.6875rem", color: "#6b7280" }}>{f.label}</span>
            {f.kind === "surface" ? (
              <select value={raw} onChange={(e) => updateToken(f.key, e.target.value)} style={inputStyle}>
                {SURFACE_OPTIONS.map((o) => <option key={o} value={o}>{o === "" ? "Follow the theme" : o}</option>)}
              </select>
            ) : f.kind === "color" ? (
              <div style={{ display: "flex", gap: "0.375rem", alignItems: "center" }}>
                <input type="color" value={isColorish(raw) ? raw : "#ffffff"}
                  onChange={(e) => updateToken(f.key, e.target.value)}
                  aria-label={`${f.label} colour`}
                  style={{ width: "34px", height: "30px", padding: 0, border: "1px solid #d1d5db", borderRadius: "4px", cursor: "pointer", flexShrink: 0 }} />
                <input value={raw} onChange={(e) => updateToken(f.key, e.target.value)}
                  placeholder="theme"
                  style={{ ...inputStyle, fontFamily: "ui-monospace, monospace" }} />
              </div>
            ) : (
              <input value={raw} onChange={(e) => updateToken(f.key, e.target.value)}
                placeholder={f.placeholder ?? "theme"} style={inputStyle} />
            )}
          </label>
        );
      })}
    </div>
  );

  const fieldCount = Object.keys(tokens).length;
  const dirty      = stableJson(tokens) !== stableJson((initialTokens ?? {}) as Record<string, string>);

  return (
    <div>
      {/* One bar: how much is set, unsaved changes, Save, and everything else
          (example, start from a set, JSON, clear) in one menu. */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", marginBottom: "0.75rem", alignItems: "center" }}>
        <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "#374151" }}>
          {fieldCount > 0 ? `${fieldCount} value${fieldCount === 1 ? "" : "s"} set` : "Nothing set: every block follows the theme"}
        </span>
        {dirty && <span data-testid="tokens-dirty" style={{ fontSize: "0.75rem", color: "#b45309", fontWeight: 600 }}>Unsaved changes</span>}
        <div style={{ flex: 1 }} />
        <details style={{ position: "relative" }}>
          <summary style={{ ...btnStyle("ghost"), listStyle: "none", display: "inline-block" }}>More ▾</summary>
          <div style={{
            position: "absolute", right: 0, zIndex: 20, marginTop: 4, minWidth: 240, padding: 6, borderRadius: 8,
            border: "1px solid #e5e7eb", background: "#fff", boxShadow: "0 8px 24px rgba(0,0,0,.08)",
            display: "flex", flexDirection: "column", gap: 4,
          }}>
            <button type="button" onClick={loadExample} style={menuItem}>Load the example (Aurora Purple Gold)</button>
            {tokenSets && tokenSets.length > 0 && (
              <select
                defaultValue=""
                onChange={(e) => { if (e.target.value) startFromSet(e.target.value); e.currentTarget.value = ""; }}
                style={{ ...inputStyle, fontSize: "0.75rem" }}
                title="Start from an existing variation"
              >
                <option value="">Start from a variation…</option>
                {tokenSets.map((s) => <option key={s.key} value={s.key}>{s.name || s.key}</option>)}
              </select>
            )}
            <button type="button" onClick={() => { setJsonText(JSON.stringify(tokens, null, 2)); setShowJson((v) => !v); }} style={menuItem}>
              {showJson ? "Hide JSON" : "Import or export as JSON"}
            </button>
            <label style={{ ...menuItem, display: "block" }}>
              Import a JSON file
              <input type="file" accept="application/json,.json" style={{ display: "none" }}
                onChange={(e) => { importFromFile(e.target.files?.[0]); e.currentTarget.value = ""; }} />
            </label>
            {fieldCount > 0 && <button type="button" onClick={clearAll} style={{ ...menuItem, color: "#b91c1c" }}>Clear all values</button>}
          </div>
        </details>
        <button type="button" onClick={save} disabled={pending} style={btnStyle("save", pending)}>
          {pending ? "Saving…" : "Save"}
        </button>
      </div>

      {msg && (
        <p style={{ fontSize: "0.8125rem", margin: "0 0 1rem", color: msg.ok ? "#15803d" : "#b91c1c", fontWeight: 500 }}>
          {msg.text}
        </p>
      )}

      {/* JSON panel */}
      {showJson && (
        <div style={{ marginBottom: "1rem" }}>
          <div style={{ fontSize: "0.75rem", color: "#6b7280", marginBottom: "0.4rem" }}>
            One flat object, for example{" "}
            <code style={{ fontFamily: "ui-monospace, monospace" }}>{"{ \"primary\": \"#6d28d9\", \"fontBody\": \"Inter\" }"}</code>.
            Variations for single blocks (a list) go in part 2; a full theme preset goes on the Customize tab.
          </div>
          <textarea
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            spellCheck={false}
            rows={12}
            style={{ width: "100%", fontFamily: "ui-monospace, monospace", fontSize: "0.75rem", padding: "0.75rem", border: "1px solid #e5e7eb", borderRadius: "0.5rem" }}
          />
          <button type="button" onClick={() => applyImportedText(jsonText, "text")} style={{ ...btnStyle("ghost"), marginTop: "0.5rem" }}>
            Apply imported JSON
          </button>
        </div>
      )}

      {/* 1. Colours and shapes every block shares: one fold per group, the
          common ones open, each with how many values it has. */}
      <h5 style={subhead}>Colours and shapes</h5>
      <p style={subtext}>Shared by every block: background, text, the brand colour, buttons, cards and corners.</p>
      <div style={{ border: "1px solid #e5e7eb", borderRadius: "0.625rem" }}>
        {BASIC_GROUPS.map((group, gi) => {
          const setCount = countSet(group);
          return (
            <details
              key={group.title}
              open={OPEN_GROUPS.has(group.title.toLowerCase())}
              style={{ borderTop: gi === 0 ? "none" : "1px solid #f3f4f6", padding: "0.625rem 1rem" }}
            >
              <summary style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: 8, listStyle: "none" }}>
                <span style={{ ...labelText, color: "#374151" }}>{group.title}</span>
                <span style={{ fontSize: "0.6875rem", color: setCount > 0 ? "#4338ca" : "#9ca3af" }}>
                  {setCount > 0 ? `${setCount} of ${group.fields.length} set` : `${group.fields.length} fields`}
                </span>
                {group.fields.filter((f) => f.kind === "color" && isColorish(tokens[f.key] ?? "")).slice(0, 6).map((f) => (
                  <span key={f.key} aria-hidden style={{ width: 12, height: 12, borderRadius: 3, background: tokens[f.key], border: "1px solid rgba(0,0,0,.1)" }} />
                ))}
              </summary>
              {renderFields(group)}
            </details>
          );
        })}
      </div>

      {/* 2. What only one kind of block uses: pick the block, see its fields
          (owner, 12 Dec 2026: one long list was hard to use). */}
      <h5 style={{ ...subhead, marginTop: "1.75rem" }}>Per block type</h5>
      <p style={subtext}>Colours for one kind of block. An empty field uses the colours above.</p>
      <div role="tablist" aria-label="Block type" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: "0.75rem" }}>
        {TYPE_GROUPS.map((g) => {
          const on = g.title === typeGroup;
          const n  = countSet(g);
          return (
            <button
              key={g.title}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setTypeGroup(g.title)}
              style={{
                padding: "0.375rem 0.75rem", borderRadius: 999, fontSize: "0.8125rem", cursor: "pointer",
                border: `1px solid ${on ? "#a5b4fc" : "#e5e7eb"}`, background: on ? "#eef2ff" : "#fff",
                color: on ? "#4338ca" : "#4b5563", fontWeight: on ? 600 : 500,
              }}
            >
              {TYPE_LABELS[g.title] ?? g.title}{n > 0 ? ` · ${n}` : ""}
            </button>
          );
        })}
      </div>
      {TYPE_GROUPS.filter((g) => g.title === typeGroup).map((g) => (
        <div key={g.title} role="tabpanel" style={{ border: "1px solid #e5e7eb", borderRadius: "0.625rem", padding: "0.25rem 1rem 0.875rem" }}>
          {renderFields(g)}
        </div>
      ))}

      {/* 3. Fonts belong to Typography; this editor no longer shows them, so
          there is one place for them (the values are kept in step on save). */}
      <p style={{ ...subtext, marginTop: "1.25rem" }}>
        Fonts are set on <a href="?tab=typography" style={{ color: "#4f46e5", fontWeight: 600 }}>Typography</a>.
        {(tokens.headingFont || tokens.fontSans) && (
          <> Now: {tokens.headingFont && <>headings {fontName(tokens.headingFont)}</>}{tokens.headingFont && tokens.fontSans && ", "}{tokens.fontSans && <>text {fontName(tokens.fontSans)}</>}.</>
        )}
      </p>
    </div>
  );
}

/** Key order does not count as a change. */
function stableJson(o: Record<string, string>): string {
  return JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));
}

/** Groups open on arrival: the ones people change most. */
const OPEN_GROUPS = new Set(["primary / accent", "text", "buttons"]);

/** Groups for one kind of block: shown one at a time, as tabs. */
const TYPE_GROUP_TITLES = new Set(["hero", "proof / testimonials", "feature grid", "cta section", "forms"]);
const TYPE_LABELS: Record<string, string> = { "Proof / testimonials": "Proof", "CTA section": "CTA" };
/** Fonts live on Design › Typography. */
const FONT_GROUP_TITLE = "typography";

const TYPE_GROUPS  = BLOCK_TOKEN_GROUPS.filter((g) => TYPE_GROUP_TITLES.has(g.title.toLowerCase()));
const BASIC_GROUPS = BLOCK_TOKEN_GROUPS.filter((g) => !TYPE_GROUP_TITLES.has(g.title.toLowerCase()) && g.title.toLowerCase() !== FONT_GROUP_TITLE);

/** "'Sora', system-ui, sans-serif" → "Sora". */
function fontName(stack: string): string {
  return (stack.split(",")[0] ?? stack).replace(/['"]/g, "").trim();
}

const subhead: React.CSSProperties = { fontSize: "0.8125rem", fontWeight: 700, color: "#111827", margin: "0 0 0.125rem" };
const subtext: React.CSSProperties = { fontSize: "0.75rem", color: "#6b7280", margin: "0 0 0.625rem" };

const menuItem: React.CSSProperties = {
  textAlign: "left", fontSize: "0.75rem", padding: "0.4rem 0.5rem", borderRadius: 6,
  border: 0, background: "transparent", color: "#374151", cursor: "pointer",
};

// ── Inline styles ───────────────────────────────────────────────────────────────

const labelText: React.CSSProperties = { fontSize: "0.6875rem", fontWeight: 600, color: "#6b7280", textTransform: "uppercase", letterSpacing: "0.04em" };
const inputStyle: React.CSSProperties = {
  padding: "0.375rem 0.5rem", fontSize: "0.8125rem", border: "1px solid #d1d5db",
  borderRadius: "0.375rem", background: "#fff", color: "#111827", width: "100%", boxSizing: "border-box",
};

function btnStyle(kind: "primary" | "ghost" | "save" | "danger", disabled = false): React.CSSProperties {
  const base: React.CSSProperties = {
    padding: "0.375rem 0.75rem", fontSize: "0.75rem", fontWeight: 600, borderRadius: "0.375rem",
    cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.6 : 1, transition: "all 0.12s ease",
    border: "1px solid transparent",
  };
  switch (kind) {
    case "primary": return { ...base, background: "#7c3aed", color: "#fff" };
    case "save":    return { ...base, background: "#2563eb", color: "#fff" };
    case "danger":  return { ...base, background: "#fff", color: "#b91c1c", border: "1px solid #fecaca" };
    case "ghost":   return { ...base, background: "#fff", color: "#374151", border: "1px solid #d1d5db" };
  }
}
