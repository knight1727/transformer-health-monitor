import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlant } from '../sim/plant.js';
import { PROFILES, step, steadyState } from '../src/thermal.js';
import { newDetector, updateDetector } from '../src/detector.js';

function run(fault, days = 10, seed = 5) {
  const p = PROFILES['ONAN-D'];
  const plant = createPlant({ profile: 'ONAN-D', seed, fault });
  let model, d = newDetector(), first = null;
  for (let i = 0; i < days * 288; i++) {
    const m = plant.next();
    model = model ? step(p, model, m.load, m.ambient, 5) : steadyState(p, m.load, m.ambient);
    d = updateDetector(d, m.topOil, model.oil, m.ambient);
    if (d.tripped && first === null) first = m.minute;
  }
  return first;
}

test('healthy unit raises no cooling alarm', () => assert.equal(run(null), null));
test('30 % cooling loss is found after it starts and within two days', () => {
  const start = 3 * 1440;
  const at = run({ start, ramp: 1440, severity: 0.3 });
  assert.ok(at > start && at < start + 2 * 1440, `tripped at ${at}`);
});
