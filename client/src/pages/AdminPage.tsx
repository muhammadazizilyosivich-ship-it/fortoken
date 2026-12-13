import { useCallback, useEffect, useMemo, useState } from 'react';
import SeatViewer from '../components/SeatViewer';
import StadiumOverview from '../components/StadiumOverview';
import { ApiError, api } from '../api';
import { buildSeats, SECTION_COLORS, SIDE_PRESETS } from '../../../shared/layout.js';
import { formatDate, formatMoney, formatNumber } from '../lib/format';
import type { AdminSession, AdminStadium, Seat, Section } from '../types';

type SectionDraft = {
  key: string;
  name: string;
  side: string;
  rows: number;
  seatsPerRow: number;
  rowDepth: number;
  rowRise: number;
  baseHeight: number;
  price: number;
  color: string;
};

type EventDraft = {
  key: string;
  name: string;
  date: string;
  priceMultiplier: number;
};

const SIDE_KEYS = Object.keys(SIDE_PRESETS) as (keyof typeof SIDE_PRESETS)[];

const presetFor = (side: string) =>
  SIDE_PRESETS[(side as keyof typeof SIDE_PRESETS) ?? 'north'] ?? SIDE_PRESETS.north;

const newKey = () =>
  globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID()
    : `k-${Math.random().toString(36).slice(2)}`;

const makeSectionDraft = (index: number): SectionDraft => {
  const side = SIDE_KEYS[index % SIDE_KEYS.length];
  return {
    key: newKey(),
    name: SIDE_PRESETS[side].label,
    side,
    rows: 12,
    seatsPerRow: 20,
    rowDepth: 0.85,
    rowRise: 0.45,
    baseHeight: 1.2,
    price: 45,
    color: SECTION_COLORS[index % SECTION_COLORS.length],
  };
};

const makeEventDraft = (index = 0): EventDraft => {
  const date = new Date();
  date.setDate(date.getDate() + 7 + index * 7);
  date.setHours(19, 0, 0, 0);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
  return {
    key: newKey(),
    name: index === 0 ? 'League match' : 'Cup final',
    date: local,
    priceMultiplier: index === 0 ? 1 : 1.6,
  };
};

