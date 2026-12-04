// DXF (R12 ASCII) and room-schedule CSV writers. Pure, no DOM.
// DXF units are feet; y is flipped so north is up. Layers: A-WALL-EXT, A-WALL-INT, A-DOOR, A-GLAZ, A-FURN, A-AREA, A-ANNO.
import { wrect } from './model.js';
import { ROOM_TYPES, FLOORS } from './presets.js';
import { DISCLAIMER } from './svg.js';
import { ftin, SF_TO_M2, FT_TO_M } from './units.js';
import { houseToSite, envelope, lotEdges, SITE_ITEMS, scatterTrees, standingTrees } from './site.js';

const n2 = v => +(+v).toFixed(3);
const LAYERS = [['A-WALL-EXT', 7], ['A-WALL-INT', 8], ['A-DOOR', 3], ['A-GLAZ', 5], ['A-FURN', 9], ['A-AREA', 2], ['A-ANNO', 7],
  ['L-LOT', 1], ['L-SETBACK', 30], ['L-HARD', 8], ['L-PLANT', 3], ['L-CLEAR', 42], ['L-FENCE', 34], ['L-BLDG', 7], ['L-POOL', 4], ['L-ANNO', 7]];

export function planDxf(plan, model) {
  const dx = [];
  const clean = t => String(t).replace(/[\r\n]+/g, ' ').slice(0, 250);
  // House geometry is written in site coordinates (the house placed and rotated on its lot).
  const H = plan.site ? (x, y) => houseToSite(plan.site.house, x, y) : (x, y) => [x, y];
  const raw = (layer, x0, y0, x1, y1) => dx.push('0', 'LINE', '8', layer, '10', n2(x0), '20', n2(-y0), '30', 0, '11', n2(x1), '21', n2(-y1), '31', 0);
  const dl = (layer, x0, y0, x1, y1) => { const a = H(x0, y0), b = H(x1, y1); raw(layer, a[0], a[1], b[0], b[1]); };
  const dtRaw = (layer, x, y, h, txt, center = true) => center
    ? dx.push('0', 'TEXT', '8', layer, '10', n2(x), '20', n2(-y), '30', 0, '40', h, '1', clean(txt), '72', '1', '11', n2(x), '21', n2(-y), '31', 0)
    : dx.push('0', 'TEXT', '8', layer, '10', n2(x), '20', n2(-y), '30', 0, '40', h, '1', clean(txt));
  const dt = (layer, x, y, h, txt, center = true) => { const a = H(x, y); dtRaw(layer, a[0], a[1], h, txt, center); };
  const poly = (layer, pts, closed = true) => { for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; raw(layer, a[0], a[1], b[0], b[1]); } };
  const circle = (layer, x, y, r) => dx.push('0', 'CIRCLE', '8', layer, '10', n2(x), '20', n2(-y), '30', 0, '40', n2(r));
  const drect = (layer, r) => { dl(layer, r[0], r[1], r[2], r[1]); dl(layer, r[2], r[1], r[2], r[3]); dl(layer, r[2], r[3], r[0], r[3]); dl(layer, r[0], r[3], r[0], r[1]); };
  for (const w of model.pieces) drect(w.ext ? 'A-WALL-EXT' : 'A-WALL-INT', wrect(w));
  for (const o of model.openings) {
    const r = o.o === 'v' ? [o.pos - o.t / 2, o.a, o.pos + o.t / 2, o.b] : [o.a, o.pos - o.t / 2, o.b, o.pos + o.t / 2];
    if (o.kind === 'window') { drect('A-GLAZ', r); if (o.o === 'v') dl('A-GLAZ', o.pos, o.a, o.pos, o.b); else dl('A-GLAZ', o.a, o.pos, o.b, o.pos); continue; }
    const side = o.opt.side || 1, w = o.b - o.a;
    const leaf = (hg, len) => { if (o.o === 'v') dl('A-DOOR', o.pos, hg, o.pos + side * len, hg); else dl('A-DOOR', hg, o.pos, hg, o.pos + side * len); };
    if (o.type === 'door' || o.type === 'entry') { if (o.opt.dbl) { leaf(o.a, w / 2); leaf(o.b, w / 2); } else leaf(o.opt.hinge === 'b' ? o.b : o.a, w); }
    drect('A-DOOR', r);
  }
  for (const [type, x0, y0, x1, y1] of model.E.furn) if (type !== 'rug') drect('A-FURN', [x0, y0, x1, y1]);
  for (const r of plan.rooms) {
    drect('A-AREA', r.r);
    const q = model.sched.find(x => x.id === r.id), cx = (r.r[0] + r.r[2]) / 2, cy = (r.r[1] + r.r[3]) / 2;
    dt('A-ANNO', cx, cy, 0.8, r.name.toUpperCase()); dt('A-ANNO', cx, cy + 1.2, 0.6, `${Math.round(q.area)} SF`);
  }
  if (plan.site) {
    const s = plan.site;
    poly('L-LOT', s.lot);
    for (const e of lotEdges(s)) dtRaw('L-ANNO', (e.a[0] + e.b[0]) / 2 + e.out[0] * 2.5, (e.a[1] + e.b[1]) / 2 + e.out[1] * 2.5, 1, `${ftin(e.len)} ${e.cls}`);
    const env = envelope(s); if (env) poly('L-SETBACK', env);
    for (const c of s.clears) poly('L-CLEAR', c.pts);
    const LAYER = { driveway: 'L-HARD', path: 'L-HARD', patio: 'L-HARD', lawn: 'L-PLANT', bed: 'L-PLANT', hedge: 'L-PLANT', pool: 'L-POOL', shed: 'L-BLDG', fence: 'L-FENCE' };
    for (const it of s.items) if (it.pts) poly(LAYER[it.kind], it.pts, SITE_ITEMS[it.kind].geom === 'poly');
    for (const t of [...standingTrees(plan), ...scatterTrees(plan)]) { circle('L-PLANT', t.x, t.y, t.d / 2); circle('L-PLANT', t.x, t.y, 0.5); }
  }
  if (plan.rooms.length || plan.site) {
    const yb = plan.site ? Math.max(...plan.site.lot.map(p => p[1])) : model.bounds[3], xb = plan.site ? Math.min(...plan.site.lot.map(p => p[0])) : model.bounds[0];
    dtRaw('A-ANNO', xb, yb + 6, 1.2, `${plan.meta.title} - concept plan. Units: feet, to wall centrelines. Site coordinates; not a survey.`, false);
    dtRaw('A-ANNO', xb, yb + 8, 1.2, DISCLAIMER, false);
  }
  const tables = ['0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', LAYERS.length];
  for (const [name, col] of LAYERS) tables.push('0', 'LAYER', '2', name, '70', 0, '62', col, '6', 'CONTINUOUS');
  tables.push('0', 'ENDTAB', '0', 'ENDSEC');
  const header = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', 2, '0', 'ENDSEC'];
  return [...header, ...tables, '0', 'SECTION', '2', 'ENTITIES', ...dx, '0', 'ENDSEC', '0', 'EOF'].join('\r\n') + '\r\n';
}

