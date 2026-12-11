"use client";

import { ADMIN_LOCALE, ADMIN_TIME_ZONE } from "@/lib/admin-date";
import { useState, useTransition } from "react";
import {
  saveAbmLeadAction,
  deleteAbmLeadAction,
  importAbmLeadsCsvAction,
  listAbmLeadsAction,
  listAbmLeadVisitsAction,
} from "../actions";
import type { AbmLead, AbmLeadStatus, AbmLeadVisit } from "@/lib/abm/abm-store";
import { usePagination, PaginationControls } from "@/components/admin/Pagination";

/** Compact local date-time label, e.g. "28 Jun, 14:02". */
function fmtWhen(iso: string | null): string {
  if (!iso) return "·";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "·";
  return d.toLocaleString(ADMIN_LOCALE, { timeZone: ADMIN_TIME_ZONE,
    day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  });
}

const INPUT =
  "w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200";
const LABEL = "block text-xs font-medium text-neutral-600 mb-1";

interface FormState {
  id?:          string;
  identifier:   string;
  firstName:    string;
  name:         string;
  email:        string;
  company:      string;
  role:         string;
  industry:     string;
  companySize:  string;
  linkedinUrl:  string;
  street:       string;
  postalCode:   string;
  city:         string;
  country:      string;
  targetPath:   string;
  vanityPath:   string;
  segmentHint:  string;
  status:       AbmLeadStatus;
}

const EMPTY: FormState = {
  identifier: "",
  firstName: "", name: "", email: "", company: "", role: "", industry: "", companySize: "",
  linkedinUrl: "", street: "", postalCode: "", city: "", country: "", targetPath: "/", vanityPath: "", segmentHint: "", status: "active",
};

type SetField = <K extends keyof FormState>(k: K, v: FormState[K]) => void;

function formFromLead(lead: AbmLead): FormState {
  return {
    id:          lead.id,
    identifier:  lead.identifier,
    firstName:   lead.profile.firstName   ?? "",
    name:        lead.profile.name        ?? "",
    email:       lead.profile.email       ?? "",
    company:     lead.profile.company     ?? "",
    role:        lead.profile.role        ?? "",
    industry:    lead.profile.industry    ?? "",
    companySize: lead.profile.companySize ?? "",
    linkedinUrl: lead.profile.linkedinUrl ?? "",
    street:      lead.profile.street      ?? "",
    postalCode:  lead.profile.postalCode  ?? "",
    city:        lead.profile.city        ?? "",
    country:     lead.profile.country     ?? "",
    targetPath:  lead.targetPath,
    vanityPath:  lead.vanityPath ?? "",
    segmentHint: lead.segmentHint ?? "",
    status:      lead.status,
  };
}

export interface SegmentOption {
  key:   string;
  label: string;
}

/**
 * The shared field grid, used by both the top "Add a lead" form and the inline
 * per-row edit form. Presentational only — all state lives in the parent.
 */
