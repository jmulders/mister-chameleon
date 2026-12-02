"use server";

/**
 * Platform — Partners (agency commission).
 *
 * An agency brings in and supports tenants and earns a percentage of every
 * paid subscription invoice of those tenants (see lib/partners/commission.ts).
 * Super-admin only. Payouts are recorded by hand; nothing moves money.
 *
 * The tables come from migration 200. Until it has run, reads return
 * `setupMissing: true` so the pages can say so instead of failing.
 */

import { revalidatePath } from "next/cache";
import { getRequiredAdminSession, isSuperAdmin } from "@/lib/admin-auth/authorization";
import { requireAdminAction, requireSuperAdminAction } from "@/lib/admin-auth/action-guard";
import { listAdminUsers } from "@/data/admin-auth";
import { getPartnerIdsForUser } from "@/lib/partners/partner-membership";
import { getDb } from "@/data/db";
import { getAllTenants } from "@/tenant/tenant-store";
import {
  computePartnerCommission, DEFAULT_COMMISSION_BP, yearlyRunRateCents,
  type ClientCommission, type CommissionInvoice, type PartnerCommission, type PartnerLink,
} from "@/lib/partners/commission";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function db(): any { return getDb() as any; }

type Result = { ok: true } | { ok: false; error: string };

export interface Partner {
  id:           string;
  name:         string;
  contactEmail: string | null;
  cocNumber:    string | null;
  vatNumber:    string | null;
  payoutNotes:  string | null;
  commissionBp: number;
  active:       boolean;
  createdAt:    string;
}

export interface PartnerClient extends ClientCommission {
  tenantName:   string;
  plan:         string | null;
  planStatus:   string | null;
  /** True when the link has its own rate instead of the partner default. */
  ownRate:      boolean;
  billingCycle: string | null;
  /** Commission per year at the current subscription (see yearlyRunRateCents). */
  runRateYearCents: number;
}

export interface PartnerPayout { id: string; amountCents: number; note: string | null; paidAt: string }

export interface PartnerSummary extends Partner {
  clientCount: number;
  commission:  Omit<PartnerCommission, "clients">;
}

export interface PartnersOverview { setupMissing: boolean; partners: PartnerSummary[] }

/** An admin user who can open the agency's own earnings page. */
export interface PartnerUser { id: string; email: string; name: string; role: string; lastLoginAt: string | null; active: boolean }

export interface PartnerDetail {
  setupMissing:     boolean;
  partner:          Partner | null;
  clients:          PartnerClient[];
  payouts:          PartnerPayout[];
  commission:       Omit<PartnerCommission, "clients">;
  /** Sum of the clients' runRateYearCents. */
  runRateYearCents: number;
  /** Tenants that are not linked to any partner yet (platform admins only). */
  availableTenants: { tenantId: string; name: string }[];
  /** Agency logins (platform admins only). */
  users:            PartnerUser[];
  /** Admin users that can still be given an agency login (platform admins only). */
  availableUsers:   { id: string; email: string; name: string }[];
  /** False when migration 201 (agency logins) has not run yet. */
  loginsAvailable:  boolean;
}

interface PartnerDbRow {
  id: string; name: string; contact_email: string | null; coc_number: string | null; vat_number: string | null;
  payout_notes: string | null; commission_bp: number; active: boolean; created_at: string;
}
interface LinkDbRow { tenant_id: string; partner_id: string; commission_bp: number | null; since: string }
interface InvoiceDbRow { tenant_id: string; kind: string; net_cents: number; issued_at: string; paid_at: string | null }
interface PayoutDbRow { id: string; partner_id: string; amount_cents: number; note: string | null; paid_at: string }

const EMPTY_COMMISSION = { earnedCents: 0, earnedLast30Cents: 0, earnedThisYearCents: 0, earnedLast12mCents: 0, expectedCents: 0, paidOutCents: 0, outstandingCents: 0 };

function toPartner(r: PartnerDbRow): Partner {
  return {
    id: r.id, name: r.name, contactEmail: r.contact_email, cocNumber: r.coc_number, vatNumber: r.vat_number,
    payoutNotes: r.payout_notes, commissionBp: Number(r.commission_bp), active: r.active !== false, createdAt: r.created_at,
  };
}

/** A missing relation means migration 200 has not run yet. */
function isMissingTable(error: { code?: string; message?: string } | null | undefined): boolean {
  return !!error && (error.code === "42P01" || /does not exist|schema cache/i.test(error.message ?? ""));
}

