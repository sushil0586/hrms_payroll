"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { HrAdminActionModal } from "@/components/patterns/hr-admin-action-modal";
import { PaginationBar } from "@/components/patterns/pagination-bar";
import { WorkspaceFilterForm } from "@/components/patterns/workspace-filter-form";
import { ScopedResourceError, useScopedWorkspaceResource } from "@/lib/ui/use-scoped-workspace-resource";
import type { HrAdminLeavePolicyAssignmentListResponse, HrAdminPolicyWorkbenchOptions } from "@/lib/types";
import { TimeLeaveOperationsStrip } from "../time-leave-operations-strip";
import { createEmptyLeavePolicyAssignmentValue, leavePolicyAssignmentToFormValue } from "./form-values";
import { LeavePolicyAssignmentForm } from "./leave-policy-assignment-form";
import { LeavePolicyAssignmentGovernancePanel } from "./leave-policy-assignment-governance-panel";
import { LeavePolicyAssignmentImportWorkbench } from "./leave-policy-assignment-import-workbench";
import { LeavePolicyAssignmentsTable } from "./leave-policy-assignments-table";

type Query = { q: string; status: string; scope: string; risk: string; sort: string; page: number; page_size: number };
type Modal = { mode: "" | "create" | "edit"; id: string };
const subscribe = () => () => undefined;
function href(query: Query) { const p = new URLSearchParams(); if (query.q) p.set("q", query.q); for (const key of ["status", "scope", "risk"] as const) if (query[key] !== "all") p.set(key, query[key]); if (query.sort !== "policy-asc") p.set("sort", query.sort); if (query.page > 1) p.set("page", String(query.page)); if (query.page_size !== 10) p.set("page_size", String(query.page_size)); return `/hr-admin/leave-policy-assignments${p.size ? `?${p}` : ""}`; }
function readQuery(): Query { const p = new URLSearchParams(window.location.search); const page = Number(p.get("page")); const size = Number(p.get("page_size")); const sort = p.get("sort") || "policy-asc"; return { q: p.get("q") || "", status: p.get("status") || "all", scope: p.get("scope") || "all", risk: p.get("risk") || "all", sort: ["policy-asc", "policy-desc", "priority-desc", "risk"].includes(sort) ? sort : "policy-asc", page: Number.isSafeInteger(page) && page > 0 ? page : 1, page_size: [10,25,50].includes(size) ? size : 10 }; }
function readModal(): Modal { const p = new URLSearchParams(window.location.search); const id = p.get("editLeaveAssignment") || ""; return id ? { mode: "edit", id } : p.get("leaveAssignmentModal") === "create" ? { mode: "create", id: "" } : { mode: "", id: "" }; }

