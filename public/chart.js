const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}, text) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text !== undefined) n.textContent = text;
  return n;
};

// One line chart with a crosshair. series: [{ key, label, cls }]
export function lineChart(box, { rows, x, series, title, unit, height = 240, min, max, step, limit, tick, fmt, digits = 1 }) {
  box.replaceChildren();
  if (rows.length < 2) { box.textContent = 'Not enough readings yet.'; return; }
  const W = Math.max(280, box.clientWidth), H = height, L = 36, R = 74, T = 26, B = 24;
  const x0 = rows[0][x], x1 = rows.at(-1)[x];
  const px = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R);
  const py = (v) => T + (1 - (v - min) / (max - min)) * (H - T - B);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': `${title}. Use the table below for values.` });
  root.append(svg('text', { x: 0, y: 14, class: 'title' }, `${title} (${unit})`));
  for (let v = min; v <= max + 1e-9; v += step) {
    root.append(svg('line', { x1: L, x2: W - R, y1: py(v), y2: py(v), class: 'grid' }),
      svg('text', { x: L - 8, y: py(v) + 4, 'text-anchor': 'end' }, String(+v.toFixed(2))));
  }
  const wanted = Math.max(2, Math.floor((W - L - R) / 90));
  const every = [15, 30, 60, 120, 180, 360, 720, 1440, 2880].find((s) => (x1 - x0) / s <= wanted) ?? 2880;
  for (let v = Math.ceil(x0 / every) * every; v <= x1; v += every)
    root.append(svg('text', { x: px(v), y: H - 6, 'text-anchor': 'middle' }, tick(v, every)));
  if (limit) root.append(svg('line', { x1: L, x2: W - R, y1: py(limit), y2: py(limit), class: 'limit' }),
    svg('text', { x: L + 4, y: py(limit) - 5 }, `Hot-spot limit ${limit}`));
  // Direct labels at the line ends, pushed apart when they would collide.
  const ends = series.map((s) => ({ s, y: py(rows.at(-1)[s.key]) })).sort((a, b) => a.y - b.y);
  ends.forEach((e, i) => { if (i && e.y - ends[i - 1].y < 15) e.y = ends[i - 1].y + 15; });
  for (const { s, y } of ends) {
    root.append(svg('path', { class: s.cls, d: rows.map((r, i) => `${i ? 'L' : 'M'}${px(r[x]).toFixed(1)} ${py(r[s.key]).toFixed(1)}`).join('') }));
    root.append(svg('line', { class: s.cls, x1: W - R + 4, x2: W - R + 12, y1: y, y2: y, 'stroke-width': 3 }), svg('text', { x: W - R + 16, y: y + 4 }, s.label));
  }
  const cursor = svg('line', { class: 'cursor', y1: T, y2: H - B, visibility: 'hidden' });
  root.append(cursor);
  const tip = document.createElement('div');
  tip.className = 'tip'; tip.hidden = true;
  box.append(root, tip);
  const hide = () => { tip.hidden = true; cursor.setAttribute('visibility', 'hidden'); };
  root.addEventListener('pointermove', (ev) => {
    const b = root.getBoundingClientRect();
    const v = x0 + (((ev.clientX - b.left) * (W / b.width) - L) / (W - L - R)) * (x1 - x0);
    if (v < x0 || v > x1) return hide();
    const r = rows.reduce((a, c) => (Math.abs(c[x] - v) < Math.abs(a[x] - v) ? c : a));
    cursor.setAttribute('x1', px(r[x])); cursor.setAttribute('x2', px(r[x])); cursor.setAttribute('visibility', 'visible');
    const line = (a, c) => { const p = document.createElement('p'), s = document.createElement('span'), t = document.createElement('span'); s.textContent = a; t.textContent = c; p.append(s, t); return p; };
    tip.replaceChildren(line(fmt(r[x]), ''), ...series.map((s) => line(s.label, `${r[s.key].toFixed(digits)} ${unit}`)));
    tip.hidden = false;
    const at = px(r[x]) * (b.width / W);
    tip.style.left = `${at + 12 + tip.offsetWidth > b.width ? at - 12 - tip.offsetWidth : at + 12}px`;
  });
  root.addEventListener('pointerleave', hide);
}
