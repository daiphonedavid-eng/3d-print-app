import * as THREE from './three.js';
import { OrbitControls } from './orbit.js';
import Module from './manifold.js';
import wasmB64 from './wasm-data.js';
import { DEF, ZONE_DEF, createBuilder, validate, effWall, outline, insideDist, ITEMS, BLOCKS, explode, sizeItem, collides, fits, magPos } from './geom.js';
import { meshOf, toSTL, to3MF } from './export.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const clone = o => JSON.parse(JSON.stringify(o));
const KEY = 'bitbox-project-v1';

// ---------- стан ----------
const num = (v, def, min, max) => Number.isFinite(+v) && v !== '' && v !== null ? Math.min(max, Math.max(min, +v)) : def;
const LIMITS = {
  W: [40, 400], D: [30, 400], H: [6, 60], lid: [8, 120], top: [2.4, 8], floor: [2, 6], wall: [3, 10], div: [0.8, 4], clr: [0.2, 2], gap: [0.1, 0.8],
  clipN: [1, 2], clipW: [8, 30], nub: [0.2, 0.8], magD: [3, 10], magT: [1, 5], h: [0.5, 100], angle: [0, 359], latchN: [1, 2], textSize: [4, 60], hexTest: [3, 20],
  x: [-50, 400], y: [-50, 400], w: [8, 400], d: [8, 400], depth: [0, 60], hex: [3, 20], px: [3, 60], py: [3, 60], cols: [0, 40], rows: [0, 40],
  gapR: [1, 10], fit: [0, 1], nx: [0, 15], ny: [0, 15], dia: [8, 130], thick: [0.5, 15], count: [1, 40], pin: [0, 20], r: [0, 30],
};
// чужий файл проєкту проходить через ту саму перевірку меж
function sanitize(raw) {
  const s = clone(DEF);
  if (!raw || typeof raw !== 'object') return s;
  for (const k of Object.keys(DEF)) if (k !== 'zones' && raw[k] !== undefined)
    s[k] = typeof DEF[k] === 'number' ? num(raw[k], DEF[k], ...(LIMITS[k] || [0, 400])) : String(raw[k]).slice(0, 200);
  if (!['clips', 'magnets', 'hinge'].includes(s.closure)) s.closure = 'clips';
  if (!['rect', 'round', 'hex'].includes(s.shape)) s.shape = 'rect';
  if (Array.isArray(raw.zones)) s.zones = raw.zones.slice(0, 500).filter(z => z && (Object.hasOwn(ZONE_DEF, z.type) || Object.hasOwn(BLOCKS, z.type))).flatMap(z => {
    const def = ZONE_DEF[z.type] || BLOCKS[z.type];
    const o = { type: z.type, x: 0, y: 0, walls: false, label: '', ...def };
    if (ITEMS.includes(z.type)) Object.assign(o, { w: 0, d: 0 });
    for (const k of Object.keys(o)) if (k !== 'type' && z[k] !== undefined) {
      const lim = ITEMS.includes(z.type) && (k === 'w' || k === 'd') ? [0, 400] : LIMITS[k === 'gap' ? 'gapR' : k];
      o[k] = typeof o[k] === 'number' ? num(z[k], o[k], ...(lim || [0, 400])) : typeof o[k] === 'boolean' ? !!z[k] : String(z[k]).slice(0, 200);
    }
    if (o.type === 'shape' && !['cyl', 'box', 'tri'].includes(o.form)) o.form = 'cyl';
    return explode(o).map(sizeItem);
  }).slice(0, 500);
  return s;
}
const stored = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
let cfg, mode = 'open';
let selected = new Set();
const primary = () => [...selected].pop();

// ---------- форми ----------
function field(obj, key, label, opts = {}) {
  const lim = LIMITS[opts.lim || key];
  let input;
  if (opts.type === 'check') {
    input = el('input', { type: 'checkbox', checked: !!obj[key] });
    input.onchange = () => { obj[key] = input.checked; opts.after?.(); changed(); };
    return el('label', { className: 'chk full' }, input, label);
  }
  if (opts.options) {
    input = el('select', {}, ...opts.options.map(([v, t]) => el('option', { value: v, textContent: t })));
    input.value = obj[key];
    input.onchange = () => { obj[key] = +input.value; opts.after?.(); changed(); };
  } else if (opts.type === 'text' || opts.type === 'area') {
    input = el(opts.type === 'area' ? 'textarea' : 'input', { value: obj[key], rows: 2, maxLength: 200 });
    input.oninput = () => { obj[key] = input.value; changed(); };
  } else {
    input = el('input', { type: 'number', value: +(+obj[key]).toFixed(2), step: opts.step || 1, min: lim[0], max: lim[1], inputMode: 'decimal' });
    input.onchange = () => { obj[key] = num(input.value, obj[key], ...lim); input.value = +(+obj[key]).toFixed(2); opts.after?.(); changed(); };
  }
  input.dataset.key = key;
  return el('label', { className: opts.full ? 'full' : '' }, label, input);
}

