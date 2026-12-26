# Transformer health monitor

Estimates the winding hot-spot temperature of oil-immersed transformers, tracks insulation ageing, forecasts how long a load can be carried, and warns when cooling gets weaker.

**All transformers and readings in this repository are simulated.** No field data or hardware is involved.

![Dashboard](report/figures/dashboard.png)

## What it does

- Runs the IEC 60076-7 thermal model on load, ambient and top-oil readings
- Detects cooling faults by comparing measured and expected oil temperature (self-calibrating CUSUM test)
- Answers "what if the load changes?" with a time to limit and a permissible load
- Accepts only signed telemetry and rejects old, repeated or impossible samples
- Gives operators a dashboard that works on desktop and phone, with viewer and engineer roles

## Results in simulation

| Added oil rise | Faults found | Median delay | Fixed 105/120 °C alarm |
|---|---|---|---|
| 5 % | 98.0 % | 54.5 h | 0 % |
| 10 % | 98.5 % | 35.8 h | 0 % |
| 15 % | 98.5 % | 21.9 h | 0 % |
| 20 % | 98.5 % | 19.1 h | 0 % |
| 30 % | 98.5 % | 15.2 h | 0 % |
| 40 % | 98.5 % | 13.1 h | 0 % |

200 randomised units per row, fault growing over two days. 1 of 200 healthy units gave a false alarm in 30 days. The method and its limits are in [the report](report/report.pdf).

## Run it

Needs Node.js 24 or newer. There are no packages to install.

```
npm run seed      # simulated history and two local accounts (data/accounts.json)
npm start         # http://127.0.0.1:4310
npm run device    # in a second terminal: live simulated devices
npm test
```

`npm run experiments` recreates the numbers in the report. With the server running, `node report/capture.js` and `node report/build.js` rebuild the screenshots and PDF.

## Layout

| Path | Contents |
|---|---|
| `src/thermal.js` | Thermal model, ageing, forecast, permissible load |
| `src/detector.js` | Cooling-fault detector |
| `src/ingest.js`, `src/server.js`, `src/auth.js` | Telemetry, web API, sessions and keys |
| `sim/` | Simulated transformers, weather and devices |
| `public/` | Dashboard |

Developed with AI assistance (Claude).
