// STL (binary) та 3MF без сторонніх бібліотек
export function meshOf(solid) {
  const m = solid.getMesh();
  const n = m.numProp, v = new Float32Array(m.vertProperties.length / n * 3);
  for (let i = 0; i < v.length / 3; i++) for (let k = 0; k < 3; k++) v[i * 3 + k] = m.vertProperties[i * n + k];
  return { v, t: Uint32Array.from(m.triVerts) };
}

export function toSTL({ v, t }) {
  const count = t.length / 3, buf = new ArrayBuffer(84 + count * 50), dv = new DataView(buf);
  dv.setUint32(80, count, true);
  let o = 84;
  for (let i = 0; i < t.length; i += 3) {
    const p = [0, 1, 2].map(k => [v[t[i + k] * 3], v[t[i + k] * 3 + 1], v[t[i + k] * 3 + 2]]);
    const a = p[1].map((q, k) => q - p[0][k]), b = p[2].map((q, k) => q - p[0][k]);
    const nr = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const len = Math.hypot(...nr) || 1;
    for (const q of [nr.map(x => x / len), ...p]) for (const x of q) { dv.setFloat32(o, x, true); o += 4; }
    o += 2;
  }
  return buf;
}

const CRC = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = d => { let c = ~0; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };

function zip(files) {
  const enc = new TextEncoder(), chunks = [], central = [];
  let offset = 0;
  const rec = (size, fields, name) => {
    const b = new Uint8Array(size + name.length), dv = new DataView(b.buffer);
    let o = 0;
    for (const [n, val] of fields) { n === 2 ? dv.setUint16(o, val, true) : dv.setUint32(o, val, true); o += n; }
    b.set(name, size);
    return b;
  };
  for (const [path, text] of files) {
    const name = enc.encode(path), data = enc.encode(text), crc = crc32(data);
    const common = [[2, 20], [2, 0], [2, 0], [2, 0], [2, 0x21], [4, crc], [4, data.length], [4, data.length], [2, name.length], [2, 0]];
    const local = rec(30, [[4, 0x04034b50], ...common], name);
    central.push(rec(46, [[4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]], name));
    chunks.push(local, data);
    offset += local.length + data.length;
  }
  const size = central.reduce((s, c) => s + c.length, 0);
  const end = rec(22, [[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, offset], [2, 0]], new Uint8Array(0));
  return new Blob([...chunks, ...central, end]);
}

// objects: [{name, mesh, x, y}]
export function to3MF(objects) {
  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const f = x => +x.toFixed(5);
  const res = objects.map(({ name, mesh: { v, t } }, i) => {
    let s = `<object id="${i + 1}" type="model" name="${esc(name)}"><mesh><vertices>`;
    for (let k = 0; k < v.length; k += 3) s += `<vertex x="${f(v[k])}" y="${f(v[k + 1])}" z="${f(v[k + 2])}"/>`;
    s += '</vertices><triangles>';
    for (let k = 0; k < t.length; k += 3) s += `<triangle v1="${t[k]}" v2="${t[k + 1]}" v3="${t[k + 2]}"/>`;
    return s + '</triangles></mesh></object>';
  }).join('');
  const items = objects.map((o, i) => `<item objectid="${i + 1}" transform="1 0 0 0 1 0 0 0 1 ${o.x || 0} ${o.y || 0} 0"/>`).join('');
  return zip([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'],
    ['3D/3dmodel.model', `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>${res}</resources><build>${items}</build></model>`],
  ]);
}