function renderBoxForms() {
  const shapes = el('div', { className: 'row full' }, ...[['rect', 'Чотирикутна'], ['round', 'Кругла'], ['hex', 'Шестигранна']].map(([v, t]) => {
    const b = el('button', { textContent: t, className: cfg.shape === v ? 'on' : '' });
    b.onclick = () => setShape(v);
    return b;
  }));
  $('boxForm').replaceChildren(shapes,
    field(cfg, 'W', cfg.shape === 'round' ? 'Внутрішній діаметр по ширині, мм' : 'Внутрішня ширина, мм'), field(cfg, 'D', cfg.shape === 'round' ? 'Діаметр по глибині, мм' : 'Внутрішня глибина, мм'),
    field(cfg, 'H', 'Висота основи, мм', { step: 0.5 }), field(cfg, 'lid', 'Висота під кришкою, мм'),
    field(cfg, 'wall', 'Стінка, мм', { step: 0.1 }), field(cfg, 'floor', 'Мін. дно, мм', { step: 0.1 }),
    field(cfg, 'top', 'Верх кришки, мм', { step: 0.2 }), field(cfg, 'div', 'Перегородки, мм', { step: 0.2 }),
    field(cfg, 'gap', 'Зазор кришки, мм', { step: 0.05 }), field(cfg, 'hexTest', 'Гніздо для тесту, мм', { step: 0.05 }));

  $('closures').replaceChildren(...[['clips', 'Знімні скоби'], ['magnets', 'Магніти'], ['hinge', 'Петля і засувка']].map(([v, t]) => {
    const b = el('button', { textContent: t, className: cfg.closure === v ? 'on' : '' });
    b.onclick = () => { cfg.closure = v; renderBoxForms(); changed(); };
    return b;
  }));
  const f = {
    clips: [field(cfg, 'clipN', 'Скоб на кожен бік', { options: [[1, '1'], [2, '2']] }), field(cfg, 'clipW', 'Ширина скоби, мм'), field(cfg, 'nub', 'Виступ (тугість), мм', { step: 0.05 })],
    magnets: [field(cfg, 'magD', 'Діаметр магніту, мм', { step: 0.5 }), field(cfg, 'magT', 'Товщина магніту, мм', { step: 0.5 })],
    hinge: [field(cfg, 'latchN', 'Засувок спереду', { options: [[1, '1'], [2, '2']] })],
  };
  $('closureForm').replaceChildren(...f[cfg.closure]);
  $('closureHint').textContent = {
    clips: cfg.shape === 'hex' ? 'U-подібні скоби на передній і задній гранях.' : 'U-подібні скоби з боків, як у вашій моделі.',
    magnets: 'Циліндричні посадки зовні по периметру, стінка не товщає. Перед клеєм перевірте полярність.',
    hinge: 'Вісь петлі — відрізок філаменту 1,75 мм. Кришка тримається спереду засувкою. Перед друком усієї коробки перевірте петлю в слайсері: під нею можуть знадобитися опори.',
  }[cfg.closure];

  $('textForm').replaceChildren(field(cfg, 'text', 'Текст (можна кілька рядків)', { type: 'area', full: true }), field(cfg, 'textSize', 'Висота літер, мм'));
}

