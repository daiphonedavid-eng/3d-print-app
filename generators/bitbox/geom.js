// Параметрична геометрія коробки. Одиниці: мм.
// Система координат: внутрішній простір 0..W (ліво-право) × 0..D (перед-зад), z=0 — дно.
export const DEF = {
  W: 168, D: 162, H: 16, lid: 40, top: 3.2, floor: 2, wall: 4.5, lipT: 1.2, lipH: 6, gap: 0.25,
  div: 1.6, clr: 0.5,
  shape: 'rect', closure: 'clips', clipN: 1, clipW: 16, nub: 0.4,
  magD: 5, magT: 2,
  latchN: 1,
  text: '', textSize: 14,
  hexTest: 6.75,
  zones: null, // стартова розкладка задається нижче
};

export const ZONE_DEF = {
  bit: { name: 'Біт 1/4"', hex: 6.75, depth: 10 },
  drill: { name: 'Свердло', dia: 4, fit: 0.3, depth: 14, mark: true },
  disc: { name: 'Диск торцем', dia: 32, thick: 2.5, depth: 12, finger: true },
  stack: { name: 'Диски стопкою', dia: 38, pin: 3, depth: 10, finger: true },
  bin: { name: 'Метизи', w: 60, d: 50, depth: 0, nx: 1, ny: 0 },
  pocket: { name: 'Виїмка', w: 60, d: 30, depth: 10, r: 4 },
  shape: { name: 'Фігура', w: 24, d: 24, form: 'cyl', neg: false, h: 10, angle: 0 },
};
export const ITEMS = ['bit', 'drill', 'disc', 'stack']; // поштучні: форма зони повторює предмет
export const ROUNDISH = ['bit', 'drill', 'stack'];

// габарит поштучного елемента визначається предметом; центр лишається на місці
export function sizeItem(z) {
  if (!ITEMS.includes(z.type)) return z;
  const cx = z.x + (z.w || 0) / 2, cy = z.y + (z.d || 0) / 2, had = z.w > 0;
  if (z.type === 'bit') { z.w = hexD(z.hex); z.d = z.hex; }
  if (z.type === 'drill') z.w = z.d = z.dia + z.fit;
  if (z.type === 'disc') { z.w = z.thick + 0.4; z.d = z.dia + 2; }
  if (z.type === 'stack') { z.d = z.dia + 2; z.w = z.dia + 2 + (z.finger ? 16 : 0); }
  if (had) { z.x = cx - z.w / 2; z.y = cy - z.d / 2; }
  return z;
}
export const itemRadius = z => z.type === 'bit' ? hexD(z.hex) / 2 : z.type === 'drill' ? (z.dia + z.fit) / 2 : z.dia / 2 + 1;
export function makeItem(type, props, cx, cy) {
  const z = sizeItem({ type, walls: false, label: '', ...ZONE_DEF[type], ...props, x: 0, y: 0, w: 0, d: 0 });
  z.x = cx - z.w / 2; z.y = cy - z.d / 2;
  return z;
}
// перетворення блоків зі старих проєктів на окремі елементи
export function explode(z) {
  if (z.type === 'hex') {
    const g = hexGrid(z), out = [];
    for (let j = 0; j < Math.min(g.rows, 40); j++) for (let i = 0; i < Math.min(g.cols, 40); i++)
      out.push(makeItem('bit', { name: z.name, hex: z.hex, depth: z.depth }, z.x + z.w / 2 + (i - (g.cols - 1) / 2) * z.px, z.y + z.d / 2 + (j - (g.rows - 1) / 2) * z.py));
    return out;
  }
  if (z.type === 'round') return roundLayout(z).holes.map(h => makeItem('drill', { dia: h.dia, fit: z.fit, depth: z.depth, mark: z.marks }, z.x + h.x, z.y + h.y));
  if (z.type === 'discs') return Array.from({ length: Math.min(z.count, 40) }, (_, i) =>
    makeItem('disc', { dia: z.dia, thick: z.thick, depth: z.depth, finger: z.finger !== false }, z.x + z.w / 2 + (i - (z.count - 1) / 2) * (z.thick + 2.4), z.y + z.d / 2));
  return [z];
}
export const BLOCKS = {
  hex: { name: 'Біти', x: 0, y: 0, w: 60, d: 36, hex: 6.75, depth: 10, px: 12.5, py: 12, cols: 0, rows: 0 },
  round: { x: 0, y: 0, w: 80, d: 30, list: '4', depth: 14, gap: 2.5, fit: 0.3, marks: true },
  discs: { x: 0, y: 0, w: 50, d: 36, dia: 32, thick: 2.5, count: 8, depth: 12, finger: true },
};

