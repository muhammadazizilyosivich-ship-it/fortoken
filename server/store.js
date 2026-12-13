import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { seedState } from './seed.js';

const SCRYPT_KEY_LENGTH = 64;

const hashPassword = (password, salt) =>
  crypto.scryptSync(password, salt, SCRYPT_KEY_LENGTH).toString('hex');

const safeEqual = (a, b) => {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
};

/**
 * Tiny JSON document store. The whole ticketing dataset (stadiums, events,
 * orders, admin credentials) lives in one file so the demo has no database
 * service to provision.
 */
export function createStore(options = {}) {
  const dataDir = options.dir || process.env.DATA_DIR || path.join(process.cwd(), 'data');
  const file = path.join(dataDir, 'db.json');
  let state = null;

  const persist = () => {
    fs.mkdirSync(dataDir, { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
    fs.renameSync(tmp, file);
  };

  const load = () => {
    if (state) return state;
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (parsed && Array.isArray(parsed.stadiums)) state = parsed;
    } catch {
      state = null;
    }
    if (!state) {
      state = seedState();
      persist();
    }
    if (!state.secret) {
      state.secret = crypto.randomBytes(32).toString('hex');
      persist();
    }
    if (!state.admin) state.admin = { passwordHash: null, salt: null };
    if (!Array.isArray(state.orders)) state.orders = [];
    return state;
  };

  const envPassword = () => String(process.env.ADMIN_PASSWORD ?? '');

  return {
    file,
    load,
    save: persist,

    stadiums() {
      return load().stadiums;
    },
    findStadium(id) {
      return load().stadiums.find((stadium) => stadium.id === id) || null;
    },
    addStadium(stadium) {
      const data = load();
      data.stadiums.push(stadium);
      persist();
      return stadium;
    },
    deleteStadium(id) {
      const data = load();
      const index = data.stadiums.findIndex((stadium) => stadium.id === id);
      if (index === -1) return false;
      data.stadiums.splice(index, 1);
      data.orders = data.orders.filter((order) => order.stadiumId !== id);
      persist();
      return true;
    },
    addEvent(stadiumId, event) {
      const stadium = this.findStadium(stadiumId);
      if (!stadium) return null;
      stadium.events.push(event);
      persist();
      return event;
    },

    orders() {
      return load().orders;
    },
    findOrder(id) {
      return load().orders.find((order) => order.id === id) || null;
    },
    addOrder(order) {
      const data = load();
      data.orders.push(order);
      persist();
      return order;
    },
    ordersForEvent(stadiumId, eventId) {
      return load().orders.filter(
        (order) => order.stadiumId === stadiumId && order.eventId === eventId,
      );
    },

    secret() {
      return load().secret;
    },
    needsSetup() {
      if (envPassword()) return false;
      return !load().admin.passwordHash;
    },
    usingEnvPassword() {
      return Boolean(envPassword());
    },
    setAdminPassword(password) {
      const data = load();
      const salt = crypto.randomBytes(16).toString('hex');
      data.admin = { salt, passwordHash: hashPassword(password, salt) };
      persist();
    },
    verifyAdminPassword(password) {
      const fromEnv = envPassword();
      if (fromEnv) return safeEqual(fromEnv, String(password ?? ''));
      const { passwordHash, salt } = load().admin;
      if (!passwordHash || !salt) return false;
      return safeEqual(hashPassword(String(password ?? ''), salt), passwordHash);
    },
  };
}