const TYPE_NAMES = { bit: 'Гніздо під біт', drill: 'Отвір під свердло', disc: 'Диск торцем', stack: 'Диски стопкою', bin: 'Відсік для метизів', pocket: 'Виїмка', shape: 'Фігура' };
// зміна параметра застосовується до всіх вибраних елементів того самого типу
function spread(z, key) {
  for (const o of selected) if (o.type === z.type) { if (o !== z) o[key] = z[key]; sizeItem(o); }
}
function renderZoneForm() {
  const z = primary();
  if (!z) {
    $('zoneTitle').textContent = 'Вибраний елемент';
    $('zoneForm').replaceChildren(el('p', { className: 'hint full', textContent: 'Натисніть елемент на плані або обведіть кілька рамкою.' }));
    $('zoneActions').hidden = true;
    return;
  }
  const many = selected.size > 1;
  $('zoneActions').hidden = false;
  $('zoneTitle').textContent = many ? `Вибрано елементів: ${selected.size}` : `Вибрано: ${TYPE_NAMES[z.type]}`;
  const f = (key, label, opts = {}) => field(z, key, label, { ...opts, after: () => spread(z, key) });
  const list = [];
  if (!many) list.push(f('name', 'Назва', { type: 'text', full: true }), f('x', 'Від лівого краю, мм', { step: 0.5 }), f('y', 'Від переду, мм', { step: 0.5 }));
  else if ([...selected].some(o => o.type !== z.type)) list.push(el('p', { className: 'hint full', textContent: `Параметри нижче змінюють тільки вибрані «${TYPE_NAMES[z.type]}».` }));
  if (z.type === 'bin' || z.type === 'pocket' || z.type === 'shape') list.push(f('w', 'Ширина, мм'), f('d', 'Глибина зони, мм'));
  if (z.type === 'bit') list.push(f('hex', 'Між гранями, мм', { step: 0.05 }), f('depth', 'Глибина гнізда, мм', { step: 0.5 }));
  if (z.type === 'drill') list.push(f('dia', 'Діаметр свердла, мм', { step: 0.5 }), f('depth', 'Глибина отвору, мм', { step: 0.5 }),
    f('fit', 'Припуск, мм', { step: 0.05 }), f('mark', 'Підписати діаметр', { type: 'check' }));
  if (z.type === 'disc') list.push(f('dia', 'Діаметр диска, мм'), f('thick', 'Товщина диска, мм', { step: 0.25 }), f('depth', 'Заглиблення, мм', { step: 0.5 }), f('finger', 'Паз під пальці', { type: 'check' }));
  if (z.type === 'stack') list.push(f('dia', 'Діаметр диска, мм'), f('pin', 'Штифт під отвір (0 = без), мм', { step: 0.5 }), f('depth', 'Глибина, мм', { step: 0.5 }), f('finger', 'Паз під пальці', { type: 'check' }));
  if (z.type === 'bin') list.push(f('depth', 'Глибина (0 = до дна), мм', { step: 0.5 }), f('nx', 'Перегородок вздовж глибини'), f('ny', 'Перегородок вздовж ширини'));
  if (z.type === 'pocket') list.push(f('depth', 'Глибина, мм', { step: 0.5 }), f('r', 'Заокруглення, мм'));
  if (z.type === 'shape') {
    const pick = (key, label, options, value, set) => {
      const s = el('select', {}, ...options.map(([v, t]) => el('option', { value: v, textContent: t })));
      s.value = value;
      s.onchange = () => { set(s.value); spread(z, key); renderZoneForm(); changed(); };
      return el('label', {}, label, s);
    };
    list.push(pick('form', 'Фігура', [['cyl', 'Циліндр'], ['box', 'Квадрат'], ['tri', 'Трикутник']], z.form, v => z.form = v),
      pick('neg', 'Тип', [['', 'Об\'ємна (виступ)'], ['1', 'Негативна (виріз)']], z.neg ? '1' : '', v => z.neg = !!v),
      f('h', z.neg ? 'Глибина вирізу, мм' : 'Висота над основою, мм', { step: 0.5 }), f('angle', 'Поворот, градуси', { step: 5 }));
  } else if (!many) list.push(f('walls', 'Високі стінки навколо (до кришки)', { type: 'check' }), f('label', 'Напис', { type: 'text', full: true }));
  $('zoneForm').replaceChildren(...list);
}
function select(items, open) {
  selected = new Set(items);
  if (open && selected.size) $('zoneBox').open = true;
  renderPlan(); renderZoneForm();
}

