// Builds report/report.pdf. All results come from report/results.json (npm run experiments).
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { withPage } from './chrome.js';
const R = JSON.parse(readFileSync('report/results.json', 'utf8'));
const f = (v, d = 1) => v.toFixed(d), pct = (v, d = 1) => `${(v * 100).toFixed(d)}%`;

// ---------- figures (black and white SVG) ----------
function plot({ w = 340, h = 190, x, y, lines, xl, yl, xs, ys, marks = [], legend = true }) {
  const L = 38, B = 34, T = 10, Rr = 8;
  const px = (v) => L + ((v - x[0]) / (x[1] - x[0])) * (w - L - Rr), py = (v) => h - B - ((v - y[0]) / (y[1] - y[0])) * (h - B - T);
  const dash = ['', '6 3', '2 2.5', '8 3 2 3'];
  return `<svg viewBox="0 0 ${w} ${h}">
  ${ys.map((v) => `<line x1="${L}" x2="${w - Rr}" y1="${py(v)}" y2="${py(v)}" stroke="#ccc" stroke-width=".5"/><text x="${L - 4}" y="${py(v) + 3}" text-anchor="end">${v}</text>`).join('')}
  ${xs.map((v) => `<line x1="${px(v)}" x2="${px(v)}" y1="${h - B}" y2="${h - B + 3}" stroke="#000" stroke-width=".7"/><text x="${px(v)}" y="${h - B + 13}" text-anchor="middle">${v}</text>`).join('')}
  <path d="M${L} ${T}V${h - B}H${w - Rr}" fill="none" stroke="#000" stroke-width=".8"/>
  ${lines.map((l, i) => `<path d="${l.pts.map((p, k) => `${k ? 'L' : 'M'}${px(p[0]).toFixed(1)} ${py(p[1]).toFixed(1)}`).join('')}" fill="none" stroke="#000" stroke-width="${l.width ?? 1.1}" stroke-dasharray="${dash[i]}"/>${l.dots ? l.pts.map((p) => `<circle cx="${px(p[0])}" cy="${py(p[1])}" r="2.4"/>`).join('') : ''}`).join('')}
  ${marks.map((m) => m.x !== undefined ? `<line x1="${px(m.x)}" x2="${px(m.x)}" y1="${T}" y2="${h - B}" stroke="#000" stroke-width=".7" stroke-dasharray="1.5 2"/><text x="${px(m.x) + (m.left ? -3 : 3)}" y="${m.ty ?? T + 8}" text-anchor="${m.left ? 'end' : 'start'}">${m.t}</text>` : `<line x1="${L}" x2="${w - Rr}" y1="${py(m.y)}" y2="${py(m.y)}" stroke="#000" stroke-width=".7" stroke-dasharray="1.5 2"/><text x="${m.right ? w - Rr : L + 4}" y="${py(m.y) - 3}" text-anchor="${m.right ? 'end' : 'start'}">${m.t}</text>`).join('')}
  ${legend ? lines.map((l, i) => `<g transform="translate(${legend.x ?? w - 110} ${(legend.y ?? 14) + i * 12})"><line x2="22" stroke="#000" stroke-width="1.1" stroke-dasharray="${dash[i]}"/><text x="27" y="3">${l.name}</text></g>`).join('') : ''}
  <text x="${(L + w) / 2}" y="${h - 4}" text-anchor="middle">${xl}</text><text transform="translate(9 ${(h - B + T) / 2}) rotate(-90)" text-anchor="middle">${yl}</text></svg>`;
}
const box = (x, y, w, h, ...t) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff" stroke="#000"/>${t.map((s, i) => `<text x="${x + w / 2}" y="${y + h / 2 + 3 + (i - (t.length - 1) / 2) * 11}" text-anchor="middle" ${i ? '' : 'font-weight="bold"'}>${s}</text>`).join('')}`;
const arrow = (d) => `<path d="${d}" fill="none" stroke="#000" marker-end="url(#a)"/>`;
const defs = '<defs><marker id="a" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8Z"/></marker></defs>';

