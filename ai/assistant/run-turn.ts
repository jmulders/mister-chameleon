/**
 * One question to the admin assistant: the tool loop.
 *
 *   user message → model → (tools → model)* → answer
 *
 * The full conversation is replayed unchanged on every call, thinking blocks
 * included: the API checks that replayed thinking belongs to this
 * conversation, so we never edit or drop earlier turns. Every message is
 * persisted as it was sent or received.
 *
 * Pure over its dependencies, so the loop is tested without a network.
 */

import type Anthropic from "@anthropic-ai/sdk";
import { ASSISTANT_MAX_ROUNDS } from "./limits";
import type { ToolOutcome } from "./tools";

export interface TurnUsage {
  input:      number;
  output:     number;
  cacheRead:  number;
  cacheWrite: number;
}

export interface TurnDeps {
  /** One model call (the route wraps messages.stream(...).finalMessage()). */
  callModel:  (messages: Anthropic.MessageParam[]) => Promise<Anthropic.Message>;
  runTool:    (name: string, input: unknown) => Promise<ToolOutcome>;
  /** Persist one message exactly as it goes into the conversation. */
  persist:    (m: { role: "user" | "assistant"; content: Anthropic.MessageParam["content"]; usage?: TurnUsage; isAnswer?: boolean }) => Promise<void>;
  maxRounds?: number;
}

export type TurnResult =
  | { ok: true;  reply: string; proposalIds: string[]; usage: TurnUsage; stopReason: string }
  | { ok: false; error: string; proposalIds: string[]; usage: TurnUsage };

function usageOf(m: Anthropic.Message): TurnUsage {
  const u = m.usage as Anthropic.Usage;
  return {
    input:      u.input_tokens ?? 0,
    output:     u.output_tokens ?? 0,
    cacheRead:  u.cache_read_input_tokens ?? 0,
    cacheWrite: u.cache_creation_input_tokens ?? 0,
  };
}

function add(a: TurnUsage, b: TurnUsage): TurnUsage {
  return { input: a.input + b.input, output: a.output + b.output, cacheRead: a.cacheRead + b.cacheRead, cacheWrite: a.cacheWrite + b.cacheWrite };
}

export function textOf(content: Anthropic.Message["content"]): string {
  return content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n\n")
    .trim();
}

export async function runAssistantTurn(
  history:  Anthropic.MessageParam[],
  userText: string,
  deps:     TurnDeps,
): Promise<TurnResult> {
  const messages: Anthropic.MessageParam[] = [...history];
  const proposalIds: string[] = [];
  let usage: TurnUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

  const userMsg: Anthropic.MessageParam = { role: "user", content: userText };
  messages.push(userMsg);
  await deps.persist({ role: "user", content: userMsg.content });

  const maxRounds = deps.maxRounds ?? ASSISTANT_MAX_ROUNDS;
  for (let round = 0; round < maxRounds; round++) {
    const res = await deps.callModel(messages);
    const u   = usageOf(res);
    usage     = add(usage, u);

    // Always append and persist the full content, unchanged.
    messages.push({ role: "assistant", content: res.content });
    const isLastRound = res.stop_reason !== "tool_use" || round === maxRounds - 1;
    await deps.persist({ role: "assistant", content: res.content, usage: u, isAnswer: isLastRound });

    if (res.stop_reason === "refusal") {
      return { ok: false, error: "De assistent kan hier niet op antwoorden. Probeer het anders te vragen.", proposalIds, usage };
    }
    if (res.stop_reason !== "tool_use") {
      const reply = textOf(res.content);
      return {
        ok: true,
        reply: reply || (res.stop_reason === "max_tokens" ? "Het antwoord werd te lang en is afgebroken. Vraag het iets korter." : ""),
        proposalIds,
        usage,
        stopReason: res.stop_reason ?? "end_turn",
      };
    }

    // Run every tool call of this message and answer them in ONE user message.
    const calls = res.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const call of calls) {
      const outcome = await deps.runTool(call.name, call.input);
      if (outcome.proposalId) proposalIds.push(outcome.proposalId);
      results.push({ type: "tool_result", tool_use_id: call.id, content: outcome.content, ...(outcome.isError ? { is_error: true } : {}) });
    }
    // Persisted even on the last round, so the stored conversation never ends
    // on a tool_use without its tool_result (the next question would 400).
    const toolMsg: Anthropic.MessageParam = { role: "user", content: results };
    messages.push(toolMsg);
    await deps.persist({ role: "user", content: results });
  }

  return {
    ok: true,
    reply: "Ik heb te veel stappen nodig voor deze vraag. Kun je hem kleiner maken?",
    proposalIds,
    usage,
    stopReason: "max_rounds",
  };
}
