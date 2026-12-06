
import { useState } from "react";
import { api, parseApiErrors } from "../api";
import { useAuth } from "../auth";

const REASONS = [
  { value: "damaged", label: "Item damaged" },
  { value: "not_as_described", label: "Not as described" },
  { value: "not_returned", label: "Item not returned" },
  { value: "other", label: "Other" },
];

export default function DisputeForm({ booking, onSubmitted }) {
  const { token } = useAuth();

  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("damaged");
  const [description, setDescription] = useState("");
  const [evidence, setEvidence] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const today = new Date().toISOString().slice(0, 10);

  const canReport =
    ["pending", "confirmed"].includes(booking.status) &&
    !booking.dispute_open &&
    today >= booking.start_date;

  if (!canReport) return null;

  async function submitDispute(event) {
    event.preventDefault();

    if (busy) return;

    if (description.trim().length < 10) {
      setError("Please write at least 10 characters.");
      return;
    }

    if (description.trim().length > 2000) {
      setError("Description must not exceed 2000 characters.");
      return;
    }

    if (evidence && evidence.size > 5 * 1024 * 1024) {
      setError("Photo must be 5 MB or smaller.");
      return;
    }

    setBusy(true);
    setError("");

    try {
      const formData = new FormData();
      formData.append("reason", reason);
      formData.append("description", description.trim());

      if (evidence) {
        formData.append("evidence", evidence);
      }

      await api(`/api/bookings/${booking.id}/dispute/`, {
        method: "POST",
        token,
        body: formData,
      });

      setOpen(false);
      onSubmitted?.();
    } catch (err) {
      const parsed = parseApiErrors(err.data);
      const details = [
        ...parsed.form,
        ...Object.values(parsed.fields),
      ].filter(Boolean);

      setError(
        err.data
          ? details.join(" ")
          : err.message || "Could not submit dispute."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rn-dispute-wrapper">
      <button
        type="button"
        className="rn-report-button"
        onClick={() => setOpen(value => !value)}
        disabled={busy}
      >
        {open ? "Close form" : "Report a Problem"}
      </button>

      {open && (
        <form
          className="rn-dispute-form"
          onSubmit={submitDispute}
        >
          <div className="rn-dispute-form-header">
            <h3>Report a Problem</h3>
            <p>
              Tell us what happened during your rental.
            </p>
          </div>

          <label htmlFor={`reason-${booking.id}`}>
            Reason for dispute
          </label>

          <select
            id={`reason-${booking.id}`}
            value={reason}
            onChange={event => setReason(event.target.value)}
            disabled={busy}
          >
            {REASONS.map(option => (
              <option
                key={option.value}
                value={option.value}
              >
                {option.label}
              </option>
            ))}
          </select>

          <label htmlFor={`description-${booking.id}`}>
            Describe the issue
          </label>

          <textarea
            id={`description-${booking.id}`}
            value={description}
            onChange={event => setDescription(event.target.value)}
            placeholder="Describe what happened..."
            rows={4}
            maxLength={2000}
            required
            disabled={busy}
          />

          <span className="rn-dispute-char-count">
            {description.length} / 2000 characters
          </span>

          <label htmlFor={`evidence-${booking.id}`}>
            Evidence photo (optional)
          </label>

          <input
            id={`evidence-${booking.id}`}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            onChange={event => {
              setEvidence(event.target.files?.[0] || null);
            }}
          />

          {evidence && (
            <p className="rn-dispute-file">
              Selected: {evidence.name}
            </p>
          )}

          <p className="rn-dispute-notice">
            Your demo payment hold will remain active
            while the dispute is being reviewed.
          </p>

          {error && (
            <p className="alert" role="alert">{error}</p>
          )}

          <button
            type="submit"
            className="rn-dispute-submit"
            disabled={busy}
          >
            {busy ? "Submitting..." : "Submit Dispute"}
          </button>
        </form>
      )}
    </div>
  );
}
