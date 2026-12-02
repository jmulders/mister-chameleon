/**
 * POST /api/admin/assistant
 *
 * One question to the admin AI assistant (docs/design/ai-assistent.md).
 *
 * Request (JSON):  { tenantId: string, conversationId?: string, message: string }
 * Response (JSON): { ok: true, conversationId, reply, proposals: Proposal[] }
 *                  { ok: false, error }  with 400 / 401 / 402 / 403 / 404 / 502
 *
 * Auth: a signed-in admin with access to the tenant (superadmin, or a tenant
 * admin assigned to it). The assistant only reads and proposes; executing a
 * proposal is a separate server action with its own checks.
 */

import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { isSuperAdmin } from "@/lib/admin-auth/authorization";
import { guardTenantRoute } from "@/lib/admin-auth/route-guard";
import { assistantEnabledFor, getAssistantRuntimeConfig } from "@/ai/config";
import { getTenantById } from "@/tenant/server";
import { planAnswer, includedAnswersFor } from "@/ai/assistant/limits";
import { runAssistantTurn } from "@/ai/assistant/run-turn";
import { runAssistantTool } from "@/ai/assistant/tools";
import { tenantPreamble } from "@/ai/assistant/prompt";
import {
  buildToolContext,
  chargeAnswer,
  makeModelCaller,
  walletBlocked,
} from "@/ai/assistant/service";
import {
  conversationExpired,
  createConversation,
  getConversation,
  insertMessage,
  listActions,
  loadMessages,
  monthUsage,
  recordAnswerBilling,
  touchConversation,
} from "@/ai/assistant/store";
import { toProposalView } from "@/ai/assistant/views";
import { logger } from "@/lib/logger";

export const dynamic     = "force-dynamic";
export const runtime     = "nodejs";
export const maxDuration = 120;

const MAX_MESSAGE_LENGTH = 4000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(status: number, error: string): NextResponse {
  return NextResponse.json({ ok: false, error }, { status });
}

/** Same-origin JSON only: a cookie-authenticated POST must not come from another site. */
function sameOrigin(req: NextRequest): boolean {
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) return false;
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === req.nextUrl.host;
  } catch {
    return false;
  }
}

/** What failed, without secrets: the API's status and message, or the error's own message. */
function describeError(err: unknown): { kind: string; status?: number; message: string } {
  if (err instanceof Anthropic.APIError) {
    return { kind: err.constructor.name, ...(typeof err.status === "number" ? { status: err.status } : {}), message: String(err.message).slice(0, 500) };
  }
  if (err instanceof Error) return { kind: err.name || "Error", message: err.message.slice(0, 500) };
  return { kind: "Error", message: String(err).slice(0, 500) };
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  if (!sameOrigin(req)) return fail(403, "Ongeldig verzoek.");

  let body: { tenantId?: unknown; conversationId?: unknown; message?: unknown };
  try {
    body = await req.json();
  } catch {
    return fail(400, "Ongeldige JSON.");
  }
  const tenantId = typeof body.tenantId === "string" ? body.tenantId : "";
  const message  = typeof body.message === "string" ? body.message.trim() : "";
  const convId   = typeof body.conversationId === "string" && UUID.test(body.conversationId) ? body.conversationId : null;
  if (!tenantId) return fail(400, "tenantId ontbreekt.");
  if (!message) return fail(400, "Typ een vraag.");
  if (message.length > MAX_MESSAGE_LENGTH) return fail(400, `Een vraag mag hoogstens ${MAX_MESSAGE_LENGTH} tekens zijn.`);

  // Signed in, and a superadmin or a tenant admin assigned to this tenant.
  const guard = await guardTenantRoute(tenantId);
  if (!guard.ok) return guard.response;
  const session = guard.session;

  if (!assistantEnabledFor(getAssistantRuntimeConfig(), tenantId)) return fail(404, "De assistent staat niet aan voor deze tenant.");

  const tenant     = await getTenantById(tenantId);
  if (!tenant) return fail(404, "Tenant niet gevonden.");
  const superAdmin = isSuperAdmin(session);

  // ── Can this answer be given, and how is it paid? ──────────────────────────
  const month = superAdmin ? { answers: 0, credits: 0 } : await monthUsage(tenantId);
  const needsWallet = !superAdmin && month.answers >= includedAnswersFor(tenant.packageKey);
  const plan = planAnswer({
    superAdmin,
    packageKey:    tenant.packageKey,
    month,
    walletBlocked: needsWallet ? await walletBlocked(tenantId) : false,
  });
  if (!plan.allowed) return fail(402, plan.message);

  // ── Conversation ────────────────────────────────────────────────────────────
  let conversationId = convId;
  if (conversationId) {
    const conv = await getConversation(conversationId);
    if (!conv || conv.tenant_id !== tenantId || conv.user_id !== session.sub || conversationExpired(conv)) {
      conversationId = null; // someone else's, another tenant's or too old: start fresh
    }
  }
  if (!conversationId) conversationId = await createConversation(tenantId, session.sub);
  const cid = conversationId;

  const history  = await loadMessages(cid);
  const userText = history.length === 0 ? `${tenantPreamble(tenantId, tenant.name ?? null)}\n\n${message}` : message;

  const toolCtx = buildToolContext({ tenantId, conversationId: cid, userId: session.sub });
  let result;
  try {
    const callModel = makeModelCaller();
    result = await runAssistantTurn(history, userText, {
      callModel,
      runTool: (name, input) => runAssistantTool(name, input, toolCtx),
      persist: (m) => insertMessage({ conversationId: cid, tenantId, role: m.role, content: m.content, usage: m.usage, isAnswer: m.isAnswer }),
    });
  } catch (err) {
    const detail = describeError(err);
    logger.error("[assistant] turn failed", { tenantId, conversationId: cid, ...detail });
    // A super admin sees what went wrong; a customer gets the plain message.
    return NextResponse.json({
      ok:             false,
      error:          "De assistent is even niet bereikbaar. Probeer het zo nog eens.",
      conversationId: cid,
      ...(superAdmin ? { detail: `${detail.kind}${detail.status ? ` ${detail.status}` : ""}: ${detail.message}` } : {}),
    }, { status: 502 });
  }
  await touchConversation(cid);

  // ── Billing: only for an answer that was given, never for a super admin ────
  if (result.ok && plan.counted) {
    const charged = plan.credits > 0 ? await chargeAnswer(tenantId, plan.credits, cid) : true;
    await recordAnswerBilling(cid, true, charged ? plan.credits : 0);
  }

  const wanted    = new Set(result.proposalIds);
  const proposals = (await listActions(cid)).filter((a) => wanted.has(a.id)).map(toProposalView);

  if (!result.ok) return NextResponse.json({ ok: false, error: result.error, conversationId: cid, proposals }, { status: 200 });
  return NextResponse.json({ ok: true, conversationId: cid, reply: result.reply, proposals });
}
