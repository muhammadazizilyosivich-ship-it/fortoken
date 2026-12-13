import { formatDate, formatMoney, formatNumber } from '../lib/format';
import { navigate } from '../lib/router';
import type { StadiumSummary } from '../types';

export default function StadiumCard({ stadium }: { stadium: StadiumSummary }) {
  return (
    <article className="stadium-card">
      <div
        className="stadium-card-art"
        style={{
          background: `linear-gradient(135deg, ${stadium.colors[0] ?? '#38bdf8'} 0%, ${
            stadium.colors[1] ?? '#0f172a'
          } 100%)`,
        }}
        aria-hidden="true"
      >
        <span className="art-capacity">{formatNumber(stadium.capacity)} seats</span>
      </div>
      <div className="stadium-card-body">
        <h3>{stadium.name}</h3>
        <p className="muted small">{stadium.city}</p>
        {stadium.description && <p className="card-description">{stadium.description}</p>}
        <dl className="card-stats">
          <div>
            <dt>Sections</dt>
            <dd>{stadium.sectionCount}</dd>
          </div>
          <div>
            <dt>Events</dt>
            <dd>{stadium.eventCount}</dd>
          </div>
          <div>
            <dt>From</dt>
            <dd>{formatMoney(Math.min(...stadium.colors.map(() => 0)) + 0) === '$0.00' ? 'See prices' : ''}</dd>
          </div>
        </dl>
        {stadium.nextEvent ? (
          <p className="next-event">
            <span className="pill">Next</span> {stadium.nextEvent.name}
            <span className="muted"> · {formatDate(stadium.nextEvent.date)}</span>
          </p>
        ) : (
          <p className="next-event muted">No events scheduled yet</p>
        )}
        <button
          type="button"
          className="primary-button"
          onClick={() => navigate(`/stadium/${stadium.id}`)}
        >
          Choose seats
        </button>
      </div>
    </article>
  );
}
