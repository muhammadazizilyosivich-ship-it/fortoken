import { useEffect, useState } from 'react';
import StadiumCard from '../components/StadiumCard';
import { api } from '../api';
import { navigate } from '../lib/router';
import type { StadiumSummary } from '../types';

export default function HomePage() {
  const [stadiums, setStadiums] = useState<StadiumSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api
      .stadiums()
      .then((result) => {
        if (alive) setStadiums(result.stadiums);
      })
      .catch((cause: unknown) => {
        if (alive) setError(cause instanceof Error ? cause.message : 'Could not load stadiums.');
      });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <main className="page">
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">Stadium ticketing</p>
          <h1>
            Pick a seat.
            <br />
            See exactly what you get.
          </h1>
          <p className="hero-sub">
            Every seat in every stadium has a live 3D preview rendered from the spectator&apos;s
            eye line — so nobody buys a ticket blind again.
          </p>
          <div className="hero-actions">
            <button
              type="button"
              className="primary-button"
              onClick={() => {
                const first = stadiums?.[0];
                if (first) navigate(`/stadium/${first.id}`);
                else navigate('/#stadiums');
              }}
            >
              Browse seats
            </button>
            <button type="button" className="ghost-button" onClick={() => navigate('/admin')}>
              Admin: add a stadium
            </button>
          </div>
        </div>
        <ul className="hero-steps">
          <li>
            <span>1</span>
            <div>
              <strong>Choose your match</strong>
              <p>Each stadium lists its upcoming events with live seat availability.</p>
            </div>
          </li>
          <li>
            <span>2</span>
            <div>
              <strong>Hover a seat</strong>
              <p>The view panel re-renders the pitch from that exact row and seat.</p>
            </div>
          </li>
          <li>
            <span>3</span>
            <div>
              <strong>Pay & get your code</strong>
              <p>Seats lock instantly, so two fans can never buy the same seat.</p>
            </div>
          </li>
        </ul>
      </section>

      <section id="stadiums" className="section">
        <div className="section-head">
          <h2>Stadiums</h2>
          <p className="muted">
            {stadiums ? `${stadiums.length} venue${stadiums.length === 1 ? '' : 's'} open for sale` : 'Loading venues…'}
          </p>
        </div>

        {error && <p className="form-error">{error}</p>}

        {!stadiums && !error && (
          <div className="skeleton-grid">
            <div className="skeleton-card" />
            <div className="skeleton-card" />
          </div>
        )}

        {stadiums && stadiums.length === 0 && (
          <div className="empty-state">
            <h3>No stadiums yet</h3>
            <p className="muted">Open the admin area to add your first venue, its stands and events.</p>
            <button type="button" className="primary-button" onClick={() => navigate('/admin')}>
              Go to admin
            </button>
          </div>
        )}

        {stadiums && stadiums.length > 0 && (
          <div className="stadium-grid">
            {stadiums.map((stadium) => (
              <StadiumCard key={stadium.id} stadium={stadium} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
