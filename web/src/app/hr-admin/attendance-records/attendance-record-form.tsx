"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useActionFeedback } from "@/components/patterns/action-feedback-provider";
import { rememberActionSuccess } from "@/components/patterns/action-feedback-receipt";
import { mutationErrorMessage } from "@/lib/ui/api-error-message";
import { attendanceInputToUtc } from "@/lib/ui/attendance-date-time";

import { FormSection } from "@/components/patterns/form-section";
import type {
  HrAdminAttendanceOperationOptions,
  HrAdminAttendanceRecordWriteInput,
} from "@/lib/types";

type Props = {
  initialValue: HrAdminAttendanceRecordWriteInput;
  options: HrAdminAttendanceOperationOptions;
  itemId: string;
  cancelHref?: string;
  successHref?: string;
  compact?: boolean;
  onSaved?: () => Promise<boolean> | boolean;
  onCancel?: () => void;
};


function selectOptions(items: Array<{ id: string; name: string }>) {
  return [
    <option key="blank" value="">Select an option</option>,
    ...items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>),
  ];
}

const subscribeToHydration = () => () => {};
const clientReady = () => true;
const serverNotReady = () => false;

export function AttendanceRecordForm({ initialValue, options, itemId, cancelHref, successHref = "/hr-admin/attendance-records", compact = false, onSaved, onCancel }: Props) {
  const router = useRouter();
  const [formValue, setFormValue] = useState(initialValue);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const feedback = useActionFeedback();
  const [accepted, setAccepted] = useState(false);
  const ready = useSyncExternalStore(subscribeToHydration, clientReady, serverNotReady);

  function update<Key extends keyof HrAdminAttendanceRecordWriteInput>(key: Key, value: HrAdminAttendanceRecordWriteInput[Key]) {
    setFormValue((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current || accepted) {
      return;
    }
    submittingRef.current = true;
    setError("");
    setIsSubmitting(true);
    let response: Response;
    if (!options.timezone) {
      setError("Company timezone is unavailable. Reload the page or contact HR.");
      setIsSubmitting(false);
      submittingRef.current = false;
      return;
    }
    let checkIn: string | null | undefined;
    let checkOut: string | null | undefined;
    try {
      checkIn = formValue.check_in_at === initialValue.check_in_at
        ? undefined : formValue.check_in_at ? attendanceInputToUtc(formValue.check_in_at, options.timezone) : null;
      checkOut = formValue.check_out_at === initialValue.check_out_at
        ? undefined : formValue.check_out_at ? attendanceInputToUtc(formValue.check_out_at, options.timezone) : null;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Check the company timezone and attendance times.");
      setIsSubmitting(false);
      submittingRef.current = false;
      return;
    }
    try {
      response = await fetch(`/api/hr-admin/attendance-records/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formValue,
          // Omit unchanged fields to retain the original instant and precision.
          check_in_at: checkIn,
          check_out_at: checkOut,
        }),
      });
    } catch {
      setError("Unable to reach the server. Check your connection and try again.");
      setIsSubmitting(false);
      submittingRef.current = false;
      return;
    }
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(mutationErrorMessage(payload, response.status, "Unable to save attendance record."));
      setIsSubmitting(false);
      submittingRef.current = false;
      return;
    }
    setAccepted(true);
    if (onSaved) {
      let reconciled = false;
      try { reconciled = (await onSaved()) === true; } catch { /* Accepted write remains locked. */ }
      if (reconciled) feedback?.success("Action saved.", "Attendance record updated.");
      if (!reconciled) {
        setError("The change was accepted, but the updated attendance record could not be confirmed. Do not submit it again; retry the queue read.");
        setIsSubmitting(false);
      }
      return;
    }
    rememberActionSuccess(successHref, "attendance-record", "Action saved.", "Attendance record updated.");
    router.push(successHref);
  }

  function handleCancel() {
    if (onCancel) { onCancel(); return; }
    if (cancelHref) {
      router.push(cancelHref);
      return;
    }
    router.back();
  }

  return (
    <form className={`section form-layout-modern attendance-record-form${compact ? " attendance-record-form--modal" : ""}`} onSubmit={handleSubmit}>
      <fieldset disabled={!ready} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
      <section className="form-shell-card">
        <div className="form-shell-card__header">
          <div>
            <h2>Edit attendance record</h2>
            <p className="section-copy">Adjust operational values, source assumptions, and lock state for a single day-level attendance row. Times use {options.timezone || "the company timezone"}.</p>
          </div>
          <div className="form-shell-card__meta">
            <span className="queue-summary-chip"><strong>{formValue.status}</strong> status</span>
            <span className="queue-summary-chip"><strong>{formValue.source}</strong> source</span>
          </div>
        </div>

        <div className="form-shell-card__grid">
          <FormSection title="Attendance interpretation" description="Update the row status, source, shift linkage, and timing details used in downstream attendance logic.">
            <div className="form-grid">
              <label className="form-field"><span className="muted">Status</span><select className="input-control" value={formValue.status} onChange={(e) => update("status", e.target.value)}>{options.attendance_statuses.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
              <label className="form-field"><span className="muted">Source</span><select className="input-control" value={formValue.source} onChange={(e) => update("source", e.target.value)}>{options.attendance_sources.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
              <label className="form-field"><span className="muted">Shift</span><select className="input-control" value={formValue.shift_id ?? ""} onChange={(e) => update("shift_id", e.target.value || null)}>{selectOptions(options.shifts)}</select></label>
              <label className="form-field"><span className="muted">Check in</span><input className="input-control" type="datetime-local" value={formValue.check_in_at ?? ""} onChange={(e) => update("check_in_at", e.target.value || null)} /></label>
              <label className="form-field"><span className="muted">Check out</span><input className="input-control" type="datetime-local" value={formValue.check_out_at ?? ""} onChange={(e) => update("check_out_at", e.target.value || null)} /></label>
              <label className="form-field"><span className="muted">Work duration hours</span><input className="input-control" value={formValue.work_duration_hours} onChange={(e) => update("work_duration_hours", e.target.value)} /></label>
              <label className="form-field"><span className="muted">Overtime hours</span><input className="input-control" value={formValue.overtime_hours} onChange={(e) => update("overtime_hours", e.target.value)} /></label>
              <label className="form-field"><span className="muted">Late minutes</span><input className="input-control" type="number" value={formValue.late_minutes} onChange={(e) => update("late_minutes", Number(e.target.value))} /></label>
              <label className="form-field"><span className="muted">Early exit minutes</span><input className="input-control" type="number" value={formValue.early_exit_minutes} onChange={(e) => update("early_exit_minutes", Number(e.target.value))} /></label>
              <label className="form-field workspace-field--full"><span className="muted">Notes</span><textarea className="input-control" rows={4} value={formValue.notes} onChange={(e) => update("notes", e.target.value)} /></label>
            </div>
          </FormSection>

          <FormSection title="Operational state" description="These switches control whether the row is considered regularized and whether further edits should be blocked.">
            <div className="toggle-field-list">
              <label className="toggle-field"><div><strong>Marked as regularized</strong><p className="section-copy">Keep the record aligned with the correction workflow outcome.</p></div><input checked={formValue.is_regularized} onChange={(e) => update("is_regularized", e.target.checked)} type="checkbox" /></label>
              <label className="toggle-field"><div><strong>Lock record</strong><p className="section-copy">Prevent additional edits when the row should be treated as finalized.</p></div><input checked={formValue.is_locked} onChange={(e) => update("is_locked", e.target.checked)} type="checkbox" /></label>
            </div>
          </FormSection>
        </div>
        {error ? <div className="notice notice--error" role="alert"><strong>Save failed.</strong><span className="muted">{error}</span></div> : null}
        <div className="form-actions-bar">
          <span className="muted">Changes go straight back into the attendance record queue and affect downstream review state immediately.</span>
          <div className="form-actions-bar__buttons">
            <button className="button button--primary" disabled={isSubmitting || accepted} type="submit">{isSubmitting ? "Saving..." : "Save attendance record"}</button>
            <button className="button button--secondary" onClick={handleCancel} type="button">Cancel</button>
          </div>
        </div>
      </section>
      </fieldset>
    </form>
  );
}
