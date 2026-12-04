// Site layer: lot, setbacks, house placement, landscape elements, clearings, procedural trees, metrics and checks.
// Site coordinates are feet with x to the right and y down the screen (the same sense as the house plan).
// The house plan keeps its own frame; plan.site.house = {x, y, rot} places it on the lot (rot in 90 degree steps).
// Pure, no DOM.
import { rectPts, polyArea, polyLen, bbox, pointInPoly, distToSeg, distToBoundary, insidePoly, offsetPolygon, edges, segsCross, rng, centroid } from './geom.js';
import { normalizeGround } from './ground.js';
import { ftin } from './units.js';

export const COVERS = { grass: 'Grass / field', meadow: 'Meadow / brush', wooded: 'Wooded' };
export const STREET = { S: 'Bottom (south on screen)', N: 'Top', E: 'Right', W: 'Left' };
// geom: poly = area outline, line = polyline with a width, point = tree
export const SITE_ITEMS = {
  driveway: { label: 'Driveway', geom: 'poly', w: 12, d: 30, hard: true },
  path: { label: 'Path', geom: 'line', len: 16, width: 4, hard: true },
  patio: { label: 'Patio / deck', geom: 'poly', w: 14, d: 12, hard: true },
  lawn: { label: 'Lawn', geom: 'poly', w: 30, d: 20 },
  bed: { label: 'Garden bed', geom: 'poly', w: 12, d: 4 },
  pool: { label: 'Pool', geom: 'poly', w: 16, d: 32 },
  shed: { label: 'Shed / outbuilding', geom: 'poly', w: 10, d: 12, h: 9 },
  tree: { label: 'Tree', geom: 'point', d: 22 },
  hedge: { label: 'Hedge', geom: 'line', len: 20, width: 3, h: 5 },
  fence: { label: 'Fence', geom: 'line', len: 30, width: 0.5, h: 6 },
};
export const DEFAULT_SETBACKS = { front: 25, rear: 25, side: 8 };
const MARGIN = { front: 30, rear: 35, side: 20 };

// ------------------------------------------------------------------ house placement
const nrot = r => ((Math.round(r / 90) * 90) % 360 + 360) % 360;
export function houseToSite(h, x, y) {
  const r = nrot(h.rot); let X = x, Y = y;
  if (r === 90) { X = -y; Y = x; } else if (r === 180) { X = -x; Y = -y; } else if (r === 270) { X = y; Y = -x; }
  return [X + h.x, Y + h.y];
}
export function siteToHouse(h, X, Y) {
  const x = X - h.x, y = Y - h.y, r = nrot(h.rot);
  if (r === 90) return [y, -x]; if (r === 180) return [-x, -y]; if (r === 270) return [-y, x]; return [x, y];
}
export const houseTransform = h => `translate(${h.x} ${h.y}) rotate(${nrot(h.rot)})`;
export const houseInverseTransform = h => `rotate(${-nrot(h.rot)}) translate(${-h.x} ${-h.y})`;
export function rectToSite(h, r) { const a = houseToSite(h, r[0], r[1]), b = houseToSite(h, r[2], r[3]); return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; }
export const houseRects = plan => plan.rooms.map(r => ({ id: r.id, name: r.name, garage: r.cond === false, r: rectToSite(plan.site.house, r.r) }));

