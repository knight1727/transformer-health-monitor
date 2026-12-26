// Thermal model of an oil-immersed transformer, difference-equation form of IEC 60076-7.
// Temperatures in degC, temperature rises in K, time in minutes, load K in per unit.

export const PROFILES = {
  // Distribution transformer, natural oil / natural air cooling
  'ONAN-D': { x: 0.8, y: 1.6, R: 5, oilRise: 55, hsGradient: 23, k11: 1.0, k21: 1.0, k22: 2.0, tauO: 180, tauW: 4 },
  // Medium and large power transformers
  'ONAN-P': { x: 0.8, y: 1.3, R: 6, oilRise: 52, hsGradient: 26, k11: 0.5, k21: 2.0, k22: 2.0, tauO: 210, tauW: 10 },
  'ONAF-P': { x: 0.8, y: 1.3, R: 6, oilRise: 52, hsGradient: 26, k11: 0.5, k21: 2.0, k22: 2.0, tauO: 150, tauW: 7 },
};

// Normal cyclic loading limits.
export const LIMITS = { hotSpot: 120, topOil: 105 };

export const oilRiseTarget = (p, K) => p.oilRise * ((1 + p.R * K * K) / (1 + p.R)) ** p.x;
export const gradientTarget = (p, K) => p.hsGradient * K ** p.y;

export function steadyState(p, K, ambient) {
  const g = gradientTarget(p, K);
  return { oil: ambient + oilRiseTarget(p, K), h1: p.k21 * g, h2: (p.k21 - 1) * g };
}

export const hotSpot = (s) => s.oil + s.h1 - s.h2;

function advance(p, s, K, ambient, dt) {
  const g = gradientTarget(p, K);
  return {
    oil: s.oil + (dt / (p.k11 * p.tauO)) * (oilRiseTarget(p, K) - (s.oil - ambient)),
    h1: s.h1 + (dt / (p.k22 * p.tauW)) * (p.k21 * g - s.h1),
    h2: s.h2 + (dt / (p.tauO / p.k22)) * ((p.k21 - 1) * g - s.h2),
  };
}

// The step must stay below half the winding time constant, so long intervals are subdivided.
export function step(p, state, K, ambient, minutes, maxStep = 1) {
  const n = Math.max(1, Math.ceil(minutes / Math.min(maxStep, p.tauW / 2)));
  let s = state;
  for (let i = 0; i < n; i++) s = advance(p, s, K, ambient, minutes / n);
  return s;
}

// Relative ageing rate: 1.0 at 98 degC for ordinary kraft paper, at 110 degC for thermally upgraded paper.
export const ageingRate = (theta, upgraded = false) =>
  upgraded ? Math.exp(15000 / 383 - 15000 / (theta + 273)) : 2 ** ((theta - 98) / 6);

// Minutes until a limit is crossed at constant load and ambient; null if not within the horizon.
export function timeToLimit(p, state, K, ambient, { horizon = 1440, limits = LIMITS } = {}) {
  let s = state;
  for (let t = 0; t <= horizon; t++) {
    if (hotSpot(s) >= limits.hotSpot) return { minutes: t, limit: 'hotSpot' };
    if (s.oil >= limits.topOil) return { minutes: t, limit: 'topOil' };
    s = step(p, s, K, ambient, 1);
  }
  return null;
}

// Largest constant load that keeps both temperatures inside their limits for the whole duration.
export function permissibleLoad(p, state, ambient, minutes, { limits = LIMITS, cap = 1.5 } = {}) {
  const safe = (K) => timeToLimit(p, state, K, ambient, { horizon: minutes, limits }) === null;
  if (!safe(0)) return 0;
  if (safe(cap)) return cap;
  let lo = 0, hi = cap;
  while (hi - lo > 0.001) {
    const mid = (lo + hi) / 2;
    if (safe(mid)) lo = mid; else hi = mid;
  }
  return lo;
}

export function forecast(p, state, K, ambient, minutes, every = 15) {
  const out = [];
  let s = state;
  for (let t = 0; t <= minutes; t++) {
    if (t % every === 0) out.push({ t, topOil: s.oil, hotSpot: hotSpot(s) });
    s = step(p, s, K, ambient, 1);
  }
  return out;
}
