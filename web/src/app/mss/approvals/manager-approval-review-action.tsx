"use client";
import { formatAttendanceDateTime } from "@/lib/ui/attendance-date-time";
import { formatWorkspaceDate } from "@/lib/ui/date-time-format";
import { focusActionTrigger } from "@/lib/ui/focus-action-trigger";


import { useState } from "react";
import { createPortal } from "react-dom";

import { ManagerDecisionPanel } from "@/app/mss/approvals/manager-decision-panel";
import { AsyncDownloadButton } from "@/components/patterns/async-download-button";
import { HrAdminActionModal } from "@/components/patterns/hr-admin-action-modal";
import type { AttendanceRegularizationItem, LeaveRequestItem } from "@/lib/types";

type Props =
  | {
      canDecide: boolean;
      item: LeaveRequestItem;
      kind: "leave";
      state: "live" | "demo";
      variant?: "primary" | "secondary" | "ghost";
      onReconcile?: () => Promise<boolean>;
    }
  | {
      canDecide: boolean;
      item: AttendanceRegularizationItem;
      timeZone: string;
      kind: "attendance";
      state: "live" | "demo";
      variant?: "primary" | "secondary" | "ghost";
      onReconcile?: () => Promise<boolean>;
    };

function formatDate(value: string | null) {
  if (!value) return "Not available";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return "Not available";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function titleCase(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (match) => match.toUpperCase());
}

function requestActionLabel(requestAction?: string) {
  return requestAction === "cancellation_request" ? "Cancellation request" : "Leave request";
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="detail-row">
      <span className="detail-label">{label}</span>
      <span className="detail-value">{value}</span>
    </div>
  );
}

function ApprovalTrack({ item }: { item: LeaveRequestItem | AttendanceRegularizationItem }) {
  const steps = item.approval_steps ?? [];
  if (!steps.length) {
    return (
      <div className="notice notice--compact">
        <strong>Approval route unavailable.</strong>
        <span className="muted">This request does not expose a workflow track yet.</span>
      </div>
    );
  }

  return (
    <ol className="leave-timeline">
      {steps.map((step) => (
        <li
          className={`leave-timeline__item leave-timeline__item--${step.status === "approved" ? "complete" : step.status === "rejected" ? "blocked" : step.is_current ? "current" : "pending"}`}
          key={`${step.level}-${step.name}`}
        >
          <span className="leave-timeline__dot" aria-hidden="true" />
          <span>
            <strong>Level {step.level}: {step.name}</strong>
            <small>{step.manager_name || "Approver not assigned"}{step.manager_email ? ` • ${step.manager_email}` : ""}</small>
            <em>{step.comment || (step.is_current ? "Waiting for this decision." : step.status.replaceAll("_", " "))}</em>
          </span>
        </li>
      ))}
    </ol>
  );
}

function LeaveEvidenceList({ item }: { item: LeaveRequestItem }) {
  const attachments = item.attachments ?? [];
  if (!attachments.length && !item.attachment_reference) {
    return (
      <div className="notice notice--compact">
        <strong>No evidence attached.</strong>
        <span className="muted">This request does not include a supporting document or reference.</span>
      </div>
    );
  }

  return (
    <div className="leave-evidence-list">
      {attachments.map((attachment) => (
        <AsyncDownloadButton
          className="leave-evidence-item"
          fileName={attachment.file_name}
          href={`/api/manager/leave-requests/${item.id}/attachments/${attachment.id}/download`}
          key={attachment.id}
        >
          <span>
            <strong>{attachment.file_name}</strong>
            <small>{attachment.label || attachment.action.replaceAll("_", " ")}</small>
          </span>
          <span className="button button--secondary">Download</span>
        </AsyncDownloadButton>
      ))}
      {!attachments.length && item.attachment_reference ? (
        <div className="leave-evidence-item leave-evidence-item--static">
          <span>
            <strong>{item.attachment_reference}</strong>
            <small>Reference only</small>
          </span>
        </div>
      ) : null}
    </div>
  );
}

function LeaveReviewModal({
  canDecide,
  item,
  onClose,
  state,
  onReconcile,
}: {
  canDecide: boolean;
  item: LeaveRequestItem;
  onClose: () => void;
  state: "live" | "demo";
  onReconcile?: () => Promise<boolean>;
}) {
  const isCancellationRequest = item.request_action === "cancellation_request";

  return (
    <HrAdminActionModal
      className="mss-approval-modal"
      closeHref="/mss/approvals"
      description="Confirm dates, reason, and policy context before deciding."
      eyebrow={requestActionLabel(item.request_action)}
      labelledBy={`mss-leave-review-${item.id}`}
      onClose={onClose}
      title="Review leave approval"
    >
          <div className="mss-approval-modal-summary">
            <article>
              <span>Employee</span>
              <strong>{item.employee_name || "Unknown"}</strong>
              <small>{item.employee_code || "No employee code"}</small>
            </article>
            <article>
              <span>Leave period</span>
              <strong>{formatDate(item.start_date)}</strong>
              <small>to {formatDate(item.end_date)}</small>
            </article>
            <article>
              <span>Units</span>
              <strong>{item.requested_units}</strong>
              <small>{titleCase(item.status)}</small>
            </article>
          </div>

          <section className="ess-modal-section">
            <h3>Request context</h3>
            <div className="detail-grid">
              <DetailRow label="Request type" value={requestActionLabel(item.request_action)} />
              <DetailRow label="Department" value={item.department || "Not mapped"} />
              <DetailRow label="Designation" value={item.designation || "Not mapped"} />
              <DetailRow label="Leave type" value={item.leave_type} />
              <DetailRow label="Date range" value={`${formatDate(item.start_date)} to ${formatDate(item.end_date)}`} />
              <DetailRow label="Applied at" value={formatDateTime(item.applied_at)} />
              <DetailRow
                label={isCancellationRequest ? "Cancellation reason" : "Employee reason"}
                value={item.reason || "No reason provided."}
              />
              {item.cancel_requires_reapproval ? (
                <DetailRow
                  label="Cancellation route"
                  value={item.cancel_approval_route ? titleCase(item.cancel_approval_route) : "Uses the original leave route"}
                />
              ) : null}
            </div>
          </section>

          <section className="ess-modal-section">
            <h3>Evidence</h3>
            <LeaveEvidenceList item={item} />
          </section>

          <section className="ess-modal-section">
            <h3>Approval track</h3>
            <ApprovalTrack item={item} />
          </section>

          <ManagerDecisionPanel
            canDecide={canDecide}
            description="Capture the manager decision after reviewing the full leave context."
            employeeReason={item.reason}
            itemId={item.id}
            kind="leave"
            onCompleted={async () => { const confirmed = await onReconcile?.(); if (confirmed !== false) onClose(); return confirmed; }}
            requestAction={item.request_action}
            state={state}
            status={item.status}
            title={isCancellationRequest ? "Cancellation decision" : "Leave decision"}
          />
    </HrAdminActionModal>
  );
}

