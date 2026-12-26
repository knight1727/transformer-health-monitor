import { PROFILES, LIMITS, step, steadyState, ageingRate } from './thermal.js';
import { newDetector, updateDetector, DETECTOR } from './detector.js';

export const INTERVAL = 5; // minutes between samples

const inRange = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
export const validSample = (s) => s !== null && typeof s === 'object' && Number.isSafeInteger(s.seq) && s.seq > 0
  && inRange(s.load, 0, 3) && inRange(s.ambient, -40, 70) && inRange(s.topOil, -40, 200);

// Alarms close a little below the level that opened them, so noise cannot make them chatter.
function setAlarm(db, tx, kind, t, value, on, off) {
  const open = db.prepare('SELECT id, peak FROM alarms WHERE tx = ? AND kind = ? AND closed IS NULL').get(tx, kind);
  if (!open && on) db.prepare('INSERT INTO alarms (tx, kind, opened, peak) VALUES (?,?,?,?)').run(tx, kind, t, value);
  else if (open && off) db.prepare('UPDATE alarms SET closed = ? WHERE id = ?').run(t, open.id);
  else if (open && value > open.peak) db.prepare('UPDATE alarms SET peak = ? WHERE id = ?').run(value, open.id);
}

export function ingest(db, tx, sample, receivedAt = Date.now()) {
  const p = PROFILES[tx.profile];
  const prev = tx.state ? JSON.parse(tx.state) : null;
  const t = sample.seq * INTERVAL;
  const elapsed = prev ? (sample.seq - tx.last_seq) * INTERVAL : 0;
  const model = prev ? step(p, prev.model, sample.load, sample.ambient, elapsed)
    : steadyState(p, sample.load, sample.ambient);
  const detector = updateDetector(prev?.detector ?? newDetector(), sample.topOil, model.oil, sample.ambient);

  // Winding gradient comes from the model, oil temperature from the sensor.
  const hot = sample.topOil + model.h1 - model.h2;
  const ageing = ageingRate(hot);

  // Slow average of measured over modelled rise: how much hotter this unit runs than its nameplate says.
  const modelRise = model.oil - sample.ambient;
  let ratio = prev?.ratio ?? 1;
  if (modelRise > 10) ratio += 0.03 * ((sample.topOil - sample.ambient) / modelRise - ratio);

  db.exec('SAVEPOINT sample'); // also works inside the seeding transaction
  try {
    db.prepare('INSERT INTO samples VALUES (?,?,?,?,?,?,?,?,?)')
      .run(tx.id, t, sample.load, sample.ambient, sample.topOil, model.oil, hot, ageing, detector.cusum);
    db.prepare('UPDATE transformers SET last_seq = ?, state = ?, received_at = ? WHERE id = ?')
      .run(sample.seq, JSON.stringify({ model, detector, ratio }), receivedAt, tx.id);
    setAlarm(db, tx.id, 'hot-spot', t, hot, hot >= LIMITS.hotSpot, hot < LIMITS.hotSpot - 5);
    setAlarm(db, tx.id, 'top-oil', t, sample.topOil, sample.topOil >= LIMITS.topOil, sample.topOil < LIMITS.topOil - 5);
    setAlarm(db, tx.id, 'cooling', t, detector.residual, detector.tripped && detector.cusum > DETECTOR.threshold, !detector.tripped);
    db.exec('RELEASE sample');
  } catch (e) {
    db.exec('ROLLBACK TO sample; RELEASE sample');
    throw e;
  }
}