async function guardWrite(): Promise<Result> {
  await requireSuperAdminAction();
  const session = await getRequiredAdminSession();
  if (!isSuperAdmin(session)) return { ok: false, error: "Only platform admins can manage partners." };
  return { ok: true };
}

function clean(v: unknown, max = 200): string | null {
  const s = typeof v === "string" ? v.trim().slice(0, max) : "";
  return s ? s : null;
}

function validBp(bp: unknown): bp is number {
  return typeof bp === "number" && Number.isInteger(bp) && bp >= 0 && bp <= 10000;
}

async function loadInvoices(tenantIds: string[]): Promise<CommissionInvoice[]> {
  if (tenantIds.length === 0) return [];
  const { data } = await db()
    .from("invoices")
    .select("tenant_id, kind, net_cents, issued_at, paid_at")
    .in("tenant_id", tenantIds)
    .eq("kind", "subscription");
  return ((data ?? []) as InvoiceDbRow[]).map((r) => ({
    tenantId: r.tenant_id, kind: r.kind, netCents: Number(r.net_cents) || 0, issuedAt: r.issued_at, paidAt: r.paid_at,
  }));
}

function stripClients(c: PartnerCommission): Omit<PartnerCommission, "clients"> {
  const { clients: _clients, ...rest } = c;
  void _clients;
  return rest;
}

export async function fetchPartnersOverviewAction(): Promise<PartnersOverview> {
  await requireSuperAdminAction();

  const { data: partners, error } = await db().from("partners").select("*").order("name");
  if (error) return { setupMissing: isMissingTable(error), partners: [] };
  const { data: links } = await db().from("partner_tenants").select("tenant_id, partner_id, commission_bp, since");
  const { data: payouts } = await db().from("partner_payouts").select("partner_id, amount_cents");
  const allLinks = (links ?? []) as LinkDbRow[];
  const invoices = await loadInvoices(allLinks.map((l) => l.tenant_id));

  return {
    setupMissing: false,
    partners: ((partners ?? []) as PartnerDbRow[]).map((row) => {
      const p = toPartner(row);
      const own: PartnerLink[] = allLinks
        .filter((l) => l.partner_id === p.id)
        .map((l) => ({ tenantId: l.tenant_id, commissionBp: l.commission_bp, since: l.since }));
      const paid = ((payouts ?? []) as { partner_id: string; amount_cents: number }[])
        .filter((x) => x.partner_id === p.id).map((x) => Number(x.amount_cents) || 0);
      return { ...p, clientCount: own.length, commission: stripClients(computePartnerCommission(own, p.commissionBp, invoices, paid)) };
    }),
  };
}

export async function fetchPartnerDetailAction(partnerId: string): Promise<PartnerDetail> {
  await requireSuperAdminAction();
  return loadPartnerDetail(partnerId, true);
}

/**
 * The agency's own view: every partner the signed-in user is linked to, with
 * earnings, tenants and payouts. Nothing about other tenants or other users.
 */
export async function fetchMyPartnerEarningsAction(): Promise<PartnerDetail[]> {
  const session = await requireAdminAction();
  const ids = await getPartnerIdsForUser(session.sub);
  const details = await Promise.all(ids.map((id) => loadPartnerDetail(id, false)));
  return details.filter((d) => d.partner && d.partner.active);
}