function LeadFields({ form, set, segments }: {
  form:     FormState;
  set:      SetField;
  segments: SegmentOption[];
}) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <div><label className={LABEL}>First name</label><input className={INPUT} value={form.firstName} onChange={(e) => set("firstName", e.target.value)} placeholder="John" /></div>
        <div><label className={LABEL}>Full name</label><input className={INPUT} value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="John Doe" /></div>
        <div><label className={LABEL}>Email <span className="text-neutral-400">(optional)</span></label><input className={INPUT} value={form.email} onChange={(e) => set("email", e.target.value)} placeholder="john@acme.com" /></div>
        <div><label className={LABEL}>Company</label><input className={INPUT} value={form.company} onChange={(e) => set("company", e.target.value)} placeholder="Acme BV" /></div>
        <div><label className={LABEL}>Role</label><input className={INPUT} value={form.role} onChange={(e) => set("role", e.target.value)} placeholder="Head of Growth" /></div>
        <div><label className={LABEL}>Industry</label><input className={INPUT} value={form.industry} onChange={(e) => set("industry", e.target.value)} placeholder="Logistics" /></div>
        <div><label className={LABEL}>Company size</label><input className={INPUT} value={form.companySize} onChange={(e) => set("companySize", e.target.value)} placeholder="51-200" /></div>
      </div>
      <div><label className={LABEL}>LinkedIn URL <span className="text-neutral-400">(optional)</span></label><input className={INPUT} value={form.linkedinUrl} onChange={(e) => set("linkedinUrl", e.target.value)} /></div>

      <div>
        <p className={LABEL}>Postal address <span className="text-neutral-400">(optional, needed for letters; usually the company address)</span></p>
        <div className="grid grid-cols-4 gap-3">
          <div className="col-span-4 sm:col-span-2"><input className={INPUT} aria-label="Street and number" value={form.street} onChange={(e) => set("street", e.target.value)} placeholder="Keizersgracht 1" /></div>
          <div className="col-span-2 sm:col-span-1"><input className={INPUT} aria-label="Postcode" value={form.postalCode} onChange={(e) => set("postalCode", e.target.value)} placeholder="1015 AA" /></div>
          <div className="col-span-2 sm:col-span-1"><input className={INPUT} aria-label="City" value={form.city} onChange={(e) => set("city", e.target.value)} placeholder="Amsterdam" /></div>
          <div className="col-span-2 sm:col-span-1"><input className={INPUT} aria-label="Country code" value={form.country} onChange={(e) => set("country", e.target.value)} placeholder="NL" /></div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div><label className={LABEL}>Target page</label><input className={INPUT} value={form.targetPath} onChange={(e) => set("targetPath", e.target.value)} placeholder="/pricing" /></div>
        <div><label className={LABEL}>Vanity path <span className="text-neutral-400">(optional)</span></label><input className={INPUT} value={form.vanityPath} onChange={(e) => set("vanityPath", e.target.value)} placeholder="/offer-for-john" /></div>
        <div>
          <label className={LABEL}>Audience segment <span className="text-neutral-400">(optional)</span></label>
          <select className={INPUT} value={form.segmentHint} onChange={(e) => set("segmentHint", e.target.value)}>
            <option value="">· None ·</option>
            {segments.map((s) => (
              <option key={s.key} value={s.key}>{s.label}</option>
            ))}
            {form.segmentHint && !segments.some((s) => s.key === form.segmentHint) && (
              <option value={form.segmentHint}>{form.segmentHint} (not in list)</option>
            )}
          </select>
        </div>
        <div>
          <label className={LABEL}>Status</label>
          <select className={INPUT} value={form.status} onChange={(e) => set("status", e.target.value as AbmLeadStatus)}>
            <option value="active">active</option>
            <option value="paused">paused</option>
            <option value="expired">expired</option>
          </select>
        </div>
      </div>
    </>
  );
}

