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

const ex = R.example;
const figRise = plot({ x: [0, 8], y: [40, 110], xs: [0, 2, 4, 6, 8], ys: [40, 60, 80, 100], xl: 'Time (days)', yl: 'Top oil (°C)',
  lines: [{ name: 'Measured', pts: ex.map((e) => [e.day, e.measured]) }, { name: 'Expected', pts: ex.map((e) => [e.day, e.expected]) }],
  marks: [{ y: 105, t: '105 °C alarm level' }, { x: 4, t: 'fault starts', left: true, ty: 150 }], legend: { x: 52, y: 36 } });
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
figure { margin: 3mm 0; break-inside: avoid; } figure img, figure svg { display: block; width: 100%; } figure img { border: .5pt solid #000; } 
.wide { column-span: all; margin: 3mm 0; } svg text { font: 9.5px "Times New Roman", serif; } .wide svg text { font-size: 10.5px; }
figcaption { font-size: 8pt; margin-top: 1.2mm; text-align: left; }
.tab { break-inside: avoid; margin: 3mm 0; } .cap { text-align: center; text-indent: 0; font-size: 8pt; margin-bottom: 1mm; font-variant: small-caps; }
table { width: 100%; border-collapse: collapse; font-size: 8pt; border-top: 1pt solid #000; border-bottom: 1pt solid #000; } th { border-bottom: .5pt solid #000; font-weight: bold; } th, td { padding: .6mm 1mm; text-align: center; hyphens: none; } td:first-child, th:first-child { text-align: left; }
.eq { display: flex; align-items: center; margin: 1.5mm 0; font-size: 9.5pt; break-inside: avoid; } .eq math { flex: 1; }
ul { margin: 1mm 0 1mm 4.5mm; padding: 0; } ul li { margin-bottom: .5mm; }
ol.refs { font-size: 8pt; padding: 0; margin: 0; list-style: none; counter-reset: r; } .refs li { padding-left: 6mm; position: relative; margin-bottom: .8mm; } .refs li::before { counter-increment: r; content: "[" counter(r) "]"; position: absolute; left: 0; }
</style><body>
<section class="cover"><img src="assets/namal-logo.png" alt=""><p class="u">Namal University, Mianwali</p><p class="d">Department of Electrical Engineering</p>
<h1>Hot-Spot, Ageing and Cooling-Fault Monitoring of Oil-Immersed Transformers</h1><p class="s">A web monitoring system built on the IEC 60076-7 thermal model and tested on simulated transformers</p>
<table><tr><td>Student</td><td>Kamran Fareed</td></tr><tr><td>Roll number</td><td>NIM-BSEE-2021-17</td></tr><tr><td>Program</td><td>BS Electrical Engineering</td></tr><tr><td>Date</td><td>December 2026</td></tr></table>
<p class="n">Independent portfolio project. It was not submitted for university credit and has not been reviewed or approved by Namal University.</p></section>

<h1 class="title">Hot-Spot, Ageing and Cooling-Fault Monitoring of Oil‑Immersed Transformers</h1>
<p class="auth">Kamran Fareed<br><i>BS Electrical Engineering, Namal University, Mianwali, Pakistan</i></p>
<div class="cols">
<p class="abs"><i>Abstract</i>—This project monitors oil-immersed transformers using load, ambient temperature and top-oil temperature. It estimates the winding hot spot with the IEC 60076-7 model and detects weak cooling with a CUSUM test. In simulation, a 30% cooling fault was found in a median of ${f(det[0.3].medianHours)} hours, while fixed temperature alarms did not operate. No field data or hardware was used.</p>
<p class="abs"><i>Index Terms</i>—Condition monitoring, CUSUM, hot-spot temperature, power transformers.</p>

<h2>I. Introduction</h2>
<p>Winding insulation ages twice as fast for every 6 K above 98 °C [1], [2]. Small transformers rarely measure this temperature, and a fixed oil alarm does not show slow cooling problems. The project has three aims:</p>
<ul><li>estimate the hot spot from simple measurements;</li><li>forecast how long a load can be carried;</li><li>detect weak cooling before a limit is reached.</li></ul>

<h2>II. System Overview</h2>
${fig(architecture, 'System structure. Devices are simulated; every other block is working software.', true)}

<h2>III. Method</h2>
<h3>A. Thermal model</h3>
<p>With load <i>K</i> and ambient temperature <i>θ</i><sub>a</sub>, the top-oil temperature follows [1], [3]</p>
${eq(`${o('Δ')}${sub('θ', 'o')}${o('=')}${frac(`${o('Δ')}${i('t')}`, `${sub('k', '11')}${sub('τ', 'o')}`)}<mrow>${o('[')}${o('Δ')}${sub('θ', 'or')}${sup(`${o('(')}${frac(`${n(1)}${o('+')}${i('R')}${sup(i('K'), n(2))}`, `${n(1)}${o('+')}${i('R')}`)}${o(')')}`, i('x'))}${o('−')}${o('(')}${sub('θ', 'o')}${o('−')}${sub('θ', 'a')}${o(')')}${o(']')}</mrow>`)}
<p>The hot spot adds the winding gradient, <i>h</i><sub>1</sub> − <i>h</i><sub>2</sub>, to the oil temperature. Limits are 120 °C for the hot spot and 105 °C for the oil.</p>
${table('Thermal Parameters', ['Symbol', 'ONAN distribution', 'ONAF power'], [['Δ<i>θ</i><sub>or</sub> (K)', 55, 52], ['Δ<i>θ</i><sub>hr</sub> (K)', 23, 26], ['<i>R</i>', 5, 6], ['<i>x</i> / <i>y</i>', '0.8 / 1.6', '0.8 / 1.3'], ['<i>k</i><sub>11</sub> / <i>k</i><sub>21</sub> / <i>k</i><sub>22</sub>', '1.0 / 1.0 / 2.0', '0.5 / 2.0 / 2.0'], ['<i>τ</i><sub>o</sub> / <i>τ</i><sub>w</sub> (min)', '180 / 4', '150 / 7']])}
<h3>B. Cooling-fault detector</h3>
<p>The first 24 hours calibrate a gain for each unit. After that, a CUSUM test [4] adds up any lasting difference between measured and expected oil rise (Fig. 2). The slack and threshold were set by hand.</p>
${fig(flow, 'Processing of one sample.')}
<h3>C. Security</h3>
<ul><li>Telemetry is signed with HMAC-SHA256 [5]; old or repeated messages are rejected.</li><li>Passwords are stored as scrypt hashes [6], with a lock after five failures.</li><li>Only engineers can acknowledge alarms, and each action is logged.</li></ul>

<h2>IV. Operator Interface</h2>
<p>The screen stays grey until something needs attention. Units are sorted by severity on one temperature scale.</p>
${fig('<img src="figures/dashboard.png" alt="">', 'Dashboard in greyscale. The selected unit has a simulated cooling fault.', true)}

<h2>V. Results</h2>
<p>Each row of Table II covers ${R.falseAlarms.units} simulated units with random parameter differences and sensor noise. The fault grows over two days.</p>
${table('Cooling-Fault Detection', ['Severity', 'Found', 'Median delay (h)', 'Fixed alarm'], R.detection.map((d) => [pct(d.severity, 0), pct(d.found), f(d.medianHours), pct(d.fixedFound, 0)]))}
<ul><li>Larger faults were found sooner.</li><li>${pct(det[0.1].early)} of units tripped before the fault began and count as not found.</li><li>${R.falseAlarms.unitsWithAlarm} of ${R.falseAlarms.units} healthy units gave a false alarm in ${R.falseAlarms.days} days.</li><li>At 40 °C a healthy unit can carry ${pct(at40[0], 0)} load for 4 hours; with 30% higher oil rise, ${pct(at40[1], 0)}.</li></ul>
${fig(figRise, 'Example run. The oil leaves its expected curve after day 4 but stays below the fixed alarm.')}

<h2>VI. Limitations</h2>
<ul><li>All data are simulated, and the simulated units share the form of the monitoring model. Field results are likely to be worse.</li><li>A fault present during calibration would be missed.</li><li>The server has not had an independent security test.</li></ul>

<h2>VII. Conclusion</h2>
<p>In simulation, three simple measurements were enough to find cooling faults that fixed alarms missed. The next step is a test on recorded data from a real transformer.</p>

<h2>Acknowledgment</h2>
<p>The software, simulations and this report were developed with the assistance of an AI tool (Claude, Anthropic).</p>

<h2>References</h2>
<ol class="refs">
<li><i>Power Transformers—Part 7: Loading Guide for Mineral-Oil-Immersed Power Transformers</i>, IEC 60076-7, 2018.</li>
<li><i>IEEE Guide for Loading Mineral-Oil-Immersed Transformers and Step-Voltage Regulators</i>, IEEE Std C57.91, 2011.</li>
<li>D. Susa, M. Lehtonen, and H. Nordman, "Dynamic thermal modelling of power transformers," <i>IEEE Trans. Power Del.</i>, vol. 20, no. 1, pp. 197–204, Jan. 2005.</li>
<li>E. S. Page, "Continuous inspection schemes," <i>Biometrika</i>, vol. 41, no. 1/2, pp. 100–115, 1954.</li>
<li>H. Krawczyk, M. Bellare, and R. Canetti, "HMAC: Keyed-hashing for message authentication," RFC 2104, Feb. 1997.</li>
<li>C. Percival and S. Josefsson, "The scrypt password-based key derivation function," RFC 7914, Aug. 2016.</li>
</ol></div></body></html>`;
writeFileSync('report/report.html', html);
await withPage(async ({ send, go, evaluate }) => {
  await go(pathToFileURL('report/report.html').href);
  await evaluate('Promise.all([...document.images].map(i=>i.decode()))');
  const { data } = await send('Page.printToPDF', { preferCSSPageSize: true, printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: '<div style="width:100%;text-align:center;font:8pt Times New Roman"><span class="pageNumber"></span></div>' });
  writeFileSync('report/report.pdf', Buffer.from(data, 'base64'));
});