// ---------- план ----------
const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs, text) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text !== undefined) e.textContent = text; return e; };
const COLORS = { bit: '#2b8a6e', drill: '#3b6fc4', disc: '#a0489a', stack: '#c0503c', bin: '#b07818', pocket: '#6b7280', shape: '#5b54c9' };
const unit = () => Math.max(cfg.W, cfg.D) / 170;
let lasso = null;
// контур зони повторює форму предмета
function figure(z, look) {
  const y = cfg.D - z.y - z.d, mx = z.x + z.w / 2, my = y + z.d / 2;
  const ellipse = (rx, ry = rx) => svg('ellipse', { cx: mx, cy: my, rx, ry, ...look });
  const rect = (extra = {}) => svg('rect', { x: z.x, y, width: z.w, height: z.d, ...look, ...extra });
  if (z.type === 'bit') return [svg('polygon', { points: Array.from({ length: 6 }, (_, i) => `${mx + z.w / 2 * Math.cos(i * Math.PI / 3)},${my + z.w / 2 * Math.sin(i * Math.PI / 3)}`).join(' '), ...look })];
  if (z.type === 'drill') return [ellipse(z.w / 2)];
  if (z.type === 'stack') {
    const r = z.dia / 2 + 1, out = [];
    if (z.finger) out.push(svg('rect', { x: z.x, y: my - Math.min(9, r), width: z.w, height: Math.min(18, 2 * r), rx: 8, ...look, 'stroke-dasharray': '2 2', 'fill-opacity': 0.08 }));
    out.push(ellipse(r));
    if (z.pin > 0) out.push(svg('circle', { cx: mx, cy: my, r: z.pin / 2, fill: COLORS.stack }));
    return out;
  }
  if (z.type === 'disc') return [rect({ rx: z.w / 2 })];
  if (z.type === 'shape') {
    if (z.neg) Object.assign(look, { 'stroke-dasharray': `${3 * unit()} ${2 * unit()}` }); else look['fill-opacity'] = Math.max(look['fill-opacity'], 0.5);
    const fig = z.form === 'cyl' ? ellipse(z.w / 2, z.d / 2) : z.form === 'tri' ? svg('polygon', { points: `${z.x},${y + z.d} ${z.x + z.w},${y + z.d} ${mx},${y}`, ...look }) : rect();
    fig.setAttribute('transform', `rotate(${-z.angle} ${mx} ${my})`);
    return [fig];
  }
  return [rect()];
}
function renderPlan() {
  const p = $('plan'), k = unit();
  const mags = magPos(cfg), m = 6 + (mags.length ? cfg.wall + cfg.magD : 0);
  p.setAttribute('viewBox', `${-m} ${-m} ${cfg.W + 2 * m} ${cfg.D + 2 * m}`);
  p.replaceChildren(svg('polygon', { points: outline(cfg).map(([x, y]) => `${x},${cfg.D - y}`).join(' '), fill: 'none', stroke: 'var(--mut)', 'stroke-width': 2, 'stroke-linejoin': 'round' }),
    ...mags.map(q => svg('circle', { cx: q.x, cy: cfg.D - q.y, r: cfg.magD / 2 + 1.2, fill: 'none', stroke: 'var(--mut)', 'stroke-width': 1 })));
  const poly = outline(cfg);
  // великі зони малюються першими, щоб дрібні гнізда лишалися зверху
  cfg.zones.map((z, i) => [z, i]).sort((a, b) => b[0].w * b[0].d - a[0].w * a[0].d).forEach(([z, i]) => {
    const on = selected.has(z), bad = z.type !== 'shape' && !fits(cfg, z, poly);
    const color = bad ? '#d22' : COLORS[z.type];
    const g = svg('g', { 'data-i': i, style: 'cursor:move' });
    g.append(...figure(z, { fill: color, 'fill-opacity': on ? 0.6 : 0.18, stroke: on ? 'var(--ink)' : color, 'stroke-width': (on ? 1.1 : 0.6) * k }));
    const y = cfg.D - z.y - z.d;
    const text = (ty, str, size, fill) => svg('text', { x: z.x + z.w / 2, y: ty, 'text-anchor': 'middle', 'font-size': size * k, fill, style: 'pointer-events:none' }, str);
    if (z.type === 'bin' || z.type === 'pocket') g.append(text(y + Math.min(z.d / 2, 9 * k), z.name, 5.5, 'var(--ink)'), text(y + z.d - 2 * k, `${+z.w.toFixed(1)} × ${+z.d.toFixed(1)}`, 4, 'var(--mut)'));
    if (z.type === 'drill' && z.mark) g.append(text(y + z.d + 3.6 * k, String(z.dia), 3.4, 'var(--mut)'));
    if (z.type === 'stack') g.append(text(y + z.d / 2 - 3 * k, `⌀${z.dia}`, 4.5, 'var(--ink)'));
    if (on && selected.size === 1 && ['bin', 'pocket', 'shape'].includes(z.type))
      g.append(svg('rect', { x: z.x + z.w - 7 * k, y, width: 7 * k, height: 7 * k, fill: COLORS[z.type], 'data-resize': 1, style: 'cursor:nesw-resize' }));
    p.append(g);
  });
  if (lasso) p.append(svg('rect', { x: Math.min(lasso.a.x, lasso.b.x), y: cfg.D - Math.max(lasso.a.y, lasso.b.y), width: Math.abs(lasso.a.x - lasso.b.x), height: Math.abs(lasso.a.y - lasso.b.y), fill: 'var(--acc)', 'fill-opacity': 0.12, stroke: 'var(--acc)', 'stroke-width': 0.8, 'stroke-dasharray': '3 2' }));
}
let drag = null;
const pt = e => { const q = new DOMPoint(e.clientX, e.clientY).matrixTransform($('plan').getScreenCTM().inverse()); return { x: q.x, y: cfg.D - q.y }; };
const half = v => Math.round(v * 2) / 2;
$('plan').addEventListener('pointerdown', e => {
  e.preventDefault();
  $('plan').focus({ preventScroll: true });
  $('plan').setPointerCapture(e.pointerId);
  const g = e.target.closest('g[data-i]'), add = e.shiftKey || e.ctrlKey || e.metaKey;
  if (!g) { lasso = { a: pt(e), b: pt(e), keep: add ? [...selected] : [] }; return; }
  const z = cfg.zones[+g.dataset.i];
  if (add) { selected.has(z) ? selected.delete(z) : selected.add(z); select(selected, true); return; }
  if (!selected.has(z)) select([z], true);
  else { selected.delete(z); selected.add(z); renderZoneForm(); } // натиснутий стає головним
  drag = { start: pt(e), main: z, from: [...selected].map(o => ({ o, x: o.x, y: o.y })), resize: e.target.dataset.resize ? { w: z.w, d: z.d } : null };
});
$('plan').addEventListener('pointermove', e => {
  if (lasso) { lasso.b = pt(e); renderPlan(); return; }
  if (!drag) return;
  const q = pt(e), z = drag.main, dx = q.x - drag.start.x, dy = q.y - drag.start.y;
  if (!drag.moved && Math.hypot(dx, dy) < 1) return;
  drag.moved = true;
  if (drag.resize) {
    z.w = Math.max(8, Math.round(drag.resize.w + dx));
    z.d = Math.max(8, Math.round(drag.resize.d + dy));
  } else { // прилипання центра до центрів і країв сусідів
    const me = drag.from.find(f => f.o === z), others = cfg.zones.filter(o => !selected.has(o));
    const snap = (pos, size, axis, len, max) => {
      const c = pos + size / 2;
      for (const o of others) { const oc = o[axis] + o[len] / 2; if (Math.abs(oc - c) < 1.5) return oc - size / 2; }
      for (const t of [0, max, ...others.flatMap(o => [o[axis], o[axis] + o[len]])]) { if (Math.abs(t - pos) < 1.5) return t; if (Math.abs(t - pos - size) < 1.5) return t - size; }
      return half(c) - size / 2;
    };
    const mx = snap(me.x + dx, z.w, 'x', 'w', cfg.W) - me.x, my = snap(me.y + dy, z.d, 'y', 'd', cfg.D) - me.y;
    for (const f of drag.from) { f.o.x = f.x + mx; f.o.y = f.y + my; }
  }
  renderPlan();
});
for (const ev of ['pointerup', 'pointercancel']) $('plan').addEventListener(ev, () => {
  if (lasso) {
    const x0 = Math.min(lasso.a.x, lasso.b.x), x1 = Math.max(lasso.a.x, lasso.b.x), y0 = Math.min(lasso.a.y, lasso.b.y), y1 = Math.max(lasso.a.y, lasso.b.y);
    const hit = x1 - x0 < 2 && y1 - y0 < 2 ? [] : cfg.zones.filter(z => { const x = z.x + z.w / 2, y = z.y + z.d / 2; return x >= x0 && x <= x1 && y >= y0 && y <= y1; });
    const keep = lasso.keep; lasso = null;
    select([...keep, ...hit], hit.length > 0);
    return;
  }
  if (drag?.moved) { renderZoneForm(); changed(); }
  drag = null;
});
$('plan').addEventListener('keydown', e => {
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
  if (dir && selected.size) {
    e.preventDefault();
    const s = e.shiftKey ? 5 : 0.5;
    for (const o of selected) { o.x += dir[0] * s; o.y += dir[1] * s; }
    renderZoneForm(); changed();
  }
  if ((e.key === 'Delete' || e.key === 'Backspace') && selected.size) { e.preventDefault(); $('del').click(); }
});

