import { useEffect, useState } from 'react';
import { formatMoney } from '../lib/format';
import type { Seat, Section } from '../types';

type Props = {
  open: boolean;
  seats: Seat[];
  sections: Section[];
  totalCents: number;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (buyer: { name: string; email: string }) => void;
};

export default function CheckoutModal({
  open,
  seats,
  sections,
  totalCents,
  submitting,
  error,
  onClose,
  onSubmit,
}: Props) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setLocalError(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const sectionName = (sectionId: string) =>
    sections.find((section) => section.id === sectionId)?.name ?? 'Section';

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (name.trim().length < 2) {
      setLocalError('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setLocalError('Please enter a valid email address.');
      return;
    }
    setLocalError(null);
    onSubmit({ name: name.trim(), email: email.trim() });
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Checkout"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <h2>Checkout</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close checkout">
            ✕
          </button>
        </div>

        <ul className="ticket-list">
          {seats.map((seat) => (
            <li key={seat.id}>
              <span>
                {sectionName(seat.sectionId)} · Row {seat.row} · Seat {seat.number}
              </span>
              <strong>{formatMoney(seat.priceCents)}</strong>
            </li>
          ))}
        </ul>

        <div className="modal-total">
          <span>{seats.length} ticket{seats.length === 1 ? '' : 's'}</span>
          <strong>{formatMoney(totalCents)}</strong>
        </div>

        <form className="checkout-form" onSubmit={submit}>
          <label>
            Full name
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              placeholder="Alex Morgan"
              required
            />
          </label>
          <label>
            Email
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              placeholder="alex@example.com"
              required
            />
          </label>

          {(localError || error) && <p className="form-error">{localError || error}</p>}

          <button type="submit" className="primary-button" disabled={submitting || seats.length === 0}>
            {submitting ? 'Reserving seats…' : `Pay ${formatMoney(totalCents)}`}
          </button>
          <p className="muted small">
            Demo checkout — no card is charged and no payment details are collected.
          </p>
        </form>
      </div>
    </div>
  );
}
