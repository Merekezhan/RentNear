import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api, parseApiErrors } from '../api';
import { useAuth } from '../auth';

function message(error) {
  if (!error.data) return error.message;
  const parsed = parseApiErrors(error.data);
  return [...parsed.form, ...Object.entries(parsed.fields).map(([key, value]) => `${key.replaceAll('_', ' ')}: ${value}`)].join(' ');
}
function today() {
  // Match the API's UTC calendar dates.
  return new Date().toISOString().slice(0, 10);
}


export function BookingForm({ item }) {
  const { user, token, loading } = useAuth();
  const navigate = useNavigate();

  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [availability, setAvailability] = useState(null);
  const [availabilityRevision, setAvailabilityRevision] = useState(0);
  const [availabilityError, setAvailabilityError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [checkout, setCheckout] = useState(false);

  useEffect(() => {
    let active = true;
    setAvailability(null);
    setAvailabilityError("");

    api(`/api/items/${item.id}/availability/`)
      .then(data => {
        if (active) setAvailability(data);
      })
      .catch(err => {
        if (active) setAvailabilityError(message(err));
      });

    return () => { active = false; };
  }, [item.id, availabilityRevision]);

  const days = start && end
    ? Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1
    : 0;

  const total = (Number(item.price_per_day) * Math.max(days, 0)).toFixed(2);

  const overlap = availability?.booked_periods?.some(
    period => start && end &&
      start <= period.end_date &&
      end >= period.start_date
  );

  const invalidDates = !start || !end || days < 1 || start < today();

  async function confirmPayment() {
    if (!user || invalidDates || overlap || busy) return;

    setBusy(true);
    setError("");

    try {
      await api("/api/bookings/", {
        method: "POST",
        token,
        body: {
          item: item.id,
          start_date: start,
          end_date: end
        }
      });

      navigate("/my-bookings", {
        state: {
          message: "Demo payment confirmed! Your booking is confirmed and a simulated payment hold is active. No money was charged."
        }
      });
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <p>Checking your session…</p>;
  if (user?.id === item.owner) return null;
  if (!item.availability) {
    return <p>This item is currently unavailable for booking.</p>;
  }

  if (checkout) {
    return (
      <section className="rn-checkout">
        <span className="rn-demo-label">DEMO PAYMENT</span>
        <h2>Complete your rental</h2>
        <p className="rn-checkout-subtitle">
          Review your booking before confirming.
        </p>

        <div className="rn-checkout-summary">
          <h3>{item.title}</h3>

          <div>
            <span>Start date</span>
            <strong>{start}</strong>
          </div>

          <div>
            <span>End date</span>
            <strong>{end}</strong>
          </div>

          <div>
            <span>Rental duration</span>
            <strong>{days} days</strong>
          </div>

          <div className="rn-checkout-total">
            <span>Total amount</span>
            <strong>{total} ₸</strong>
          </div>
        </div>

        <p className="rn-checkout-notice">
          This is a simulated payment. No bank card is
          required and no real money will be charged.
        </p>

        {error && <p className="alert" role="alert">{error}</p>}

        <button
          type="button"
          className="rn-pay-button"
          disabled={busy}
          onClick={confirmPayment}
        >
          {busy ? "Processing…" : "Confirm Demo Payment"}
        </button>

        <button
          type="button"
          className="rn-back-button"
          disabled={busy}
          onClick={() => {
            setCheckout(false);
            setError("");
            setAvailabilityRevision(value => value + 1);
          }}
        >
          Back to rental dates
        </button>
      </section>
    );
  }

  return (
    <section className="booking-panel">
      <h2>Plan your rental</h2>
      <p className="optional">
        Dates include both the first and last day.
        Calendar dates use UTC.
      </p>

      {availabilityError && (
        <p className="alert" role="alert">{availabilityError}</p>
      )}

      {!availability && !availabilityError && (
        <p role="status">Checking booked dates…</p>
      )}

      {availability?.booked_periods?.length > 0 && (
        <details>
          <summary>View booked dates</summary>
          <ul>
            {availability.booked_periods.map((period, index) => (
              <li key={index}>
                {period.start_date} – {period.end_date}
              </li>
            ))}
          </ul>
        </details>
      )}

      <button
        type="button"
        className="secondary"
        onClick={() => setAvailabilityRevision(value => value + 1)}
      >
        Refresh booked dates
      </button>

      {!user ? (
        <p>
          <Link to="/login" state={{ from: `/items/${item.id}` }}>
            Log in to book this item
          </Link>
        </p>
      ) : (
        <form onSubmit={event => {
          event.preventDefault();
          setError("");
          setCheckout(true);
        }}>
          <label>
            Start date
            <input
              required
              type="date"
              min={today()}
              value={start}
              onChange={event => setStart(event.target.value)}
            />
          </label>

          <label>
            End date
            <input
              required
              type="date"
              min={start || today()}
              value={end}
              onChange={event => setEnd(event.target.value)}
            />
          </label>

          {days > 0 && (
            <p>
              <strong>{total} ₸</strong> total · {days} days
            </p>
          )}

          {overlap && (
            <p className="alert">
              These dates overlap an existing booking.
            </p>
          )}

          {error && <p className="alert">{error}</p>}

          <button
            disabled={
              invalidDates ||
              overlap ||
              !availability ||
              Boolean(availabilityError)
            }
          >
            Continue to Payment
          </button>
        </form>
      )}
    </section>
  );
}



function formatRentPrice(value) {
  const number = Number(value);

  return Number.isFinite(number)
    ? `${new Intl.NumberFormat("ru-RU", {
        maximumFractionDigits: 2,
      }).format(number)} ₸`
    : "—";
}

function formatRentDate(value) {
  if (!value) return "—";

  const [year, month, day] = value.split("-").map(Number);

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export default function MyBookings() {
  const { token, user } = useAuth();
  const [params, setParams] = useSearchParams();
  const page = params.get("page") || "1";

  const [data, setData] = useState(null);
  const [photos, setPhotos] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const location = useLocation();

  const [success, setSuccess] = useState(
    location.state?.message || ""
  );

  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    let active = true;

    setLoading(true);
    setError("");

    api(`/api/bookings/?page=${encodeURIComponent(page)}`, {
      token,
    })
      .then(result => {
        if (active) setData(result);
      })
      .catch(err => {
        if (active) setError(message(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token, page, revision]);

  // Load actual item photos using the existing Items API.
  useEffect(() => {
    if (!data?.results?.length) return;

    let active = true;

    const ids = [...new Set(data.results.map(row => row.item))];

    Promise.all(
      ids.map(async id => {
        try {
          const item = await api(`/api/items/${id}/`);
          return [id, item.images?.[0]?.image || null];
        } catch {
          return [id, null];
        }
      })
    ).then(entries => {
      if (active) {
        setPhotos(previous => ({
          ...previous,
          ...Object.fromEntries(entries),
        }));
      }
    });

    return () => {
      active = false;
    };
  }, [data]);

  async function transition(booking, operation) {
    const prompts = {
      cancel: "Cancel this booking and its simulated payment hold?",
      "open-dispute":
        "Flag an open dispute? The mock hold will remain active until the dispute is resolved by support.",
    };

    if (
      prompts[operation] &&
      !window.confirm(prompts[operation])
    ) {
      return;
    }

    setBusy(true);
    setError("");
    setSuccess("");

    try {
      const updated = await api(
        `/api/bookings/${booking.id}/${operation}/`,
        {
          method: "POST",
          token,
        }
      );

      setData(current => ({
        ...current,
        results: current.results.map(row =>
          row.id === booking.id ? updated : row
        ),
      }));

      const messages = {
        cancel:
          "Booking cancelled. The simulated hold is cancelled.",
        complete:
          "Rental completed. The simulated hold is released.",
        "open-dispute":
          "Dispute flagged. The simulated hold remains active.",
      };

      setSuccess(messages[operation]);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  const bookings = data?.results || [];

  const filteredBookings = bookings.filter(booking => {
    if (filter === "all") return true;
    if (filter === "active") {
      return ["pending", "confirmed"].includes(booking.status);
    }
    if (filter === "cancelled") {
      return booking.status === "cancelled";
    }
    return true;
  });

  return (
    <section className="rn-bookings-page">
      <div className="rn-bookings-header">
        <div>
          <p className="eyebrow">YOUR RENTALS, IN ONE PLACE</p>
          <h1>My Bookings</h1>
          <p>Manage your rentals and track your bookings.</p>
        </div>

        <Link className="rn-bookings-explore" to="/">
  Explore items
  <svg
    className="rn-bookings-arrow"
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M5 12h14" />
    <path d="m12 5 7 7-7 7" />
  </svg>
</Link>
      </div>

      {success && (
        <div className="rn-booking-success" role="status">
          <span aria-hidden="true">✓</span>
          <p>{success}</p>
        </div>
      )}

      {error && (
        <div className="alert" role="alert">
          {error}
          <button
            className="secondary"
            onClick={() => setRevision(value => value + 1)}
          >
            Refresh
          </button>
        </div>
      )}

      <div className="rn-bookings-toolbar">
        <div className="rn-booking-tabs" aria-label="Filter bookings">
          {[
            ["all", "All bookings"],
            ["active", "Active"],
            ["cancelled", "Cancelled"],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={filter === value ? "selected" : ""}
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>

        {data && (
          <span className="rn-bookings-count">
            {data.count} bookings total
          </span>
        )}
      </div>

      {loading ? (
        <p role="status">Loading bookings…</p>
      ) : data && (
        <>
          {!filteredBookings.length ? (
            <div className="empty-state">
              <h2>
                {bookings.length
                  ? "No bookings in this category"
                  : "No bookings yet"}
              </h2>
              <p>
                {bookings.length
                  ? "Try another filter."
                  : "Find something interesting to rent."}
              </p>
              {!bookings.length && (
                <Link to="/">Explore marketplace</Link>
              )}
            </div>
          ) : (
            <div className="rn-bookings-list">
              {filteredBookings.map(booking => {
                const active = ["pending", "confirmed"].includes(
                  booking.status
                );

                const owner = booking.owner === user?.id;
                const image = photos[booking.item];
                const paymentState = booking.payment?.state;

                return (
                  <article
                    key={booking.id}
                    className="rn-booking-card"
                  >
                    <div className="rn-booking-top">
                      <Link
                        className="rn-booking-photo"
                        to={`/items/${booking.item}`}
                        aria-label={`View ${booking.item_title}`}
                      >
                        {image ? (
                          <img
                            src={image}
                            alt={booking.item_title}
                            loading="lazy"
                          />
                        ) : (
                          <span>No photo</span>
                        )}
                      </Link>

                      <div className="rn-booking-content">
                        <div className="rn-booking-heading">
                          <span className="rn-booking-id">
                            BOOKING #{booking.id}
                          </span>
                          <span
                            className={`rn-booking-status status-${booking.status}`}
                          >
                            {booking.status}
                          </span>
                        </div>

                        <h2>
                          <Link to={`/items/${booking.item}`}>
                            {booking.item_title}
                          </Link>
                        </h2>

                        <p className="rn-booking-owner">
                          {owner
                            ? `Rented by ${booking.renter_name}`
                            : `Listed by ${booking.owner_name}`}
                        </p>

                        <div className="rn-booking-details">
                          <div>
                            <span className="rn-detail-label">
                              Rental dates
                            </span>
                            <strong>
                              {formatRentDate(booking.start_date)}
                              {" – "}
                              {formatRentDate(booking.end_date)}
                            </strong>
                          </div>

                          <div>
                            <span className="rn-detail-label">
                              Total amount
                            </span>
                            <strong className="rn-booking-price">
                              {formatRentPrice(booking.total_price)}
                            </strong>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="rn-booking-bottom">
                      <div className="rn-payment-info">
                        <span aria-hidden="true">♢</span>
                        <div>
                          <strong>
                            {paymentState === "held"
                              ? "Demo hold active"
                              : paymentState === "released"
                              ? "Demo hold released"
                              : paymentState === "cancelled"
                              ? "Demo hold cancelled"
                              : "Demo payment"}
                          </strong>
                          <small>No real money charged</small>
                        </div>
                      </div>

                      <div className="rn-booking-actions">
                        <Link to={`/items/${booking.item}`}>
                          View item
                        </Link>

                        {active &&
                          !booking.dispute_open &&
                          today() < booking.start_date && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                transition(booking, "cancel")
                              }
                            >
                              Cancel
                            </button>
                          )}

                        {active &&
                          !booking.dispute_open &&
                          owner &&
                          today() > booking.end_date && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                transition(booking, "complete")
                              }
                            >
                              Confirm completion
                            </button>
                          )}

                        {active &&
                          !booking.dispute_open &&
                          today() >= booking.start_date && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                transition(booking, "open-dispute")
                              }
                            >
                              Flag dispute
                            </button>
                          )}
                      </div>
                    </div>

                    {booking.dispute_open && (
                      <p className="rn-booking-dispute">
                        Open dispute — the simulated hold remains active
                        until resolution.
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          <div className="pagination">
            <button
              disabled={!data.previous || busy}
              onClick={() =>
                setParams({ page: String(Number(page) - 1) })
              }
            >
              Previous
            </button>

            <span>Page {page}</span>

            <button
              disabled={!data.next || busy}
              onClick={() =>
                setParams({ page: String(Number(page) + 1) })
              }
            >
              Next
            </button>
          </div>
        </>
      )}
    </section>
  );
}

