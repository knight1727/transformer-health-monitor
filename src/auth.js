import { randomBytes, scrypt, timingSafeEqual, createHash, createHmac, hkdfSync } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const SESSION_MS = 8 * 3600e3;
const sha = (v) => createHash('sha256').update(v).digest('hex');

export async function createUser(db, name, role, password) {
  const salt = randomBytes(16);
  const hash = await derive(password, salt, 32, COST);
  db.prepare('INSERT INTO users (name, role, salt, hash) VALUES (?,?,?,?)').run(name, role, salt, hash);
}

const decoy = { salt: randomBytes(16), hash: randomBytes(32) };
export async function checkPassword(db, name, password) {
  const u = db.prepare('SELECT * FROM users WHERE name = ?').get(name);
  // Unknown users cost the same time as known ones, so names cannot be probed.
  const { salt, hash } = u ?? decoy;
  const same = timingSafeEqual(await derive(password, salt, 32, COST), hash);
  return u && same ? { name: u.name, role: u.role } : null;
}

export function openSession(db, user) {
  const token = randomBytes(32).toString('base64url');
  db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now());
  db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(sha(token), user, Date.now() + SESSION_MS);
  return { token, maxAge: SESSION_MS / 1000 };
}
export const readSession = (db, token) => token
  ? db.prepare(`SELECT u.name, u.role FROM sessions s JOIN users u ON u.name = s.user
                WHERE s.token_hash = ? AND s.expires > ?`).get(sha(token), Date.now()) ?? null
  : null;
export const closeSession = (db, token) => db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(token));

// Failed sign-ins per key in a sliding window.
export function limiter(max = 5, windowMs = 15 * 60e3) {
  const hits = new Map();
  const live = (k) => (hits.get(k) ?? []).filter((t) => t > Date.now() - windowMs);
  return {
    blocked: (k) => live(k).length >= max,
    fail(k) {
      if (hits.size > 10000) hits.clear();
      hits.set(k, [...live(k), Date.now()]);
    },
    clear: (k) => hits.delete(k),
  };
}

// Every device has its own key, derived from one master secret, so no device key is stored in the database.
export const deviceKey = (master, id) => Buffer.from(hkdfSync('sha256', master, 'thm-device', id, 32));
export const sign = (key, id, sentAt, body) => createHmac('sha256', key).update(`${id}.${sentAt}.${body}`).digest('hex');
export function verify(key, id, sentAt, body, signature) {
  const given = Buffer.from(String(signature), 'hex');
  const wanted = Buffer.from(sign(key, id, sentAt, body), 'hex');
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}
