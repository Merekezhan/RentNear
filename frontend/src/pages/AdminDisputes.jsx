
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, parseApiErrors } from "../api";
import { useAuth } from "../auth";

const REASONS = {
  damaged: "Item damaged",
  not_as_described: "Not as described",
  not_returned: "Item not returned",
  other: "Other",
};

function errorMessage(error) {
  if (!error.data) return error.message;

  const parsed = parseApiErrors(error.data);
  return [...parsed.form, ...Object.values(parsed.fields)]
    .filter(Boolean)
    .join(" ") || error.message;
}

export default function AdminDisputes() {
  const { user, token, loading: authLoading } = useAuth();

  const [disputes, setDisputes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notes, setNotes] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [success, setSuccess] = useState("");

  const isAdmin = user?.is_staff === true;

  useEffect(() => {
    if (!isAdmin || !token) {
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);

    api("/api/admin/disputes/", { token })
      .then(result => {
        if (active) setDisputes(result);
      })
      .catch(err => {
        if (active) setError(errorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isAdmin, token]);

  async function resolveDispute(dispute, resolution) {
    const note = (notes[dispute.id] || "").trim();

    if (note.length < 10 || note.length > 2000) {
      setError("Please write a resolution note (10–2000 characters).");
      return;
    }

    const label =
      resolution === "release"
        ? "release the demo payment"
        : "cancel the demo payment";

    if (!window.confirm(`Are you sure you want to ${label}?`)) {
      return;
    }

    setBusyId(dispute.id);
    setError("");
    setSuccess("");

    try {
      const updated = await api(
        `/api/bookings/${dispute.booking}/resolve-dispute/`,
        {
          method: "POST",
          token,
          body: {
            resolution,
            resolution_note: note,
          },
        }
      );

      setDisputes(current =>
        current.map(row =>
          row.id === dispute.id ? updated : row
        )
      );

      setSuccess(`Dispute #${dispute.id} resolved successfully.`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  if (authLoading) {
    return <p>Checking your account...</p>;
  }

  if (!isAdmin) {
    return (
      <section className="rn-admin-page">
        <h1>Access denied</h1>
        <p>This page is available to administrators only.</p>
        <Link to="/">Back to marketplace</Link>
      </section>
    );
  }

  const openCount = disputes.filter(
    dispute => dispute.status === "open"
  ).length;

  return (
    <section className="rn-admin-page">
      <div className="rn-admin-header">
        <div>
          <p className="eyebrow">RENTNEAR ADMINISTRATION</p>
          <h1>Dispute Management</h1>
          <p>Review rental disputes and demo payment holds.</p>
        </div>

        <span className="rn-admin-count">
          {openCount} open disputes
        </span>
      </div>

      {error && <p className="alert" role="alert">{error}</p>}
      {success && <p className="rn-admin-success">{success}</p>}

      {loading ? (
        <p>Loading disputes...</p>
      ) : disputes.length === 0 ? (
        <div className="rn-admin-empty">
          <h2>No disputes yet</h2>
          <p>New rental disputes will appear here.</p>
        </div>
      ) : (
        <div className="rn-admin-list">
          {disputes.map(dispute => {
            const isOpen = dispute.status === "open";

            return (
              <article
                className="rn-admin-card"
                key={dispute.id}
              >
                <div className="rn-admin-card-top">
                  <div>
                    <span className="rn-admin-id">
                      DISPUTE #{dispute.id}
                    </span>
                    <h2>Booking #{dispute.booking}</h2>
                  </div>

                  <span className={
                    `rn-dispute-badge ${isOpen ? "open" : "resolved"}`
                  }>
                    {isOpen ? "Open" : "Resolved"}
                  </span>
                </div>

                <div className="rn-admin-info">
                  <div>
                    <span>Reason</span>
                    <strong>
                      {REASONS[dispute.reason] || dispute.reason}
                    </strong>
                  </div>

                  <div>
                    <span>Reported by user</span>
                    <strong>#{dispute.reported_by}</strong>
                  </div>

                  <div>
                    <span>Created</span>
                    <strong>
                      {new Date(dispute.created_at)
                        .toLocaleDateString("en-US")}
                    </strong>
                  </div>
                </div>

                <div className="rn-admin-description">
                  <strong>Description</strong>
                  <p>{dispute.description}</p>
                </div>

                {dispute.evidence && (
                  <div className="rn-admin-evidence">
                    <strong>Evidence Photo</strong>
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

                {isOpen ? (
                  <div className="rn-admin-resolution-form">
                    <label htmlFor={`note-${dispute.id}`}>
                      Resolution note
                    </label>

                    <textarea
                      id={`note-${dispute.id}`}
                      rows={3}
                      maxLength={2000}
                      placeholder="Explain your decision..."
                      value={notes[dispute.id] || ""}
                      disabled={busyId !== null}
                      onChange={event =>
                        setNotes(current => ({
                          ...current,
                          [dispute.id]: event.target.value,
                        }))
                      }
                    />

                    <div className="rn-admin-actions">
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() =>
                          resolveDispute(dispute, "release")
                        }
                      >
                        Release Payment
                      </button>

                      <button
                        type="button"
                        className="rn-admin-refund"
                        disabled={busyId !== null}
                        onClick={() =>
                          resolveDispute(dispute, "refund")
                        }
                      >
                        Refund Payment
                      </button>
                    </div>
                    <small>No real money is transferred.</small>
                  </div>
                ) : (
                  <div className="rn-admin-resolved">
                    <strong>
                      {dispute.resolution === "release"
                        ? "Demo payment released"
                        : "Demo payment cancelled"}
                    </strong>
                    <p>{dispute.resolution_note}</p>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
