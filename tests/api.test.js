import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fortoken-test-'));
process.env.DATA_DIR = dataDir;
delete process.env.ADMIN_PASSWORD;

const { createApp } = await import('../server/app.js');
const { buildSeats, normalizeStadiumInput, seatPriceCents } = await import('../shared/layout.js');

const app = createApp();
// Tests bind the IPv6 loopback only: the suite never listens on a public
// interface, while the production entry point (server/index.js) listens on
// 0.0.0.0:$PORT as the container proxy requires.
const server = app.listen(0, '::1');
await new Promise((resolve) => server.once('listening', resolve));
const { port } = server.address();
const base = `http://[::1]:${port}`;

test.after(() => {
  server.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const api = async (path, options = {}) => {
  const response = await fetch(`${base}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...(options.headers ?? {}),
    },
  });
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: response.status, body, cookies: response.headers.getSetCookie?.() ?? [] };
};

const post = (path, body, cookie) =>
  api(path, {
    method: 'POST',
    body: JSON.stringify(body ?? {}),
    headers: cookie ? { cookie } : {},
  });

test('seat layout is derived from the section geometry', () => {
  const { value, errors } = normalizeStadiumInput({
    name: 'Layout Test Arena',
    city: 'Testville',
    events: [{ name: 'Test match', date: '2026-06-01', priceMultiplier: 2 }],
    sections: [{ name: 'North', side: 'north', rows: 4, seatsPerRow: 5, price: 30 }],
  });
  assert.deepEqual(errors, []);
  assert.equal(value.capacity, 20);

  const seats = buildSeats(value.sections);
  assert.equal(seats.length, 20);
  assert.equal(new Set(seats.map((seat) => seat.id)).size, 20);

  const firstRow = seats.filter((seat) => seat.row === 1);
  const fourthRow = seats.filter((seat) => seat.row === 4);
  assert.ok(fourthRow[0].y > firstRow[0].y, 'higher rows must sit higher in the stand');
  assert.ok(
    Math.hypot(fourthRow[0].x, fourthRow[0].z) > Math.hypot(firstRow[0].x, firstRow[0].z),
    'higher rows must sit further from the pitch',
  );
  for (const seat of seats) {
    assert.ok(Number.isFinite(seat.x) && Number.isFinite(seat.y) && Number.isFinite(seat.z));
  }
  assert.equal(seatPriceCents(3000, 2), 6000);
});

test('admin stadium input rejects incomplete layouts', () => {
  const { errors } = normalizeStadiumInput({ name: 'No sections', city: 'Nowhere' });
  assert.ok(errors.length >= 2);
  assert.ok(errors.some((message) => message.includes('section')));
});

test('public stadium list exposes capacity and the next event', async () => {
  const { status, body } = await api('/api/stadiums');
  assert.equal(status, 200);
  assert.equal(body.stadiums.length, 2);

  const metropol = body.stadiums.find((stadium) => stadium.id === 'st-metropol');
  assert.ok(metropol);
  assert.equal(metropol.name, 'Metropol Arena');
  assert.ok(metropol.capacity > 1000);
  assert.ok(metropol.nextEvent && metropol.nextEvent.name.length > 3);
});

test('stadium detail returns seats with positions, prices and availability', async () => {
  const list = await api('/api/stadiums');
  const metropol = list.body.stadiums.find((stadium) => stadium.id === 'st-metropol');
  const { status, body } = await api(`/api/stadiums/st-metropol`);

  assert.equal(status, 200);
  assert.equal(body.seats.length, metropol.capacity);
  assert.equal(body.stats.capacity, metropol.capacity);
  assert.equal(body.stats.sold + body.stats.available, body.stats.capacity);
  assert.ok(body.stats.sold > 0, 'seed data should include a few sold seats');

  const seat = body.seats.find((candidate) => candidate.status === 'available');
  assert.ok(seat && seat.sectionId && seat.row >= 1 && seat.number >= 1);
  assert.ok(seat.priceCents > 0);
  assert.ok(body.sections.length === 6);

  const otherEvent = body.events[1];
  const priced = await api(`/api/stadiums/st-metropol?eventId=${otherEvent.id}`);
  const pricedSeat = priced.body.seats.find((candidate) => candidate.id === seat.id);
  assert.ok(
    pricedSeat.priceCents > seat.priceCents,
    'a higher multiplier event must cost more for the same seat',
  );
});

test('buying seats sells them and blocks a double booking', async () => {
  const detail = await api('/api/stadiums/st-metropol');
  const available = detail.body.seats.filter((seat) => seat.status === 'available').slice(0, 2);
  assert.equal(available.length, 2);

  const payload = {
    stadiumId: 'st-metropol',
    eventId: detail.body.eventId,
    seatIds: available.map((seat) => seat.id),
    buyer: { name: 'Nodira Karimova', email: 'nodira@example.com' },
  };

  const created = await post('/api/orders', payload);
  assert.equal(created.status, 201);
  assert.equal(created.body.order.seats.length, 2);
  assert.equal(
    created.body.order.totalCents,
    available.reduce((sum, seat) => sum + seat.priceCents, 0),
  );
  assert.match(created.body.order.code, /^FT-[0-9A-F]{6}$/);

  const fetched = await api(`/api/orders/${created.body.order.id}`);
  assert.equal(fetched.status, 200);
  assert.equal(fetched.body.order.buyer.email, 'nodira@example.com');

  const after = await api('/api/stadiums/st-metropol');
  for (const seat of available) {
    assert.equal(
      after.body.seats.find((candidate) => candidate.id === seat.id).status,
      'sold',
    );
  }

  const duplicate = await post('/api/orders', payload);
  assert.equal(duplicate.status, 409);

  const badEmail = await post('/api/orders', { ...payload, buyer: { name: 'A', email: 'nope' } });
  assert.equal(badEmail.status, 400);
});

test('admin can sign in and add a stadium that customers can browse', async () => {
  const session = await api('/api/admin/session');
  assert.equal(session.body.authenticated, false);
  assert.equal(session.body.needsSetup, true);

  const unauthorized = await post('/api/admin/stadiums', { name: 'Blocked', city: 'Nowhere' });
  assert.equal(unauthorized.status, 401);

  const shortPassword = await post('/api/admin/setup', { password: 'short' });
  assert.equal(shortPassword.status, 400);

  const setup = await post('/api/admin/setup', { password: 'tickets-2026' });
  assert.equal(setup.status, 201);
  const cookie = setup.cookies.map((entry) => entry.split(';')[0]).join('; ');
  assert.ok(cookie.includes('fortoken_admin='));

  const invalid = await post(
    '/api/admin/stadiums',
    { name: 'Incomplete', city: 'Test', sections: [], events: [] },
    cookie,
  );
  assert.equal(invalid.status, 400);

  const created = await post(
    '/api/admin/stadiums',
    {
      name: 'Riverside Park',
      city: 'Porto',
      description: 'Compact riverside ground.',
      events: [{ name: 'Riverside Cup', date: '2026-09-12', priceMultiplier: 1.4 }],
      sections: [
        { name: 'Main Stand', side: 'west', rows: 8, seatsPerRow: 10, price: 40 },
        { name: 'Family Curve', side: 'north', rows: 6, seatsPerRow: 8, price: 20 },
      ],
    },
    cookie,
  );
  assert.equal(created.status, 201);
  assert.equal(created.body.stadium.capacity, 128);

  const list = await api('/api/stadiums');
  const listed = list.body.stadiums.find((stadium) => stadium.name === 'Riverside Park');
  assert.ok(listed, 'new stadium must be visible to customers');

  const detail = await api(`/api/stadiums/${created.body.stadium.id}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.seats.length, 128);
  assert.equal(detail.body.events[0].name, 'Riverside Cup');

  const removed = await api(`/api/admin/stadiums/${created.body.stadium.id}`, {
    method: 'DELETE',
    headers: { cookie },
  });
  assert.equal(removed.status, 200);

  const afterDelete = await api('/api/stadiums');
  assert.ok(!afterDelete.body.stadiums.some((stadium) => stadium.name === 'Riverside Park'));
});