export default function AdminPage() {
  const [session, setSession] = useState<AdminSession | null>(null);
  const [checking, setChecking] = useState(true);
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [stadiums, setStadiums] = useState<AdminStadium[]>([]);
  const [listError, setListError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [description, setDescription] = useState('');
  const [sections, setSections] = useState<SectionDraft[]>([
    makeSectionDraft(0),
    makeSectionDraft(1),
  ]);
  const [events, setEvents] = useState<EventDraft[]>([makeEventDraft(0)]);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [eventForms, setEventForms] = useState<Record<string, { name: string; date: string }>>({});
  const [rowError, setRowError] = useState<string | null>(null);

  const loadStadiums = useCallback(async () => {
    try {
      const result = await api.adminStadiums();
      setStadiums(result.stadiums);
      setListError(null);
    } catch (cause) {
      setListError(cause instanceof Error ? cause.message : 'Could not load stadiums.');
    }
  }, []);

  useEffect(() => {
    let alive = true;
    api
      .adminSession()
      .then((result) => {
        if (!alive) return;
        setSession(result);
        if (result.authenticated) void loadStadiums();
      })
      .catch(() => {
        if (alive) setSession({ authenticated: false, needsSetup: false, usingEnvPassword: false });
      })
      .finally(() => {
        if (alive) setChecking(false);
      });
    return () => {
      alive = false;
    };
  }, [loadStadiums]);

  const submitPassword = async (mode: 'setup' | 'login') => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      if (mode === 'setup') await api.adminSetup(password);
      else await api.adminLogin(password);
      setPassword('');
      const result = await api.adminSession();
      setSession(result);
      await loadStadiums();
    } catch (cause) {
      setAuthError(
        cause instanceof ApiError
          ? cause.message
          : 'Could not sign in. Check the password and try again.',
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const previewSections: Section[] = useMemo(
    () =>
      sections.map((draft, index) => {
        const preset = presetFor(draft.side);
        return {
          id: `draft-${index}`,
          name: draft.name || `Section ${index + 1}`,
          side: draft.side,
          angleStart: preset.angleStart,
          angleEnd: preset.angleEnd,
          rows: Math.max(1, Number(draft.rows) || 1),
          seatsPerRow: Math.max(1, Number(draft.seatsPerRow) || 1),
          rowDepth: Number(draft.rowDepth) || 0.85,
          rowRise: Number(draft.rowRise) || 0.45,
          baseHeight: Number(draft.baseHeight) || 1.2,
          priceCents: Math.round((Number(draft.price) || 0) * 100),
          color: draft.color,
        };
      }),
    [sections],
  );

  const previewSeat: Seat | null = useMemo(() => {
    try {
      const seats = buildSeats(previewSections);
      const middle = seats[Math.floor(seats.length / 2)];
      if (!middle) return null;
      return { ...middle, status: 'available' } as Seat;
    } catch {
      return null;
    }
  }, [previewSections]);

  const draftCapacity = previewSections.reduce(
    (total, section) => total + section.rows * section.seatsPerRow,
    0,
  );

  const updateSection = (key: string, patch: Partial<SectionDraft>) => {
    setSections((current) =>
      current.map((section) => (section.key === key ? { ...section, ...patch } : section)),
    );
  };

  const updateEvent = (key: string, patch: Partial<EventDraft>) => {
    setEvents((current) =>
      current.map((event) => (event.key === key ? { ...event, ...patch } : event)),
    );
  };

  const resetForm = () => {
    setName('');
    setCity('');
    setDescription('');
    setSections([makeSectionDraft(0), makeSectionDraft(1)]);
    setEvents([makeEventDraft(0)]);
  };

  const createStadium = async (formEvent: React.FormEvent) => {
    formEvent.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (name.trim().length < 2) {
      setFormError('Enter a stadium name.');
      return;
    }
    if (city.trim().length < 2) {
      setFormError('Enter the city.');
      return;
    }
    if (sections.length === 0) {
      setFormError('Add at least one stand.');
      return;
    }
    if (events.length === 0) {
      setFormError('Add at least one event so seats can be sold.');
      return;
    }

    setSaving(true);
    try {
      await api.createStadium({
        name: name.trim(),
        city: city.trim(),
        description: description.trim(),
        sections: sections.map((draft) => ({
          name: draft.name.trim(),
          side: draft.side,
          rows: Number(draft.rows),
          seatsPerRow: Number(draft.seatsPerRow),
          rowDepth: Number(draft.rowDepth),
          rowRise: Number(draft.rowRise),
          baseHeight: Number(draft.baseHeight),
          price: Number(draft.price),
          color: draft.color,
        })),
        events: events.map((draft) => ({
          name: draft.name.trim(),
          date: draft.date,
          priceMultiplier: Number(draft.priceMultiplier),
        })),
      });
      setFormSuccess(`“${name.trim()}” was published and is now on sale.`);
      resetForm();
      await loadStadiums();
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Could not save the stadium.');
    } finally {
      setSaving(false);
    }
  };

  const addEvent = async (stadiumId: string) => {
    const draft = eventForms[stadiumId] ?? { name: '', date: '' };
    if (draft.name.trim().length < 2) {
      setRowError('Enter an event name before adding it.');
      return;
    }
    try {
      await api.addEvent(stadiumId, {
        name: draft.name.trim(),
        date: draft.date,
        priceMultiplier: 1,
      });
      setEventForms((current) => ({ ...current, [stadiumId]: { name: '', date: '' } }));
      setRowError(null);
      await loadStadiums();
    } catch (cause) {
      setRowError(cause instanceof Error ? cause.message : 'Could not add the event.');
    }
  };

  const removeStadium = async (stadiumId: string) => {
    try {
      await api.deleteStadium(stadiumId);
      await loadStadiums();
    } catch (cause) {
      setRowError(cause instanceof Error ? cause.message : 'Could not remove the stadium.');
    }
  };

  const signOut = async () => {
    await api.adminLogout().catch(() => undefined);
    setSession({ authenticated: false, needsSetup: false, usingEnvPassword: false });
    setStadiums([]);
  };

  if (checking) {
    return (
      <main className="page">
        <p className="muted">Checking admin session…</p>
      </main>
    );
  }

  if (!session?.authenticated) {
    const mode: 'setup' | 'login' = session?.needsSetup ? 'setup' : 'login';
    return (
      <main className="page admin-page">
        <div className="auth-card panel">
          <p className="eyebrow">Stadium admin</p>
          <h1>{mode === 'setup' ? 'Create the admin password' : 'Sign in'}</h1>
          <p className="muted">
            {mode === 'setup'
              ? 'This is the first run, so choose the password that protects the stadium builder.'
              : session?.usingEnvPassword
                ? 'Use the ADMIN_PASSWORD configured for this deployment.'
                : 'Enter the admin password to manage stadiums and events.'}
          </p>

          <form
            className="checkout-form"
            onSubmit={(event) => {
              event.preventDefault();
              void submitPassword(mode);
            }}
          >
            <label>
              Admin password
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={mode === 'setup' ? 'new-password' : 'current-password'}
                minLength={mode === 'setup' ? 8 : 1}
                placeholder={mode === 'setup' ? 'At least 8 characters' : 'Password'}
                required
              />
            </label>
            {authError && <p className="form-error">{authError}</p>}
            <button type="submit" className="primary-button" disabled={authBusy}>
              {authBusy ? 'Please wait…' : mode === 'setup' ? 'Create password & continue' : 'Sign in'}
            </button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="page admin-page">
      <div className="admin-head">
        <div>
          <p className="eyebrow">Stadium admin</p>
          <h1>Venues, stands and events</h1>
          <p className="muted">
            Build a bowl, price the stands and publish events — customers immediately see a
            3D view from every seat.
          </p>
        </div>
        <button type="button" className="ghost-button" onClick={() => void signOut()}>
          Sign out
        </button>
      </div>

      <div className="admin-layout">
        <form className="panel admin-form" onSubmit={createStadium}>
          <div className="panel-head">
            <h2>Add a stadium</h2>
            <p className="muted small">Seat prices are per stand and scale with each event.</p>
          </div>

          <div className="field-grid">
            <label className="field">
              Stadium name
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Riverside Arena"
                required
              />
            </label>
            <label className="field">
              City
              <input
                value={city}
                onChange={(event) => setCity(event.target.value)}
                placeholder="Manchester"
                required
              />
            </label>
          </div>

          <label className="field">
            Description
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={2}
              placeholder="A 45,000 seat bowl with a steep south stand."
            />
          </label>

          <div className="sub-head">
            <h3>Stands</h3>
            <button
              type="button"
              className="ghost-button small"
              onClick={() =>
                setSections((current) => [...current, makeSectionDraft(current.length)])
              }
            >
              + Add stand
            </button>
          </div>

          <div className="section-editor">
            {sections.map((draft) => (
              <div className="section-row" key={draft.key}>
                <div className="section-row-head">
                  <span className="swatch" style={{ background: draft.color }} />
                  <input
                    className="section-name-input"
                    value={draft.name}
                    onChange={(event) => updateSection(draft.key, { name: event.target.value })}
                    placeholder="Stand name"
                    aria-label="Stand name"
                  />
                  <span className="muted small">
                    {Math.max(1, Number(draft.rows) || 0) * Math.max(1, Number(draft.seatsPerRow) || 0)}{' '}
                    seats
                  </span>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="Remove stand"
                    onClick={() =>
                      setSections((current) => current.filter((item) => item.key !== draft.key))
                    }
                  >
                    ✕
                  </button>
                </div>

                <div className="field-grid compact">
                  <label className="field">
                    Side of the bowl
                    <select
                      value={draft.side}
                      onChange={(event) => {
                        const preset = presetFor(event.target.value);
                        updateSection(draft.key, {
                          side: event.target.value,
                          name: draft.name || preset.label,
                        });
                      }}
                    >
                      {SIDE_KEYS.map((key) => (
                        <option key={key} value={key}>
                          {SIDE_PRESETS[key].label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    Rows
                    <input
                      type="number"
                      min={1}
                      max={40}
                      value={draft.rows}
                      onChange={(event) =>
                        updateSection(draft.key, { rows: Number(event.target.value) })
                      }
                    />
                  </label>
                  <label className="field">
                    Seats per row
                    <input
                      type="number"
                      min={1}
                      max={80}
                      value={draft.seatsPerRow}
                      onChange={(event) =>
                        updateSection(draft.key, { seatsPerRow: Number(event.target.value) })
                      }
                    />
                  </label>
                  <label className="field">
                    Price ($)
                    <input
                      type="number"
                      min={1}
                      max={5000}
                      step="0.5"
                      value={draft.price}
                      onChange={(event) =>
                        updateSection(draft.key, { price: Number(event.target.value) })
                      }
                    />
                  </label>
                  <label className="field">
                    Row rise (m)
                    <input
                      type="number"
                      min={0.2}
                      max={1.2}
                      step="0.05"
                      value={draft.rowRise}
                      onChange={(event) =>
                        updateSection(draft.key, { rowRise: Number(event.target.value) })
                      }
                    />
                  </label>
                  <label className="field">
                    Colour
                    <input
                      type="color"
                      value={draft.color}
                      onChange={(event) => updateSection(draft.key, { color: event.target.value })}
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>

          <div className="sub-head">
            <h3>Events</h3>
            <button
              type="button"
              className="ghost-button small"
              onClick={() => setEvents((current) => [...current, makeEventDraft(current.length)])}
            >
              + Add event
            </button>
          </div>

          <div className="event-editor">
            {events.map((draft) => (
              <div className="event-row" key={draft.key}>
                <label className="field grow">
                  Event
                  <input
                    value={draft.name}
                    onChange={(event) => updateEvent(draft.key, { name: event.target.value })}
                    placeholder="Derby night"
                  />
                </label>
                <label className="field">
                  Kick-off
                  <input
                    type="datetime-local"
                    value={draft.date}
                    onChange={(event) => updateEvent(draft.key, { date: event.target.value })}
                  />
                </label>
                <label className="field narrow">
                  Price ×
                  <input
                    type="number"
                    min={0.5}
                    max={5}
                    step="0.1"
                    value={draft.priceMultiplier}
                    onChange={(event) =>
                      updateEvent(draft.key, { priceMultiplier: Number(event.target.value) })
                    }
                  />
                </label>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Remove event"
                  onClick={() =>
                    setEvents((current) => current.filter((item) => item.key !== draft.key))
                  }
                >
                  ✕
                </button>
              </div>
            ))}
          </div>

          <div className="admin-preview">
            <div className="sub-head">
              <h3>Live layout preview</h3>
              <span className="muted small">{formatNumber(draftCapacity)} seats</span>
            </div>
            <StadiumOverview sections={previewSections} seat={previewSeat} />
            <SeatViewer sections={previewSections} seat={previewSeat} />
            <p className="muted small">
              This is the same renderer customers use — the highlighted seat is the middle seat of
              the bowl.
            </p>
          </div>

          {formError && <p className="form-error">{formError}</p>}
          {formSuccess && <p className="form-success">{formSuccess}</p>}

          <button type="submit" className="primary-button" disabled={saving}>
            {saving ? 'Publishing…' : 'Publish stadium'}
          </button>
        </form>

        <section className="panel admin-list">
          <div className="panel-head">
            <h2>Published stadiums</h2>
            <p className="muted small">{stadiums.length} venue(s)</p>
          </div>

          {listError && <p className="form-error">{listError}</p>}
          {rowError && <p className="form-error">{rowError}</p>}

          {stadiums.length === 0 && <p className="muted">Nothing published yet.</p>}

          {stadiums.map((stadium) => {
            const draft = eventForms[stadium.id] ?? { name: '', date: '' };
            return (
              <article className="admin-item" key={stadium.id}>
                <header>
                  <div>
                    <h3>{stadium.name}</h3>
                    <p className="muted small">
                      {stadium.city} · {formatNumber(stadium.capacity)} seats ·{' '}
                      {stadium.sectionCount} stands
                    </p>
                  </div>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Delete ${stadium.name}`}
                    onClick={() => void removeStadium(stadium.id)}
                  >
                    ✕
                  </button>
                </header>

                <dl className="admin-item-stats">
                  <div>
                    <dt>Sold</dt>
                    <dd>{formatNumber(stadium.soldSeats)}</dd>
                  </div>
                  <div>
                    <dt>Revenue</dt>
                    <dd>{formatMoney(stadium.revenueCents)}</dd>
                  </div>
                  <div>
                    <dt>Next</dt>
                    <dd>{stadium.nextEvent ? formatDate(stadium.nextEvent.date) : '—'}</dd>
                  </div>
                </dl>

                <ul className="event-list">
                  {stadium.events.map((event) => (
                    <li key={event.id}>
                      <span>{event.name}</span>
                      <span className="muted small">
                        {formatDate(event.date)} · ×{event.priceMultiplier}
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="event-add">
                  <input
                    value={draft.name}
                    onChange={(event) =>
                      setEventForms((current) => ({
                        ...current,
                        [stadium.id]: { ...draft, name: event.target.value },
                      }))
                    }
                    placeholder="New event name"
                    aria-label={`New event name for ${stadium.name}`}
                  />
                  <input
                    type="datetime-local"
                    value={draft.date}
                    onChange={(event) =>
                      setEventForms((current) => ({
                        ...current,
                        [stadium.id]: { ...draft, date: event.target.value },
                      }))
                    }
                    aria-label={`New event date for ${stadium.name}`}
                  />
                  <button
                    type="button"
                    className="ghost-button small"
                    onClick={() => void addEvent(stadium.id)}
                  >
                    Add event
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      </div>
    </main>
  );
}