// ---------- додавання ----------
const GAP = { bit: 4.7, drill: 3, disc: 2, stack: 3, bin: 0, pocket: 0, shape: 2 };
function findSpot(z) {
  const poly = outline(cfg), g = GAP[z.type], { w, d } = z;
  const free = (x, y) => {
    const probe = { ...z, x, y };
    if (!fits(cfg, probe, poly)) return false;
    return !cfg.zones.some(o => { const gap = Math.min(g, GAP[o.type]); return x < o.x + o.w + gap && o.x < x + w + gap && y < o.y + o.d + gap && o.y < y + d + gap; });
  };
  const m = ITEMS.includes(z.type) ? 2 : 0;
  for (let y = m; y + d <= cfg.D - m + 0.01; y += 1) for (let x = m; x + w <= cfg.W - m + 0.01; x += 1) if (free(x, y)) return { x, y };
  return null;
}
function place(z) {
  let spot = findSpot(z);
  if (!spot && z.type !== 'shape' && cfg.shape === 'rect') { // місця немає — коробка росте назад
    const top = Math.max(0, ...cfg.zones.map(o => o.y + o.d)), y = top + (ITEMS.includes(z.type) ? 2 : 0);
    cfg.W = Math.min(400, Math.max(cfg.W, Math.ceil(z.w + 4)));
    const need = Math.ceil(y + z.d + 2);
    if (need <= 400) { cfg.D = Math.max(cfg.D, need); spot = findSpot(z) || { x: ITEMS.includes(z.type) ? 2 : 0, y }; }
  }
  Object.assign(z, spot || { x: (cfg.W - z.w) / 2, y: (cfg.D - z.d) / 2 });
  cfg.zones.push(z);
}
function addMany(proto, count) {
  const added = [];
  for (let i = 0; i < count && cfg.zones.length < 500; i++) { const z = sizeItem({ ...clone(proto), x: 0, y: 0 }); place(z); added.push(z); }
  renderBoxForms(); select(added, true); changed();
}
const ADD = [['Гніздо під біт ⬡', 'bit'], ['Отвір під свердло ○', 'drill'], ['Диск торцем ▯', 'disc'], ['Диски стопкою ◎', 'stack'], ['Відсік для метизів', 'bin'], ['Виїмка', 'pocket'],
  ['Циліндр', 'shape', { name: 'Циліндр', form: 'cyl' }], ['Квадрат', 'shape', { name: 'Квадрат', form: 'box' }], ['Трикутник', 'shape', { name: 'Трикутник', form: 'tri' }]];