// ------------------------------------------------------------------ defaults and normalisation
function roomsBox(rooms) {
  if (!rooms.length) return [0, 0, 40, 30];
  return [Math.min(...rooms.map(r => r.r[0])), Math.min(...rooms.map(r => r.r[1])), Math.max(...rooms.map(r => r.r[2])), Math.max(...rooms.map(r => r.r[3]))];
}
// Default lot: a rectangle around the house with room for setbacks, street at the bottom of the screen.
export function defaultSite(rooms, margin = MARGIN) {
  const [x0, y0, x1, y1] = roomsBox(rooms);
  const L = Math.floor(x0 - margin.side), R = Math.ceil(x1 + (margin.sideR ?? margin.side)), T = Math.floor(y0 - margin.rear), B = Math.ceil(y1 + margin.front);
  return { lot: rectPts(L, T, R, B), northDeg: 0, street: 'S', house: { x: 0, y: 0, rot: 0 }, setbacks: { ...DEFAULT_SETBACKS }, coverageMax: 35, cover: 'grass', seed: 1, items: [], clears: [], ground: null };
}
const num = (v, d) => (typeof v === 'number' && isFinite(v)) ? v : d;
const cleanPts = (pts, min) => Array.isArray(pts) ? pts.filter(p => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1])).map(p => [+p[0], +p[1]]).slice(0, 400) : [];
export function normalizeSite(s, rooms) {
  const d = defaultSite(rooms);
  if (!s || typeof s !== 'object') return d;
  const lot = cleanPts(s.lot);
  const out = {
    lot: lot.length >= 3 && polyArea(lot) > 1 ? lot : d.lot,
    northDeg: ((num(s.northDeg, 0) % 360) + 360) % 360,
    street: STREET[s.street] ? s.street : 'S',
    house: { x: num(s.house && s.house.x, 0), y: num(s.house && s.house.y, 0), rot: nrot(num(s.house && s.house.rot, 0)) },
    setbacks: { front: Math.max(0, num(s.setbacks && s.setbacks.front, d.setbacks.front)), rear: Math.max(0, num(s.setbacks && s.setbacks.rear, d.setbacks.rear)), side: Math.max(0, num(s.setbacks && s.setbacks.side, d.setbacks.side)) },
    coverageMax: Math.min(100, Math.max(1, num(s.coverageMax, 35))),
    cover: COVERS[s.cover] ? s.cover : 'grass',
    seed: Math.max(1, Math.floor(num(s.seed, 1))) % 2147483647 || 1,
    items: [], clears: [], ground: normalizeGround(s.ground),
  };
  const ids = new Set();
  const uid = (id, p) => { id = String(id || ''); if (!id || ids.has(id)) { let i = ids.size + 1; while (ids.has(p + i)) i++; id = p + i; } ids.add(id); return id; };
  for (const it of Array.isArray(s.items) ? s.items : []) {
    const def = it && SITE_ITEMS[it.kind]; if (!def) continue;
    const o = { id: uid(it.id, 's'), kind: it.kind };
    if (def.geom === 'point') { if (!isFinite(it.x) || !isFinite(it.y)) continue; o.x = +it.x; o.y = +it.y; o.d = Math.min(120, Math.max(2, num(it.d, def.d))); o.type = it.type === 'conifer' ? 'conifer' : 'deciduous'; }
    else { const pts = cleanPts(it.pts); if (pts.length < (def.geom === 'poly' ? 3 : 2)) continue; o.pts = pts; }
    if (def.geom === 'line') o.w = Math.min(40, Math.max(0.25, num(it.w, def.width)));
    if (def.h) o.h = Math.min(30, Math.max(1, num(it.h, def.h)));
    if (it.kind === 'patio') o.mat = it.mat === 'deck' ? 'deck' : 'pavers';
    if (it.kind === 'driveway') o.mat = it.mat === 'gravel' ? 'gravel' : 'paved';
    out.items.push(o);
  }
  for (const c of Array.isArray(s.clears) ? s.clears : []) { const pts = cleanPts(c && c.pts); if (pts.length >= 3) out.clears.push({ id: uid(c.id, 'c'), pts }); }
  return out;
}

