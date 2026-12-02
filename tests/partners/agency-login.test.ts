/**
 * Agency login (owner, 2 Dec 2026: "bouw de eigen login voor het bureau").
 * People at an agency sign in with a normal admin account that is linked to
 * the partner, and see only their own agency's earnings, read-only.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const actions = read("app/admin/platform/partners/actions.ts");
const client = read("app/admin/platform/partners/_components/PartnerDetailClient.tsx");

describe("data", () => {
  it("migration 201 links admin users to partners, RLS on", () => {
    const sql = read("supabase/migrations/20240101000201_partner_users.sql");
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.partner_users/);
    assert.match(sql, /REFERENCES public\.partners\(id\) ON DELETE CASCADE/);
    assert.match(sql, /PRIMARY KEY \(partner_id, admin_user_id\)/);
    assert.match(sql, /ALTER TABLE public\.partner_users ENABLE ROW LEVEL SECURITY/);
  });

  it("membership lookup never throws and treats a missing table as no agency", () => {
    const src = read("lib/partners/partner-membership.ts");
    assert.match(src, /import "server-only"/);
    assert.match(src, /if \(error\) return \[\]/);
    assert.match(src, /catch \{\s*return \[\];/);
  });
});

describe("what an agency can see", () => {
  it("only the partners linked to the signed-in user, loaded without admin data", () => {
    const fn = actions.slice(actions.indexOf("export async function fetchMyPartnerEarningsAction"), actions.indexOf("async function loadPartnerDetail"));
    assert.match(fn, /getPartnerIdsForUser\(session\.sub\)/);
    assert.match(fn, /loadPartnerDetail\(id, false\)/);
    assert.match(fn, /d\.partner\.active/);
  });

  it("the agency view gets no list of other tenants or users", () => {
    assert.match(actions, /availableTenants: forAdmin\s*\?/);
    assert.match(actions, /forAdmin \? await loadPartnerUsers\(partnerId\) : \{ users: \[\], availableUsers: \[\]/);
    assert.match(actions, /forAdmin \? db\(\)\.from\("partner_tenants"\)\.select\("tenant_id"\) : Promise\.resolve/);
  });

  it("the admin page still needs a platform admin; granting access too", () => {
    const detail = actions.slice(actions.indexOf("export async function fetchPartnerDetailAction"));
    assert.match(detail.slice(0, 200), /requireSuperAdminAction\(\)/);
    for (const fn of ["linkPartnerUserAction", "unlinkPartnerUserAction"]) {
      const body = actions.slice(actions.indexOf(`export async function ${fn}`));
      assert.match(body.slice(0, 300), /await guardWrite\(\)/, fn);
    }
  });

  it("agency mode hides every control that changes something", () => {
    for (const part of ["<LinkTenantForm", "<UnlinkButton", "<PayoutForm", "<PartnerLogins", "<PartnerForm"]) {
      const at = client.indexOf(part, client.indexOf("export function PartnerDetailClient"));
      assert.ok(at > 0, part);
      // The control, or the cell it sits in, is only rendered when admin is true.
      assert.match(client.slice(Math.max(0, at - 70), at), /\{admin && (<td[^>]*>)?\s*$/, part);
    }
  });
});

describe("getting there", () => {
  it("/admin/partner sends platform admins to Platform › Partners and renders the agency mode", () => {
    const page = read("app/admin/partner/page.tsx");
    assert.match(page, /if \(isSuperAdmin\(session\)\) redirect\("\/admin\/platform\/partners"\)/);
    assert.match(page, /mode="agency"/);
  });

  it("the menu shows Agency for agency logins only", () => {
    const nav = read("components/admin/AdminNav.tsx");
    assert.match(nav, /partnerPortal && !isSuperAdmin && \(/);
    assert.match(nav, /href="\/admin\/partner"/);
    assert.match(read("app/admin/layout.tsx"), /partnerPortal=\{partnerPortal\}/);
  });

  it("someone with only an agency login lands on their earnings", () => {
    assert.match(read("app/admin/page.tsx"), /tenants\.length === 0 && partners\.length > 0\) redirect\("\/admin\/partner"\)/);
  });
});