$('addList').replaceChildren(...ADD.map(([label, type, extra]) => {
  const b = el('button', { textContent: label });
  b.onclick = () => {
    const proto = { type, walls: false, label: '', ...ZONE_DEF[type], ...extra };
    if (ITEMS.includes(type)) Object.assign(proto, { w: 0, d: 0 });
    $('addMenu').open = false;
    addMany(proto, Math.round(num($('qty').value, 1, 1, 100)));
    $('qty').value = 1;
  };
  return b;
}));
document.addEventListener('pointerdown', e => { if (!$('addMenu').contains(e.target)) $('addMenu').open = false; });
function setShape(v) {
  if (cfg.shape === v) return;
  cfg.shape = v;
  if (v === 'round') cfg.D = cfg.W;
  if (v === 'hex') cfg.D = Math.round(cfg.W * Math.sqrt(3) / 2);
  renderBoxForms(); renderZoneForm(); changed();
}
$('dup').onclick = () => {
  const added = [...selected].map(o => { const z = clone(o); place(z); return z; });
  renderBoxForms(); select(added, true); changed();
};
$('del').onclick = () => { cfg.zones = cfg.zones.filter(z => !selected.has(z)); select([], false); changed(); };
$('all').onclick = () => { const z = primary(); if (z) select([...cfg.zones.filter(o => o.type === z.type && o !== z), z], true); };
$('fit').onclick = () => {
  if (!cfg.zones.length) return;
  const x0 = Math.min(...cfg.zones.map(z => z.x)), y0 = Math.min(...cfg.zones.map(z => z.y));
  const bw = Math.max(...cfg.zones.map(z => z.x + z.w)) - x0, bd = Math.max(...cfg.zones.map(z => z.y + z.d)) - y0;
  // поштучним гніздам потрібен запас до стінки
  const pad = cfg.zones.some(z => ITEMS.includes(z.type)) ? 4 : 0;
  const W = cfg.shape === 'round' ? (bw + pad) * Math.SQRT2 : cfg.shape === 'hex' ? bw + pad + (bd + pad) / Math.sqrt(3) : bw + pad;
  const D = cfg.shape === 'round' ? (bd + pad) * Math.SQRT2 : bd + pad;
  cfg.W = Math.min(400, Math.max(40, Math.ceil(W))); cfg.D = Math.min(400, Math.max(30, Math.ceil(D)));
  const dx = (cfg.W - bw) / 2 - x0, dy = (cfg.D - bd) / 2 - y0;
  cfg.zones.forEach(z => { z.x += dx; z.y += dy; });
  renderBoxForms(); renderZoneForm(); changed();
};
const restart = next => { cfg = next; selected = new Set(); renderBoxForms(); renderZoneForm(); changed(); };
$('reset').onclick = () => restart(sanitize(DEF));
$('load').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try { restart(sanitize(JSON.parse(await file.text()))); }
  catch { $('status').textContent = 'Не вдалося прочитати файл проєкту.'; }
  e.target.value = '';
};

// ---------- текст у контури ----------
const textCache = new Map();
function textPolys(text, size) {
  const id = size + '|' + text;
  if (textCache.has(id)) return textCache.get(id);
  const lines = text.split('\n').slice(0, 5), k = Math.min(20, 400 / size), fs = size * k * 1.35;
  const cv = el('canvas'), g = cv.getContext('2d', { willReadFrequently: true }), font = `700 ${fs}px system-ui, Arial, sans-serif`;
  g.font = font;
  const W = cv.width = Math.min(6000, Math.ceil(Math.max(1, ...lines.map(l => g.measureText(l).width)) + 8));
  const H = cv.height = Math.ceil(lines.length * fs * 1.2 + 8);
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, W / 2, 4 + fs * 1.2 * (i + 0.5)));
  const a = g.getImageData(0, 0, W, H).data;
  const on = (x, y) => x >= 0 && y >= 0 && x < W && y < H && a[(y * W + x) * 4 + 3] > 127;
  // ребра між заповненими та порожніми пікселями, з'єднані в замкнені контури
  const edges = new Map(), add = (x0, y0, x1, y1) => { const k0 = y0 * (W + 1) + x0; (edges.get(k0) || edges.set(k0, []).get(k0)).push([x1, y1]); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (on(x, y)) {
    if (!on(x, y - 1)) add(x, y, x + 1, y);
    if (!on(x + 1, y)) add(x + 1, y, x + 1, y + 1);
    if (!on(x, y + 1)) add(x + 1, y + 1, x, y + 1);
    if (!on(x - 1, y)) add(x, y + 1, x, y);
  }
  const polys = [];
  for (const [start, list] of edges) while (list.length) {
    const loop = []; let key = start;
    while (edges.get(key)?.length) { const [x, y] = edges.get(key).pop(); loop.push([x, y]); key = y * (W + 1) + x; if (key === start) break; }
    const s = simplify(loop, 0.9);
    if (s.length >= 3) polys.push(s.map(([x, y]) => [(x - W / 2) / k, (H / 2 - y) / k]));
  }
  const res = { polys, width: W / k };
  if (textCache.size > 200) textCache.clear();
  textCache.set(id, res);
  return res;
}
function simplify(p, eps) { // Дуглас–Пекер для замкненого контуру
  if (p.length < 5) return p;
  const rdp = (a, b) => {
    const [x0, y0] = p[a], [x1, y1] = p[b % p.length], L = Math.hypot(x1 - x0, y1 - y0) || 1;
    let best = 0, bi = -1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((x1 - x0) * (y0 - p[i][1]) - (x0 - p[i][0]) * (y1 - y0)) / L; if (d > best) { best = d; bi = i; } }
    return best > eps ? [...rdp(a, bi), ...rdp(bi, b)] : [p[a]];
  };
  const mid = p.length >> 1;
  return [...rdp(0, mid), ...rdp(mid, p.length)];
}

