// Simulated transformer and weather. Nothing here is field data.
// The "true" plant deliberately differs from the monitoring model: its rise, exponent and oil time constant
// are perturbed and the sensors are noisy, so the monitor is never tested against a copy of itself.
import { PROFILES, step, steadyState, hotSpot } from '../src/thermal.js';

export function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const gauss = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

const bump = (h, centre, width) => {
  const d = Math.min(Math.abs(h - centre), 24 - Math.abs(h - centre));
  return Math.exp(-0.5 * (d / width) ** 2);
};

export function createPlant({ profile, seed, baseLoad = 0.45, eveningPeak = 0.35, dayPeak = 0.2,
  ambientMean = 34, ambientSwing = 8, fault = null, startMinute = 0 }) {
  const r = rng(seed);
  const nominal = PROFILES[profile];
  const p = { ...nominal,
    oilRise: nominal.oilRise * (1 + 0.03 * gauss(r)),
    x: nominal.x * (1 + 0.02 * gauss(r)),
    tauO: nominal.tauO * (1 + 0.08 * gauss(r)) };
  let minute = startMinute, loadNoise = 0, weather = 0, state = null;

  // severity 0.3 means the oil rise grows by 30 % once the fault is fully developed
  const degradation = (m) => !fault || m < fault.start ? 1
    : 1 + fault.severity * Math.min(1, (m - fault.start) / fault.ramp);

  return {
    next(minutes = 5) {
      const h = (minute / 60) % 24;
      loadNoise = 0.95 * loadNoise + 0.01 * gauss(r);
      weather = 0.998 * weather + 0.08 * gauss(r);
      const load = Math.max(0.05, baseLoad + eveningPeak * bump(h, 20.5, 2) + dayPeak * bump(h, 14, 3) + loadNoise);
      const ambient = ambientMean + ambientSwing * Math.cos((2 * Math.PI * (h - 15.5)) / 24) + weather;
      const live = { ...p, oilRise: p.oilRise * degradation(minute) };
      state = state ? step(live, state, load, ambient, minutes) : steadyState(live, load, ambient);
      minute += minutes;
      return {
        minute, trueHotSpot: hotSpot(state), trueTopOil: state.oil,
        load: +(load + 0.003 * gauss(r)).toFixed(4),
        ambient: +(ambient + 0.3 * gauss(r)).toFixed(2),
        topOil: +(state.oil + 0.5 * gauss(r)).toFixed(2),
      };
    },
  };
}
