import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openDb, audit } from './db.js';
import { checkPassword, openSession, readSession, closeSession, limiter, deviceKey, verify } from './auth.js';
import { ingest, validSample, INTERVAL } from './ingest.js';
import { PROFILES, LIMITS, forecast, timeToLimit, permissibleLoad } from './thermal.js';

const STATIC = Object.fromEntries([
  ['/', 'index.html', 'text/html'], ['/app.js', 'app.js', 'text/javascript'], ['/chart.js', 'chart.js', 'text/javascript'],
  ['/style.css', 'style.css', 'text/css'], ['/icon.svg', 'icon.svg', 'image/svg+xml'],
].map(([url, file, type]) => [url, { file: new URL(`../public/${file}`, import.meta.url), type }]));

const HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin',
};

class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}
const need = (ok, status, message, extra) => { if (!ok) throw new HttpError(status, message, extra); };

async function readBody(req, max = 4096) {
  let size = 0;
  const parts = [];
  for await (const c of req) {
    size += c.length;
    need(size <= max, 413, 'Request is too large');
    parts.push(c);
  }
  return Buffer.concat(parts).toString('utf8');
}
const parse = (text) => { try { return JSON.parse(text); } catch { throw new HttpError(400, 'Body is not valid JSON'); } };
const number = (v, fallback, lo, hi) => {
  if (v === null) return fallback;
  const n = Number(v);
  need(v !== '' && Number.isFinite(n) && n >= lo && n <= hi, 400, `Value must be between ${lo} and ${hi}`);
  return n;
};