// ---------- 3D ----------
let renderer, scene, camera, controls, group, framed = '';
function initView() {
  const host = $('view');
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
  catch { host.textContent = '3D-перегляд недоступний (немає WebGL). Експорт працює.'; host.style.height = 'auto'; return; }
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  host.append(renderer.domElement);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(35, 1, 1, 8000);
  camera.up.set(0, 0, 1);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.addEventListener('change', draw);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x556055, 2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(-200, -300, 400); scene.add(sun);
  new ResizeObserver(() => { const { clientWidth: w, clientHeight: h } = host; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); draw(); }).observe(host);
}
const draw = () => renderer && renderer.render(scene, camera);
function addSolid(solid, color) {
  const { v, t } = meshOf(solid);
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(v, 3));
  g.setIndex(new THREE.BufferAttribute(t, 1));
  g = g.toNonIndexed(); g.computeVertexNormals();
  group.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.75 })));
}
function showScene() {
  if (!renderer || !model) return;
  if (group) { scene.remove(group); group.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); }
  group = new THREE.Group(); scene.add(group);
  const { base, lid, parts } = model, green = 0x2f9e78, grey = 0x8fa39a, orange = 0xe08a2e;
  if (mode === 'print') {
    let x = 0;
    for (const p of parts) { const b = p.solid.boundingBox(); addSolid(p.solid.translate([x, 0, 0]), p.id === 'lid' ? grey : p.id === 'clips' ? orange : green); x += b.max[0] + 20; }
  } else {
    addSolid(base, green);
    if (mode === 'closed') { addSolid(lid, grey); if (cfg.closure === 'clips') builder.placedClips(cfg).forEach(s => addSolid(s, orange)); }
    if (mode === 'open') {
      if (cfg.closure === 'hinge') { const a = builder.hingeAxis(cfg); addSolid(lid.translate([0, -a.y, -a.z]).rotate([-105, 0, 0]).translate([0, a.y, a.z]), grey); }
      else addSolid(lid.rotate([180, 0, 0]).translate([cfg.W + 2 * effWall(cfg) + 20, cfg.D, cfg.H + cfg.lid + cfg.top]), grey);
    }
  }
  if (framed !== mode) { // камеру перекадровуємо лише при зміні режиму
    framed = mode;
    const bb = new THREE.Box3().setFromObject(group), c = bb.getCenter(new THREE.Vector3()), r = bb.getSize(new THREE.Vector3()).length() / 2;
    const dist = r / Math.sin(THREE.MathUtils.degToRad(17)) / Math.min(1.25, Math.max(0.7, camera.aspect));
    controls.target.copy(c);
    mode === 'top' ? camera.position.set(c.x, c.y - 0.01, c.z + dist) : camera.position.set(c.x - dist * 0.25, c.y - dist * 0.7, c.z + dist * 0.67);
    controls.update();
  }
  draw();
}
const MODES = [['open', 'Відкрита'], ['closed', 'Закрита'], ['base', 'Тільки основа'], ['top', 'Зверху'], ['print', 'Як друкувати']];
function renderModes() {
  $('modes').replaceChildren(...MODES.map(([v, t]) => {
    const b = el('button', { textContent: t, className: mode === v ? 'on' : '' });
    b.onclick = () => { mode = v; renderModes(); showScene(); };
    return b;
  }));
}

// ---------- перебудова та експорт ----------
let builder, model, timer, downloads;
const exportButtons = () => $('parts').querySelectorAll('button');
function changed() {
  try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { }
  renderPlan();
  $('warn').replaceChildren(...validate(cfg).map(t => el('div', { textContent: t })));
  if (!builder) return;
  exportButtons().forEach(b => b.disabled = true);
  $('status').textContent = 'Будую модель…';
  updateOutsideLink();
  clearTimeout(timer);
  timer = setTimeout(rebuild, 350);
}
function rebuild() {
  const t0 = performance.now();
  try {
    const base = builder.base(cfg), lid = builder.lid(cfg);
    model = { base, lid, parts: builder.printParts(cfg, base, lid) };
  } catch (err) {
    console.error(err);
    model = null;
    $('status').textContent = 'Не вдалося побудувати модель з такими параметрами. Перевірте попередження під планом.';
    return;
  }
  const w = effWall(cfg);
  $('status').textContent = `Зовні: ${(cfg.W + 2 * w).toFixed(1)} × ${(cfg.D + 2 * w).toFixed(1)} × ${(cfg.H + cfg.lid + cfg.top).toFixed(1)} мм · побудовано за ${((performance.now() - t0) / 1000).toFixed(1)} с`;
  renderParts(); showScene();
}
// Telegram не вміє завантажувати такі файли: відкриває їх вміст як текст.
// Тому там файл передається через системне меню «Поділитися».
const tg = window.Telegram?.WebApp;
const inTelegram = !!(tg?.initData || (tg?.platform && tg.platform !== 'unknown'));
const telegramSaver = {
  async save({ filename, data }) {
    const file = new File([data], filename, { type: 'application/octet-stream' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; }
      catch (e) { if (e.name === 'AbortError') throw { code: 'declined' }; }
    }
    throw { message: 'Telegram не дає зберегти файл. Натисніть «Відкрити в браузері» вгорі сторінки.' };
  },
};

