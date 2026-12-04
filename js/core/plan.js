// Plan document: creation, validation/normalisation of imported files, and geometry helpers.
// Units: feet. x runs east, y runs south. Room rectangles are wall centrelines on a 0.5 ft grid.
import { ROOM_TYPES, FURNITURE } from './presets.js';
import { defaultSite, normalizeSite, DEFAULT_SITE_COST } from './site.js';

export const FORMAT = 'everhall-plan';
export const VERSION = 1;
export const DEFAULT_COST = { tier: 'mid', rates: { mid: 475, high: 650, luxury: 725 }, garageRate: 175, soft: 1.4, site: { ...DEFAULT_SITE_COST } };
export const DOOR_TYPES = { door: 'Swing door', double: 'Double door', entry: 'Entry door', pocket: 'Pocket door', slider: 'Patio slider', opening: 'Cased opening', garage: 'Garage door' };

export function emptyPlan(title = 'Untitled plan') {
  return { format: FORMAT, version: VERSION, meta: { title, extT: 1, intT: 0.5 }, rooms: [], open: [], openings: [], furn: [], cost: structuredCloneSafe(DEFAULT_COST), site: defaultSite([]) };
}
function structuredCloneSafe(o) { return JSON.parse(JSON.stringify(o)); }
// Deep copy. A ground image's data URL can be megabytes, so copies share that (immutable) string instead of duplicating it.
export function clonePlan(p) {
  const g = p.site && p.site.ground, src = g && g.src;
  if (src) g.src = '';
  const c = JSON.parse(JSON.stringify(p));
  if (src) { g.src = src; c.site.ground.src = src; }
  return c;
}

export function nextId(plan, prefix) {
  const used = new Set([...plan.rooms, ...plan.openings, ...plan.furn, ...(plan.site ? [...plan.site.items, ...plan.site.clears] : [])].map(x => x.id));
  let i = 1; while (used.has(prefix + i)) i++;
  return prefix + i;
}

const num = (v, d) => (typeof v === 'number' && isFinite(v)) ? v : d;
const snapH = v => Math.round(v * 2) / 2;

// Accepts anything parsed from JSON; returns a clean plan or throws an Error with a readable message.
export function normalizePlan(input) {
  if (!input || typeof input !== 'object') throw new Error('Not a plan file.');
  if (input.format && input.format !== FORMAT) throw new Error('This file is not an Everhall Plan project.');
  if (!Array.isArray(input.rooms)) throw new Error('The file has no rooms list.');
  const p = emptyPlan();
  p.meta.title = String((input.meta && input.meta.title) || 'Untitled plan').slice(0, 120);
  p.meta.extT = Math.min(2, Math.max(0.25, num(input.meta && input.meta.extT, 1)));
  p.meta.intT = Math.min(1.5, Math.max(0.25, num(input.meta && input.meta.intT, 0.5)));
  const ids = new Set();
  for (const r of input.rooms) {
    if (!r || !Array.isArray(r.r) || r.r.length !== 4) continue;
    let [x0, y0, x1, y1] = r.r.map(v => snapH(num(+v, 0)));
    if (x1 < x0) [x0, x1] = [x1, x0]; if (y1 < y0) [y0, y1] = [y1, y0];
    if (x1 - x0 < 1 || y1 - y0 < 1) continue;
    const type = ROOM_TYPES[r.type] ? r.type : 'den';
    let id = String(r.id || ''); if (!id || ids.has(id)) { id = 'r' + (ids.size + 1); while (ids.has(id)) id += 'x'; }
    ids.add(id);
    const room = { id, type, name: String(r.name || ROOM_TYPES[type].label).slice(0, 60), r: [x0, y0, x1, y1], h: Math.min(20, Math.max(7, num(r.h, ROOM_TYPES[type].h))), floor: String(r.floor || ROOM_TYPES[type].floor) };
    if (r.cond === false || (r.cond === undefined && ROOM_TYPES[type].cond === false)) room.cond = false;
    p.rooms.push(room);
  }
  for (const pr of (input.open || [])) if (Array.isArray(pr) && ids.has(pr[0]) && ids.has(pr[1]) && pr[0] !== pr[1]) p.open.push([pr[0], pr[1]]);
  const oids = new Set();
  for (const o of (input.openings || [])) {
    if (!o || !ids.has(o.room) || !'NESW'.includes(o.side) || !o.side) continue;
    const kind = o.kind === 'window' ? 'window' : 'door';
    let id = String(o.id || ''); if (!id || oids.has(id) || ids.has(id)) { id = 'o' + (oids.size + 1); while (oids.has(id) || ids.has(id)) id += 'x'; }
    oids.add(id);
    const op = { id, kind, room: o.room, side: o.side, at: num(o.at, 0), w: Math.max(1, num(o.w, 3)) };
    if (kind === 'window') { op.sill = Math.max(0, num(o.sill, 3)); op.head = Math.max(op.sill + 1, num(o.head, 7)); }
    else { op.type = DOOR_TYPES[o.type] ? o.type : 'door'; op.head = Math.max(6, num(o.head, 6.67)); op.swing = o.swing === 'out' ? 'out' : 'in'; op.hinge = o.hinge === 'b' ? 'b' : 'a'; }
    p.openings.push(op);
  }
  for (const f of (input.furn || [])) {
    if (!f || !Array.isArray(f.r) || f.r.length !== 4) continue;
    const cat = FURNITURE[f.kind] || Object.values(FURNITURE).find(c => c.type === f.type);
    if (!cat) continue;
    let id = String(f.id || ''); if (!id || oids.has(id) || ids.has(id)) { id = 'f' + (oids.size + 1); while (oids.has(id) || ids.has(id)) id += 'x'; }
    oids.add(id);
    const [x0, y0, x1, y1] = f.r.map(v => num(+v, 0));
    p.furn.push({ id, kind: FURNITURE[f.kind] ? f.kind : Object.keys(FURNITURE).find(k => FURNITURE[k] === cat), type: cat.type, r: [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)], d: 'NESW'.includes(f.d) && f.d ? f.d : (cat.dir || 'S'), opt: Object.assign({}, cat.opt || {}, f.opt && typeof f.opt === 'object' ? f.opt : {}) });
  }
  const c = input.cost || {};
  p.cost.tier = ['mid', 'high', 'luxury'].includes(c.tier) ? c.tier : 'mid';
  if (c.rates) for (const k of ['mid', 'high', 'luxury']) p.cost.rates[k] = Math.max(0, num(c.rates[k], p.cost.rates[k]));
  p.cost.garageRate = Math.max(0, num(c.garageRate, p.cost.garageRate));
  p.cost.soft = Math.min(5, Math.max(1, num(c.soft, p.cost.soft)));
  const cs = c.site || {};
  p.cost.site.on = cs.on === true;
  for (const k of ['clearingPerAcre', 'drivewayPerSf', 'patioPerSf', 'fencePerLf', 'landscaping']) p.cost.site[k] = Math.max(0, num(cs[k], p.cost.site[k]));
  // Phase-1 projects have no site: give them a default lot around the house.
  p.site = normalizeSite(input.site, p.rooms);
  return p;
}