export function AbmClient({
  tenantId,
  initialLeads,
  baseUrl,
  segments,
}: {
  tenantId:             string;
  initialLeads:         AbmLead[];
  baseUrl:              string;
  segments:             SegmentOption[];
}) {
  const [leads, setLeads]   = useState<AbmLead[]>(initialLeads);
  const [csv, setCsv]       = useState("");
  const [importTarget, setImportTarget] = useState("/");
  const [msg, setMsg]       = useState<string | null>(null);
  const [pending, start]    = useTransition();

  // ── New lead panel: closed, the fields, or a CSV import ─────────────────────
  // The list comes first, like Segments; "+ New lead" opens this panel.
  const [adding, setAdding] = useState<null | "form" | "csv">(null);
  const [addForm, setAddForm] = useState<FormState>(EMPTY);
  const addSet: SetField = (k, v) => setAddForm((f) => ({ ...f, [k]: v }));

  // ── Inline edit form (one row at a time) ────────────────────────────────────
  const [editForm, setEditForm]   = useState<FormState | null>(null);
  const [editMsg,  setEditMsg]    = useState<string | null>(null);
  const editSet: SetField = (k, v) => setEditForm((f) => (f ? { ...f, [k]: v } : f));
  const editingId = editForm?.id ?? null;

  // Per-lead visit timeline (lazy-loaded on expand; only one lead at a time).
  const [expandedId, setExpandedId]     = useState<string | null>(null);
  const [visits, setVisits]             = useState<AbmLeadVisit[]>([]);
  const [visitsLoading, setVisitsLoading] = useState(false);

  const leadsPager = usePagination(leads, 25);

  async function toggleExpand(leadId: string) {
    if (expandedId === leadId) { setExpandedId(null); return; }
    setExpandedId(leadId);
    setVisits([]);
    setVisitsLoading(true);
    try {
      const rows = await listAbmLeadVisitsAction(leadId);
      setVisits(rows);
    } finally {
      setVisitsLoading(false);
    }
  }

  function linkFor(lead: AbmLead): string {
    return `${baseUrl}/go/${lead.identifier}`;
  }

  // Open the inline editor for a lead (or close it if it's already open).
  function edit(lead: AbmLead) {
    if (editingId === lead.id) { setEditForm(null); setEditMsg(null); return; }
    setEditForm(formFromLead(lead));
    setEditMsg(null);
  }

  function cancelEdit() {
    setEditForm(null);
    setEditMsg(null);
  }

  /** Build the server-action payload from a form. */
  function payloadFrom(form: FormState) {
    return {
      id:          form.id,
      identifier:  form.identifier || undefined,
      targetPath:  form.targetPath,
      vanityPath:  form.vanityPath,
      segmentHint: form.segmentHint,
      status:      form.status,
      profile: {
        ...(form.firstName   ? { firstName:   form.firstName }   : {}),
        ...(form.name        ? { name:        form.name }        : {}),
        ...(form.email       ? { email:       form.email }       : {}),
        ...(form.company     ? { company:     form.company }     : {}),
        ...(form.role        ? { role:        form.role }        : {}),
        ...(form.industry    ? { industry:    form.industry }    : {}),
        ...(form.companySize ? { companySize: form.companySize } : {}),
        ...(form.linkedinUrl ? { linkedinUrl: form.linkedinUrl } : {}),
        ...(form.street      ? { street:      form.street }      : {}),
        ...(form.postalCode  ? { postalCode:  form.postalCode }  : {}),
        ...(form.city        ? { city:        form.city }        : {}),
        ...(form.country     ? { country:     form.country }     : {}),
      },
    };
  }

  function saveAdd() {
    start(async () => {
      const res = await saveAbmLeadAction(tenantId, payloadFrom(addForm));
      if (!res.ok) { setMsg(res.error); return; }
      setLeads((cur) => [res.lead, ...cur.filter((l) => l.id !== res.lead.id)]);
      setAddForm(EMPTY);
      setAdding(null);
      setMsg("Lead added.");
    });
  }

  function saveEdit() {
    if (!editForm) return;
    start(async () => {
      const res = await saveAbmLeadAction(tenantId, payloadFrom(editForm));
      if (!res.ok) { setEditMsg(res.error); return; }
      // Update the row in place so it stays where the user is looking.
      setLeads((cur) => cur.map((l) => (l.id === res.lead.id ? res.lead : l)));
      setEditMsg("Saved.");
    });
  }

  function remove(id: string) {
    start(async () => {
      await deleteAbmLeadAction(tenantId, id);
      setLeads((cur) => cur.filter((l) => l.id !== id));
      if (editingId === id) cancelEdit();
    });
  }

  function runImport() {
    start(async () => {
      const res = await importAbmLeadsCsvAction(tenantId, csv, importTarget);
      const fresh = await listAbmLeadsAction(tenantId);
      setLeads(fresh);
      setCsv("");
      setAdding(null);
      setMsg(`Imported ${res.created} lead(s)${res.errors.length ? ` (${res.errors.length} skipped)` : ""}.`);
    });
  }

  return (
    <div className="space-y-8">
      {/* ── Header: count, message and "+ New lead" (as on Segments) ─── */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-sm text-neutral-500">
            <span>{leads.length === 0 ? "No leads yet." : `${leads.length} lead${leads.length === 1 ? "" : "s"}`}</span>
            {msg && !adding && <span className="text-xs text-emerald-700">{msg}</span>}
          </div>
          {!adding && (
            <button
              type="button"
              onClick={() => { setAdding("form"); setMsg(null); }}
              data-tour="accounts-add"
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-brand-700"
            >
              <span>+</span>
              New lead
            </button>
          )}
        </div>

        {adding && (
          <section className="space-y-4 rounded-lg border border-neutral-200 bg-neutral-50 p-5" data-testid="abm-new-lead">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-neutral-800">New lead</p>
              <div role="tablist" aria-label="How to add" className="inline-flex rounded-lg border border-neutral-200 bg-white p-0.5 text-xs">
                {([["form", "Fill in the fields"], ["csv", "Import leads (CSV)"]] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={adding === id}
                    onClick={() => setAdding(id)}
                    className={`rounded-md px-3 py-1.5 font-medium ${adding === id ? "bg-brand-600 text-white" : "text-neutral-600 hover:text-neutral-900"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {adding === "form" ? (
              <>
                <LeadFields form={addForm} set={addSet} segments={segments} />
                <div className="flex items-center gap-3">
                  <button onClick={saveAdd} disabled={pending} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
                    {pending ? "Saving…" : "Add lead"}
                  </button>
                  <button type="button" onClick={() => setAdding(null)} className="text-sm text-neutral-500 hover:text-neutral-900">Cancel</button>
                  {msg && <span className="text-xs text-red-600">{msg}</span>}
                </div>
              </>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-neutral-500">
                  Paste any CSV with these columns: First name, Last name, Email, Company, Title,
                  Industry, Company size, Profile URL, and for letters Street, Postcode, City and
                  Country. Columns are auto-detected (comma,
                  semicolon, or tab-separated); a link is generated per row. Email is optional
                  but recommended: it&apos;s the dedup key when syncing contacts to your CRM.
                </p>
                <textarea className={`${INPUT} font-mono text-xs`} rows={5} value={csv} onChange={(e) => setCsv(e.target.value)} placeholder={"First Name,Last Name,Company,Title\nJohn,Doe,Acme BV,Head of Growth"} />
                <div className="flex items-end gap-3">
                  <div className="flex-1"><label className={LABEL}>Target page for all imported leads</label><input className={INPUT} value={importTarget} onChange={(e) => setImportTarget(e.target.value)} placeholder="/pricing" /></div>
                  <button onClick={runImport} disabled={pending || !csv.trim()} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
                    {pending ? "Importing…" : "Import"}
                  </button>
                  <button type="button" onClick={() => setAdding(null)} className="pb-2 text-sm text-neutral-500 hover:text-neutral-900">Cancel</button>
                </div>
              </div>
            )}
          </section>
        )}
      </div>

      {/* ── Leads ──────────────────────────────────────────────────── */}
      <section data-tour="accounts-list" className="space-y-2">
        {leads.length === 0 ? (
          <p className="text-sm text-neutral-500">Add a lead with + New lead: fill in the fields, or import a CSV.</p>
        ) : (
          <>
          <div className="divide-y divide-neutral-100 rounded-lg border border-neutral-200">
            {leadsPager.pageItems.map((lead) => (
              <div key={lead.id} className="px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:flex-nowrap">
                  <button
                    onClick={() => toggleExpand(lead.id)}
                    className="w-4 shrink-0 text-neutral-400 hover:text-neutral-700"
                    aria-label={expandedId === lead.id ? "Collapse activity" : "Show activity"}
                  >
                    {expandedId === lead.id ? "▾" : "▸"}
                  </button>
                  <div className="min-w-0 flex-1 max-sm:basis-[calc(100%-1.75rem)]">
                    <div className="font-medium text-neutral-900 truncate">
                      {lead.profile.name || lead.profile.firstName || lead.identifier}
                      {lead.profile.company && <span className="text-neutral-400"> · {lead.profile.company}</span>}
                    </div>
                    {/* On a phone the line wraps: truncated, the link and the visits were cut off. */}
                    <div className="text-xs text-neutral-500 sm:truncate">
                      <span className="font-mono max-sm:break-all">{linkFor(lead)}</span> → {lead.targetPath}
                      {lead.status !== "active" && <span className="ml-2 rounded bg-amber-50 px-1.5 text-amber-700">{lead.status}</span>}
                      <span className="ml-2">{lead.visitCount} visit{lead.visitCount === 1 ? "" : "s"}</span>
                      {lead.lastSeenAt
                        ? <span className="ml-2">· last seen {fmtWhen(lead.lastSeenAt)}</span>
                        : <span className="ml-2 text-neutral-400">· not visited yet</span>}
                    </div>
                  </div>
                  {/* On a phone the actions go on their own line under the name. */}
                  <div className="flex items-center gap-4 max-sm:ml-7 sm:contents">
                  <button onClick={() => navigator.clipboard?.writeText(linkFor(lead))} className="py-1 text-xs text-neutral-500 hover:text-neutral-900">Copy link</button>
                  <button
                    onClick={() => edit(lead)}
                    aria-expanded={editingId === lead.id}
                    className={`py-1 text-xs ${editingId === lead.id ? "font-semibold text-neutral-900" : "text-neutral-500 hover:text-neutral-900"}`}
                  >
                    {editingId === lead.id ? "Close" : "Edit"}
                  </button>
                  <button onClick={() => remove(lead.id)} disabled={pending} className="py-1 text-xs text-red-500 hover:text-red-700 disabled:opacity-50">Delete</button>
                  </div>
                </div>

                {/* Inline edit form, expanded directly under the row being edited. */}
                {editingId === lead.id && editForm && (
                  <div className="mt-3 rounded-md border border-neutral-200 bg-neutral-50 p-4 space-y-4">
                    <div className="text-xs font-semibold text-neutral-700">Edit lead</div>
                    <LeadFields form={editForm} set={editSet} segments={segments} />
                    <div className="flex items-center gap-3">
                      <button onClick={saveEdit} disabled={pending} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
                        {pending ? "Saving…" : "Update lead"}
                      </button>
                      <button onClick={cancelEdit} className="text-xs text-neutral-500 hover:text-neutral-800">Cancel</button>
                      {editMsg && <span className="text-xs text-neutral-500">{editMsg}</span>}
                    </div>
                  </div>
                )}

                {expandedId === lead.id && (
                  <div className="mt-2 ml-7 border-l border-neutral-100 pl-3">
                    {visitsLoading ? (
                      <p className="text-xs text-neutral-400 py-1">Loading activity…</p>
                    ) : visits.length === 0 ? (
                      <p className="text-xs text-neutral-400 py-1">No visits recorded yet.</p>
                    ) : (
                      <ul className="py-1 space-y-1">
                        {visits.map((v) => (
                          <li key={v.id} className="text-xs text-neutral-600 flex justify-between gap-3">
                            <span className="font-mono truncate">{v.path}</span>
                            <span className="shrink-0 text-neutral-400">{fmtWhen(v.visitedAt)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
          <PaginationControls {...leadsPager} label="leads" />
          </>
        )}
      </section>
    </div>
  );
}
