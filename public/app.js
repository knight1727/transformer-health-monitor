import { lineChart } from './chart.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

const EPOCH = Date.UTC(2026, 5, 15); // simulated minute 0
const stamp = (m, opts) => new Date(EPOCH + m * 60e3).toLocaleString('en-GB', { timeZone: 'UTC', ...opts });
const full = (m) => stamp(m, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const tick = (m, every) => every >= 1440 ? stamp(m, { day: 'numeric', month: 'short' }) : stamp(m, { hour: '2-digit', minute: '2-digit' });
const span = (min) => { const h = Math.floor(min / 60), m = Math.round(min % 60); return [h && `${h} h`, (m || !h) && `${m} min`].filter(Boolean).join(' '); };
const pct = (k) => `${Math.round(k * 100)} %`;
const deg = (v) => `${v.toFixed(0)} °C`;
const KIND = { 'hot-spot': 'Hot spot over 120 °C', 'top-oil': 'Top oil over 105 °C', cooling: 'Cooling is weaker than it should be' };

const ui = { me: null, fleet: [], alarms: [], id: location.hash.slice(1) || null, hours: 24, ackId: null, touchedLoad: false };

async function api(path, body) {
  const r = await fetch(`/api/${path}`, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json();
  if (!r.ok) throw Object.assign(new Error(data.error), { status: r.status });
  return data;
}

const unit = () => ui.fleet.find((u) => u.id === ui.id);
const pos = (v) => `${Math.min(100, Math.max(0, ((v - 20) / 120) * 100))}%`;

function status(u) {
  if (!u.sample) return { bad: false, rank: 0, text: 'No readings yet' };
  const kinds = u.alarms.map((a) => a.kind);
  const quiet = (Date.now() - u.receivedAt) / 60e3;
  if (quiet > 1) return { bad: true, rank: 5, text: `▲ No signal for ${span(quiet)}` };
  if (kinds.includes('hot-spot')) return { bad: true, rank: 4, text: '▲ Hot spot over limit' };
  if (kinds.includes('top-oil')) return { bad: true, rank: 4, text: '▲ Top oil over limit' };
  if (kinds.includes('cooling')) return { bad: true, rank: 3, text: '▲ Cooling fault suspected' };
  if (u.toLimit) return { bad: true, rank: 2, text: `▲ Limit in ${span(u.toLimit.minutes)} at this load` };
  return { bad: false, rank: 1, text: u.calibrating ? 'Calibrating, first 24 h' : 'Normal' };
}

function drawFleet() {
  const focused = document.activeElement?.dataset?.id;
  $('units').replaceChildren(...[...ui.fleet].sort((a, b) => status(b).rank - status(a).rank || a.id.localeCompare(b.id)).map((u) => {
    const s = u.sample, st = status(u);
    const b = el('button', { type: 'button', className: 'unit' });
    b.dataset.id = u.id;
    b.setAttribute('aria-current', String(u.id === ui.id));
    b.append(el('span', { className: 'row' }, el('span', { textContent: u.name }), el('span', { className: 'temp', textContent: s ? deg(s.hot_spot) : '' })));
    if (s) {
      const track = el('span', { className: 'track' });
      track.setAttribute('aria-hidden', 'true');
      track.style.display = 'block';
      const fill = el('i', { className: 'span' });
      fill.style.left = pos(s.ambient);
      fill.style.width = `calc(${pos(s.hot_spot)} - ${pos(s.ambient)})`;
      track.append(fill);
      for (const [cls, v] of [['m-lim', 120], ['m-amb', s.ambient], ['m-oil', s.top_oil], ['m-hot', s.hot_spot]]) {
        const i = el('i', { className: cls }); i.style.left = pos(v); track.append(i);
      }
      b.append(track);
    }
    b.append(el('span', { className: `state${st.bad ? ' bad' : ''}`, textContent: st.text }));
    b.onclick = () => choose(u.id);
    return el('li', {}, b);
  }));
  if (focused) document.querySelector(`[data-id="${CSS.escape(focused)}"]`)?.focus();
}

function verdict(u) {
  const quiet = (Date.now() - u.receivedAt) / 60e3;
  if (quiet > 1) return `No reading has arrived for ${span(quiet)}. Check the sensor unit and its network link; the values below are old.`;
  const s = u.sample, cooling = u.alarms.some((a) => a.kind === 'cooling');
  if (s.hot_spot >= 120) return `The winding hot spot is ${deg(s.hot_spot)}, over the 120 °C limit. Move load off this unit.`;
  const extra = Math.round((u.ratio - 1) * 100);
  const cool = cooling ? `The oil runs ${extra} % hotter than this load explains. Check the radiators, oil level and fans. ` : '';
  if (u.toLimit) return `${cool}At the present load it reaches its limit in ${span(u.toLimit.minutes)}.`;
  return cool || `Running normally. The hot spot is ${deg(120 - s.hot_spot)} below its limit and stays there at the present load.`.replace(' °C below', ' degrees below');
}

function drawSummary() {
  const u = unit(), s = u.sample;
  $('name').textContent = u.name;
  $('plate').textContent = `${u.id}, ${u.kva >= 1000 ? `${u.kva / 1000} MVA` : `${u.kva} kVA`}, ${u.profile.startsWith('ONAF') ? 'forced air cooling (ONAF)' : 'natural cooling (ONAN)'}`;
  if (!s) { $('verdict').textContent = 'Waiting for the first reading.'; return; }
  const text = verdict(u);
  if ($('verdict').textContent !== text) $('verdict').textContent = text;
  $('verdict').className = `verdict${status(u).bad ? ' bad' : ''}`;
  const rate = u.aged.h / u.aged.span;
  $('facts').replaceChildren(...[
    ['Hot spot', deg(s.hot_spot)], ['Top oil', deg(s.top_oil)], ['Load', pct(s.load)], ['Ageing rate, 7 days', `${rate.toFixed(1)}×`],
  ].map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v }))));
}

