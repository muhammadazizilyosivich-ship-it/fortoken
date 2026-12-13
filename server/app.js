import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import {
  buildSeats,
  normalizeEvents,
  normalizeStadiumInput,
  seatPriceCents,
} from '../shared/layout.js';
import { createStore } from './store.js';

const SESSION_COOKIE = 'fortoken_admin';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_SEATS_PER_ORDER = 6;

const signSession = (secret) => {
  const payload = Buffer.from(
    JSON.stringify({ sub: 'admin', exp: Date.now() + SESSION_TTL_MS }),
  ).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
};

const verifySession = (secret, token) => {
  if (typeof token !== 'string' || !token.includes('.')) return false;
  const [payload, signature] = token.split('.');
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof data.exp === 'number' && data.exp > Date.now();
  } catch {
    return false;
  }
};

const readCookies = (req) => {
  const header = req.headers.cookie;
  const jar = {};
  if (typeof header !== 'string') return jar;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    if (!key) continue;
    jar[key] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return jar;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const makeId = (prefix) => `${prefix}-${crypto.randomUUID().slice(0, 8)}`;

const orderCode = () =>
  `FT-${crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 6)}`;

const soldSeatMap = (orders, stadiumId, eventId) => {
  const map = new Map();
  for (const order of orders) {
    if (order.stadiumId !== stadiumId || order.eventId !== eventId) continue;
    for (const seat of order.seats) map.set(seat.seatId, order.id);
  }
  return map;
};

const summarizeStadium = (stadium, orders) => {
  const now = Date.now();
  const upcoming = stadium.events
    .filter((event) => event.date && new Date(event.date).getTime() >= now)
    .sort((a, b) => new Date(a.date) - new Date(b.date));
  const nextEvent = upcoming[0] || stadium.events[0] || null;

  let sold = 0;
  let revenueCents = 0;
  for (const order of orders) {
    if (order.stadiumId !== stadium.id) continue;
    sold += order.seats.length;
    revenueCents += order.totalCents;
  }

  return {
    id: stadium.id,
    name: stadium.name,
    city: stadium.city,
    description: stadium.description,
    capacity: stadium.capacity,
    sectionCount: stadium.sections.length,
    eventCount: stadium.events.length,
    nextEvent,
    colors: stadium.sections.slice(0, 4).map((section) => section.color),
    soldSeats: sold,
    revenueCents,
  };
};

export function createApp(options = {}) {
  const store = options.store || createStore();
  const distDir = options.distDir || path.join(process.cwd(), 'dist');
  const app = express();
  const loginAttempts = new Map();

  app.disable('x-powered-by');
  app.set('trust proxy', true);
  app.use(express.json({ limit: '256kb' }));

  const isAdmin = (req) => verifySession(store.secret(), readCookies(req)[SESSION_COOKIE]);

  const setSessionCookie = (req, res) => {
    const token = signSession(store.secret());
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: req.secure,
      maxAge: SESSION_TTL_MS,
      path: '/',
    });
  };

  const requireAdmin = (req, res, next) => {
    if (!isAdmin(req)) {
      res.status(401).json({ error: 'Admin sign-in required.' });
      return;
    }
    next();
  };

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, stadiums: store.stadiums().length });
  });

  app.get('/api/stadiums', (req, res) => {
    const orders = store.orders();
    res.json({
      stadiums: store.stadiums().map((stadium) => summarizeStadium(stadium, orders)),
    });
  });

  app.get('/api/stadiums/:id', (req, res) => {
    const stadium = store.findStadium(req.params.id);
    if (!stadium) {
      res.status(404).json({ error: 'Stadium not found.' });
      return;
    }

    const requested = typeof req.query.eventId === 'string' ? req.query.eventId : '';
    const event =
      stadium.events.find((candidate) => candidate.id === requested) || stadium.events[0] || null;
    const sold = event ? soldSeatMap(store.orders(), stadium.id, event.id) : new Map();
    const multiplier = event?.priceMultiplier ?? 1;

    const seats = buildSeats(stadium.sections).map((seat) => ({
      ...seat,
      priceCents: seatPriceCents(seat.priceCents, multiplier),
      status: sold.has(seat.id) ? 'sold' : 'available',
    }));

    const revenueCents = seats.reduce(
      (sum, seat) => (seat.status === 'sold' ? sum + seat.priceCents : sum),
      0,
    );

    res.json({
      stadium: {
        id: stadium.id,
        name: stadium.name,
        city: stadium.city,
        description: stadium.description,
        capacity: stadium.capacity,
      },
      sections: stadium.sections,
      events: stadium.events,
      eventId: event?.id ?? null,
      seats,
      stats: {
        capacity: seats.length,
        sold: seats.filter((seat) => seat.status === 'sold').length,
        available: seats.filter((seat) => seat.status === 'available').length,
        revenueCents,
      },
    });
  });

  app.post('/api/orders', (req, res) => {
    const body = req.body ?? {};
    const stadium = store.findStadium(String(body.stadiumId ?? ''));
    if (!stadium) {
      res.status(404).json({ error: 'Stadium not found.' });
      return;
    }

    const event = stadium.events.find((candidate) => candidate.id === body.eventId);
    if (!event) {
      res.status(400).json({ error: 'Choose an event for this stadium.' });
      return;
    }

    const seatIds = Array.isArray(body.seatIds)
      ? [...new Set(body.seatIds.filter((id) => typeof id === 'string'))]
      : [];
    if (seatIds.length === 0) {
      res.status(400).json({ error: 'Select at least one seat.' });
      return;
    }
    if (seatIds.length > MAX_SEATS_PER_ORDER) {
      res.status(400).json({ error: `You can book up to ${MAX_SEATS_PER_ORDER} seats at a time.` });
      return;
    }

    const buyerName = String(body.buyer?.name ?? '').trim();
    const buyerEmail = String(body.buyer?.email ?? '').trim();
    if (buyerName.length < 2) {
      res.status(400).json({ error: 'Enter the name for the booking.' });
      return;
    }
    if (!EMAIL_PATTERN.test(buyerEmail)) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }

    const sold = soldSeatMap(store.orders(), stadium.id, event.id);
    const sectionById = new Map(stadium.sections.map((section) => [section.id, section]));
    const seatsById = new Map(buildSeats(stadium.sections).map((seat) => [seat.id, seat]));

    const selected = [];
    for (const seatId of seatIds) {
      const seat = seatsById.get(seatId);
      if (!seat) {
        res.status(400).json({ error: `Seat ${seatId} does not exist in this stadium.` });
        return;
      }
      if (sold.has(seatId)) {
        res.status(409).json({ error: 'One of those seats was just sold. Please pick another.' });
        return;
      }
      const section = sectionById.get(seat.sectionId);
      selected.push({
        seatId: seat.id,
        sectionId: seat.sectionId,
        sectionName: section?.name ?? 'Section',
        row: seat.row,
        number: seat.number,
        priceCents: seatPriceCents(seat.priceCents, event.priceMultiplier),
      });
    }

    const order = {
      id: makeId('ord'),
      code: orderCode(),
      stadiumId: stadium.id,
      eventId: event.id,
      seats: selected,
      totalCents: selected.reduce((sum, seat) => sum + seat.priceCents, 0),
      buyer: { name: buyerName, email: buyerEmail },
      createdAt: new Date().toISOString(),
    };

    store.addOrder(order);

    res.status(201).json({
      order,
      stadium: { id: stadium.id, name: stadium.name, city: stadium.city },
      event,
    });
  });

  app.get('/api/orders/:id', (req, res) => {
    const order = store.findOrder(req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const stadium = store.findStadium(order.stadiumId);
    const event = stadium?.events.find((candidate) => candidate.id === order.eventId) ?? null;
    res.json({
      order,
      stadium: stadium ? { id: stadium.id, name: stadium.name, city: stadium.city } : null,
      event,
    });
  });

  app.get('/api/admin/session', (req, res) => {
    res.json({
      authenticated: isAdmin(req),
      needsSetup: store.needsSetup(),
      usingEnvPassword: store.usingEnvPassword(),
    });
  });

  app.post('/api/admin/setup', (req, res) => {
    if (!store.needsSetup()) {
      res.status(409).json({ error: 'An admin password is already configured.' });
      return;
    }
    const password = String(req.body?.password ?? '');
    if (password.length < 8) {
      res.status(400).json({ error: 'Use at least 8 characters for the admin password.' });
      return;
    }
    store.setAdminPassword(password);
    setSessionCookie(req, res);
    res.status(201).json({ ok: true });
  });

  app.post('/api/admin/login', (req, res) => {
    const key = req.ip || 'unknown';
    const now = Date.now();
    const record = loginAttempts.get(key);
    if (record && record.resetAt > now && record.count >= 10) {
      res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
      return;
    }

    const password = String(req.body?.password ?? '');
    if (!store.verifyAdminPassword(password)) {
      loginAttempts.set(key, {
        count: record && record.resetAt > now ? record.count + 1 : 1,
        resetAt: record && record.resetAt > now ? record.resetAt : now + 10 * 60 * 1000,
      });
      res.status(401).json({ error: 'Wrong admin password.' });
      return;
    }

    loginAttempts.delete(key);
    setSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/admin/logout', (req, res) => {
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  app.get('/api/admin/stadiums', requireAdmin, (req, res) => {
    const orders = store.orders();
    res.json({
      stadiums: store
        .stadiums()
        .map((stadium) => summarizeStadium(stadium, orders))
        .map((summary) => {
          const stadium = store.findStadium(summary.id);
          return {
            ...summary,
            sections: stadium.sections,
            events: stadium.events,
          };
        }),
    });
  });

  app.post('/api/admin/stadiums', requireAdmin, (req, res) => {
    const { value, errors } = normalizeStadiumInput(req.body ?? {});
    if (errors.length > 0) {
      res.status(400).json({ error: errors[0], errors });
      return;
    }

    const stadium = {
      id: makeId('st'),
      ...value,
      createdAt: new Date().toISOString(),
    };
    store.addStadium(stadium);
    res.status(201).json({ stadium: summarizeStadium(stadium, store.orders()) });
  });

  app.post('/api/admin/stadiums/:id/events', requireAdmin, (req, res) => {
    const stadium = store.findStadium(req.params.id);
    if (!stadium) {
      res.status(404).json({ error: 'Stadium not found.' });
      return;
    }
    const { events, errors } = normalizeEvents([req.body ?? {}]);
    if (errors.length > 0) {
      res.status(400).json({ error: errors[0], errors });
      return;
    }
    const event = events[0];
    store.addEvent(stadium.id, event);
    res.status(201).json({ event });
  });

  app.delete('/api/admin/stadiums/:id', requireAdmin, (req, res) => {
    const removed = store.deleteStadium(req.params.id);
    if (!removed) {
      res.status(404).json({ error: 'Stadium not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Not found.' });
  });

  if (fs.existsSync(path.join(distDir, 'index.html'))) {
    app.use(express.static(distDir, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((err, req, res, next) => {
    if (err && err.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Invalid JSON body.' });
      return;
    }
    console.error('Unhandled request error:', err);
    res.status(500).json({ error: 'Something went wrong on our side.' });
  });

  return app;
}
