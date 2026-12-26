// Creates a fresh database with a week of simulated history and two local accounts.
import { randomBytes } from 'node:crypto';
import { rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { openDb } from '../src/db.js';
import { createUser, deviceKey } from '../src/auth.js';
import { ingest } from '../src/ingest.js';
import { createPlant } from '../sim/plant.js';
import { FLEET, HISTORY_DAYS } from '../sim/fleet.js';

rmSync('data', { recursive: true, force: true });
mkdirSync('data');
const master = randomBytes(32);
writeFileSync('data/master.key', master, { mode: 0o600 });

const db = openDb();
const accounts = {};
for (const role of ['engineer', 'viewer']) {
  accounts[role] = randomBytes(9).toString('base64url');
  await createUser(db, role, role, accounts[role]);
}
writeFileSync('data/accounts.json', JSON.stringify(accounts, null, 2), { mode: 0o600 });
writeFileSync('data/device-keys.json',
  JSON.stringify(Object.fromEntries(FLEET.map((f) => [f.id, deviceKey(master, f.id).toString('hex')])), null, 2), { mode: 0o600 });

// History stops at 19:00 on day 8, just before the evening peak.
const samples = (HISTORY_DAYS * 1440 + 19 * 60) / 5;
db.exec('BEGIN');
for (const f of FLEET) {
  db.prepare('INSERT INTO transformers (id, name, kva, profile) VALUES (?,?,?,?)').run(f.id, f.name, f.kva, f.profile);
  const plant = createPlant(f), get = db.prepare('SELECT * FROM transformers WHERE id = ?');
  for (let seq = 1; seq <= samples; seq++) {
    const m = plant.next();
    ingest(db, get.get(f.id), { seq, load: m.load, ambient: m.ambient, topOil: m.topOil });
  }
}
db.exec('COMMIT');
console.log(`Seeded ${FLEET.length} transformers with ${samples} samples each. Sign-in details are in data/accounts.json`);