const SEG = 48;

const hexD = s => s / Math.cos(Math.PI / 6);
export const effWall = c => c.wall;
const FINGER = 18; // ширина паза під пальці

// внутрішній контур коробки (опуклий многокутник проти годинникової стрілки)
export const hexSide = c => Math.min(c.D / (2 * Math.sqrt(3)), c.W / 3);
export function outline(c) {
  const { W, D } = c;
  if (c.shape === 'round') return Array.from({ length: 128 }, (_, i) => {
    const a = i / 128 * 2 * Math.PI;
    return [W / 2 + W / 2 * Math.cos(a), D / 2 + D / 2 * Math.sin(a)];
  });
  if (c.shape === 'hex') { const a = hexSide(c); return [[a, 0], [W - a, 0], [W, D / 2], [W - a, D], [a, D], [0, D / 2]]; }
  return [[0, 0], [W, 0], [W, D], [0, D]];
}
// відстань від точки до стінки (додатна всередині)
export function insideDist(poly, x, y) {
  let m = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
    m = Math.min(m, ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / Math.hypot(bx - ax, by - ay));
  }
  return m;
}
// центри магнітів: циліндричні посадки зовні, по периметру
export function magPos(c) {
  if (c.closure !== 'magnets') return [];
  const out = c.magD / 2 + 0.2, { W, D, wall } = c;
  if (c.shape === 'round') return [45, 135, 225, 315].map(deg => {
    const t = deg * Math.PI / 180, x = W / 2 * Math.cos(t), y = D / 2 * Math.sin(t);
    let nx = x / (W * W / 4), ny = y / (D * D / 4); const L = Math.hypot(nx, ny); nx /= L; ny /= L;
    return { x: W / 2 + x + nx * (wall + out), y: D / 2 + y + ny * (wall + out) };
  });
  if (c.shape === 'rect') { // зовнішній кут заокруглений радіусом wall+1
    const k = -1 + (wall + 1 + out) / Math.SQRT2;
    return [[-k, -k], [W + k, -k], [W + k, D + k], [-k, D + k]].map(([x, y]) => ({ x, y }));
  }
  const p = outline(c);
  return p.map((v, i) => {
    const unit = q => { const L = Math.hypot(q[0] - v[0], q[1] - v[1]); return [(q[0] - v[0]) / L, (q[1] - v[1]) / L]; };
    const a = unit(p[(i + p.length - 1) % p.length]), b = unit(p[(i + 1) % p.length]);
    const L = Math.hypot(a[0] + b[0], a[1] + b[1]);
    return { x: v[0] - (a[0] + b[0]) / L * (wall + out), y: v[1] - (a[1] + b[1]) / L * (wall + out) };
  });
}
export function hexGrid(z) {
  const hd = hexD(z.hex);
  const fitC = Math.max(0, Math.floor((z.w - hd - 1.2) / z.px) + 1);
  const fitR = Math.max(0, Math.floor((z.d - hd - 1.2) / z.py) + 1);
  return { cols: z.cols > 0 ? z.cols : fitC, rows: z.rows > 0 ? z.rows : fitR, fitC, fitR };
}