const architecture = `<svg viewBox="0 0 700 205">${defs}
${box(5, 20, 130, 62, 'Simulated devices', 'load, ambient, top oil', 'one sample per 5 min')}
${box(205, 20, 120, 62, 'Telemetry check', 'HMAC, age,', 'sequence, range')}
${box(375, 20, 130, 62, 'Thermal model', 'IEC 60076-7', 'hot spot, ageing')}
${box(555, 20, 140, 62, 'Cooling detector', 'calibrated residual,', 'one-sided CUSUM')}
${box(375, 130, 130, 56, 'SQLite database', 'samples, alarms,', 'users, audit log')}
${box(205, 130, 120, 56, 'Web API', 'sessions, roles,', 'forecast')}
${box(5, 130, 130, 56, 'Dashboard', 'desktop and mobile')}
${arrow('M135 51H203')}${arrow('M325 51H373')}${arrow('M505 51H553')}${arrow('M625 82V158H507')}${arrow('M440 82V128')}${arrow('M375 158H327')}${arrow('M205 158H137')}
<text x="169" y="45" text-anchor="middle">signed JSON</text><text x="171" y="152" text-anchor="middle">JSON</text></svg>`;

const dia = (x, y, w, h, a, b) => `<path d="M${x} ${y - h / 2}L${x + w / 2} ${y}L${x} ${y + h / 2}L${x - w / 2} ${y}Z" fill="#fff" stroke="#000"/><text x="${x}" y="${y - (b ? 2 : -3)}" text-anchor="middle">${a}</text>${b ? `<text x="${x}" y="${y + 9}" text-anchor="middle">${b}</text>` : ''}`;
const flow = `<svg viewBox="0 0 340 412">${defs}
${box(95, 4, 150, 26, 'New sample arrives')}${arrow('M170 30V46')}
${box(80, 48, 180, 36, 'Advance thermal model', 'with measured load and ambient')}${arrow('M170 84V100')}
${dia(170, 128, 140, 54, 'First 288', 'samples?')}${arrow('M240 128H262')}<text x="250" y="122" text-anchor="middle">Yes</text>
${box(264, 108, 72, 40, 'Add to gain', 'estimate')}
${arrow('M170 155V175')}<text x="177" y="169">No</text>
${box(80, 177, 180, 36, 'Residual', 'measured rise − gain × modelled rise')}${arrow('M170 213V229')}
${box(80, 231, 180, 36, 'Update CUSUM', 'add residual − 1.5 K, floor at 0')}${arrow('M170 267V283')}
${dia(170, 310, 140, 54, 'CUSUM', 'above 24 K?')}${arrow('M240 310H262')}<text x="250" y="304" text-anchor="middle">Yes</text>
${box(264, 290, 58, 40, 'Raise', 'alarm')}
${arrow('M170 337V360')}<text x="177" y="352">No</text>
${box(80, 362, 180, 36, 'Store sample', 'close alarm if CUSUM is 0')}
${arrow('M293 330V374H262')}${arrow('M331 148V388H262')}</svg>`;

const ex = R.example, trip = ex.find((e) => e.day > 1 && e.cusum > 24).day;
const figRise = plot({ x: [0, 8], y: [40, 110], xs: [0, 2, 4, 6, 8], ys: [40, 60, 80, 100], xl: 'Time (days)', yl: 'Top oil (°C)',
  lines: [{ name: 'Measured', pts: ex.map((e) => [e.day, e.measured]) }, { name: 'Expected', pts: ex.map((e) => [e.day, e.expected]) }],
  marks: [{ y: 105, t: '105 °C alarm level' }, { x: 4, t: 'fault starts', left: true, ty: 150 }], legend: { x: 52, y: 36 } });
const figCusum = plot({ h: 150, x: [0, 8], y: [0, 100], xs: [0, 2, 4, 6, 8], ys: [0, 25, 50, 75, 100], xl: 'Time (days)', yl: 'CUSUM (K)', legend: false,
  lines: [{ pts: ex.map((e) => [e.day, e.cusum]) }], marks: [{ y: 24, t: 'threshold 24' }, { x: trip, t: `alarm, day ${f(trip, 2)}`, left: true }] });
const figDelay = plot({ h: 170, x: [0, 45], y: [0, 60], xs: [5, 10, 15, 20, 30, 40], ys: [0, 20, 40, 60], xl: 'Final increase in oil rise (%)', yl: 'Median delay (h)', legend: false,
  lines: [{ dots: true, pts: R.detection.map((d) => [d.severity * 100, d.medianHours]) }], marks: [{ y: 48, t: 'fault fully developed at 48 h', right: true }] });
