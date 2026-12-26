// Plays the field devices: signs each sample and posts it. Simulated time runs faster than real time.
import { readFileSync } from 'node:fs';
import { sign } from '../src/auth.js';
import { createPlant } from './plant.js';
import { FLEET } from './fleet.js';

const base = process.env.SERVER ?? 'http://127.0.0.1:4310';
const every = Number(process.env.EVERY_MS ?? 5000); // real milliseconds per 5 simulated minutes
const keys = JSON.parse(readFileSync('data/device-keys.json', 'utf8'));

async function post(id, sample) {
  const body = JSON.stringify(sample), sentAt = String(Date.now());
  const r = await fetch(`${base}/api/telemetry`, { method: 'POST', body, headers: {
    'Content-Type': 'application/json', 'X-Device': id, 'X-Sent-At': sentAt,
    'X-Signature': sign(Buffer.from(keys[id], 'hex'), id, sentAt, body) } });
  return { status: r.status, ...(await r.json()) };
}

for (const f of FLEET) {
  const plant = createPlant(f);
  // Ask where the server stopped, then replay the plant silently up to that point.
  const probe = plant.next();
  const answer = await post(f.id, { seq: 1, load: probe.load, ambient: probe.ambient, topOil: probe.topOil });
  if (answer.status !== 200 && answer.status !== 409) throw new Error(`${f.id}: ${answer.error}`);
  let seq = 1;
  for (; seq < (answer.lastSeq ?? 1); seq++) plant.next();
  setInterval(async () => {
    const m = plant.next();
    seq += 1;
    try {
      const r = await post(f.id, { seq, load: m.load, ambient: m.ambient, topOil: m.topOil });
      if (r.status !== 200) console.error(f.id, r.status, r.error);
    } catch (e) { console.error(f.id, e.message); }
  }, every);
}
console.log(`Sending ${FLEET.length} devices to ${base}, one sample every ${every} ms`);
