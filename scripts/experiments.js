// Reproduces every number in the report. Output: report/results.json
import { writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { PROFILES, LIMITS, step, steadyState, hotSpot, permissibleLoad } from '../src/thermal.js';
import { newDetector, updateDetector } from '../src/detector.js';
import { createPlant } from '../sim/plant.js';

const p = PROFILES['ONAN-D'], DAY = 1440;
const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// 1. Numerical error against the closed-form response to a 0.5 -> 1.2 p.u. load step
const verification = [0.25, 0.5, 1, 2].map((dt) => {
  const a = 25, from = steadyState(p, 0.5, a), to = steadyState(p, 1.2, a);
  let s = from, worst = 0;
  for (let i = 1; i * dt <= 900; i++) {
    s = step(p, s, 1.2, a, dt, dt);
    const t = i * dt;
    const exact = to.oil + (from.oil - to.oil) * Math.exp(-t / p.tauO) + to.h1 + (from.h1 - to.h1) * Math.exp(-t / (p.k22 * p.tauW));
    worst = Math.max(worst, Math.abs(hotSpot(s) - exact));
  }
  return { dt, worst };
});

// 2. Cooling-fault detection on randomised plants
function trial(seed, severity, days, faultDay = 4) {
  const plant = createPlant({ profile: 'ONAN-D', seed, baseLoad: 0.5, eveningPeak: 0.25, dayPeak: 0.2,
    fault: severity ? { start: faultDay * DAY, ramp: 2 * DAY, severity } : null });
  let model, d = newDetector(), cusumAt = null, fixedAt = null, sq = 0, n = 0;
  for (let i = 0; i < days * 288; i++) {
    const m = plant.next();
    model = model ? step(p, model, m.load, m.ambient, 5) : steadyState(p, m.load, m.ambient);
    d = updateDetector(d, m.topOil, model.oil, m.ambient);
    const hot = m.topOil + model.h1 - model.h2;
    sq += (hot - m.trueHotSpot) ** 2; n++;
    if (d.tripped) cusumAt ??= m.minute;
    if (m.topOil >= LIMITS.topOil || hot >= LIMITS.hotSpot) fixedAt ??= m.minute;
  }
  return { cusumAt, fixedAt, rms: Math.sqrt(sq / n) };
}
// Trials are independent, so they are shared between worker threads. Seeds fix the result.
if (!isMainThread) {
  parentPort.postMessage(workerData.map((j) => ({ ...j, ...trial(j.seed, j.severity, j.days) })));
  process.exit();
}
async function runAll(jobs) {
  const n = Math.max(1, Math.min(6, availableParallelism() - 2));
  const parts = await Promise.all(Array.from({ length: n }, (_, k) => new Promise((ok, bad) =>
    new Worker(new URL(import.meta.url), { workerData: jobs.filter((_, i) => i % n === k) }).once('message', ok).once('error', bad))));
  return parts.flat();
}
const N = 200, WATCH = 14, SEVERITIES = [0.05, 0.1, 0.15, 0.2, 0.3, 0.4];
const ids = Array.from({ length: N }, (_, i) => i);
const all = await runAll([
  ...SEVERITIES.flatMap((severity) => ids.map((i) => ({ severity, seed: 1000 + i, days: 4 + WATCH }))),
  ...ids.map((i) => ({ severity: 0, seed: 5000 + i, days: 30 }))]);
const detection = SEVERITIES.map((severity) => {
  const start = 4 * DAY, r = all.filter((x) => x.severity === severity);
  const delays = r.filter((x) => x.cusumAt >= start && x.cusumAt !== null).map((x) => (x.cusumAt - start) / 60);
  return { severity, found: delays.length / N, early: r.filter((x) => x.cusumAt !== null && x.cusumAt < start).length / N, medianHours: delays.length ? median(delays) : null,
    slowestHours: delays.length ? Math.max(...delays) : null,
    fixedFound: r.filter((x) => x.fixedAt !== null && x.fixedAt >= start).length / N };
});
const healthy = all.filter((x) => x.severity === 0);
const falseAlarms = { units: N, days: 30, unitsWithAlarm: healthy.filter((x) => x.cusumAt !== null).length };
const hotSpotRms = { median: median(healthy.map((x) => x.rms)), worst: Math.max(...healthy.map((x) => x.rms)) };

// 3. Permissible load from a 0.6 p.u. preload
const rating = [1, 1.3].map((rise) => {
  const q = { ...p, oilRise: p.oilRise * rise };
  return { rise, rows: [20, 25, 30, 35, 40, 45, 50].map((a) => ({ ambient: a,
    byHours: Object.fromEntries([1, 2, 4, 8].map((h) => [h, permissibleLoad(q, steadyState(q, 0.6, a), a, h * 60)])) })) };
});

// 4. One example run for the figure
const example = [];
{
  const plant = createPlant({ profile: 'ONAN-D', seed: 37, baseLoad: 0.5, eveningPeak: 0.2, dayPeak: 0.3, fault: { start: 4 * DAY, ramp: 2 * DAY, severity: 0.3 } });
  let model, d = newDetector();
  for (let i = 0; i < 8 * 288; i++) {
    const m = plant.next();
    model = model ? step(p, model, m.load, m.ambient, 5) : steadyState(p, m.load, m.ambient);
    d = updateDetector(d, m.topOil, model.oil, m.ambient);
    if (i % 6 === 0) example.push({ day: m.minute / DAY, measured: m.topOil, expected: m.ambient + d.gain * (model.oil - m.ambient), cusum: d.cusum });
  }
}
const results = { verification, detection, falseAlarms, hotSpotRms, rating, example };
writeFileSync('report/results.json', JSON.stringify(results));
console.table(verification); console.table(detection); console.log(falseAlarms, hotSpotRms);
for (const r of rating) { console.log('rise factor', r.rise); console.table(r.rows.map((x) => ({ ambient: x.ambient, ...x.byHours }))); }
