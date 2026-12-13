/**
 * Stadium geometry, validation and pricing helpers.
 *
 * This module is shared by the API (server) and the browser renderer, so the
 * seat positions that the admin builds are exactly the positions customers see
 * in the 3D seat view.
 *
 * Coordinate system (metres):
 *   x -> along the length of the pitch (east positive)
 *   z -> along the width of the pitch (south positive)
 *   y -> up (pitch level is y = 0)
 */

export const FIELD_LENGTH = 105;
export const FIELD_WIDTH = 68;
/** Walkway between the touchline and the first row of seats. */
export const TOUCHLINE_GAP = 6;
/** Height of a spectator's eyes above their row's floor. */
export const EYE_HEIGHT = 1.15;

export const SECTION_COLORS = [
  '#f97316',
  '#38bdf8',
  '#a78bfa',
  '#34d399',
  '#f472b6',
  '#facc15',
  '#fb7185',
  '#22d3ee',
];

/**
 * Preset arcs around the bowl. 0 degrees points east, 90 degrees points south,
 * 180 degrees west and 270 degrees north. The eight presets tile the bowl.
 */
export const SIDE_PRESETS = {
  north: { label: 'North stand', angleStart: 240, angleEnd: 300 },
  northeast: { label: 'North-east corner', angleStart: 300, angleEnd: 330 },
  east: { label: 'East stand', angleStart: 330, angleEnd: 390 },
  southeast: { label: 'South-east corner', angleStart: 30, angleEnd: 60 },
  south: { label: 'South stand', angleStart: 60, angleEnd: 120 },
  southwest: { label: 'South-west corner', angleStart: 120, angleEnd: 150 },
  west: { label: 'West stand', angleStart: 150, angleEnd: 210 },
  northwest: { label: 'North-west corner', angleStart: 210, angleEnd: 240 },
};

export const DEFAULT_ROW_DEPTH = 0.85;
export const DEFAULT_ROW_RISE = 0.45;
export const DEFAULT_BASE_HEIGHT = 1.2;

const toNumber = (value, fallback) => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
};

const clamp = (value, min, max, fallback) =>
  Math.min(max, Math.max(min, toNumber(value, fallback)));

const round = (value, digits = 2) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

const makeId = (prefix) => `${prefix}-${globalThis.crypto.randomUUID().slice(0, 8)}`;

export function sidePreset(side) {
  return SIDE_PRESETS[String(side || '').toLowerCase()] || SIDE_PRESETS.north;
}

function normalizeDate(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toISOString();
}

export function normalizeSections(rawSections) {
  const errors = [];
  const list = Array.isArray(rawSections) ? rawSections : [];
  if (list.length === 0) return { sections: [], errors: ['Add at least one section.'] };

  const sections = list.slice(0, 16).map((raw, index) => {
    const sideKey = String(raw?.side ?? 'north').trim().toLowerCase();
    const side = SIDE_PRESETS[sideKey] ? sideKey : 'north';
    const preset = SIDE_PRESETS[side];
    const angleStart = round(clamp(raw?.angleStart, -360, 720, preset.angleStart), 1);
    const angleEnd = round(clamp(raw?.angleEnd, -360, 720, preset.angleEnd), 1);
    const rows = Math.round(clamp(raw?.rows, 1, 40, 12));
    const seatsPerRow = Math.round(clamp(raw?.seatsPerRow, 1, 80, 20));
    const priceCents = Math.round(clamp(raw?.price, 1, 5000, 40) * 100);
    const name = (String(raw?.name ?? '').trim() || `Section ${index + 1}`).slice(0, 40);
    const color = /^#[0-9a-f]{6}$/i.test(String(raw?.color ?? ''))
      ? String(raw.color).toLowerCase()
      : SECTION_COLORS[index % SECTION_COLORS.length];

    if (angleEnd - angleStart < 8) {
      errors.push(`${name}: the section must cover at least 8 degrees of the bowl.`);
    }
    if (angleEnd - angleStart > 160) {
      errors.push(`${name}: the section is too wide (max 160 degrees).`);
    }

    return {
      id: typeof raw?.id === 'string' && raw.id ? raw.id : makeId('sec'),
      name,
      side,
      angleStart,
      angleEnd,
      rows,
      seatsPerRow,
      rowDepth: round(clamp(raw?.rowDepth, 0.5, 1.6, DEFAULT_ROW_DEPTH), 2),
      rowRise: round(clamp(raw?.rowRise, 0.2, 1.2, DEFAULT_ROW_RISE), 2),
      baseHeight: round(clamp(raw?.baseHeight, 0.2, 6, DEFAULT_BASE_HEIGHT), 2),
      priceCents,
      color,
    };
  });

  return { sections, errors };
}