// Room edge for a side: wall orientation, wall position, start/end along the wall, direction into the room.
export function roomEdge(r, side) {
  const [x0, y0, x1, y1] = r.r;
  if (side === 'N') return { o: 'h', pos: y0, a0: x0, a1: x1, inward: 1 };
  if (side === 'S') return { o: 'h', pos: y1, a0: x0, a1: x1, inward: -1 };
  if (side === 'W') return { o: 'v', pos: x0, a0: y0, a1: y1, inward: 1 };
  return { o: 'v', pos: x1, a0: y0, a1: y1, inward: -1 };
}
// World segment of an opening attached to a room edge.
export function openingSeg(plan, op) {
  const room = plan.rooms.find(r => r.id === op.room); if (!room) return null;
  const e = roomEdge(room, op.side);
  return { o: e.o, pos: e.pos, a: e.a0 + op.at, b: e.a0 + op.at + op.w, inward: e.inward, edge: e };
}

// Convert the editable plan to the engine form used by the wall/CAD/3D code (same shape as the original build script):
//   doors   [o, pos, from, to, {t, ht, side, hinge, dbl, id}]
//   windows [o, pos, from, to, sill, head, id]
//   furn    [type, x0, y0, x1, y1, opts]
export function toEngine(plan) {
  const doors = [], windows = [];
  for (const op of plan.openings) {
    const s = openingSeg(plan, op); if (!s) continue;
    if (op.kind === 'window') { windows.push([s.o, s.pos, s.a, s.b, op.sill, op.head, op.id]); continue; }
    const side = (op.swing === 'out' ? -1 : 1) * s.inward;
    const t = op.type === 'double' ? 'door' : op.type;
    doors.push([s.o, s.pos, s.a, s.b, { t, ht: op.head, side, hinge: op.hinge, dbl: op.type === 'double', id: op.id }]);
  }
  const furn = plan.furn.map(f => [f.type, f.r[0], f.r[1], f.r[2], f.r[3], Object.assign({}, f.opt, { d: f.d, id: f.id })]);
  return { meta: plan.meta, rooms: plan.rooms, open: plan.open, doors, windows, furn };
}

export function roomAt(plan, x, y) {
  for (let i = plan.rooms.length - 1; i >= 0; i--) { const r = plan.rooms[i]; if (x >= r.r[0] && x < r.r[2] && y >= r.r[1] && y < r.r[3]) return r; }
  return null;
}
export const rectsOverlap = (a, b) => a[0] < b[2] - 1e-6 && b[0] < a[2] - 1e-6 && a[1] < b[3] - 1e-6 && b[1] < a[3] - 1e-6;
// Rooms that share a wall segment of positive length with room r.
export function neighbours(plan, r) {
  const out = [];
  for (const q of plan.rooms) {
    if (q === r) continue;
    const ox = Math.min(r.r[2], q.r[2]) - Math.max(r.r[0], q.r[0]), oy = Math.min(r.r[3], q.r[3]) - Math.max(r.r[1], q.r[1]);
    const touchV = (Math.abs(r.r[2] - q.r[0]) < 1e-6 || Math.abs(q.r[2] - r.r[0]) < 1e-6) && oy > 0.01;
    const touchH = (Math.abs(r.r[3] - q.r[1]) < 1e-6 || Math.abs(q.r[3] - r.r[1]) < 1e-6) && ox > 0.01;
    if (touchV || touchH) out.push(q);
  }
  return out;
}
export const isOpenPair = (plan, a, b) => plan.open.some(p => (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a));
