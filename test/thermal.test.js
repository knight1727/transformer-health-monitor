import test from 'node:test';
import assert from 'node:assert/strict';
import { PROFILES, steadyState, hotSpot, ageingRate, step, timeToLimit, permissibleLoad } from '../src/thermal.js';

const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);

test('rated load at 20 degC gives the 98 degC reference hot spot and unit ageing', () => {
  for (const p of Object.values(PROFILES)) near(hotSpot(steadyState(p, 1, 20)), 98, 1e-9);
  near(ageingRate(98), 1, 1e-12);
  near(ageingRate(104), 2, 1e-12);
  near(ageingRate(110, true), 1, 1e-12);
});

test('difference equations follow the analytic step response', () => {
  const p = PROFILES['ONAN-D'], a = 25;
  const from = steadyState(p, 0.5, a), to = steadyState(p, 1.2, a);
  let s = from;
  for (let t = 1; t <= 600; t++) {
    s = step(p, s, 1.2, a, 1);
    const oil = to.oil + (from.oil - to.oil) * Math.exp(-t / (p.k11 * p.tauO));
    const h1 = to.h1 + (from.h1 - to.h1) * Math.exp(-t / (p.k22 * p.tauW));
    near(s.oil + s.h1, oil + h1, 0.6);
  }
});

test('step size is limited so a long interval stays stable', () => {
  const p = PROFILES['ONAN-D'];
  const once = step(p, steadyState(p, 0.3, 30), 1.4, 30, 60);
  let many = steadyState(p, 0.3, 30);
  for (let i = 0; i < 60; i++) many = step(p, many, 1.4, 30, 1);
  near(hotSpot(once), hotSpot(many), 1e-9);
});

test('permissible load falls with ambient temperature and with duration', () => {
  const p = PROFILES['ONAN-D'];
  const at = (a, m) => permissibleLoad(p, steadyState(p, 0.6, a), a, m);
  assert.ok(at(25, 240) > at(45, 240));
  assert.ok(at(40, 60) > at(40, 480));
});

test('permissible load is the boundary of timeToLimit', () => {
  const p = PROFILES['ONAN-D'], s = steadyState(p, 0.6, 40);
  const k = permissibleLoad(p, s, 40, 240);
  assert.equal(timeToLimit(p, s, k, 40, { horizon: 240 }), null);
  assert.ok(timeToLimit(p, s, k + 0.01, 40, { horizon: 240 }).minutes <= 240);
});