export function createApp({ db, master, secureCookie = false }) {
  const perName = limiter(5), perAddress = limiter(30);
  const cookie = (req) => /(?:^|;\s*)thm=([\w-]{43})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
  const setCookie = (value, age) =>
    `thm=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${secureCookie ? '; Secure' : ''}`;

  const getTx = (id) => {
    const tx = db.prepare('SELECT * FROM transformers WHERE id = ?').get(id);
    need(tx, 404, 'No transformer with that ID');
    return tx;
  };
  const latest = (id) => db.prepare('SELECT * FROM samples WHERE tx = ? ORDER BY t DESC LIMIT 1').get(id);
  // Forecasts start from the measured oil temperature and use the unit's own observed rise.
  function outlookBase(tx, s) {
    const st = JSON.parse(tx.state);
    const p = PROFILES[tx.profile];
    return { p: { ...p, oilRise: p.oilRise * st.ratio }, state: { ...st.model, oil: s.top_oil }, st };
  }

  const routes = {
    'POST /api/telemetry': async ({ req }) => {
      const id = String(req.headers['x-device'] ?? ''), sentAt = String(req.headers['x-sent-at'] ?? '');
      const body = await readBody(req);
      need(/^[A-Z0-9-]{1,16}$/.test(id) && verify(deviceKey(master, id), id, sentAt, body, req.headers['x-signature'] ?? ''),
        401, 'Signature check failed');
      need(Math.abs(Date.now() - Number(sentAt)) < 120e3, 401, 'Message is too old');
      const tx = getTx(id), sample = parse(body);
      need(validSample(sample), 422, 'Sample is outside the accepted range');
      need(sample.seq > tx.last_seq, 409, 'Sample was already received', { lastSeq: tx.last_seq });
      ingest(db, tx, sample);
      return { ok: true };
    },
    'POST /api/login': async ({ req, res }) => {
      const { user, password } = parse(await readBody(req)) ?? {};
      need(typeof user === 'string' && typeof password === 'string' && user.length <= 64 && password.length <= 256,
        400, 'Enter a user name and password');
      const addr = req.socket.remoteAddress;
      need(!perName.blocked(user) && !perAddress.blocked(addr), 429, 'Too many attempts. Try again in 15 minutes.');
      const found = await checkPassword(db, user, password);
      if (!found) {
        perName.fail(user); perAddress.fail(addr);
        audit(db, null, 'sign-in failed', user);
        throw new HttpError(401, 'User name or password is wrong');
      }
      perName.clear(user);
      const s = openSession(db, found.name);
      res.setHeader('Set-Cookie', setCookie(s.token, s.maxAge));
      audit(db, found.name, 'signed in');
      return found;
    },
    'POST /api/logout': async ({ req, res, user }) => {
      closeSession(db, cookie(req));
      res.setHeader('Set-Cookie', setCookie('', 0));
      audit(db, user.name, 'signed out');
      return { ok: true };
    },
    'GET /api/me': async ({ user }) => user, // null when signed out
    'GET /api/fleet': async () => ({
      limits: LIMITS,
      units: db.prepare('SELECT * FROM transformers ORDER BY id').all().map((tx) => {
        const s = latest(tx.id);
        const unit = { id: tx.id, name: tx.name, kva: tx.kva, profile: tx.profile, receivedAt: tx.received_at };
        if (!s) return { ...unit, sample: null, alarms: [] };
        const { p, state, st } = outlookBase(tx, s);
        const aged = db.prepare('SELECT SUM(ageing) * ? / 60.0 AS h, COUNT(*) * ? / 60.0 AS span FROM samples WHERE tx = ? AND t > ?')
          .get(INTERVAL, INTERVAL, tx.id, s.t - 7 * 1440);
        return { ...unit, sample: s, ratio: st.ratio / st.detector.gain, calibrating: st.detector.n < 288,
          toLimit: timeToLimit(p, state, s.load, s.ambient, { horizon: 720 }), aged,
          alarms: db.prepare('SELECT id, kind, ack_by FROM alarms WHERE tx = ? AND closed IS NULL').all(tx.id) };
      }),
    }),
    'GET /api/series': async ({ query }) => {
      const tx = getTx(query.get('id')), hours = number(query.get('hours'), 24, 1, 168);
      const s = latest(tx.id);
      if (!s) return [];
      const every = Math.max(1, Math.round(hours / 24)) * INTERVAL;
      return db.prepare(`SELECT t, load, ambient, top_oil, hot_spot FROM samples
                         WHERE tx = ? AND t > ? AND (? - t) % ? = 0 ORDER BY t`).all(tx.id, s.t - hours * 60, s.t, every);
    },
    'GET /api/outlook': async ({ query }) => {
      const tx = getTx(query.get('id')), s = latest(tx.id);
      need(s, 409, 'No samples received yet');
      const load = number(query.get('load'), s.load, 0, 1.5), hours = number(query.get('hours'), 4, 1, 12);
      const { p, state } = outlookBase(tx, s);
      return { load, hours, points: forecast(p, state, load, s.ambient, hours * 60, 10),
        toLimit: timeToLimit(p, state, load, s.ambient, { horizon: hours * 60 }),
        permissible: permissibleLoad(p, state, s.ambient, hours * 60) };
    },
    'GET /api/alarms': async () =>
      db.prepare('SELECT * FROM alarms ORDER BY closed IS NOT NULL, ack_by IS NOT NULL, opened DESC LIMIT 100').all(),
    'POST /api/ack': async ({ req, user }) => {
      need(user.role === 'engineer', 403, 'Only engineers can acknowledge alarms');
      const { id, note } = parse(await readBody(req)) ?? {};
      need(Number.isSafeInteger(id) && typeof note === 'string' && note.trim().length >= 3 && note.length <= 300,
        400, 'Write a short note, 3 to 300 characters');
      const done = db.prepare('UPDATE alarms SET ack_by = ?, ack_note = ?, ack_at = ? WHERE id = ? AND ack_by IS NULL')
        .run(user.name, note.trim(), Date.now(), id);
      need(done.changes === 1, 409, 'That alarm is already acknowledged');
      audit(db, user.name, 'acknowledged alarm', String(id));
      return { ok: true };
    },
    'GET /api/audit': async ({ user }) => {
      need(user.role === 'engineer', 403, 'Only engineers can see the activity log');
      return db.prepare('SELECT at, user, action, detail FROM audit ORDER BY id DESC LIMIT 50').all();
    },
  };
  const OPEN = new Set(['POST /api/telemetry', 'POST /api/login', 'GET /api/me']);

  return http.createServer(async (req, res) => {
    for (const [k, v] of Object.entries(HEADERS)) res.setHeader(k, v);
    const send = (status, value) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(value));
    };
    try {
      const url = new URL(req.url, 'http://local');
      const file = req.method === 'GET' && Object.hasOwn(STATIC, url.pathname) ? STATIC[url.pathname] : null;
      if (file) {
        res.writeHead(200, { 'Content-Type': `${file.type}; charset=utf-8`, 'Cache-Control': 'no-cache' });
        return res.end(readFileSync(file.file));
      }
      const key = `${req.method} ${url.pathname}`;
      need(Object.hasOwn(routes, key), 404, 'Not found');
      if (req.method === 'POST') {
        need((req.headers['content-type'] ?? '').startsWith('application/json'), 415, 'Send JSON');
        const origin = req.headers.origin;
        need(!origin || (URL.canParse(origin) && new URL(origin).host === req.headers.host), 403, 'Request came from another site');
      }
      const user = readSession(db, cookie(req));
      need(OPEN.has(key) || user, 401, 'Sign in first');
      send(200, await routes[key]({ req, res, user, query: url.searchParams }));
    } catch (e) {
      if (!(e instanceof HttpError)) console.error(e);
      const known = e instanceof HttpError;
      if (!res.headersSent) send(known ? e.status : 500, { error: known ? e.message : 'Something went wrong on the server', ...(known ? e.extra : null) });
      else res.end();
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!existsSync('data/master.key')) {
    console.error('No data yet. Run "npm run seed" first.');
    process.exit(1);
  }
  const port = Number(process.env.PORT ?? 4310), host = process.env.HOST ?? '127.0.0.1';
  const app = createApp({ db: openDb(), master: readFileSync('data/master.key'), secureCookie: process.env.HTTPS === '1' });
  app.requestTimeout = 10e3;
  app.listen(port, host, () => console.log(`Transformer monitor on http://${host}:${port}`));
}