const figRating = plot({ h: 200, x: [20, 50], y: [80, 155], xs: [20, 25, 30, 35, 40, 45, 50], ys: [80, 100, 120, 140], xl: 'Ambient temperature (°C)', yl: 'Permissible load (%)',
  lines: [1, 2, 4, 8].map((h) => ({ name: `${h} h`, pts: R.rating[0].rows.map((r) => [r.ambient, r.byHours[h] * 100]) })), legend: { x: 280, y: 16 } });

// ---------- helpers for text ----------
let figN = 0, tabN = 0;
const fig = (body, caption, wide) => `<figure class="${wide ? 'wide' : ''}">${body}<figcaption>Fig. ${++figN}. ${caption}</figcaption></figure>`;
const roman = ['I', 'II', 'III', 'IV', 'V', 'VI'];
const table = (caption, head, rows) => `<div class="tab"><p class="cap">TABLE ${roman[tabN++]}<br>${caption}</p><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
let eqN = 0;
const eq = (m) => `<div class="eq"><math display="block">${m}</math><span>(${++eqN})</span></div>`;
const i = (s) => `<mi>${s}</mi>`, sub = (a, b) => `<msub><mi>${a}</mi><mtext>${b}</mtext></msub>`, o = (s) => `<mo>${s}</mo>`, n = (s) => `<mn>${s}</mn>`;
const frac = (a, b) => `<mfrac><mrow>${a}</mrow><mrow>${b}</mrow></mfrac>`, sup = (a, b) => `<msup><mrow>${a}</mrow><mrow>${b}</mrow></msup>`;
const det = Object.fromEntries(R.detection.map((d) => [d.severity, d]));
const at40 = R.rating.map((r) => r.rows.find((x) => x.ambient === 40).byHours[4]);

const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Hot-Spot, Ageing and Cooling-Fault Monitoring of Oil-Immersed Transformers</title><style>
@page { size: A4; margin: 19mm 16mm 20mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 10pt/1.19 "Times New Roman", Times, serif; color: #000; }
.cover { height: 256mm; display: flex; flex-direction: column; align-items: center; text-align: center; break-after: page; }
.cover img { width: 46mm; margin: 14mm 0 6mm; filter: grayscale(1) contrast(1.2); }
.cover .u { font-size: 17pt; font-weight: bold; } .cover .d { font-size: 12.5pt; margin-top: 2mm; }
.cover h1 { font-size: 23pt; line-height: 1.2; margin: 24mm 6mm 8mm; } .cover .s { font-size: 13pt; max-width: 135mm; line-height: 1.35; }
.cover table { margin-top: 20mm; width: auto; font-size: 12pt; border: 0; } .cover td { text-align: left; padding: 1.5mm 5mm; border: 0; }
.cover .n { margin-top: auto; font-size: 10.5pt; max-width: 140mm; line-height: 1.35; }
.title { font-size: 21pt; line-height: 1.15; text-align: center; font-weight: normal; margin: 0 0 4mm; } .auth { text-align: center; font-size: 11pt; margin: 0 0 6mm; line-height: 1.3; }
.cols { column-count: 2; column-gap: 6mm; text-align: justify; hyphens: auto; }
p { margin: 0; text-indent: 1em; orphans: 2; widows: 2; } .abs { font-weight: bold; font-size: 9pt; margin-bottom: 2mm; }
h2 { font-size: 10pt; font-weight: normal; text-align: center; margin: 3.5mm 0 1.5mm; font-variant: small-caps; break-after: avoid; } h3 { font-size: 10pt; font-style: italic; font-weight: normal; margin: 2mm 0 .8mm; break-after: avoid; }
figure { margin: 3mm 0; break-inside: avoid; } figure img, figure svg { display: block; width: 100%; } figure img { border: .5pt solid #000; } figure.narrow img { width: 52%; margin: auto; }
.wide { column-span: all; margin: 3mm 0; } svg text { font: 9.5px "Times New Roman", serif; } .wide svg text { font-size: 10.5px; }
figcaption { font-size: 8pt; margin-top: 1.2mm; text-align: left; }
.tab { break-inside: avoid; margin: 3mm 0; } .cap { text-align: center; text-indent: 0; font-size: 8pt; margin-bottom: 1mm; font-variant: small-caps; }
table { width: 100%; border-collapse: collapse; font-size: 8pt; border-top: 1pt solid #000; border-bottom: 1pt solid #000; } th { border-bottom: .5pt solid #000; font-weight: bold; } th, td { padding: .6mm 1mm; text-align: center; hyphens: none; } td:first-child, th:first-child { text-align: left; }
.eq { display: flex; align-items: center; margin: 1.5mm 0; font-size: 9.5pt; break-inside: avoid; } .eq math { flex: 1; }
ol.refs { font-size: 8pt; padding: 0; margin: 0; list-style: none; counter-reset: r; } .refs li { padding-left: 6mm; position: relative; margin-bottom: .8mm; } .refs li::before { counter-increment: r; content: "[" counter(r) "]"; position: absolute; left: 0; }
</style><body>
<section class="cover"><img src="assets/namal-logo.png" alt=""><p class="u">Namal University, Mianwali</p><p class="d">Department of Electrical Engineering</p>
<h1>Hot-Spot, Ageing and Cooling-Fault Monitoring of Oil-Immersed Transformers</h1><p class="s">A web monitoring system built on the IEC 60076-7 thermal model and tested on simulated transformers</p>
<table><tr><td>Student</td><td>Kamran Fareed</td></tr><tr><td>Roll number</td><td>NIM-BSEE-2021-17</td></tr><tr><td>Program</td><td>BS Electrical Engineering</td></tr><tr><td>Date</td><td>December 2026</td></tr></table>
<p class="n">Independent portfolio project. It was not submitted for university credit and has not been reviewed or approved by Namal University.</p></section>

<h1 class="title">Hot-Spot, Ageing and Cooling-Fault Monitoring of Oil‑Immersed Transformers</h1>
<p class="auth">Kamran Fareed<br><i>BS Electrical Engineering, Namal University, Mianwali, Pakistan</i></p>
<div class="cols">
<p class="abs"><i>Abstract</i>—The life of an oil-immersed transformer depends mainly on the temperature of its hottest winding insulation, which small distribution units rarely measure. This report describes a monitoring system that estimates that temperature from three inexpensive measurements: load, ambient temperature and top-oil temperature. It implements the difference-equation model of IEC 60076-7, converts temperature to insulation ageing, forecasts the time left before a limit is reached, and detects loss of cooling by comparing measured and expected oil temperature with a cumulative sum test. In simulation, a fault that raised the oil rise by 30% over two days was found after a median of ${f(det[0.3].medianHours)} hours, while the usual fixed temperature limits did not operate in any of ${R.falseAlarms.units} trials. One of ${R.falseAlarms.units} healthy units gave a false alarm in ${R.falseAlarms.days} days. All results are from simulation; no field data or hardware was used.</p>
<p class="abs"><i>Index Terms</i>—Condition monitoring, CUSUM, dynamic rating, hot-spot temperature, insulation ageing, power transformers.</p>

<h2>I. Introduction</h2>
<p>Distribution transformers in hot regions carry their highest load on summer evenings, when the oil is already warm from the day. The part at risk is the paper insulation at the winding hot spot. For ordinary kraft paper the ageing rate doubles for every 6 K above 98 °C [1], so a few hot hours can use more life than several normal days.</p>
<p>Two things are commonly missing at the distribution level. The first is an estimate of the hot spot itself, since a thermometer pocket only shows oil temperature. The second is early warning of cooling problems such as blocked radiators or low oil. A fixed alarm at 105 °C top oil says nothing about a unit that runs 20 K too warm at moderate load.</p>
<p>This project addresses both with a complete working system: a thermal model, a fault detector, a signed telemetry link, a database and a web dashboard for operators. The main contributions are (a) a detector that calibrates itself to each unit during its first day, (b) load forecasts that use the unit's observed cooling and not only its nameplate, and (c) an evaluation on randomised units that differ from the model used for monitoring.</p>

<h2>II. System Overview</h2>
<p>Fig. 1 shows the data path. Each device sends load, ambient and top-oil temperature every five minutes. The server checks the message, advances the thermal model, updates the detector and stores the result in one database transaction. The dashboard reads from the same database through a separate, authenticated interface.</p>
${fig(architecture, 'System structure. Devices are simulated; every other block is working software.', true)}

<h2>III. Thermal Model</h2>
<h3>A. Temperature equations</h3>
<p>Let <i>K</i> be the load in per unit and <i>θ</i><sub>a</sub> the ambient temperature. The top-oil temperature <i>θ</i><sub>o</sub> follows the first-order relation in IEC 60076-7 [1]</p>
${eq(`${o('Δ')}${sub('θ', 'o')}${o('=')}${frac(`${o('Δ')}${i('t')}`, `${sub('k', '11')}${sub('τ', 'o')}`)}<mrow>${o('[')}${o('Δ')}${sub('θ', 'or')}${sup(`${o('(')}${frac(`${n(1)}${o('+')}${i('R')}${sup(i('K'), n(2))}`, `${n(1)}${o('+')}${i('R')}`)}${o(')')}`, i('x'))}${o('−')}${o('(')}${sub('θ', 'o')}${o('−')}${sub('θ', 'a')}${o(')')}${o(']')}</mrow>`)}
<p>The hot-spot rise over top oil is the difference of two terms, which reproduces the overshoot seen in larger units when the winding heats faster than the oil can respond [1], [3]:</p>
${eq(`${o('Δ')}${sub('h', '1')}${o('=')}${frac(`${o('Δ')}${i('t')}`, `${sub('k', '22')}${sub('τ', 'w')}`)}<mrow>${o('(')}${sub('k', '21')}${o('Δ')}${sub('θ', 'hr')}${sup(i('K'), i('y'))}${o('−')}${sub('h', '1')}${o(')')}</mrow>`)}
${eq(`${o('Δ')}${sub('h', '2')}${o('=')}${frac(`${sub('k', '22')}${o('Δ')}${i('t')}`, sub('τ', 'o'))}<mrow>${o('[')}${o('(')}${sub('k', '21')}${o('−')}${n(1)}${o(')')}${o('Δ')}${sub('θ', 'hr')}${sup(i('K'), i('y'))}${o('−')}${sub('h', '2')}${o(']')}</mrow>`)}
${eq(`${sub('θ', 'h')}${o('=')}${sub('θ', 'o')}${o('+')}${sub('h', '1')}${o('−')}${sub('h', '2')}`)}
<p>When a top-oil reading is available, the system uses it in (4) in place of the modelled value. A cooling fault therefore raises the hot-spot estimate at once. Table I lists the parameters.</p>
${table('Thermal Parameters Used', ['Symbol', 'ONAN distribution', 'ONAF power'], [['Δ<i>θ</i><sub>or</sub> (K)', 55, 52], ['Δ<i>θ</i><sub>hr</sub> (K)', 23, 26], ['<i>R</i>', 5, 6], ['<i>x</i> / <i>y</i>', '0.8 / 1.6', '0.8 / 1.3'], ['<i>k</i><sub>11</sub> / <i>k</i><sub>21</sub> / <i>k</i><sub>22</sub>', '1.0 / 1.0 / 2.0', '0.5 / 2.0 / 2.0'], ['<i>τ</i><sub>o</sub> / <i>τ</i><sub>w</sub> (min)', '180 / 4', '150 / 7']])}
<h3>B. Insulation ageing</h3>
<p>For ordinary kraft paper the relative ageing rate is</p>
${eq(`${i('V')}${o('=')}${sup(n(2), `${o('(')}${sub('θ', 'h')}${o('−')}${n(98)}${o(')')}${o('/')}${n(6)}`)}`)}
<p>so <i>V</i> = 1 at 98 °C. Summing <i>V</i>Δ<i>t</i> gives the hours of design life used, which the dashboard compares with the hours that actually passed.</p>
<h3>C. Forecast and permissible load</h3>
<p>The time to a limit is found by running the model forward at constant load until the hot spot reaches 120 °C or the oil reaches 105 °C, the values used here for normal cyclic loading [1]. The largest load that can be carried for a chosen time is then found by bisection. Forecasts scale the rated oil rise by the ratio of measured to modelled rise, averaged slowly, so a unit with weak cooling receives a lower permissible load.</p>

<h2>IV. Cooling-Fault Detection</h2>
<p>Real units do not match their nameplate exactly. During the first 288 samples (24 h) the detector sums the measured and the modelled oil rise and takes their ratio <i>g</i> as a gain. After that, the residual</p>
${eq(`${sub('r', 'n')}${o('=')}${o('(')}${sub('θ', 'o,meas')}${o('−')}${sub('θ', 'a')}${o(')')}${o('−')}${i('g')}${o('(')}${sub('θ', 'o,model')}${o('−')}${sub('θ', 'a')}${o(')')}`)}
<p>should stay near zero. A one-sided CUSUM test [4] accumulates only persistent excess:</p>
${eq(`${sub('S', 'n')}${o('=')}<mi>max</mi>${o('(')}${n(0)}${o(',')}${sub('S', 'n−1')}${o('+')}${sub('r', 'n')}${o('−')}${n('1.5')}${o(')')}`)}
<p>An alarm is raised when <i>S</i> exceeds 24 K. The slack of 1.5 K and the threshold were set by hand before the trials and were not optimised. Fig. 2 gives the full procedure.</p>
${fig(flow, 'Processing of one sample by the cooling-fault detector.')}

<h2>V. Software and Security</h2>
<p>The server runs on Node.js with its built-in HTTP, cryptography and SQLite modules and has no third-party packages, which keeps the supply chain small. The main protections are listed below.</p>
<p><i>Telemetry.</i> Each message carries an HMAC-SHA256 signature [5] over the device name, sending time and body. Device keys are derived from one master secret with HKDF [6], so the database holds no device keys. Messages older than two minutes, repeated sequence numbers and values outside physical limits are rejected.</p>
<p><i>Users.</i> Passwords are stored as salted scrypt hashes [7]. Five failed attempts lock a name for 15 minutes. Session tokens are stored only as hashes and sent in an HttpOnly, SameSite=Strict cookie. Viewers can read; only engineers can acknowledge alarms, and each acknowledgement is written to an audit log.</p>
<p><i>Browser.</i> A content security policy allows only the site's own files, state-changing requests from other origins are refused, and all text is inserted as text, never as markup.</p>

<h2>VI. Operator Interface</h2>
<p>The screen follows the idea behind high-performance control-room displays [8]: it stays grey while everything is normal, and strong colour appears only for a problem. Units are sorted by severity on one common temperature scale, so they can be compared at a glance (Fig. 3). Each unit opens with a plain sentence stating its condition and what to check. Alarm states always have a symbol and words as well as colour.</p>
${fig('<img src="figures/dashboard.png" alt="">', 'Dashboard on a desktop screen, shown in greyscale. The selected unit has a simulated cooling fault.', true)}
<p>The forecast panel (Fig. 4) answers the question an operator has during a peak: how much load can this unit carry, and for how long? The layout changes to a single column on phones (Fig. 5).</p>
${fig('<img src="figures/forecast.png" alt="">', 'Forecast for a healthy 200 kVA unit if its load were raised to 125%.')}
${fig('<img src="figures/mobile.png" alt="">', 'The same system on a 375-pixel-wide phone screen.').replace('class=""', 'class="narrow"')}

<h2>VII. Results</h2>
<h3>A. Numerical accuracy</h3>
<p>For a load step from 0.5 to 1.2 p.u. the ONAN distribution model has a closed-form solution. Table II shows the largest hot-spot difference over 15 hours. The system uses a step of 1 min.</p>
${table('Largest Error Against the Exact Solution', ['Time step (min)', 'Error (K)'], R.verification.map((v) => [v.dt, f(v.worst, 2)]))}
<h3>B. Test method for the detector</h3>
<p>Each trial creates a new simulated unit. Its rated oil rise, oil exponent and oil time constant are drawn at random around the nameplate values (standard deviations 3%, 2% and 8%), and the sensors have noise of 0.5 K for oil and 0.3 K for ambient. The fault begins on day 4 and grows linearly for two days. Each severity was tested on ${R.falseAlarms.units} units for 14 days after the fault began. The comparison is a fixed alarm at 105 °C top oil or 120 °C hot spot.</p>
${fig(figRise, 'Example run. The measured oil temperature leaves the expected curve after day 4 but stays under the fixed alarm level.')}
${fig(figCusum, 'CUSUM statistic for the run in Fig. 6.')}
<h3>C. Detection results</h3>
${table('Cooling-Fault Detection, 200 Units per Row', ['Severity', 'Found', 'Median delay (h)', 'Slowest (h)', 'Fixed alarm'], R.detection.map((d) => [pct(d.severity, 0), pct(d.found), f(d.medianHours), f(d.slowestHours), pct(d.fixedFound, 0)]))}
<p>Table III and Fig. 8 show that larger faults are found sooner. For severities of 10% and above, detection came before the fault was fully developed. The fixed alarm never operated, because at this moderate load even a 40% increase in oil rise stays under both limits.</p>
<p>The same ${pct(det[0.1].early)} of units tripped before the fault began, and these are counted as not found. In a separate test, ${R.falseAlarms.unitsWithAlarm} of ${R.falseAlarms.units} healthy units gave an alarm within ${R.falseAlarms.days} days. A one-day calibration is the likely cause, since a gain error in that day remains afterwards.</p>
${fig(figDelay, 'Median time from the start of the fault to the alarm.')}
<p>With a working top-oil sensor, the hot-spot estimate differed from the simulated true value by ${f(R.hotSpotRms.median, 2)} K RMS in the median healthy unit. This mostly reflects oil-sensor noise, because the simulated winding gradient was not perturbed. A real unit would show a larger error.</p>
<h3>D. Permissible load</h3>
<p>Fig. 9 gives the load that a healthy unit can carry after running at 60%. At 40 °C ambient and for 4 hours it is ${pct(at40[0], 0)} of rating. With a 30% higher oil rise it falls to ${pct(at40[1], 0)}, so a unit with weak cooling can no longer carry even its rated load.</p>
${fig(figRating, 'Permissible load by duration for a healthy ONAN distribution unit. The search is capped at 150%.')}
<h3>E. Software tests</h3>
<p>Fourteen automated tests pass. They cover the model against known values, the detector with and without a fault, and the server's handling of forged, altered, old, repeated and out-of-range telemetry, wrong roles, cross-site requests and repeated wrong passwords.</p>

<h2>VIII. Limitations</h2>
<p>All data are simulated. The simulated units share the form of the model used for monitoring, although their parameters differ, so field performance is likely to be lower. The weather and load curves are synthetic and are not measurements from any real feeder. Solar heating, wind, harmonics, moisture and oil quality are not modelled. A fault already present during calibration would be absorbed into the gain and missed. The server has not had an independent security test and should run behind HTTPS if it is exposed to a network.</p>

<h2>IX. Conclusion</h2>
<p>Three simple measurements and a standard thermal model are enough, in simulation, to estimate the hot spot, give a time to limit and find cooling faults that fixed alarms miss. The next steps are to test the detector on recorded data from a real transformer, extend the calibration period, and build the sensor unit in hardware.</p>

<h2>Acknowledgment</h2>
<p>The software, simulations and this report were developed with the assistance of an AI tool (Claude, Anthropic).</p>

<h2>References</h2>
<ol class="refs">
<li><i>Power Transformers—Part 7: Loading Guide for Mineral-Oil-Immersed Power Transformers</i>, IEC 60076-7, 2018.</li>
<li><i>IEEE Guide for Loading Mineral-Oil-Immersed Transformers and Step-Voltage Regulators</i>, IEEE Std C57.91, 2011.</li>
<li>D. Susa, M. Lehtonen, and H. Nordman, "Dynamic thermal modelling of power transformers," <i>IEEE Trans. Power Del.</i>, vol. 20, no. 1, pp. 197–204, Jan. 2005.</li>
<li>E. S. Page, "Continuous inspection schemes," <i>Biometrika</i>, vol. 41, no. 1/2, pp. 100–115, 1954.</li>
<li>H. Krawczyk, M. Bellare, and R. Canetti, "HMAC: Keyed-hashing for message authentication," RFC 2104, Feb. 1997.</li>
<li>H. Krawczyk and P. Eronen, "HMAC-based extract-and-expand key derivation function (HKDF)," RFC 5869, May 2010.</li>
<li>C. Percival and S. Josefsson, "The scrypt password-based key derivation function," RFC 7914, Aug. 2016.</li>
<li><i>Human Machine Interfaces for Process Automation Systems</i>, ANSI/ISA-101.01, 2015.</li>
</ol></div></body></html>`;
// [2] is cited in the introduction next to [1]
writeFileSync('report/report.html', html.replace('a few hot hours can use more life than several normal days.', 'a few hot hours can use more life than several normal days. IEEE C57.91 [2] gives similar guidance for thermally upgraded paper.'));
await withPage(async ({ send, go, evaluate }) => {
  await go(pathToFileURL('report/report.html').href);
  await evaluate('Promise.all([...document.images].map(i=>i.decode()))');
  const { data } = await send('Page.printToPDF', { preferCSSPageSize: true, printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: '<div style="width:100%;text-align:center;font:8pt Times New Roman"><span class="pageNumber"></span></div>' });
  writeFileSync('report/report.pdf', Buffer.from(data, 'base64'));
});
