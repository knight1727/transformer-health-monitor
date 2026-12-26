# Transformer health monitor

Estimates the winding hot-spot temperature of oil-immersed transformers, tracks insulation ageing, forecasts how long a load can be carried, and warns when cooling gets weaker.

**All transformers and readings in this repository are simulated.** No field data or hardware is involved.

![Dashboard](report/figures/dashboard.png)

## Features

- Hot-spot estimate from load, ambient and oil temperature
- Early warning of weak cooling
- Load forecast: how much, for how long
- Signed telemetry, user roles and audit log

## Results in simulation

| Added oil rise | Faults found | Median delay | Fixed 105/120 °C alarm |
|---|---|---|---|
| 5 % | 98.0 % | 54.5 h | 0 % |
| 10 % | 98.5 % | 35.8 h | 0 % |
| 15 % | 98.5 % | 21.9 h | 0 % |
| 20 % | 98.5 % | 19.1 h | 0 % |
| 30 % | 98.5 % | 15.2 h | 0 % |
| 40 % | 98.5 % | 13.1 h | 0 % |

200 simulated units per row. Method and limits: [report](report/report.pdf).

## Run it

Needs Node.js 24 or newer. There are no packages to install.

```
npm run seed      # simulated history and two local accounts (data/accounts.json)
npm start         # http://127.0.0.1:4310
npm run device    # in a second terminal: live simulated devices
npm test
```

Developed with AI assistance (Claude).