function AttendanceReviewModal({
  canDecide,
  timeZone,
  item,
  onClose,
  state,
  onReconcile,
}: {
  canDecide: boolean;
  item: AttendanceRegularizationItem;
  timeZone: string;
  onClose: () => void;
  state: "live" | "demo";
  onReconcile?: () => Promise<boolean>;
}) {
  return (
    <HrAdminActionModal
      className="mss-approval-modal"
      closeHref="/mss/approvals"
      description="Verify the requested correction and payroll impact before deciding."
      eyebrow="Attendance regularization"
      labelledBy={`mss-attendance-review-${item.id}`}
      onClose={onClose}
      title="Review attendance approval"
    >
          <div className="mss-approval-modal-summary">
            <article>
              <span>Employee</span>
              <strong>{item.employee_name || "Unknown"}</strong>
              <small>{item.employee_code || "No employee code"}</small>
            </article>
            <article>
              <span>Attendance date</span>
              <strong>{formatWorkspaceDate(item.attendance_date, timeZone)}</strong>
              <small>{titleCase(item.status)}</small>
            </article>
            <article>
              <span>Correction</span>
              <strong>{titleCase(item.requested_status)}</strong>
              <small>from {titleCase(item.current_status)}</small>
            </article>
          </div>

          <section className="ess-modal-section">
            <h3>Correction context</h3><p className="muted">Times: {timeZone} (company timezone).</p>
            <div className="detail-grid">
              <DetailRow label="Employee" value={`${item.employee_name || "Unknown"} (${item.employee_code || "N/A"})`} />
              <DetailRow label="Attendance date" value={formatWorkspaceDate(item.attendance_date, timeZone)} />
              <DetailRow label="Current status" value={titleCase(item.current_status)} />
              <DetailRow label="Requested status" value={titleCase(item.requested_status)} />
              <DetailRow label="Actual check-in" value={formatAttendanceDateTime(item.actual_check_in_at, timeZone)} />
              <DetailRow label="Requested check-in" value={formatAttendanceDateTime(item.requested_check_in_at, timeZone)} />
              <DetailRow label="Actual check-out" value={formatAttendanceDateTime(item.actual_check_out_at, timeZone)} />
              <DetailRow label="Requested check-out" value={formatAttendanceDateTime(item.requested_check_out_at, timeZone)} />
              <DetailRow label="Applied at" value={formatAttendanceDateTime(item.applied_at, timeZone)} />
              <DetailRow label="Reason" value={item.reason || "No reason provided."} />
            </div>
          </section>

          <section className="ess-modal-section">
            <h3>Approval track</h3>
            <ApprovalTrack item={item} />
          </section>

          <ManagerDecisionPanel
            canDecide={canDecide}
            description="Approve or reject the attendance exception with a manager note."
            employeeReason={item.reason}
            itemId={item.id}
            kind="attendance"
            onCompleted={async () => { const confirmed = await onReconcile?.(); if (confirmed !== false) onClose(); return confirmed; }}
            state={state}
            status={item.status}
            title="Regularization decision"
          />
    </HrAdminActionModal>
  );
}

export function ManagerApprovalReviewAction(props: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const buttonClass = props.variant === "primary"
    ? "button button--primary"
    : props.variant === "secondary"
      ? "button button--secondary"
      : "button button--ghost";
  const modal = isOpen && typeof document !== "undefined"
    ? createPortal(
        props.kind === "leave" ? (
          <LeaveReviewModal canDecide={props.canDecide} item={props.item} onClose={() => setIsOpen(false)} onReconcile={props.onReconcile} state={props.state} />
        ) : (
          <AttendanceReviewModal timeZone={props.timeZone} canDecide={props.canDecide} item={props.item} onClose={() => setIsOpen(false)} onReconcile={props.onReconcile} state={props.state} />
        ),
        document.body,
      )
    : null;

  return (
    <>
      <button className={buttonClass} onClick={(triggerEvent) => { focusActionTrigger(triggerEvent); setIsOpen(true); }} type="button">
        Review
      </button>
      {modal}
    </>
  );
}