const TEMPS = [{ key: 'hot_spot', label: 'Hot spot', cls: 'hot' }, { key: 'top_oil', label: 'Top oil', cls: 'oil' }, { key: 'ambient', label: 'Ambient', cls: 'amb' }];
let rows = [];
function drawTrend() {
  const hi = Math.max(130, ...rows.map((r) => r.hot_spot));
  lineChart($('trend'), { rows, x: 't', series: TEMPS, title: 'Temperature', unit: '°C', min: 20, max: Math.ceil((hi - 20) / 20) * 20 + 20, step: 20, limit: 120, tick, fmt: full });
  const pc = rows.map((r) => ({ t: r.t, load: r.load * 100 }));
  lineChart($('load'), { rows: pc, x: 't', series: [{ key: 'load', label: 'Load', cls: 'ld' }], title: 'Load', unit: '% of rating', height: 130, min: 0, max: 150, step: 50, tick, fmt: full, digits: 0 });
  const head = el('thead', {}, el('tr', {}, ...['Time', 'Hot spot °C', 'Top oil °C', 'Ambient °C', 'Load %'].map((h) => el('th', { textContent: h, scope: 'col' }))));
  const hourly = rows.filter((r) => r.t % 60 === 0).reverse();
  $('table').replaceChildren(head, el('tbody', {}, ...hourly.map((r) => el('tr', {}, ...[full(r.t), r.hot_spot.toFixed(1), r.top_oil.toFixed(1), r.ambient.toFixed(1), (r.load * 100).toFixed(0)].map((v) => el('td', { textContent: v }))))));
}
async function loadTrend() {
  const id = ui.id, hours = ui.hours, got = await api(`series?id=${encodeURIComponent(id)}&hours=${hours}`);
  if (id !== ui.id || hours !== ui.hours) return; // the user moved on
  rows = got;
  drawTrend();
}

let outlook = null, outlookCall = 0;
function drawOutlook() {
  const s = unit().sample, o = outlook, dur = span(o.hours * 60);
  $('answer').textContent = (o.toLimit ? `At ${pct(o.load)} it reaches its limit in ${span(o.toLimit.minutes)}. ` : `At ${pct(o.load)} it stays inside its limits for ${dur}. `)
    + (o.permissible === 0 ? 'It is already over a limit, so no load is safe until it cools.' : `The most it can carry for ${dur} is ${o.permissible >= 1.5 ? '150 % (the ceiling for this rating)' : `${Math.floor(o.permissible * 100)} %`}.`);
  const pts = o.points.map((p) => ({ t: s.t + p.t, hot_spot: p.hotSpot, top_oil: p.topOil }));
  const hi = Math.max(130, ...pts.map((r) => r.hot_spot));
  lineChart($('outlook'), { rows: pts, x: 't', series: TEMPS.slice(0, 2), title: 'Forecast', unit: '°C', height: 200, min: 20, max: Math.ceil((hi - 20) / 20) * 20 + 20, step: 20, limit: 120, tick, fmt: full });
}
async function loadOutlook() {
  const s = unit()?.sample;
  if (!s) return;
  if (!ui.touchedLoad) $('k').value = Math.round(s.load * 100);
  $('k-out').textContent = `${$('k').value} %`;
  const call = ++outlookCall;
  const got = await api(`outlook?id=${encodeURIComponent(ui.id)}&load=${$('k').value / 100}&hours=${$('h').value}`);
  if (call === outlookCall) { outlook = got; drawOutlook(); }
}

