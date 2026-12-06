
import { useEffect, useState } from "react";
import { api } from "../api";
import { useAuth } from "../auth";

const REASON_LABELS = {
  damaged: "Item damaged",
  not_as_described: "Not as described",
  not_returned: "Item not returned",
  other: "Other",
};

const RESOLUTION_LABELS = {
  release: "Demo payment released",
  refund: "Demo payment cancelled",
};

export default function DisputeDetails({ booking, revision }) {
  const { token } = useAuth();

  const [dispute, setDispute] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    setLoading(true);
    setDispute(null);
    setError("");

    api(`/api/bookings/${booking.id}/dispute/`, { token })
      .then(result => {
        if (active) setDispute(result);
      })
      .catch(err => {
        if (!active) return;

        // A booking without a dispute is normal.
        if (err.status !== 404) {
          setError("Could not load dispute details.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [booking.id, token, revision]);

  if (loading) return null;

  if (error) {
    return <p className="alert" role="alert">{error}</p>;
  }

  if (!dispute) return null;

  const resolved = dispute.status === "resolved";

  return (
    <section className="rn-dispute-details">
      <div className="rn-dispute-details-header">
        <h3>Dispute Details</h3>

        <span
          className={`rn-dispute-badge ${
            resolved ? "resolved" : "open"
          }`}
        >
          {resolved ? "✓ Resolved" : "Open"}
        </span>
      </div>

      <div className="rn-dispute-detail-row">
        <span>Reason</span>
        <strong>
          {REASON_LABELS[dispute.reason] || dispute.reason}
        </strong>
      </div>

      <div className="rn-dispute-description">
        <span>Description</span>
        <p>{dispute.description}</p>
      </div>

      {dispute.evidence && (
        <div className="rn-dispute-evidence">
          <span>Evidence Photo</span>
          <a
            href={dispute.evidence}
            target="_blank"
            rel="noopener noreferrer"
          >
            <img
              src={dispute.evidence}
              alt="Dispute evidence"
              loading="lazy"
            />
          </a>
        </div>
      )}

      {resolved ? (
        <div className="rn-dispute-resolution">
          <h4>Resolution</h4>

          <p>
            <strong>
              {RESOLUTION_LABELS[dispute.resolution] ||
                dispute.resolution}
            </strong>
          </p>

          {dispute.resolution_note && (
            <p>{dispute.resolution_note}</p>
          )}

          {dispute.resolved_at && (
            <small>
              Resolved on{" "}
              {new Date(dispute.resolved_at).toLocaleDateString(
                "en-US",
                { year: "numeric", month: "short", day: "numeric" }
              )}
            </small>
          )}
        </div>
      ) : (
        <p className="rn-dispute-pending">
          This dispute is awaiting admin review.
          The demo payment hold remains active.
        </p>
      )}
    </section>
  );
}
