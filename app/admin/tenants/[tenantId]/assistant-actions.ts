"use server";

/**
 * Server actions behind the assistant panel: load the conversation, and act on
 * a proposal (Uitvoeren / Annuleren / Terugdraaien).
 *
 * Executing re-checks everything at click time: the user's access to the
 * tenant, that the proposal belongs to this tenant and is still open, and that
 * the live rules still equal the rules the proposal was made on. Then it saves
 * through saveTenantRulesAction, with that action's own access check and
 * validateStoredConfig. The assistant itself never gets here.
 */

import { revalidatePath } from "next/cache";
import { requireTenantAction } from "@/lib/admin-auth/action-guard";
import { assistantEnabledFor, getAssistantRuntimeConfig } from "@/ai/config";
import { saveTenantRulesAction } from "./rules/actions";
import { loadLiveRules } from "@/ai/assistant/service";
import { configFromSnapshot, gateExecute, gateUndo } from "@/ai/assistant/proposals";
import {
  getAction,
  getConversation,
  latestConversation,
  listActions,
  loadMessages,
  transitionAction,
  conversationExpired,
} from "@/ai/assistant/store";
import { toChatBubbles, toProposalView, type ChatBubble, type ProposalView } from "@/ai/assistant/views";

export interface AssistantState {
  enabled:        boolean;
  conversationId: string | null;
  bubbles:        ChatBubble[];
  proposals:      ProposalView[];
}

/** The user's latest open conversation on this tenant (or an empty one). */
export async function loadAssistantAction(tenantId: string): Promise<AssistantState> {
  const session = await requireTenantAction(tenantId);
  const enabled = assistantEnabledFor(getAssistantRuntimeConfig(), tenantId);
  if (!enabled) return { enabled, conversationId: null, bubbles: [], proposals: [] };

  const conv = await latestConversation(tenantId, session.sub);
  if (!conv) return { enabled, conversationId: null, bubbles: [], proposals: [] };
  const [messages, actions] = await Promise.all([loadMessages(conv.id), listActions(conv.id)]);
  return { enabled, conversationId: conv.id, bubbles: toChatBubbles(messages), proposals: actions.map(toProposalView) };
}

export type ProposalActionResult = { ok: true; proposal: ProposalView } | { ok: false; error: string; proposal?: ProposalView };

async function loadOwnedAction(tenantId: string, actionId: string, userId: string, superAdmin: boolean) {
  const action = await getAction(actionId);
  if (!action || action.tenant_id !== tenantId) return null;
  // A tenant admin acts only on proposals from their own conversations.
  if (!superAdmin && action.conversation_id) {
    const conv = await getConversation(action.conversation_id);
    if (!conv || conv.user_id !== userId || conversationExpired(conv)) return null;
  }
  return action;
}

async function view(actionId: string): Promise<ProposalView | undefined> {
  const a = await getAction(actionId);
  return a ? toProposalView(a) : undefined;
}

function isSuper(role: string): boolean {
  return role === "superadmin" || role === "admin";
}

export async function executeProposalAction(tenantId: string, actionId: string): Promise<ProposalActionResult> {
  const session = await requireTenantAction(tenantId);
  const action  = await loadOwnedAction(tenantId, actionId, session.sub, isSuper(session.role));
  if (!action) return { ok: false, error: "Dit voorstel bestaat niet (meer)." };
  if (action.status !== "proposed") return { ok: false, error: "Dit voorstel is al verwerkt.", proposal: toProposalView(action) };

  const live = await loadLiveRules(tenantId);
  const gate = gateExecute(live.snapshot, action.before, action.after);
  if (!gate.ok) {
    await transitionAction(actionId, "proposed", "rejected", session.sub, gate.error);
    return { ok: false, error: gate.error, proposal: await view(actionId) };
  }

  // Claim first, so a double click cannot save twice.
  if (!(await transitionAction(actionId, "proposed", "executed", session.sub))) {
    return { ok: false, error: "Dit voorstel is al verwerkt.", proposal: await view(actionId) };
  }
  const saved = await saveTenantRulesAction(tenantId, configFromSnapshot(gate.save));
  if (!saved.ok) {
    const error = `Opslaan lukte niet: ${saved.error}${"fieldErrors" in saved && saved.fieldErrors?.length ? ` (${saved.fieldErrors.join("; ")})` : ""}`;
    await transitionAction(actionId, "executed", "rejected", session.sub, error);
    return { ok: false, error, proposal: await view(actionId) };
  }
  revalidatePath(`/admin/tenants/${tenantId}/rules`);
  return { ok: true, proposal: (await view(actionId))! };
}

export async function cancelProposalAction(tenantId: string, actionId: string): Promise<ProposalActionResult> {
  const session = await requireTenantAction(tenantId);
  const action  = await loadOwnedAction(tenantId, actionId, session.sub, isSuper(session.role));
  if (!action) return { ok: false, error: "Dit voorstel bestaat niet (meer)." };
  if (!(await transitionAction(actionId, "proposed", "cancelled", session.sub))) {
    return { ok: false, error: "Dit voorstel is al verwerkt.", proposal: toProposalView(action) };
  }
  return { ok: true, proposal: (await view(actionId))! };
}

export async function undoProposalAction(tenantId: string, actionId: string): Promise<ProposalActionResult> {
  const session = await requireTenantAction(tenantId);
  const action  = await loadOwnedAction(tenantId, actionId, session.sub, isSuper(session.role));
  if (!action) return { ok: false, error: "Dit voorstel bestaat niet (meer)." };
  if (action.status !== "executed") return { ok: false, error: "Alleen een uitgevoerd voorstel kan terug.", proposal: toProposalView(action) };

  const live = await loadLiveRules(tenantId);
  const gate = gateUndo(live.snapshot, action.before, action.after);
  if (!gate.ok) return { ok: false, error: gate.error, proposal: toProposalView(action) };

  if (!(await transitionAction(actionId, "executed", "undone", session.sub))) {
    return { ok: false, error: "Dit voorstel is al teruggedraaid.", proposal: await view(actionId) };
  }
  const saved = await saveTenantRulesAction(tenantId, configFromSnapshot(gate.save));
  if (!saved.ok) {
    // Put it back to executed: the rules were not changed.
    await transitionAction(actionId, "undone", "executed", session.sub, `Terugdraaien lukte niet: ${saved.error}`);
    return { ok: false, error: `Terugdraaien lukte niet: ${saved.error}`, proposal: await view(actionId) };
  }
  revalidatePath(`/admin/tenants/${tenantId}/rules`);
  return { ok: true, proposal: (await view(actionId))! };
}