export function LeavePolicyAssignmentsWorkspace({ initialData, initialQuery, options, canManagePolicies, initialModal }: { initialData: HrAdminLeavePolicyAssignmentListResponse; initialQuery: Query; options: HrAdminPolicyWorkbenchOptions; canManagePolicies: boolean; initialModal: Modal }) {
  const historySearch = useSearchParams().toString();
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  const [modal, setModal] = useState(initialModal); const [draft, setDraft] = useState(initialQuery);
  const request = useCallback(async (query: Query, signal: AbortSignal) => { const p = new URLSearchParams({ q: query.q, status: query.status, scope: query.scope, risk: query.risk, page: String(query.page), page_size: String(query.page_size) }); const response = await fetch(`/api/hr-admin/leave-policy-assignments/workspace?${p}`, { cache: "no-store", signal }); const payload = await response.json().catch(() => ({})); if (!response.ok || !Array.isArray(payload.items)) throw new ScopedResourceError(typeof payload.detail === "string" ? payload.detail : "Leave assignments could not be updated.", response.status); return payload as HrAdminLeavePolicyAssignmentListResponse; }, []);
  const resource = useScopedWorkspaceResource({ initialData, initialQuery, request, historyHref: href, readHistoryQuery: readQuery, resolveQuery: (q, d) => ({ ...q, page: d.page, page_size: d.page_size }), onApplied: q => setDraft(q), fallbackError: "Leave assignments could not be updated. The last confirmed page is still shown." });
  const { query: committedQuery, load: restoreQuery } = resource;
  const restoredSearchRef = useRef(historySearch);
  useEffect(() => {
    // Next may restore a cached route after its former popstate listener is gone.
    // Reconcile the committed URL once per transition, including modal context.
    if (restoredSearchRef.current === historySearch) return;
    restoredSearchRef.current = historySearch;
    setModal(readModal());
    const restored = readQuery();
    if (JSON.stringify(restored) !== JSON.stringify(committedQuery)) {
      void restoreQuery(restored, "none", "history");
    }
  }, [historySearch, restoreQuery, committedQuery]);
  useEffect(() => { const restore = () => setModal(readModal()); window.addEventListener("popstate", restore); return () => window.removeEventListener("popstate", restore); }, []);
  const writeModal = (next: Modal) => { const url = new URL(window.location.href); url.searchParams.delete("leaveAssignmentModal"); url.searchParams.delete("editLeaveAssignment"); if (next.mode === "create") url.searchParams.set("leaveAssignmentModal", "create"); if (next.mode === "edit") url.searchParams.set("editLeaveAssignment", next.id); window.history.pushState(null, "", `${url.pathname}${url.search}`); setModal(next); };
  const reconcile = useCallback(async () => { const result = await resource.load(resource.query, "none"); if (result.ok) writeModal({ mode: "", id: "" }); return result.ok; }, [resource]);
  const apply = (event: FormEvent) => { event.preventDefault(); void resource.load({ ...draft, page: 1 }); };
  const d = resource.data; const pages = d.total_pages ?? Math.max(1, Math.ceil(d.total_count / d.page_size)); const editItem = modal.mode === "edit" ? d.items.find(item => item.id === modal.id) ?? null : null;
  const visibleItems = useMemo(() => [...d.items].sort((left, right) => {
    if (resource.query.sort === "policy-desc") return right.policy_name.localeCompare(left.policy_name) || left.id.localeCompare(right.id);
    if (resource.query.sort === "priority-desc") return right.priority - left.priority || left.policy_name.localeCompare(right.policy_name) || left.id.localeCompare(right.id);
    if (resource.query.sort === "risk") return Number(Boolean(right.has_blocking_conflict)) - Number(Boolean(left.has_blocking_conflict)) || (right.conflict_count ?? 0) - (left.conflict_count ?? 0) || left.policy_name.localeCompare(right.policy_name);
    return left.policy_name.localeCompare(right.policy_name) || left.id.localeCompare(right.id);
  }), [d.items, resource.query.sort]);
  const loadPage = (page: number) => void resource.load({ ...resource.query, page });
  return <div data-local-update-hydrated={hydrated ? "true" : "false"} aria-busy={resource.isPending || undefined}>
    {resource.error ? <div className="notice notice--warning" role="alert"><span>{resource.error}</span><button type="button" className="button button--secondary" onClick={() => void resource.load(resource.query, "none")}>Retry catalog refresh</button></div> : null}
    <details className="workspace-context-disclosure"><summary>Leave navigation and summary</summary><TimeLeaveOperationsStrip current="assignments" title="Leave assignment governance" description="Map leave policies to organization or employee scopes with visible overlap risk." primaryMetricLabel="assignments" primaryMetricValue={d.total_count} secondaryMetricLabel="blocking risks on page" secondaryMetricValue={d.items.filter(item => item.has_blocking_conflict).length} /></details>
    <section className="section"><div className="attendance-summary-strip" role="group" aria-label="Leave assignment summary"><span><strong>{d.total_count}</strong> assignments</span><span><strong>{d.items.filter(item => item.is_active).length}</strong> active on page</span><span><strong>{d.items.filter(item => (item.conflict_count ?? 0) > 0).length}</strong> overlap watch</span></div></section>
    <section className="section queue-layout">
      <section aria-label="Leave assignment filters" className="panel-card-soft attendance-queue-toolbar">
        <div className="queue-toolbar__header">
          <div><h2 className="section-heading-soft">Leave assignment catalog</h2><p className="section-copy section-copy-soft">Find policy scopes, inspect effective coverage, and review overlap risk.</p></div>
          <div className="queue-toolbar__meta"><span className="queue-summary-chip"><strong>{d.total_count}</strong> matching</span><span className="queue-summary-chip"><strong>{d.items.length}</strong> on this page</span></div>
        </div>
        <WorkspaceFilterForm action="/hr-admin/leave-policy-assignments" className="workspace-filter-form--three" label="Leave assignment filters" onSubmit={apply} updateMode="scoped">
          <label className="form-field"><span>Search</span><input className="input-control" name="q" type="search" value={draft.q} onChange={e => setDraft({ ...draft, q: e.target.value })} placeholder="Policy, leave type, employee, scope" /></label>
          <label className="form-field"><span>Status</span><select className="input-control" name="status" value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value })}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
          <label className="form-field"><span>Scope</span><select className="input-control" name="scope" value={draft.scope} onChange={e => setDraft({ ...draft, scope: e.target.value })}><option value="all">All scopes</option><option value="employee">Employee overrides</option><option value="organization">Organization scopes</option><option value="global">Global</option></select></label>
          <label className="form-field"><span>Risk</span><select className="input-control" name="risk" value={draft.risk} onChange={e => setDraft({ ...draft, risk: e.target.value })}><option value="all">All risk states</option><option value="blocking">Blocking overlap</option><option value="overlap">Any overlap</option><option value="clear">Clear</option></select></label>
          <label className="form-field"><span>Sort by</span><select className="input-control" name="sort" value={draft.sort} onChange={e => setDraft({ ...draft, sort: e.target.value })}><option value="policy-asc">Policy A-Z</option><option value="policy-desc">Policy Z-A</option><option value="priority-desc">Highest priority</option><option value="risk">Highest risk</option></select></label>
          <label className="form-field"><span>Rows</span><select className="input-control" name="page_size" value={draft.page_size} onChange={e => setDraft({ ...draft, page_size: Number(e.target.value) })}><option value="10">10</option><option value="25">25</option><option value="50">50</option></select></label>
          <div className="workspace-filter-actions"><button className="button button--primary" disabled={resource.isPending} type="submit">Apply filters</button><button className="button button--secondary" type="button" onClick={() => { const q = { q: "", status: "all", scope: "all", risk: "all", sort: "policy-asc", page: 1, page_size: 10 }; setDraft(q); void resource.load(q); }}>Clear filters</button>{canManagePolicies ? <button className="button button--primary" type="button" onClick={() => writeModal({ mode: "create", id: "" })}>Create assignment</button> : null}</div>
        </WorkspaceFilterForm>
      </section>
      <LeavePolicyAssignmentsTable assignments={visibleItems} canManagePolicies={canManagePolicies} pending={resource.isPending} onChanged={async () => { await reconcile(); }} onOpenEdit={id => writeModal({ mode: "edit", id })} />
      {d.total_count > 0 ? <div className="panel-card-soft attendance-pagination-panel"><PaginationBar navigationMode="scoped" pending={resource.isPending} firstHref={href({ ...resource.query, page: 1 })} hasNext={d.page < pages} hasPrevious={d.page > 1} lastHref={href({ ...resource.query, page: pages })} nextHref={href({ ...resource.query, page: d.page + 1 })} page={d.page} pageSize={d.page_size} previousHref={href({ ...resource.query, page: d.page - 1 })} totalCount={d.total_count} onFirst={() => loadPage(1)} onLast={() => loadPage(pages)} onNext={() => loadPage(d.page + 1)} onPrevious={() => loadPage(d.page - 1)} /></div> : null}
    </section>
    {canManagePolicies ? <details className="workspace-context-disclosure"><summary>Conflict resolution and import tools</summary><LeavePolicyAssignmentGovernancePanel leaveTypes={options.leave_types} /><LeavePolicyAssignmentImportWorkbench onCommitted={async () => { await reconcile(); }} assignments={d.items} employees={options.employees} leavePolicies={options.leave_policies} /></details> : <section className="section"><div className="notice"><strong>Read-only leave assignment view.</strong><span>Resolution previews and edits require leave policy management permission.</span></div></section>}
    {canManagePolicies && (modal.mode === "create" || editItem) ? <HrAdminActionModal closeHref="/hr-admin/leave-policy-assignments" description="Validation and conflict checks remain active." eyebrow="Leave setup" labelledBy="leave-assignment-modal-title" onClose={() => writeModal({ mode: "", id: "" })} title={modal.mode === "create" ? "Create leave assignment" : "Edit leave assignment"}>{modal.mode === "create" ? <LeavePolicyAssignmentForm initialValue={createEmptyLeavePolicyAssignmentValue()} mode="create" options={options} onCancel={() => writeModal({ mode: "", id: "" })} onSaved={reconcile} /> : editItem ? <LeavePolicyAssignmentForm initialEmployeeLabel={editItem.employee} initialValue={leavePolicyAssignmentToFormValue(editItem)} itemId={editItem.id} mode="edit" options={options} onCancel={() => writeModal({ mode: "", id: "" })} onSaved={reconcile} /> : null}</HrAdminActionModal> : null}
  </div>;
}