export function normalizeEvents(rawEvents) {
  const errors = [];
  const list = Array.isArray(rawEvents) ? rawEvents : [];
  if (list.length === 0) {
    return { events: [], errors: ['Add at least one event so seats can be sold.'] };
  }

  const events = list.slice(0, 12).map((raw, index) => {
    const name = String(raw?.name ?? '').trim().slice(0, 80);
    if (name.length < 2) errors.push(`Event ${index + 1}: add a name (at least 2 characters).`);
    return {
      id: typeof raw?.id === 'string' && raw.id ? raw.id : makeId('ev'),
      name: name || `Event ${index + 1}`,
      date: normalizeDate(raw?.date),
      priceMultiplier: round(clamp(raw?.priceMultiplier, 0.5, 5, 1), 2),
    };
  });

  return { events, errors };
}

export function stadiumCapacity(sections) {
  return (Array.isArray(sections) ? sections : []).reduce(
    (total, section) => total + section.rows * section.seatsPerRow,
    0,
  );
}

/**
 * Validate and normalise a stadium payload coming from the admin form or the
 * API. Prices are accepted in major currency units and stored in cents.
 */
export function normalizeStadiumInput(input = {}) {
  const errors = [];
  const name = String(input?.name ?? '').trim();
  const city = String(input?.city ?? '').trim();
  const description = String(input?.description ?? '').trim().slice(0, 400);

  if (name.length < 2) errors.push('Stadium name is required (at least 2 characters).');
  if (name.length > 80) errors.push('Stadium name is too long (max 80 characters).');
  if (city.length < 2) errors.push('City is required.');

  const { sections, errors: sectionErrors } = normalizeSections(input?.sections);
  const { events, errors: eventErrors } = normalizeEvents(input?.events);
  errors.push(...sectionErrors, ...eventErrors);

  const capacity = stadiumCapacity(sections);
  if (capacity > 60000) errors.push('That layout is too large (max 60,000 seats).');

  return {
    value: { name, city, description, sections, events, capacity },
    errors,
  };
}

/**
 * Build every seat of a stadium with its world position, price and id.
 * Seat ids are stable: `<sectionId>:<row>:<number>`.
 */
export function buildSeats(sections) {
  const seats = [];
  const halfLength = FIELD_LENGTH / 2 + TOUCHLINE_GAP;
  const halfWidth = FIELD_WIDTH / 2 + TOUCHLINE_GAP;

  for (const section of sections) {
    const span = section.angleEnd - section.angleStart;
    for (let row = 1; row <= section.rows; row += 1) {
      for (let number = 1; number <= section.seatsPerRow; number += 1) {
        const t = section.seatsPerRow === 1 ? 0.5 : (number - 1) / (section.seatsPerRow - 1);
        const angle = ((section.angleStart + span * t) * Math.PI) / 180;
        const depth = (row - 1) * section.rowDepth;
        const x = Math.cos(angle) * (halfLength + depth);
        const z = Math.sin(angle) * (halfWidth + depth);
        const y = section.baseHeight + (row - 1) * section.rowRise;

        seats.push({
          id: `${section.id}:${row}:${number}`,
          sectionId: section.id,
          row,
          number,
          x: round(x, 2),
          y: round(y, 2),
          z: round(z, 2),
          priceCents: section.priceCents,
        });
      }
    }
  }

  return seats;
}

/** Price of a seat for a given event (base section price * event multiplier). */
export function seatPriceCents(sectionPriceCents, priceMultiplier = 1) {
  const multiplier = Number.isFinite(Number(priceMultiplier)) ? Number(priceMultiplier) : 1;
  return Math.round(sectionPriceCents * multiplier);
}

export function distanceToCentre(seat) {
  return round(Math.hypot(seat.x, seat.z), 1);
}