export function roundLayout(z) {
  const items = String(z.list).split(/[;,\s]+/).map(Number).filter(v => v > 0 && v <= 80);
  const rows = []; let row = [], used = z.gap;
  for (const dia of items) {
    const cell = dia + z.fit + z.gap;
    const cw = z.marks ? Math.max(cell, 6) : cell;
    if (row.length && used + cw > z.w) { rows.push(row); row = []; used = z.gap; }
    row.push({ dia, cw }); used += cw;
  }
  if (row.length) rows.push(row);
  const out = []; let y = z.gap; let over = false;
  for (const r of rows) {
    const h = Math.max(...r.map(i => i.dia + z.fit)) + (z.marks ? 4.5 : 0);
    const total = r.reduce((s, i) => s + i.cw, 0);
    let x = (z.w - total) / 2;
    for (const i of r) {
      out.push({ x: x + i.cw / 2, y: y + h - (i.dia + z.fit) / 2, my: y + 1.8, dia: i.dia });
      x += i.cw;
    }
    if (total > z.w) over = true;
    y += h + z.gap;
  }
  if (y > z.d + 0.01) over = true;
  return { holes: out, over, need: y };
}

// чи вміщується гніздо всередині контуру зі стінкою щонайменше 0,8 мм
export function fits(c, z, poly = outline(c)) {
  const cx = z.x + z.w / 2, cy = z.y + z.d / 2;
  if (ROUNDISH.includes(z.type)) return insideDist(poly, cx, cy) >= itemRadius(z) + 0.8;
  return [[z.x, z.y], [z.x + z.w, z.y], [z.x + z.w, z.y + z.d], [z.x, z.y + z.d]].every(([x, y]) => insideDist(poly, x, y) >= -0.5);
}
export function collides(a, b) {
  if (a.type === 'shape' || b.type === 'shape') return false;
  if (ROUNDISH.includes(a.type) && ROUNDISH.includes(b.type))
    return Math.hypot(a.x + a.w / 2 - b.x - b.w / 2, a.y + a.d / 2 - b.y - b.d / 2) < itemRadius(a) + itemRadius(b) + 0.4;
  return a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.d - 0.01 && b.y < a.y + a.d - 0.01;
}

DEF.zones = [
  ...explode({ ...BLOCKS.hex, type: 'hex', name: 'Біт 25 мм', x: 0, y: 0, w: 168, d: 60 }),
  ...explode({ ...BLOCKS.hex, type: 'hex', name: 'Перехідник', x: 0, y: 60, w: 168, d: 22, depth: 14, px: 20, py: 20 }),
  { type: 'bin', name: 'Метизи', x: 0, y: 82, w: 168, d: 80, depth: 0, nx: 0, ny: 0, walls: true, label: '' },
];

export function validate(c) {
  const msgs = new Map(), add = (m, name) => { if (!msgs.has(m)) msgs.set(m, new Map()); if (name) msgs.get(m).set(name, (msgs.get(m).get(name) || 0) + 1); };
  const depthMax = c.H - c.floor, poly = outline(c);
  c.zones.forEach((z, i) => {
    const n = z.name || 'Елемент ' + (i + 1);
    if (!fits(c, z, poly) && z.type !== 'shape') add(ITEMS.includes(z.type) && z.type !== 'disc' ? 'Виходять за контур коробки, гнізда пропущено' : 'Виходять за контур коробки, частину буде обрізано', n);
    c.zones.slice(i + 1).forEach(o => { if (collides(z, o)) add('Перекриваються', n === o.name ? n : `${n} і ${o.name}`); });
    if (z.type === 'shape') {
      if (!z.neg && z.h > c.lid - 0.5) add(`Фігура впирається в кришку, висоту обмежено до ${(c.lid - 0.5).toFixed(1)} мм`, n);
      if (z.neg && z.h > depthMax + 0.01) add(`Глибину обмежено до ${depthMax.toFixed(1)} мм`, n);
    } else if (z.depth > depthMax + 0.01) add(`Глибину обмежено до ${depthMax.toFixed(1)} мм (висота основи мінус дно)`, n);
    if ((z.type === 'disc' && z.dia - Math.min(z.depth, depthMax) > c.lid - 0.5)) add('Диски впираються в кришку, збільште висоту кришки', n);
  });
  const w = [...msgs].map(([m, names]) => `${m}: ${[...names].map(([n, k]) => k > 1 ? `«${n}» ×${k}` : `«${n}»`).join(', ')}.`);
  if (c.closure === 'clips' && c.wall < 4.2) w.push('Для скоб потрібна стінка щонайменше 4,2 мм.');
  if (c.closure === 'hinge' && c.wall < 4.2) w.push('Для засувки потрібна стінка щонайменше 4,2 мм.');
  if (c.closure === 'hinge' && (c.H < 12 || c.lid < 14)) w.push('Для петлі потрібна висота основи від 12 мм і кришки від 14 мм.');
  if (c.closure === 'magnets' && c.magT + 1 > Math.min(c.H - c.floor, c.lid)) w.push('Магніт зависокий для цієї коробки.');
  if (c.shape === 'hex' && c.closure !== 'magnets' && c.W - 2 * hexSide(c) < 26) w.push('Пряма грань шестикутника замала для скоб чи засувки. Збільште ширину.');
  if (c.lid < c.lipH + 2) w.push('Висота під кришкою замала для бортика.');
  return w;
}

