/**
 * What the admin panel gets to see of the assistant: the conversation as text
 * bubbles and the proposals as cards. Never the raw rules snapshots or the
 * model's thinking. Pure; safe to import types from in client components.
 */

import type Anthropic from "@anthropic-ai/sdk";
import type { ActionRow, ActionStatus } from "./store";

export interface ProposalView {
  id:        string;
  kind:      string;
  status:    ActionStatus;
  summary:   string;
  /** The rule as it was and as it would be (rule_change), or the new rule (rule_add). */
  before:    unknown;
  after:     unknown;
  /** Executing also saves the editor's starting rules (nothing was saved yet). */
  savesSeed: boolean;
  error:     string | null;
  createdAt: string;
}

export function toProposalView(a: ActionRow): ProposalView {
  const d = (a.detail ?? {}) as Record<string, unknown>;
  return {
    id:        a.id,
    kind:      a.kind,
    status:    a.status,
    summary:   a.summary,
    before:    a.kind === "rule_change" ? d.before ?? null : null,
    after:     a.kind === "rule_change" ? d.after ?? null : d.rule ?? null,
    savesSeed: d.savesSeed === true,
    error:     a.error,
    createdAt: a.created_at,
  };
}

export interface ChatBubble {
  role: "user" | "assistant";
  text: string;
}

const PREAMBLE = /^\[Context from the platform\][^\n]*\n\n/;

/**
 * The stored conversation as bubbles: the user's own questions and the
 * assistant's text. Tool calls, tool results and thinking are left out.
 */
export function toChatBubbles(messages: Anthropic.MessageParam[]): ChatBubble[] {
  const out: ChatBubble[] = [];
  for (const m of messages) {
    if (m.role === "user") {
      if (typeof m.content === "string") out.push({ role: "user", text: m.content.replace(PREAMBLE, "") });
      continue; // a tool_result message
    }
    const blocks = Array.isArray(m.content) ? m.content : [];
    const text = blocks
      .filter((b): b is Anthropic.TextBlockParam => (b as { type?: string }).type === "text")
      .map((b) => b.text)
      .join("\n\n")
      .trim();
    if (text) out.push({ role: "assistant", text });
  }
  return out;
}
