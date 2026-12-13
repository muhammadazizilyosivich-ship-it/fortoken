import { useEffect, useState } from 'react';
import SeatViewer from '../components/SeatViewer';
import { api } from '../api';
import { formatDate, formatMoney } from '../lib/format';
import { navigate } from '../lib/router';
import type { OrderResponse, Seat, Section } from '../types';

type Props = { orderId: string };

export default function OrderPage({ orderId }: Props) {
  const [data, setData] = useState<OrderResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sections, setSections] = useState<Section[]>([]);
  const [previewSeat, setPreviewSeat] = useState<Seat | null>(null);

  useEffect(() => {
    let alive = true;
    api
      .order(orderId)
      .then(async (result) => {
        if (!alive) return;
        setData(result);
        if (!result.stadium) return;
        try {
          const detail = await api.stadium(result.stadium.id, result.order.eventId);
          if (!alive) return;
          setSections(detail.sections);
          const first = result.order.seats[0];
          const seat = first
            ? (detail.seats.find((candidate) => candidate.id === first.seatId) ?? null)
            : null;
          setPreviewSeat(seat);
        } catch {
          /* the confirmation still works without the preview */
        }
      })
      .catch((cause: unknown) => {
        if (alive) setError(cause instanceof Error ? cause.message : 'Could not load this order.');
      });
    return () => {
      alive = false;
    };
  }, [orderId]);

  if (error) {
    return (
      <main className="page">
        <div className="empty-state">
          <h1>Order not found</h1>
          <p className="form-error">{error}</p>
          <button type="button" className="primary-button" onClick={() => navigate('/')}>
            Back to stadiums
          </button>
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="page">
        <p className="muted">Loading your tickets…</p>
      </main>
    );
  }

  const { order, stadium, event } = data;

  return (
    <main className="page order-page">
      <div className="order-hero">
        <p className="eyebrow">Booking confirmed</p>
        <h1>You&apos;re going to the match</h1>
        <p className="muted">
          {stadium?.name ?? 'Stadium'} · {event?.name ?? 'Event'} · {formatDate(event?.date ?? '')}
        </p>
        <div className="order-code">
          <span>Booking code</span>
          <strong>{order.code}</strong>
        </div>
      </div>

      <div className="order-layout">
        <section className="panel">
          <div className="panel-head">
            <h2>Your seats</h2>
            <p className="muted small">
              {order.seats.length} ticket{order.seats.length === 1 ? '' : 's'} ·{' '}
              {formatMoney(order.totalCents)} total
            </p>
          </div>

          <ul className="ticket-list big">
            {order.seats.map((seat) => (
              <li key={seat.seatId}>
                <span>
                  {seat.sectionName} · Row {seat.row} · Seat {seat.number}
                </span>
                <strong>{formatMoney(seat.priceCents)}</strong>
              </li>
            ))}
          </ul>

          <div className="order-meta">
            <div>
              <dt>Booked for</dt>
              <dd>{order.buyer.name}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{order.buyer.email}</dd>
            </div>
            <div>
              <dt>Order</dt>
              <dd>{order.id}</dd>
            </div>
          </div>

          <button type="button" className="ghost-button" onClick={() => navigate('/')}>
            Book more seats
          </button>
        </section>

        <aside className="panel view-panel">
          <div className="panel-head">
            <h2>Your view</h2>
            <p className="muted small">
              {previewSeat
                ? `Section seat row ${previewSeat.row}, seat ${previewSeat.number}.`
                : 'Seat preview unavailable for this order.'}
            </p>
          </div>
          <SeatViewer sections={sections} seat={previewSeat} />
        </aside>
      </div>
    </main>
  );
}