// ------------------------------------------------------------------ geometry of items
export const itemPts = it => it.pts || [[it.x, it.y]];
export function itemBox(it) { if (it.pts) { const b = bbox(it.pts), w = (it.w || 0) / 2; return [b[0] - w, b[1] - w, b[2] + w, b[3] + w]; } const r = it.d / 2; return [it.x - r, it.y - r, it.x + r, it.y + r]; }
export function itemMetric(it) {
  const g = SITE_ITEMS[it.kind].geom;
  if (g === 'poly') return { area: polyArea(it.pts) };
  if (g === 'line') { const len = polyLen(it.pts); return { len, area: len * it.w }; }
  return { area: Math.PI * it.d * it.d / 4 };
}
export function hitItem(it, p, tol) {
  const g = SITE_ITEMS[it.kind].geom;
  if (g === 'poly') return pointInPoly(p, it.pts) || distToBoundary(p, it.pts) <= tol;
  if (g === 'line') return distToBoundary(p, it.pts, false) <= it.w / 2 + tol;
  return Math.hypot(p[0] - it.x, p[1] - it.y) <= Math.max(1.5, it.d / 2 * 0.6) + tol;
}
export function moveItem(it, dx, dy) { if (it.pts) it.pts = it.pts.map(([x, y]) => [x + dx, y + dy]); else { it.x += dx; it.y += dy; } }
export function newItem(kind, cx, cy, extra = {}) {
  const d = SITE_ITEMS[kind], it = { kind, ...extra };
  if (d.geom === 'poly') it.pts = rectPts(cx - d.w / 2, cy - d.d / 2, cx + d.w / 2, cy + d.d / 2);
  else if (d.geom === 'line') { it.pts = [[cx - d.len / 2, cy], [cx + d.len / 2, cy]]; it.w = d.width; }
  else { it.x = cx; it.y = cy; it.d = extra.type === 'conifer' ? 16 : d.d; it.type = extra.type || 'deciduous'; }
  if (d.h) it.h = d.h;
  if (kind === 'patio') it.mat = it.mat || 'pavers';
  if (kind === 'driveway') it.mat = it.mat || 'paved';
  return it;
}

// ------------------------------------------------------------------ lot edges, setbacks, envelope
const STREET_VEC = { S: [0, 1], N: [0, -1], E: [1, 0], W: [-1, 0] };
// Each lot edge classified as front (faces the street), rear or side.
export function lotEdges(site) {
  const pts = site.lot, sgn = Math.sign(signedA(pts)) || 1, sv = STREET_VEC[site.street] || STREET_VEC.S;
  return edges(pts).map(([a, b], i) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, out = [(b[1] - a[1]) / len * sgn, -(b[0] - a[0]) / len * sgn]; // outward normal
    const dot = out[0] * sv[0] + out[1] * sv[1];
    return { i, a, b, len, out, cls: dot > 0.6 ? 'front' : dot < -0.6 ? 'rear' : 'side' };
  });
}
function signedA(pts) { let s = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; }
export function envelope(site) { return offsetPolygon(site.lot, lotEdges(site).map(e => site.setbacks[e.cls])); }

// ------------------------------------------------------------------ areas
// Approximate area of (union of polygons) inside the lot, by sampling on a grid. Exact for grid-aligned rectangles.
export function unionAreaInLot(polys, lot) {
  if (!polys.length) return 0;
  const [x0, y0, x1, y1] = bbox(lot), A = polyArea(lot), c = Math.max(1, Math.sqrt(A / 160000));
  const boxes = polys.map(bbox); let n = 0;
  for (let y = y0 + c / 2; y < y1; y += c) for (let x = x0 + c / 2; x < x1; x += c) {
    let hit = false;
    for (let k = 0; k < polys.length && !hit; k++) { const b = boxes[k]; if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && pointInPoly([x, y], polys[k])) hit = true; }
    if (hit && pointInPoly([x, y], lot)) n++;
  }
  return n * c * c;
}
export function siteMetrics(plan, model) {
  const s = plan.site, lotArea = polyArea(s.lot), m = { lotArea, lotAcres: lotArea / 43560, lotPerimeter: polyLen(s.lot, true) };
  const sum = k => s.items.filter(i => i.kind === k).reduce((t, i) => t + itemMetric(i).area, 0);
  m.footprint = model.living + model.garageA; m.sheds = sum('shed');
  m.coverage = lotArea ? (m.footprint + m.sheds) / lotArea * 100 : 0;
  m.driveway = sum('driveway'); m.patio = sum('patio'); m.path = sum('path'); m.pool = sum('pool'); m.lawn = sum('lawn'); m.beds = sum('bed');
  m.hard = m.driveway + m.patio + m.path;
  m.fenceLen = s.items.filter(i => i.kind === 'fence').reduce((t, i) => t + itemMetric(i).len, 0);
  m.hedgeLen = s.items.filter(i => i.kind === 'hedge').reduce((t, i) => t + itemMetric(i).len, 0);
  m.cleared = unionAreaInLot(s.clears.map(c => c.pts), s.lot); m.clearedAcres = m.cleared / 43560;
  return m;
}