async function loadPartnerDetail(partnerId: string, forAdmin: boolean): Promise<PartnerDetail> {
  const empty: PartnerDetail = {
    setupMissing: false, partner: null, clients: [], payouts: [], commission: EMPTY_COMMISSION, runRateYearCents: 0,
    availableTenants: [], users: [], availableUsers: [], loginsAvailable: false,
  };
  const { data: row, error } = await db().from("partners").select("*").eq("id", partnerId).maybeSingle();
  if (error) return { ...empty, setupMissing: isMissingTable(error) };
  if (!row) return empty;
  const partner = toPartner(row as PartnerDbRow);

  const [{ data: links }, { data: allLinks }, { data: payouts }, tenants] = await Promise.all([
    db().from("partner_tenants").select("tenant_id, partner_id, commission_bp, since").eq("partner_id", partnerId).order("since"),
    forAdmin ? db().from("partner_tenants").select("tenant_id") : Promise.resolve({ data: [] }),
    db().from("partner_payouts").select("id, partner_id, amount_cents, note, paid_at").eq("partner_id", partnerId).order("paid_at", { ascending: false }),
    getAllTenants(),
  ]);
  const own = (links ?? []) as LinkDbRow[];
  const tenantIds = own.map((l) => l.tenant_id);
  const invoices = await loadInvoices(tenantIds);
  const { data: subs } = tenantIds.length
    ? await db().from("subscriptions").select("tenant_id, plan, status, billing_cycle").in("tenant_id", tenantIds)
    : { data: [] };

  const payoutRows = (payouts ?? []) as PayoutDbRow[];
  const commission = computePartnerCommission(
    own.map((l) => ({ tenantId: l.tenant_id, commissionBp: l.commission_bp, since: l.since })),
    partner.commissionBp,
    invoices,
    payoutRows.map((p) => Number(p.amount_cents) || 0),
  );

  const nameOf = new Map(tenants.map((t) => [t.tenantId, t.name ?? t.tenantId]));
  const subOf = new Map(((subs ?? []) as { tenant_id: string; plan: string | null; status: string | null; billing_cycle: string | null }[]).map((s) => [s.tenant_id, s]));
  const linked = new Set(((allLinks ?? []) as { tenant_id: string }[]).map((l) => l.tenant_id));

  const clients: PartnerClient[] = commission.clients.map((c) => {
    const sub = subOf.get(c.tenantId);
    return {
      ...c,
      tenantName:   nameOf.get(c.tenantId) ?? c.tenantId,
      plan:         sub?.plan ?? null,
      planStatus:   sub?.status ?? null,
      billingCycle: sub?.billing_cycle ?? null,
      ownRate:      own.find((l) => l.tenant_id === c.tenantId)?.commission_bp != null,
      runRateYearCents: yearlyRunRateCents(invoices, c.tenantId, c.commissionBp, sub?.billing_cycle ?? null, sub?.status ?? null),
    };
  });

  return {
    setupMissing: false,
    partner,
    clients,
    runRateYearCents: clients.reduce((s, c) => s + c.runRateYearCents, 0),
    payouts: payoutRows.map((p) => ({ id: p.id, amountCents: Number(p.amount_cents) || 0, note: p.note, paidAt: p.paid_at })),
    commission: stripClients(commission),
    availableTenants: forAdmin
      ? tenants
          .filter((t) => !linked.has(t.tenantId))
          .map((t) => ({ tenantId: t.tenantId, name: t.name ?? t.tenantId }))
          .sort((a, b) => a.name.localeCompare(b.name))
      : [],
    ...(forAdmin ? await loadPartnerUsers(partnerId) : { users: [], availableUsers: [], loginsAvailable: true }),
  };
}

async function loadPartnerUsers(partnerId: string): Promise<Pick<PartnerDetail, "users" | "availableUsers" | "loginsAvailable">> {
  const { data, error } = await db().from("partner_users").select("admin_user_id").eq("partner_id", partnerId);
  if (error) return { users: [], availableUsers: [], loginsAvailable: !isMissingTable(error) };
  const ids = new Set(((data ?? []) as { admin_user_id: string }[]).map((r) => r.admin_user_id));
  const all = await listAdminUsers();
  const isPlatformAdmin = (role: string) => role === "superadmin" || role === "admin";
  return {
    loginsAvailable: true,
    users: all.filter((u) => ids.has(u.id)).map((u) => ({
      id: u.id, email: u.email, name: u.name, role: u.role, lastLoginAt: u.last_login_at, active: u.is_active,
    })),
    availableUsers: all
      .filter((u) => !ids.has(u.id) && !isPlatformAdmin(u.role) && u.is_active)
      .map((u) => ({ id: u.id, email: u.email, name: u.name }))
      .sort((a, b) => a.email.localeCompare(b.email)),
  };
}

export interface PartnerInput {
  name:         string;
  contactEmail?: string | null;
  cocNumber?:    string | null;
  vatNumber?:    string | null;
  payoutNotes?:  string | null;
  commissionBp:  number;
  active?:       boolean;
}

export async function createPartnerAction(input: PartnerInput): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const g = await guardWrite(); if (!g.ok) return g;
  const name = clean(input.name, 120);
  if (!name) return { ok: false, error: "Give the partner a name." };
  const bp = input.commissionBp ?? DEFAULT_COMMISSION_BP;
  if (!validBp(bp)) return { ok: false, error: "Commission must be between 0 and 100 percent." };
  const { data, error } = await db().from("partners").insert({
    name, contact_email: clean(input.contactEmail), coc_number: clean(input.cocNumber, 40),
    vat_number: clean(input.vatNumber, 40), payout_notes: clean(input.payoutNotes, 1000), commission_bp: bp,
  }).select("id").single();
  if (error) return { ok: false, error: isMissingTable(error) ? "Run migration 200 first." : "Could not create the partner." };
  revalidatePath("/admin/platform/partners");
  return { ok: true, id: (data as { id: string }).id };
}

