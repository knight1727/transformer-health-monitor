// Cooling-fault detector.
// The measured top-oil rise is compared with the rise the thermal model predicts from the same load and
// ambient. The first day calibrates a single gain that absorbs nameplate tolerance; after that a one-sided
// CUSUM accumulates any persistent excess, so slow radiator or fan problems show long before a limit is hit.

export const DETECTOR = { calibrationSamples: 288, slack: 1.5, threshold: 24 };

export const newDetector = () => ({ n: 0, sumMeasured: 0, sumModel: 0, gain: 1, cusum: 0, residual: 0, tripped: false });

export function updateDetector(d, measuredOil, modelOil, ambient, cfg = DETECTOR) {
  const measuredRise = measuredOil - ambient;
  const modelRise = modelOil - ambient;
  const s = { ...d, n: d.n + 1 };
  if (s.n <= cfg.calibrationSamples) {
    s.sumMeasured += measuredRise;
    s.sumModel += modelRise;
    if (s.n === cfg.calibrationSamples && s.sumModel > 0) s.gain = s.sumMeasured / s.sumModel;
    s.residual = 0;
    return s;
  }
  s.residual = measuredRise - s.gain * modelRise;
  // Capped so that the statistic can fall again after a repair.
  s.cusum = Math.min(4 * cfg.threshold, Math.max(0, s.cusum + s.residual - cfg.slack));
  if (s.cusum > cfg.threshold) s.tripped = true;
  else if (s.cusum === 0) s.tripped = false;
  return s;
}