// ------------------------------------------------------------------ procedural trees
const TREE_SPACING = 20, HOUSE_MARGIN = 12;
// Trees for a wooded lot, deterministic for a given seed. Each candidate consumes the same random numbers whether or
// not it is kept, so drawing a clearing removes trees without reshuffling the rest.
export function scatterTrees(plan) {
  const s = plan.site; if (!s || s.cover !== 'wooded') return [];
  const lot = s.lot, [x0, y0, x1, y1] = bbox(lot), R = rng(s.seed), out = [];
  const houses = houseRects(plan).map(h => [h.r[0] - HOUSE_MARGIN, h.r[1] - HOUSE_MARGIN, h.r[2] + HOUSE_MARGIN, h.r[3] + HOUSE_MARGIN]);
  const polys = s.items.filter(i => SITE_ITEMS[i.kind].geom === 'poly').map(i => ({ pts: i.pts, b: bbox(i.pts) }));
  const lines = s.items.filter(i => SITE_ITEMS[i.kind].geom === 'line').map(i => ({ pts: i.pts, w: i.w }));
  const userTrees = s.items.filter(i => i.kind === 'tree');
  const clears = s.clears.map(c => ({ pts: c.pts, b: bbox(c.pts) }));
  const inB = (p, b, m = 0) => p[0] >= b[0] - m && p[0] <= b[2] + m && p[1] >= b[1] - m && p[1] <= b[3] + m;
  for (let gy = y0 + TREE_SPACING / 2; gy < y1; gy += TREE_SPACING) for (let gx = x0 + TREE_SPACING / 2; gx < x1; gx += TREE_SPACING) {
    const p = [gx + (R() - 0.5) * TREE_SPACING * 0.9, gy + (R() - 0.5) * TREE_SPACING * 0.9], d = 14 + R() * 16, conifer = R() < 0.5;
    if (out.length >= 5000 || !pointInPoly(p, lot) || distToBoundary(p, lot) < 2) continue;
    if (clears.some(c => inB(p, c.b) && pointInPoly(p, c.pts))) continue;
    if (houses.some(h => inB(p, h))) continue;
    if (polys.some(q => inB(p, q.b, 4) && (pointInPoly(p, q.pts) || distToBoundary(p, q.pts) < 4))) continue;
    if (lines.some(l => distToBoundary(p, l.pts, false) < l.w / 2 + 4)) continue;
    if (userTrees.some(t => Math.hypot(t.x - p[0], t.y - p[1]) < 8)) continue;
    out.push({ x: Math.round(p[0] * 10) / 10, y: Math.round(p[1] * 10) / 10, d: Math.round(d * 10) / 10, type: conifer ? 'conifer' : 'deciduous' });
  }
  return out;
}
// User trees that remain standing (trees inside a clearing are treated as removed).
export function standingTrees(plan) { const s = plan.site; return s.items.filter(t => t.kind === 'tree' && !s.clears.some(c => pointInPoly([t.x, t.y], c.pts))); }