export function createBuilder(wasm, textPolys) {
  const { Manifold: M, CrossSection: CS } = wasm;
  const box = (x0, x1, y0, y1, z0, z1) => M.cube([Math.max(0.01, x1 - x0), Math.max(0.01, y1 - y0), Math.max(0.01, z1 - z0)]).translate([x0, y0, z0]);
  const cylZ = (x, y, z0, z1, r, seg = SEG) => M.cylinder(z1 - z0, r, r, seg).translate([x, y, z0]);
  const cylX = (x0, x1, y, z, r) => M.cylinder(x1 - x0, r, r, SEG).rotate([0, 90, 0]).translate([x0, y, z]);
  const cylY = (x, y0, len, z, r) => M.cylinder(len, r, r, SEG).rotate([-90, 0, 0]).translate([x, y0, z]);
  const rrect = (x0, y0, w, d, r) => {
    r = Math.max(0.05, Math.min(r, w / 2 - 0.05, d / 2 - 0.05));
    return CS.square([w - 2 * r, d - 2 * r]).translate([x0 + r, y0 + r]).offset(r, 'Round', 2, 32);
  };
  const inner = c => new CS([outline(c)]);
  const grown = (c, o) => c.shape === 'rect' ? rrect(-o, -o, c.W + 2 * o, c.D + 2 * o, o + 1) : inner(c).offset(o, 'Round', 2, 96);
  const prism = (cs, z0, z1) => cs.extrude(z1 - z0).translate([0, 0, z0]);
  const shell = (c, o, z0, h) => prism(grown(c, o), z0, z0 + h);
  const shrunk = (c, m) => inner(c).offset(-m, 'Miter', 4);
  const union = a => a.length ? M.union(a) : null;
  const sub = (a, list) => list.length ? a.subtract(M.union(list)) : a;

  // Текст: по центру (cx,cy), верхня площина zTop, заглиблення depth
  function engrave(text, size, maxW, cx, cy, zTop, depth) {
    if (!textPolys || !text.trim()) return null;
    const { polys, width } = textPolys(text, size);
    if (!polys.length) return null;
    const k = Math.min(1, maxW / width);
    const cs = CS.evenOdd(polys).scale([k, k]).translate([cx, cy]);
    return cs.extrude(depth + 1).translate([0, 0, zTop - depth]);
  }

  const hingeAxis = c => ({ y: c.D + effWall(c) + 4.3, z: c.H, r: 4 });
  // де стоять скоби: у шестикутника на прямих передній і задній гранях, інакше з боків
  function clipFrames(c) {
    if (c.shape === 'hex') return [m => m.rotate([0, 0, 90]).translate([c.W / 2, 0, 0]), m => m.rotate([0, 0, 90]).mirror([0, 1, 0]).translate([c.W / 2, c.D, 0])];
    const ys = c.clipN >= 2 && c.shape === 'rect' ? [c.D * 0.2, c.D * 0.8] : [c.D / 2];
    return ys.flatMap(y => [m => m.translate([0, y, 0]), m => m.mirror([1, 0, 0]).translate([c.W, y, 0])]);
  }
  const latchXs = c => {
    if (c.latchN < 2 || c.shape === 'round') return [c.W / 2];
    const k = c.shape === 'hex' ? (c.W - 2 * hexSide(c)) / 4 : c.W * 0.28;
    return [c.W / 2 - k, c.W / 2 + k];
  };

  function zoneParts(c, z) {
    const cuts = [], adds = [], tall = [], neg = [];
    const depthMax = c.H - c.floor;
    const depth = z.depth > 0 ? Math.min(z.depth, depthMax) : depthMax;
    const z0 = c.H - depth;
    const cx = z.x + z.w / 2, cy = z.y + z.d / 2;
    const rect = () => CS.square([z.w, z.d]).translate([z.x, z.y]);
    const within = (solid, m) => solid.intersect(prism(shrunk(c, m), -5, c.H + c.lid + 5));

    if (z.type === 'shape') {
      let s = z.form === 'cyl' ? CS.circle(0.5, 72) : z.form === 'tri' ? new CS([[[-0.5, -0.5], [0.5, -0.5], [0, 0.5]]]) : CS.square([1, 1], true);
      s = s.scale([z.w, z.d]).rotate(z.angle).translate([cx, cy]).intersect(shrunk(c, c.clr));
      if (!s.isEmpty()) {
        if (z.neg) neg.push(prism(s, c.H - Math.min(z.h, depthMax), c.H + c.lid + 1));
        else tall.push(prism(s, 0.1, c.H + Math.min(z.h, c.lid - 0.5)));
      }
    } else if (z.type === 'bit' || z.type === 'drill') {
      if (fits(c, z)) {
        cuts.push(cylZ(cx, cy, z0, c.H + 1, itemRadius(z), z.type === 'bit' ? 6 : SEG));
        if (z.type === 'drill' && z.mark) { const t = engrave(String(z.dia), 2.8, 7, cx, z.y - 2, c.H, 0.5); if (t) cuts.push(t); }
      }
    } else if (z.type === 'bin') {
      const area = rect().intersect(shrunk(c, c.clr)), cav = area.offset(-c.div, 'Miter', 4);
      if (!cav.isEmpty()) {
        cuts.push(prism(cav, z0, c.H + 1));
        const b = cav.bounds(), [ix0, iy0] = b.min, [ix1, iy1] = b.max, divs = [];
        for (let i = 1; i <= z.nx; i++) { const x = ix0 + (ix1 - ix0) * i / (z.nx + 1); divs.push([x - c.div / 2, x + c.div / 2, iy0 - 1, iy1 + 1]); }
        for (let j = 1; j <= z.ny; j++) { const y = iy0 + (iy1 - iy0) * j / (z.ny + 1); divs.push([ix0 - 1, ix1 + 1, y - c.div / 2, y + c.div / 2]); }
        const clipTo = prism(cav.offset(0.1, 'Miter', 4), -1, c.H + c.lid + 2);
        for (const [x0, x1, y0, y1] of divs) {
          adds.push(box(x0, x1, y0, y1, z0 - 0.1, c.H).intersect(clipTo));
          if (z.walls) tall.push(box(x0, x1, y0, y1, c.H - 0.1, c.H + c.lid - 0.4).intersect(clipTo));
        }
      }
    } else if (z.type === 'disc') {
      const r = z.dia / 2 + 1, dp = Math.min(z.depth, depthMax);
      // тільки нижня частина кола, щоб не зачіпати кришку
      cuts.push(within(cylX(z.x, z.x + z.w, cy, c.H - dp + r, r).intersect(box(z.x - 1, z.x + z.w + 1, cy - r - 1, cy + r + 1, c.H - dp - 1, c.H + 1)), 0.8));
      if (z.finger) cuts.push(within(prism(rrect(cx - z.w / 2 - 3, cy - FINGER / 2, z.w + 6, FINGER, 2.5), c.H - dp * 0.65, c.H + 1), 0.8));
    } else if (z.type === 'stack') {
      if (fits(c, z)) {
        const r = z.dia / 2 + 1;
        let hole = cylZ(cx, cy, z0, c.H + 1, r);
        if (z.finger) hole = hole.add(prism(rrect(cx - r - 8, cy - FINGER / 2, 2 * r + 16, Math.min(FINGER, 2 * r), 8), z0, c.H + 1));
        if (z.pin > 0) hole = hole.subtract(cylZ(cx, cy, z0 - 1, c.H - 0.3, z.pin / 2 - 0.1));
        cuts.push(within(hole, 0.8));
      }
    } else if (z.type === 'pocket' && z.w > 3 && z.d > 3) {
      const p = rrect(z.x + 1, z.y + 1, z.w - 2, z.d - 2, z.r).intersect(shrunk(c, 1));
      if (!p.isEmpty()) cuts.push(prism(p, z0, c.H + 1));
    }

    if (z.walls && z.type !== 'shape') {
      const area = rect().intersect(shrunk(c, c.clr)), cav = area.offset(-c.div, 'Miter', 4);
      if (!cav.isEmpty()) {
        const hole = () => prism(cav, c.H - 1, c.H + c.lid + 2);
        tall.push(prism(area, c.H - 0.1, c.H + c.lid - 0.4).subtract(hole()));
        // нижня частина зливається з бортиком там, де зона торкається краю
        const low = rect().intersect(inner(c).offset(0.01, 'Miter', 4));
        tall.push(prism(low, c.H - 0.1, c.H + c.lipH).subtract(hole()));
      }
    }
    if (z.label && z.label.trim() && z.type !== 'shape') {
      const inBin = z.type === 'bin';
      const t = engrave(z.label, 4, z.w - 4, cx, inBin ? cy : z.y + 3.2, inBin ? z0 : c.H, 0.5);
      if (t) cuts.push(t);
    }
    return { cuts, adds, tall, neg };
  }

  // паз під скобу (стінка на x=0, центр на y=0), як у вихідній моделі
  function groove(c) {
    const wall = effWall(c), clipT = 1.8, dep = clipT + 0.1, reach = 6.3, nr = 1.5, dimple = 0.35;
    const boxH = c.H + c.lid + c.top, gw = c.clipW + 0.4, xn = -wall + reach - 1.4;
    const y0 = -gw / 2, y1 = gw / 2;
    return union([
      box(-wall - 1, -wall + dep, y0, y1, -1, boxH + 1),
      box(-wall - 1, -wall + reach + 0.2, y0, y1, -1, dep),
      box(-wall - 1, -wall + reach + 0.2, y0, y1, boxH - dep, boxH + 1),
      cylY(xn, y0, gw, dep - (nr - dimple), nr),
      cylY(xn, y0, gw, boxH - dep + (nr - dimple), nr),
      box(-wall - 1, -wall + dep + 0.8, y1 - 0.1, y1 + 4, boxH / 2 - 6, boxH / 2 + 6),
    ]);
  }
  const grooves = c => { const g = groove(c); return clipFrames(c).map(f => f(g)); };

  function clipProfile(c) {
    const wall = effWall(c), t = 1.8, dep = t + 0.1, reach = 6.3, nr = 1.5, nub = c.nub;
    const boxH = c.H + c.lid + c.top, xn = -wall + reach - 1.4, e = dep - t, x = xn + wall - e;
    const rect = (a, b, w, h) => CS.square([w, h]).translate([a, b]);
    const circ = (a, b) => CS.circle(nr, SEG).translate([a, b]);
    return rect(0, e, t, boxH - 2 * e)
      .add(rect(0, e, reach - e, dep - e))
      .add(rect(0, boxH - dep, reach - e, dep - e))
      .add(circ(x, dep - (nr - nub)).intersect(rect(x - nr, dep - 0.05, 2 * nr, nub + 0.05)))
      .add(circ(x, boxH - dep + (nr - nub)).intersect(rect(x - nr, boxH - dep - nub, 2 * nr, nub + 0.05)));
  }
  const clipPart = c => clipProfile(c).extrude(c.clipW);
  function placedClips(c) {
    const wall = effWall(c), dep = 1.9, t = 1.8;
    const a = clipPart(c).rotate([90, 0, 0]).translate([-wall + dep - t, c.clipW / 2, 0]);
    return clipFrames(c).map(f => f(a));
  }

  function hingeKnuckles(c, isLid) {
    const wall = effWall(c), a = hingeAxis(c), gap = 0.4;
    let L = Math.max(30, Math.min(c.W * 0.75, c.W - 4)), sag = 0;
    if (c.shape === 'hex') L = Math.max(20, Math.min(c.W * 0.75, c.W - 2 * hexSide(c) - 2));
    if (c.shape === 'round') { // задня стінка дуга: ширина петлі така, щоб відхід був не більше 2 мм
      sag = 2; const rx = c.W / 2 + wall, ry = c.D / 2 + wall;
      L = Math.min(c.W * 0.75, 2 * rx * Math.sqrt(1 - (1 - sag / ry) ** 2));
    }
    const n = L < 45 ? 3 : 5, seg = L / n, x0 = (c.W - L) / 2;
    const parts = [];
    for (let i = 0; i < n; i++) {
      if ((i % 2 === 1) !== isLid) continue;
      const p = x0 + i * seg + gap / 2, q = x0 + (i + 1) * seg - gap / 2;
      const sz = isLid ? c.H + 10 : c.H - 11;
      const k = M.hull([cylX(p, q, a.y, a.z, a.r), box(p, q, c.D + wall - sag - 0.6, c.D + wall - sag - 0.1, sz, sz + 1)]);
      parts.push(k.subtract(cylX(p - 1, q + 1, a.y, a.z, 0.95)));
    }
    return parts;
  }

  // зовнішні посадки під магніти (на всю висоту деталі, друкуються без опор)
  const bosses = (c, z0, z1) => union(magPos(c).map(m => cylZ(m.x, m.y, z0, z1, c.magD / 2 + 1.2)));
  const magnetPockets = (c, z0, z1) => magPos(c).map(m => cylZ(m.x, m.y, z0, z1, (c.magD + 0.15) / 2));

  // простір, який проходять стінки кришки, обертаючись навколо осі петлі
  function lidSweep(c) {
    const a = hingeAxis(c);
    const plain = shell(c, effWall(c), c.H, c.lid + c.top)
      .subtract(prism(inner(c), c.H - 1, c.H + c.lid))
      .subtract(shell(c, c.lipT + c.gap, c.H - 1, c.lipH + 1.5))
      .translate([0, -a.y, -a.z]);
    return M.union([1, 1.5, 2, 2.5, 3, 4, 5, 6.5, 8, 10, 13, 17, 22, 28, 36, 46].map(t => plain.rotate([-t, 0, 0]).translate([0, a.y, a.z])));
  }

  function base(c) {
    const wall = effWall(c), lipH = c.lipH;
    let body = shell(c, wall, 0, c.H).add(shell(c, c.lipT, c.H - 0.01, lipH + 0.01).subtract(prism(inner(c), c.H - 1, c.H + lipH + 1)));
    const cuts = [], adds = [], tall = [], neg = [];
    for (const z of c.zones) { const p = zoneParts(c, z); cuts.push(...p.cuts); adds.push(...p.adds); tall.push(...p.tall); neg.push(...p.neg); }
    body = sub(body, cuts);
    if (adds.length) body = body.add(union(adds));
    if (tall.length) {
      let t = union(tall);
      body = body.add(t);
    }
    if (c.closure === 'magnets') body = body.add(bosses(c, 0, c.H).subtract(prism(grown(c, c.lipT + c.gap), -1, c.H + 1)));
    body = sub(body, neg);
    if (c.closure === 'hinge') body = body.subtract(lidSweep(c)); // щоб кришка нічого не чіпляла під час відкривання
    if (c.closure === 'clips') body = sub(body, grooves(c));
    if (c.closure === 'magnets') body = sub(body, magnetPockets(c, c.H - c.magT - 0.2, c.H + 0.01));
    if (c.closure === 'hinge') {
      body = body.add(union(hingeKnuckles(c, false)));
      const f = -wall;
      body = sub(body, latchXs(c).flatMap(x => [
        box(x - 9.4, x + 9.4, f - 1, f + 1.9, c.H - 11, c.H + 0.01),
        cylX(x - 7, x + 7, f + 1.3, c.H - 6, 1.4),
      ]));
    }
    return body;
  }

  // кришка в координатах «на коробці»
  function lid(c) {
    const wall = effWall(c), boxH = c.H + c.lid + c.top;
    let body = shell(c, wall, c.H, c.lid + c.top)
      .subtract(prism(inner(c), c.H - 1, c.H + c.lid))
      .subtract(shell(c, c.lipT + c.gap, c.H - 1, c.lipH + 1.5));
    const t = engrave(c.text, c.textSize, c.W * (c.shape === 'rect' ? 0.9 : 0.7), c.W / 2, c.D / 2, boxH, 0.6);
    if (t) body = body.subtract(t);
    if (c.closure === 'clips') body = sub(body, grooves(c));
    if (c.closure === 'magnets') {
      body = body.add(bosses(c, c.H, boxH).subtract(prism(grown(c, c.lipT + c.gap), c.H - 1, boxH + 1)));
      body = sub(body, magnetPockets(c, c.H - 0.01, c.H + c.magT + 0.2));
    }
    if (c.closure === 'hinge') {
      body = body.add(union(hingeKnuckles(c, true)));
      const f = -wall, L = Math.max(8, Math.min(12, c.lid - 2));
      for (const x of latchXs(c)) {
        body = body.subtract(box(x - 9.4, x + 9.4, f - 1, f + 1.9, c.H - 0.01, c.H + L));
        const tongue = box(x - 9, x + 9, f, f + 1.6, c.H - 9, c.H + L + 0.5);
        const nub = cylX(x - 6, x + 6, f + 1.2, c.H - 6, 1.2).intersect(box(x - 7, x + 7, f + 1.5, f + 3, c.H - 8, c.H - 4));
        body = body.add(tongue.add(nub));
      }
    }
    return body;
  }

  function testPiece(c) {
    let body = box(0, 65, 0, 18, 0, 12);
    const cuts = [];
    for (let i = 0; i < 5; i++) {
      const s = c.hexTest - 0.2 + i * 0.1;
      cuts.push(cylZ(8 + i * 12.25, 11, 2, 13, hexD(s) / 2, 6));
      for (let k = 0; k <= i; k++) cuts.push(cylZ(8 + i * 12.25 - i + k * 2, 3, 11, 13, 0.7, 16));
    }
    return body.subtract(M.union(cuts));
  }

  // деталі, покладені для друку (мінімальний кут у 0,0,0)
  const drop = m => { const b = m.boundingBox(); return m.translate([-b.min[0], -b.min[1], -b.min[2]]); };
  function printParts(c, b = base(c), l = lid(c)) {
    const parts = [
      { id: 'base', name: 'Основа', solid: drop(b) },
      { id: 'lid', name: 'Кришка', solid: drop(l.rotate([180, 0, 0])) },
    ];
    if (c.closure === 'clips') {
      const n = clipFrames(c).length, one = clipPart(c);
      parts.push({ id: 'clips', name: `Скоби (${n} шт.)`, solid: drop(M.union(Array.from({ length: n }, (_, i) => one.translate([i * 12, 0, 0])))) });
    }
    parts.push({ id: 'test', name: 'Тест гнізд', solid: drop(testPiece(c)) });
    return parts;
  }

  return { base, lid, placedClips, printParts, testPiece, hingeAxis };
}