export async function updatePartnerAction(partnerId: string, input: PartnerInput): Promise<Result> {
  const g = await guardWrite(); if (!g.ok) return g;
  const name = clean(input.name, 120);
  if (!name) return { ok: false, error: "Give the partner a name." };
  if (!validBp(input.commissionBp)) return { ok: false, error: "Commission must be between 0 and 100 percent." };
  const { error } = await db().from("partners").update({
    name, contact_email: clean(input.contactEmail), coc_number: clean(input.cocNumber, 40),
    vat_number: clean(input.vatNumber, 40), payout_notes: clean(input.payoutNotes, 1000),
    commission_bp: input.commissionBp, active: input.active !== false, updated_at: new Date().toISOString(),
  }).eq("id", partnerId);
  if (error) return { ok: false, error: "Could not save the partner." };
  revalidatePath("/admin/platform/partners");
  revalidatePath(`/admin/platform/partners/${partnerId}`);
  return { ok: true };
}

export async function linkTenantAction(partnerId: string, tenantId: string, commissionBp: number | null, since: string): Promise<Result> {
  const g = await guardWrite(); if (!g.ok) return g;
  const t = clean(tenantId, 100);
  if (!t) return { ok: false, error: "Pick a tenant." };
  if (commissionBp !== null && !validBp(commissionBp)) return { ok: false, error: "Commission must be between 0 and 100 percent." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(since)) return { ok: false, error: "Pick a start date." };
  const { data: existing } = await db().from("partner_tenants").select("partner_id").eq("tenant_id", t).maybeSingle();
  if (existing && (existing as { partner_id: string }).partner_id !== partnerId) {
    return { ok: false, error: "This tenant already belongs to another partner. Remove it there first." };
  }
  const { error } = await db().from("partner_tenants").upsert(
    { tenant_id: t, partner_id: partnerId, commission_bp: commissionBp, since },
    { onConflict: "tenant_id" },
  );
  if (error) return { ok: false, error: "Could not link the tenant." };
  revalidatePath(`/admin/platform/partners/${partnerId}`);
  revalidatePath("/admin/platform/partners");
  return { ok: true };
}

export async function unlinkTenantAction(partnerId: string, tenantId: string): Promise<Result> {
  const g = await guardWrite(); if (!g.ok) return g;
  const { error } = await db().from("partner_tenants").delete().eq("tenant_id", tenantId).eq("partner_id", partnerId);
  if (error) return { ok: false, error: "Could not remove the tenant." };
  revalidatePath(`/admin/platform/partners/${partnerId}`);
  revalidatePath("/admin/platform/partners");
  return { ok: true };
}

export async function recordPartnerPayoutAction(partnerId: string, amountCents: number, note: string | null): Promise<Result> {
  const g = await guardWrite(); if (!g.ok) return g;
  const cents = Math.round(Number(amountCents));
  if (!Number.isFinite(cents) || cents <= 0) return { ok: false, error: "Enter a payout amount above zero." };
  const { error } = await db().from("partner_payouts").insert({
    partner_id: partnerId, amount_cents: cents, note: clean(note, 500), paid_at: new Date().toISOString(),
  });
  if (error) return { ok: false, error: "Could not record the payout." };
  revalidatePath(`/admin/platform/partners/${partnerId}`);
  revalidatePath("/admin/platform/partners");
  return { ok: true };
}

export async function linkPartnerUserAction(partnerId: string, userId: string): Promise<Result> {
  const g = await guardWrite(); if (!g.ok) return g;
  if (!clean(userId, 64)) return { ok: false, error: "Pick a user." };
  const { error } = await db().from("partner_users").upsert(
    { partner_id: partnerId, admin_user_id: userId },
    { onConflict: "partner_id,admin_user_id", ignoreDuplicates: true },
  );
  if (error) return { ok: false, error: isMissingTable(error) ? "Run migration 201 first." : "Could not give this user access." };
  revalidatePath(`/admin/platform/partners/${partnerId}`);
  return { ok: true };
}

export async function unlinkPartnerUserAction(partnerId: string, userId: string): Promise<Result> {
  const g = await guardWrite(); if (!g.ok) return g;
  const { error } = await db().from("partner_users").delete().eq("partner_id", partnerId).eq("admin_user_id", userId);
  if (error) return { ok: false, error: "Could not remove this user's access." };
  revalidatePath(`/admin/platform/partners/${partnerId}`);
  return { ok: true };
}
