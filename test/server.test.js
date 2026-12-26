import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { openDb } from '../src/db.js';
import { createUser, deviceKey, sign } from '../src/auth.js';
import { createApp } from '../src/server.js';

const master = randomBytes(32), pw = randomBytes(9).toString('hex');
const db = openDb(':memory:');
let app, base;
before(async () => {
  await createUser(db, 'eng', 'engineer', pw);
  await createUser(db, 'view', 'viewer', pw);
  db.prepare("INSERT INTO transformers (id, name, kva, profile) VALUES ('TX-9','Test',200,'ONAN-D')").run();
  app = createApp({ db, master });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.address().port}`;
});
after(() => { app.close(); db.close(); });

const post = (path, body, headers = {}) => fetch(base + path, { method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const login = async (user) => (await post('/api/login', { user, password: pw })).headers.get('set-cookie').split(';')[0];
function telemetry(sample, { sentAt = Date.now(), id = 'TX-9', key = deviceKey(master, id), tamper } = {}) {
  const body = JSON.stringify(sample);
  return post('/api/telemetry', tamper ?? body, { 'X-Device': id, 'X-Sent-At': String(sentAt), 'X-Signature': sign(key, id, String(sentAt), body) });
}
const good = { seq: 1, load: 0.6, ambient: 30, topOil: 60 };

test('data needs a session', async () => {
  for (const p of ['fleet', 'alarms', 'audit', 'series?id=TX-9']) assert.equal((await fetch(`${base}/api/${p}`)).status, 401);
});
test('session cookie is HttpOnly and SameSite=Strict', async () => {
  const c = (await post('/api/login', { user: 'view', password: pw })).headers.get('set-cookie');
  assert.match(c, /HttpOnly/); assert.match(c, /SameSite=Strict/);
});
test('telemetry rejects forged, altered, stale, replayed and absurd samples', async () => {
  assert.equal((await telemetry(good, { key: randomBytes(32) })).status, 401);
  assert.equal((await telemetry(good, { tamper: JSON.stringify({ ...good, load: 0.1 }) })).status, 401);
  assert.equal((await telemetry(good, { sentAt: Date.now() - 600e3 })).status, 401);
  assert.equal((await telemetry({ ...good, topOil: 900 })).status, 422);
  assert.equal((await telemetry(good)).status, 200);
  assert.equal((await telemetry(good)).status, 409);
});
test('viewer cannot acknowledge; engineer can, once', async () => {
  await telemetry({ seq: 2, load: 1.4, ambient: 40, topOil: 118 });
  const { id } = db.prepare("SELECT id FROM alarms WHERE kind = 'top-oil'").get();
  const body = { id, note: 'Load shifted' };
  assert.equal((await post('/api/ack', body, { Cookie: await login('view') })).status, 403);
  const Cookie = await login('eng');
  assert.equal((await post('/api/ack', body, { Cookie, Origin: 'https://evil.example' })).status, 403);
  assert.equal((await post('/api/ack', body, { Cookie })).status, 200);
  assert.equal((await post('/api/ack', body, { Cookie })).status, 409);
});
test('sign-out ends the session on the server', async () => {
  const Cookie = await login('view');
  assert.equal((await fetch(`${base}/api/me`, { headers: { Cookie } })).status, 200);
  await post('/api/logout', {}, { Cookie });
  assert.equal((await fetch(`${base}/api/fleet`, { headers: { Cookie } })).status, 401);
});
test('bad input gives 4xx, never 500', async () => {
  const Cookie = await login('view');
  for (const q of ['series?id=x', 'series?id=TX-9&hours=abc', 'outlook?id=TX-9&load=99', "series?id=' OR 1=1--"]) {
    const s = (await fetch(`${base}/api/${q}`, { headers: { Cookie } })).status;
    assert.ok(s >= 400 && s < 500, `${q} gave ${s}`);
  }
  assert.equal((await post('/api/login', 'null')).status, 400);
  assert.equal((await post('/api/login', 'x'.repeat(5000))).status, 413);
});
test('sign-in locks after five wrong passwords', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await post('/api/login', { user: 'eng', password: 'no' })).status, 401);
  assert.equal((await post('/api/login', { user: 'eng', password: pw })).status, 429);
});