// проєкт у посиланні, щоб він перейшов із Telegram у браузер
let outsideLink = location.origin + location.pathname;
async function pipe(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }
async function updateOutsideLink() {
  if (!inTelegram || !window.CompressionStream) return;
  const packed = await pipe(new TextEncoder().encode(JSON.stringify(cfg)), new CompressionStream('deflate-raw'));
  outsideLink = location.origin + location.pathname + '#p=' + btoa(String.fromCharCode(...packed)).replace(/\+/g, '-').replace(/\//g, '_');
}
async function projectFromLink() {
  if (!location.hash.startsWith('#p=')) return null;
  try {
    const bin = atob(location.hash.slice(3).replace(/-/g, '+').replace(/_/g, '/'));
    const json = await pipe(Uint8Array.from(bin, c => c.charCodeAt(0)), new DecompressionStream('deflate-raw'));
    history.replaceState(null, '', location.pathname);
    return JSON.parse(new TextDecoder().decode(json));
  } catch { return null; }
}

// звичайне завантаження на власному сайті
const browserSaver = {
  async save({ filename, data }) {
    const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data]));
    const a = el('a', { href: url, download: filename });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  },
};
function setSaver(d, missing) {
  downloads = d; $('save').disabled = !d;
  if (model) renderParts();
  if (!d) $('exportHint').textContent = missing;
}
async function save(filename, data) {
  if (!downloads) return;
  try { await downloads.save({ filename, data }); $('exportHint').textContent = `Файл ${filename} передано на завантаження.`; }
  catch (e) { $('exportHint').textContent = e.code === 'declined' ? 'Збереження скасовано.' : `Не вдалося зберегти: ${e.message || e.code}`; }
}
function renderParts() {
  const btn = (text, fn) => { const b = el('button', { textContent: text, disabled: !downloads }); b.onclick = fn; return b; };
  const rows = model.parts.map(p => {
    const b = p.solid.boundingBox(), size = b.max.map((v, i) => v - b.min[i]);
    const big = size.some(v => v > 256);
    return el('tr', {},
      el('td', {}, p.name, el('div', { className: 'hint', textContent: size.map(v => v.toFixed(1)).join(' × ') + ' мм' + (big ? ' — не вміщується на стіл A1 (256 мм)!' : ' — вміщується на A1') })),
      el('td', {}, btn('STL', () => save(`box-${p.id}.stl`, toSTL(meshOf(p.solid)))), ' ',
        btn('3MF', () => save(`box-${p.id}.3mf`, to3MF([{ name: p.name, mesh: meshOf(p.solid), x: 10, y: 10 }])))));
  });
  $('parts').replaceChildren(...rows,
    el('tr', {}, el('td', {}, 'Усі деталі окремими об\'єктами', el('div', { className: 'hint', textContent: 'Розкладіть по столах у Bambu Studio (Arrange).' })),
      el('td', {}, btn('3MF', () => { let x = 10; save('box-all.3mf', to3MF(model.parts.map(p => { const o = { name: p.name, mesh: meshOf(p.solid), x, y: 10 }; x += p.solid.boundingBox().max[0] + 10; return o; }))); }))));
}
$('save').onclick = () => save('box-project.json', JSON.stringify(cfg, null, 2));
$('save').disabled = true;

// ---------- запуск ----------
function start(data) {
  cfg = sanitize(data?.cfg ?? stored());
  window.claude?.hot?.snapshot?.(() => ({ cfg }));
  renderBoxForms(); renderZoneForm(); renderModes(); renderPlan();
  initView();
  boot();
}
async function boot() {
  if (window.claude?.use) { // сторінка на claude.ai
    window.claude.use('downloads').then(d => setSaver(d, 'Завантаження файлів тут недоступне.'));
  } else setSaver(inTelegram ? telegramSaver : browserSaver);
  if (inTelegram) {
    $('tgNote').hidden = false;
    $('openOut').onclick = () => tg.openLink(outsideLink);
  }
  try {
    const wasm = await Module({ wasmBinary: Uint8Array.from(atob(wasmB64), c => c.charCodeAt(0)) });
    wasm.setup();
    builder = createBuilder(wasm, textPolys);
    changed();
  } catch (err) {
    console.error(err);
    $('status').textContent = 'Не вдалося запустити геометричний модуль у цьому браузері.';
  }
}
const linked = await projectFromLink();
if (linked) start({ cfg: linked });
else window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data);
