
import { useEffect, useState } from "react";
import { api } from "../api";
import { useAuth } from "../auth";

export default function ConditionPhotos({ booking }) {
  const { token, user } = useAuth();

  const [photos, setPhotos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState("");
  const [error, setError] = useState("");

  const owner = user?.id === booking.owner;
  const renter = user?.id === booking.renter;

  const endpoint = `/api/bookings/${booking.id}/condition-photos/`;

  async function loadPhotos() {
    setLoading(true);
    setError("");

    try {
      const result = await api(endpoint, { token });
      setPhotos(result);
    } catch {
      setError("Could not load condition photos.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;

    api(endpoint, { token })
      .then(result => {
        if (active) setPhotos(result);
      })
      .catch(() => {
        if (active) setError("Could not load condition photos.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [endpoint, token]);

  async function uploadPhoto(stage, file) {
    if (!file || uploading) return;

    setError("");
    setUploading(stage);

    try {
      const formData = new FormData();
      formData.append("stage", stage);
      formData.append("image", file);

      await api(endpoint, {
        method: "POST",
        token,
        body: formData,
      });

      await loadPhotos();
    } catch (err) {
      setError(err.message || "Photo upload failed.");
    } finally {
      setUploading("");
    }
  }

  function renderStage(stage, title, description) {
    const photo = photos.find(p => p.stage === stage);

    const today = new Date().toISOString().slice(0, 10);

const canUpload =
  !photo &&
  !booking.dispute_open &&
  ["pending", "confirmed"].includes(booking.status) &&
  (
    (stage === "before" &&
      owner &&
      today <= booking.start_date) ||
    (stage === "after" &&
      renter &&
      today >= booking.end_date)
  );

    return (
      <div className="rn-condition-card">
        <h4>{title}</h4>
        <p>{description}</p>

        {photo ? (
          <>
            <img
              src={photo.image}
              alt={`${title} condition`}
              className="rn-condition-image"
            />
            <span className="rn-condition-status uploaded">
              ✓ Uploaded
            </span>
          </>
        ) : (
          <>
            <div className="rn-condition-placeholder">
              No photo uploaded
            </div>

            <span className="rn-condition-status">
              Pending
            </span>

            {canUpload && (
              <label className="rn-condition-upload">
                {uploading === stage
                  ? "Uploading..."
                  : "Upload photo"}

                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={Boolean(uploading)}
                  onChange={event => {
                    const file = event.target.files?.[0];
                    uploadPhoto(stage, file);
                    event.target.value = "";
                  }}
                  hidden
                />
              </label>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <section className="rn-condition-section">
      <h3>Item Condition Photos</h3>
      <p className="rn-condition-subtitle">
        Compare the item's condition before and after rental.
      </p>

      {error && <p className="alert" role="alert">{error}</p>}

      {loading ? (
        <p>Loading photos...</p>
      ) : (
        <div className="rn-condition-grid">
          {renderStage(
            "before",
            "Before Rental",
            "Condition before handover"
          )}

          {renderStage(
            "after",
            "After Rental",
            "Condition after return"
          )}
        </div>
      )}
    </section>
  );
}
