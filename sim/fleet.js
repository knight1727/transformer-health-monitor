// Four fictional units with different stories. Names and loadings are invented for the demonstration.
const DAY = 1440;
export const HISTORY_DAYS = 7;
export const FLEET = [
  { id: 'TX-01', name: 'Campus feeder', kva: 200, profile: 'ONAN-D', seed: 11, baseLoad: 0.4, eveningPeak: 0.25 },
  { id: 'TX-02', name: 'Bazaar feeder', kva: 100, profile: 'ONAN-D', seed: 23, baseLoad: 0.58, eveningPeak: 0.52, dayPeak: 0.25 },
  { id: 'TX-03', name: 'Tube-well feeder', kva: 630, profile: 'ONAN-D', seed: 37, baseLoad: 0.5, eveningPeak: 0.2, dayPeak: 0.3,
    fault: { start: 4 * DAY, ramp: 2 * DAY, severity: 0.3 } },
  { id: 'TX-04', name: 'Grid station T1', kva: 13000, profile: 'ONAF-P', seed: 41, baseLoad: 0.5, eveningPeak: 0.3 },
];
