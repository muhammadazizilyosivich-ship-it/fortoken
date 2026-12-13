import { useCallback, useEffect, useMemo, useState } from 'react';
import CheckoutModal from '../components/CheckoutModal';
import SeatMap from '../components/SeatMap';
import SeatViewer from '../components/SeatViewer';
import StadiumOverview from '../components/StadiumOverview';
import { ApiError, api } from '../api';
import { distanceToCentre } from '../../../shared/layout.js';
import { formatDate, formatDistance, formatMoney, formatNumber } from '../lib/format';
import { navigate } from '../lib/router';
import type { Seat, StadiumDetail } from '../types';

const MAX_SEATS = 6;

type Props = {
  stadiumId: string;
  eventId: string | null;
};

export default function StadiumPage({ stadiumId, eventId }: Props) {
  const [detail, setDetail] = useState<StadiumDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
  const [previewSeatId, setPreviewSeatId] = useState<string | null>(null);
  const [cartIds, setCartIds] = useState<string[]>([]);
  const [cartNotice, setCartNotice] = useState<string | null>(null);

  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.stadium(stadiumId, eventId);
      setDetail(result);
      setError(null);
      setActiveSectionId((current) =>
        current && result.sections.some((section) => section.id === current)
          ? current
          : (result.sections[0]?.id ?? null),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load this stadium.');
      setDetail(null);
    } finally {
      setLoading(false);
    }
  }, [stadiumId, eventId]);

  useEffect(() => {
    void load();
  }, [load]);

  const seatsById = useMemo(() => {
    const map = new Map<string, Seat>();
    if (detail) for (const seat of detail.seats) map.set(seat.id, seat);
    return map;
  }, [detail]);

  const previewSeat = previewSeatId ? (seatsById.get(previewSeatId) ?? null) : null;
  const cartSeats = useMemo(
    () => cartIds.map((id) => seatsById.get(id)).filter((seat): seat is Seat => Boolean(seat)),
    [cartIds, seatsById],
  );
  const totalCents = cartSeats.reduce((sum, seat) => sum + seat.priceCents, 0);
  const cartSet = useMemo(() => new Set(cartIds), [cartIds]);

  const toggleSeat = (seat: Seat) => {
    if (seat.status === 'sold') return;
    setPreviewSeatId(seat.id);
    setCartIds((current) => {
      if (current.includes(seat.id)) {
        setCartNotice(null);
        return current.filter((id) => id !== seat.id);
      }
      if (current.length >= MAX_SEATS) {
        setCartNotice(`You can book up to ${MAX_SEATS} seats in one order.`);
        return current;
      }
      setCartNotice(null);
      return [...current, seat.id];
    });
  };

  const changeEvent = (nextEventId: string) => {
    setCartIds([]);
    setPreviewSeatId(null);
    navigate(`/stadium/${stadiumId}?event=${encodeURIComponent(nextEventId)}`);
  };

  const placeOrder = async (buyer: { name: string; email: string }) => {
    if (!detail?.eventId) return;
    setSubmitting(true);
    setCheckoutError(null);
    try {
      const result = await api.createOrder({
        stadiumId: detail.stadium.id,
        eventId: detail.eventId,
        seatIds: cartIds,
        buyer,
      });
      setCheckoutOpen(false);
      setCartIds([]);
      navigate(`/order/${result.order.id}`);
    } catch (cause) {
      const message =
        cause instanceof ApiError ? cause.message : 'Could not complete the booking. Try again.';
      setCheckoutError(message);
      if (cause instanceof ApiError && cause.status === 409) void load();
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !detail) {
    return (
      <main className="page">
        <p className="muted">Loading stadium…</p>
      </main>
    );
  }

  if (error || !detail) {
    return (
      <main className="page">
        <div className="empty-state">
          <h1>Stadium unavailable</h1>
          <p className="form-error">{error ?? 'Stadium not found.'}</p>
          <button type="button" className="primary-button" onClick={() => navigate('/')}>
            Back to stadiums
          </button>
        </div>
      </main>
    );
  }

  const activeEvent = detail.events.find((event) => event.id === detail.eventId) ?? null;
  const activeSection = detail.sections.find((section) => section.id === activeSectionId) ?? null;

  return (
    <main className="page stadium-page">
      <div className="stadium-head">
        <button type="button" className="ghost-button small" onClick={() => navigate('/')}>
          ← All stadiums
        </button>
        <div className="stadium-title">
          <div>
            <h1>{detail.stadium.name}</h1>
            <p className="muted">
              {detail.stadium.city} · {formatNumber(detail.stats.capacity)} seats ·{' '}
              {detail.sections.length} stands
            </p>
          </div>
          <dl className="head-stats">
            <div>
              <dt>Available</dt>
              <dd>{formatNumber(detail.stats.available)}</dd>
            </div>
            <div>
              <dt>Sold</dt>
              <dd>{formatNumber(detail.stats.sold)}</dd>
            </div>
            <div>
              <dt>From</dt>
              <dd>
                {detail.sections.length > 0
                  ? formatMoney(
                      Math.min(
                        ...detail.sections.map((section) =>
                          Math.round(
                            section.priceCents * (activeEvent?.priceMultiplier ?? 1),
                          ),
                        ),
                      ),
                    )
                  : '—'}
              </dd>
            </div>
          </dl>
        </div>

        {detail.events.length > 0 && (
          <label className="event-picker">
            Event
            <select
              value={detail.eventId ?? ''}
              onChange={(event) => changeEvent(event.target.value)}
            >
              {detail.events.map((event) => (
                <option key={event.id} value={event.id}>
                  {event.name} · {formatDate(event.date)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="stadium-layout">
        <section className="panel">
          <div className="panel-head">
            <h2>1 · Choose a stand and a seat</h2>
            <p className="muted small">
              Click a stand in the aerial view, then pick a seat. Sold seats are greyed out.
            </p>
          </div>

          <StadiumOverview
            sections={detail.sections}
            seat={previewSeat}
            onPickSection={(sectionId) => setActiveSectionId(sectionId)}
          />

          <SeatMap
            sections={detail.sections}
            seats={detail.seats}
            activeSectionId={activeSectionId}
            cartIds={cartSet}
            previewSeatId={previewSeatId}
            onSelectSection={setActiveSectionId}
            onToggleSeat={toggleSeat}
            onPreviewSeat={(seat) => setPreviewSeatId(seat.id)}
          />
        </section>

        <aside className="panel view-panel">
          <div className="panel-head">
            <h2>2 · View from your seat</h2>
            <p className="muted small">
              Rendered live from the spectator&apos;s eye line, 1.15 m above the row.
            </p>
          </div>

          <SeatViewer sections={detail.sections} seat={previewSeat} />

          <div className="view-meta">
            {previewSeat && activeSection ? (
              <>
                <div className="view-meta-main">
                  <span className="swatch" style={{ background: activeSection.color }} />
                  <div>
                    <strong>{activeSection.name}</strong>
                    <p className="muted small">
                      Row {previewSeat.row} · Seat {previewSeat.number} ·{' '}
                      {formatDistance(distanceToCentre(previewSeat))} from the centre spot
                    </p>
                  </div>
                </div>
                <div className="view-price">
                  <strong>{formatMoney(previewSeat.priceCents)}</strong>
                  <span className="muted small">per ticket</span>
                </div>
              </>
            ) : (
              <p className="muted small">Hover or click a seat to see the view from that spot.</p>
            )}
          </div>

          <div className="basket">
            <div className="basket-head">
              <h3>Your basket</h3>
              <span className="muted small">
                {cartSeats.length}/{MAX_SEATS} seats
              </span>
            </div>

            {cartSeats.length === 0 ? (
              <p className="muted small">No seats selected yet.</p>
            ) : (
              <ul className="basket-list">
                {cartSeats.map((seat) => {
                  const section = detail.sections.find((item) => item.id === seat.sectionId);
                  return (
                    <li key={seat.id}>
                      <button
                        type="button"
                        className="basket-seat"
                        onClick={() => setPreviewSeatId(seat.id)}
                      >
                        <span
                          className="swatch tiny"
                          style={{ background: section?.color ?? '#38bdf8' }}
                        />
                        {section?.name ?? 'Section'} · R{seat.row} · S{seat.number}
                      </button>
                      <span>{formatMoney(seat.priceCents)}</span>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Remove seat ${seat.number} row ${seat.row}`}
                        onClick={() =>
                          setCartIds((current) => current.filter((id) => id !== seat.id))
                        }
                      >
                        ✕
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {cartNotice && <p className="form-error small">{cartNotice}</p>}

            <div className="basket-total">
              <span>Total</span>
              <strong>{formatMoney(totalCents)}</strong>
            </div>

            <button
              type="button"
              className="primary-button"
              disabled={cartSeats.length === 0}
              onClick={() => {
                setCheckoutError(null);
                setCheckoutOpen(true);
              }}
            >
              Continue to checkout
            </button>
          </div>
        </aside>
      </div>

      <CheckoutModal
        open={checkoutOpen}
        seats={cartSeats}
        sections={detail.sections}
        totalCents={totalCents}
        submitting={submitting}
        error={checkoutError}
        onClose={() => setCheckoutOpen(false)}
        onSubmit={placeOrder}
      />
    </main>
  );
}
