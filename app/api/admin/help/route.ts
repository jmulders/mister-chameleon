/**
 * GET /api/admin/help?id=<section>
 *
 * One section of the customer manual (docs/handleiding.md) for the "?" help
 * panel in the tenant admin. Any signed-in admin may read it: the manual is
 * the same for every tenant and holds no tenant data.
 */
import { NextResponse, type NextRequest } from "next/server";
import { guardSessionRoute } from "@/lib/admin-auth/route-guard";
import { readManual } from "@/lib/help/read-manual";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const guard = await guardSessionRoute();
  if (!guard.ok) return guard.response;

  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(id)) {
    return NextResponse.json({ error: "Invalid section" }, { status: 400 });
  }
  const manual = readManual();
  if (!manual) {
    return NextResponse.json({ error: "Manual unavailable" }, { status: 503 });
  }
  const section = manual.parsed.byId.get(id);
  if (!section) {
    return NextResponse.json({ error: "Unknown section" }, { status: 404 });
  }
  return NextResponse.json(
    { id: section.id, title: section.title, markdown: section.markdown },
    { headers: { "Cache-Control": "private, max-age=300" } },
  );
}