export function scheduleRows(plan, model) {
  return model.sched.map(q => ({ name: q.name, type: (ROOM_TYPES[q.type] || {}).label || q.type, w: q.w, d: q.d, area: q.area, h: q.h, floor: FLOORS[q.floor] || q.floor, heated: q.cond }));
}
export function scheduleCsv(plan, model) {
  const cell = v => { const s = String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const rows = [['Room', 'Type', 'Width', 'Depth', 'Width (ft)', 'Depth (ft)', 'Area (sq ft)', 'Area (m2)', 'Ceiling (ft)', 'Floor', 'Heated']];
  for (const r of scheduleRows(plan, model)) rows.push([r.name, r.type, ftin(r.w), ftin(r.d), r.w, r.d, Math.round(r.area), (r.area * SF_TO_M2).toFixed(1), r.h, r.floor, r.heated ? 'yes' : 'no']);
  rows.push([]);
  rows.push(['Heated living area', '', '', '', '', '', Math.round(model.living), (model.living * SF_TO_M2).toFixed(1)]);
  rows.push(['Garage / unheated', '', '', '', '', '', Math.round(model.garageA), (model.garageA * SF_TO_M2).toFixed(1)]);
  rows.push([]);
  rows.push([`${plan.meta.title}. Areas to wall centrelines. ${DISCLAIMER}.`]);
  return rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
export { FT_TO_M };
