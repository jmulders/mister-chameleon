/**
 * /api/job-alert/unsubscribe?token=…
 *
 * GET shows a page with a button; only the POST from that button unsubscribes.
 * Mail scanners open the links in a message, so a GET that unsubscribes would
 * sign people off who never asked to. The token is random (migration 204) and
 * says nothing about the person. Unsubscribing deletes the subscription.
 */

import { NextRequest, NextResponse } from "next/server";
import { jobAlertTokenExists, unsubscribeJobAlert } from "@/lib/job-alerts/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

function page(title: string, body: string, status = 200): NextResponse {
  const html = `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>body{font-family:system-ui,sans-serif;background:#f5efe2;color:#1a171b;margin:0;display:grid;place-items:center;min-height:100vh;padding:16px}main{max-width:28rem;background:#fff;border-radius:12px;padding:32px}h1{font-size:1.4rem;margin:0 0 12px}p{line-height:1.5}button{font:inherit;background:#1a171b;color:#fff;border:0;border-radius:8px;padding:10px 18px;cursor:pointer}a{color:inherit}</style></head>
<body><main><h1>${esc(title)}</h1>${body}</main></body></html>`;
  return new NextResponse(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const token = request.nextUrl.searchParams.get("token") ?? "";
  if (!(await jobAlertTokenExists(token))) {
    return page("Je bent al afgemeld", "<p>Voor deze link staat geen job alert meer aan. Je krijgt van ons geen job alerts meer.</p>");
  }
  return page("Afmelden voor job alerts",
    `<p>Wil je geen mail meer over nieuwe vacatures?</p><form method="post"><input type="hidden" name="token" value="${esc(token)}"><button type="submit">Afmelden</button></form>`);
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const form = await request.formData().catch(() => null);
  const token = String(form?.get("token") ?? request.nextUrl.searchParams.get("token") ?? "");
  await unsubscribeJobAlert(token);
  return page("Je bent afgemeld", "<p>Je krijgt geen job alerts meer. Je e-mailadres hebben we bij de job alerts gewist.</p>");
}
