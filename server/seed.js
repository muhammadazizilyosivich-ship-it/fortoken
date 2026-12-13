import crypto from 'node:crypto';
import { buildSeats, normalizeStadiumInput, seatPriceCents } from '../shared/layout.js';

const daysFromNow = (days) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  date.setUTCHours(19, 0, 0, 0);
  return date.toISOString();
};

function buildStadium(id, input) {
  const { value, errors } = normalizeStadiumInput(input);
  if (errors.length > 0) {
    throw new Error(`Invalid seed stadium ${id}: ${errors.join(' ')}`);
  }
  return { id, ...value, createdAt: new Date().toISOString() };
}

export function seedState() {
  const metropol = buildStadium('st-metropol', {
    name: 'Metropol Arena',
    city: 'Berlin',
    description:
      'A tight, steep bowl built for football. Every seat is inside 90 metres of the centre circle.',
    events: [
      { name: 'City Derby — Metropol FC vs Spree United', date: daysFromNow(12), priceMultiplier: 1.25 },
      { name: 'Summer Cup Final', date: daysFromNow(38), priceMultiplier: 1.6 },
    ],
    sections: [
      { name: 'North Stand', side: 'north', rows: 16, seatsPerRow: 26, price: 45, color: '#f97316' },
      { name: 'South Stand', side: 'south', rows: 16, seatsPerRow: 26, price: 45, color: '#38bdf8' },
      { name: 'East Stand', side: 'east', rows: 14, seatsPerRow: 22, price: 65, color: '#a78bfa' },
      { name: 'West Stand', side: 'west', rows: 14, seatsPerRow: 22, price: 65, color: '#34d399' },
      { name: 'North-East Corner', side: 'northeast', rows: 10, seatsPerRow: 14, price: 32, color: '#facc15' },
      { name: 'North-West Corner', side: 'northwest', rows: 10, seatsPerRow: 14, price: 32, color: '#fb7185' },
    ],
  });

  const sunset = buildStadium('st-sunset', {
    name: 'Sunset Bowl',
    city: 'Lisbon',
    description:
      'An open-air bowl above the river with wide concourses, a low first row and famous evening light.',
    events: [
      { name: 'Atlantic Cup Semi-final', date: daysFromNow(20), priceMultiplier: 1.3 },
      { name: 'Sunset Sessions — live music', date: daysFromNow(55), priceMultiplier: 1 },
    ],
    sections: [
      { name: 'Main Stand', side: 'west', rows: 12, seatsPerRow: 20, price: 55, color: '#22d3ee' },
      { name: 'East Terrace', side: 'east', rows: 12, seatsPerRow: 20, price: 35, color: '#f472b6' },
      { name: 'North Curve', side: 'north', rows: 10, seatsPerRow: 18, price: 28, color: '#f97316' },
      { name: 'South Curve', side: 'south', rows: 10, seatsPerRow: 18, price: 28, color: '#a78bfa' },
    ],
  });

  const stadiums = [metropol, sunset];
  const orders = [];

  // A small amount of pre-sold inventory so the seat map shows real availability.
  const event = metropol.events[0];
  const seats = buildSeats(metropol.sections);
  const section = metropol.sections[0];
  const picked = seats.filter((seat) => seat.sectionId === section.id && seat.row === 3 && seat.number <= 3);
  if (picked.length > 0) {
    const orderSeats = picked.map((seat) => ({
      seatId: seat.id,
      sectionId: seat.sectionId,
      sectionName: section.name,
      row: seat.row,
      number: seat.number,
      priceCents: seatPriceCents(seat.priceCents, event.priceMultiplier),
    }));
    orders.push({
      id: 'ord-seed-1',
      code: 'FT-SEED01',
      stadiumId: metropol.id,
      eventId: event.id,
      seats: orderSeats,
      totalCents: orderSeats.reduce((sum, seat) => sum + seat.priceCents, 0),
      buyer: { name: 'Sample Buyer', email: 'sample.buyer@example.com' },
      createdAt: new Date().toISOString(),
    });
  }

  return {
    version: 1,
    secret: crypto.randomBytes(32).toString('hex'),
    admin: { passwordHash: null, salt: null },
    stadiums,
    orders,
  };
}