function drawAlarms() {
  const names = Object.fromEntries(ui.fleet.map((u) => [u.id, u.name]));
  const active = ui.alarms.filter((a) => !a.closed), past = ui.alarms.filter((a) => a.closed).slice(0, 10);
  $('past').hidden = !past.length;
  $('past').querySelector('summary').textContent = `Past alarms (${past.length})`;
  const none = el('li', { textContent: 'None' });
  $('alarms').replaceChildren(...(active.length ? active.map(card) : [none]));
  $('closed').replaceChildren(...past.map(card));
  function card(a) {
    const li = el('li', { className: a.closed ? '' : 'live' }, el('b', { textContent: names[a.tx] ?? a.tx }), KIND[a.kind],
      el('p', { textContent: a.closed ? `${full(a.opened)}, lasted ${span(a.closed - a.opened)}` : `Active since ${full(a.opened)}` }));
    if (a.kind !== 'cooling') li.append(el('p', { textContent: `Peak ${a.peak.toFixed(0)} °C` }));
    if (a.ack_by) li.append(el('p', { textContent: `Acknowledged by ${a.ack_by}: ${a.ack_note}` }));
    else if (ui.me.role === 'engineer') {
      const b = el('button', { type: 'button', textContent: 'Acknowledge' });
      b.setAttribute('aria-label', `Acknowledge ${KIND[a.kind]} on ${names[a.tx]}`);
      b.onclick = () => { ui.ackId = a.id; $('ack-what').textContent = `${names[a.tx]}: ${KIND[a.kind]}`; $('note').value = ''; $('ack').querySelector('.error').textContent = ''; $('ack').showModal(); };
      li.append(b);
    }
    return li;
  }
}

const guard = (fn) => async (...args) => { try { await fn(...args); } catch (e) { failed(e); } };
function failed(e) {
  if (e.status === 401) return showLogin();
  if (!e.status) console.error(e);
  $('offline').textContent = e.status ? e.message : 'Lost contact with the server. Trying again every few seconds; the values below may be old.';
  $('offline').hidden = false;
}

let auditKey = '';
const refresh = guard(async () => {
  const [fleet, alarms] = await Promise.all([api('fleet'), api('alarms')]);
  $('offline').hidden = true;
  ui.fleet = fleet.units;
  if (!unit()) ui.id = [...ui.fleet].sort((a, b) => status(b).rank - status(a).rank)[0].id;
  $('clock').textContent = full(Math.max(0, ...ui.fleet.map((u) => u.sample?.t ?? 0)));
  drawFleet(); drawSummary();
  const key = JSON.stringify(alarms);
  if (key !== auditKey) { auditKey = key; ui.alarms = alarms; drawAlarms(); await loadAudit(); }
  await Promise.all([loadTrend(), loadOutlook()]);
});
async function loadAudit() {
  if (ui.me.role !== 'engineer') return;
  const log = await api('audit');
  $('log').hidden = false;
  $('audit').replaceChildren(...log.slice(0, 8).map((r) => el('li', { textContent: `${new Date(r.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}  ${r.user ?? 'Unknown user'} ${r.action}` })));
}

const choose = guard(async (id) => {
  ui.id = id; ui.touchedLoad = false;
  history.replaceState(null, '', `#${id}`);
  drawFleet(); drawSummary();
  if (innerWidth <= 820) $('main').scrollIntoView();
  await Promise.all([loadTrend(), loadOutlook()]);
});

let timer;
function showLogin() { clearInterval(timer); timer = undefined; $('app').hidden = true; $('login').hidden = false; if ($('ack').open) $('ack').close(); $('user').focus(); }
async function start(me) {
  ui.me = me; auditKey = ''; $('log').hidden = true;
  $('login').hidden = true; $('app').hidden = false;
  $('who').textContent = `Signed in as ${me.name}`;
  await refresh();
  timer ??= setInterval(() => { if (!document.hidden) refresh(); }, 5000);
}

for (const v of [20, 60, 100, 140]) { const s = el('span', { textContent: v }); s.style.left = pos(v); $('scale').append(s); }
$('login').onsubmit = async (ev) => {
  ev.preventDefault();
  const err = $('login').querySelector('.error'), b = $('login').querySelector('button');
  err.textContent = ''; b.disabled = true;
  try { const me = await api('login', { user: $('user').value, password: $('password').value }); $('login').reset(); await start(me); }
  catch (e) { err.textContent = e.status ? e.message : 'The server did not answer. Check that it is running.'; }
  b.disabled = false;
};
$('logout').onclick = guard(async () => { await api('logout', {}); showLogin(); });
document.querySelectorAll('[name=hours]').forEach((r) => { r.onchange = guard(async () => { ui.hours = +r.value; await loadTrend(); }); });
$('k').oninput = guard(async () => { ui.touchedLoad = true; await loadOutlook(); });
$('h').onchange = guard(loadOutlook);
$('ack-cancel').onclick = () => $('ack').close();
$('ack').querySelector('form').onsubmit = async (ev) => {
  ev.preventDefault();
  try { await api('ack', { id: ui.ackId, note: $('note').value }); $('ack').close(); await refresh(); }
  catch (e) { $('ack').querySelector('.error').textContent = e.message; }
};
// Charts inside a closed panel have no width, so draw them again when it opens.
document.querySelectorAll('main details').forEach((d) => { d.ontoggle = () => { if (d.open && rows.length) { drawTrend(); if (outlook) drawOutlook(); } }; });
let resizing;
addEventListener('resize', () => { clearTimeout(resizing); resizing = setTimeout(() => { if (!$('app').hidden && unit()?.sample) { drawTrend(); if (outlook) drawOutlook(); } }, 150); });

api('me').then((me) => (me ? start(me) : showLogin()), failed);