// ------------------------------------------------------------------ advisory site checks
export function runSiteChecks(plan, model) {
  const s = plan.site, out = []; if (!s) return out;
  const lot = s.lot, m = siteMetrics(plan, model), L = lotEdges(s), rects = houseRects(plan);
  const label = it => SITE_ITEMS[it.kind].label + (it.kind === 'tree' ? ` (${it.type})` : '');
  // house vs lot line and setbacks
  const outside = rects.filter(h => !insidePoly(rectPts(...h.r), lot));
  if (outside.length) out.push({ level: 'warn', code: 'house-lot', msg: `The house crosses the lot line (${outside.slice(0, 3).map(h => h.name).join(', ')}${outside.length > 3 ? '...' : ''}). Move the house or reshape the lot.`, rooms: outside.map(h => h.id), site: [] });
  else if (rects.length) {
    for (const cls of ['front', 'rear', 'side']) {
      const need = s.setbacks[cls]; if (!need) continue;
      let worst = Infinity, who = null;
      for (const e of L.filter(x => x.cls === cls)) for (const h of rects) for (const p of rectPts(...h.r)) { const d = distToSeg(p, e.a, e.b); if (d < worst) { worst = d; who = h; } }
      if (who && worst < need - 0.01) out.push({ level: 'warn', code: 'setback', msg: `${who.name} is about ${ftin(worst)} from the ${cls} lot line; the ${cls} setback is set to ${ftin(need)}. Check your local zoning rules.`, rooms: rects.filter(h => rectPts(...h.r).some(p => L.filter(x => x.cls === cls).some(e => distToSeg(p, e.a, e.b) < need - 0.01))).map(h => h.id), site: [] });
    }
  }
  // elements outside the lot
  for (const it of s.items) {
    const pts = itemPts(it), ok = it.pts ? insidePoly(pts, lot, SITE_ITEMS[it.kind].geom === 'poly') : pointInPoly(pts[0], lot);
    if (!ok) out.push({ level: 'warn', code: 'item-outside', msg: `${label(it)} extends outside the lot.`, rooms: [], site: [it.id] });
  }
  for (const c of s.clears) if (!insidePoly(c.pts, lot)) out.push({ level: 'info', code: 'clear-outside', msg: 'A clearing extends past the lot line; only the part inside the lot is counted.', rooms: [], site: [c.id] });
  // driveway reaches the street side
  const fronts = L.filter(e => e.cls === 'front');
  for (const it of s.items.filter(i => i.kind === 'driveway')) {
    const reaches = fronts.some(e => it.pts.some(p => distToSeg(p, e.a, e.b) <= 2) || edges(it.pts).some(([a, b]) => segsCross(a, b, e.a, e.b)));
    if (!reaches) out.push({ level: 'warn', code: 'driveway-street', msg: 'The driveway does not reach the street side of the lot.', rooms: [], site: [it.id] });
  }
  if (plan.rooms.some(r => r.type === 'garage') && !s.items.some(i => i.kind === 'driveway')) out.push({ level: 'info', code: 'no-driveway', msg: 'There is a garage but no driveway yet (Site mode, Driveway).', rooms: [], site: [] });
  if (m.coverage > s.coverageMax) out.push({ level: 'warn', code: 'coverage', msg: `Buildings cover about ${m.coverage.toFixed(1)}% of the lot, above the ${s.coverageMax}% you set. Many zones cap lot coverage; check yours.`, rooms: [], site: [] });
  // trees in clearings or on the house
  for (const t of s.items.filter(i => i.kind === 'tree')) {
    if (s.clears.some(c => pointInPoly([t.x, t.y], c.pts))) out.push({ level: 'warn', code: 'tree-cleared', msg: `A ${t.type} tree sits inside a clearing, so it is treated as removed. Move it or the clearing.`, rooms: [], site: [t.id] });
    else if (rects.some(h => t.x > h.r[0] - 2 && t.x < h.r[2] + 2 && t.y > h.r[1] - 2 && t.y < h.r[3] + 2)) out.push({ level: 'warn', code: 'tree-house', msg: `A ${t.type} tree is on or against the house footprint.`, rooms: [], site: [t.id] });
  }
  if (!envelope(s)) out.push({ level: 'warn', code: 'no-envelope', msg: 'The setbacks leave no buildable area on this lot.', rooms: [], site: [] });
  out.push({ level: 'info', code: 'lot', msg: `Lot about ${Math.round(m.lotArea).toLocaleString('en-CA')} sq ft (${m.lotAcres.toFixed(2)} acres). Buildings cover ${m.coverage.toFixed(1)}%.${m.cleared ? ` Cleared about ${Math.round(m.cleared).toLocaleString('en-CA')} sq ft (${m.clearedAcres.toFixed(2)} acres).` : ''}`, rooms: [], site: [] });
  return out;
}

// ------------------------------------------------------------------ rough site cost (placeholders)
export const DEFAULT_SITE_COST = { on: false, clearingPerAcre: 8000, drivewayPerSf: 12, patioPerSf: 30, fencePerLf: 45, landscaping: 15000 };
export function estimateSiteCost(m, c = DEFAULT_SITE_COST) {
  const lines = { clearing: m.clearedAcres * c.clearingPerAcre, driveway: m.driveway * c.drivewayPerSf, patio: (m.patio + m.path) * c.patioPerSf, fence: m.fenceLen * c.fencePerLf, landscaping: c.landscaping };
  return { ...lines, total: Object.values(lines).reduce((a, b) => a + b, 0) };
}
export { centroid };
