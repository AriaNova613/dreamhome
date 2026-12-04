// Derives walls, openings, areas and problems from a plan. Pure: no DOM, runs in the browser and in Node.
// Ported from the original build script: rooms are rasterised on a 0.5 ft grid and a wall is placed wherever
// two adjacent cells belong to different rooms (or room vs outside), unless the two rooms are marked open.
import { toEngine } from './plan.js';

const S = 2; // grid cells per foot
const EPS = 1e-6;

export function computeModel(plan) {
  const E = toEngine(plan);
  const rooms = E.rooms, extT = E.meta.extT || 1, intT = E.meta.intT || 0.5;
  const problems = []; // {level:'error'|'warn', code, msg, rooms:[ids], openings:[ids]}
  const empty = { bounds: [0, 0, 0, 0], pieces: [], runs: [], openings: [], headers: [], sched: [], living: 0, garageA: 0, problems, overlaps: [], grid: null, E };
  if (!rooms.length) return empty;

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const r of rooms) { minX = Math.min(minX, r.r[0]); minY = Math.min(minY, r.r[1]); maxX = Math.max(maxX, r.r[2]); maxY = Math.max(maxY, r.r[3]); }
  const GW = Math.round((maxX - minX) * S), GH = Math.round((maxY - minY) * S);
  const grid = new Int16Array(GW * GH).fill(-1);
  const overlapPairs = new Map();
  rooms.forEach((r, k) => {
    const i0 = Math.round((r.r[0] - minX) * S), i1 = Math.round((r.r[2] - minX) * S), j0 = Math.round((r.r[1] - minY) * S), j1 = Math.round((r.r[3] - minY) * S);
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const prev = grid[j * GW + i];
      if (prev !== -1) { const key = prev + '|' + k; overlapPairs.set(key, (overlapPairs.get(key) || 0) + 1); continue; } // first room keeps the cell
      grid[j * GW + i] = k;
    }
  });
  const overlaps = [];
  for (const [key, n] of overlapPairs) {
    const [a, b] = key.split('|').map(Number);
    overlaps.push([rooms[a].id, rooms[b].id]);
    problems.push({ level: 'error', code: 'overlap', msg: `${rooms[a].name} and ${rooms[b].name} overlap by ${n / (S * S)} sq ft. Move or resize one of them.`, rooms: [rooms[a].id, rooms[b].id] });
  }
  const cell = (i, j) => (i < 0 || j < 0 || i >= GW || j >= GH) ? -1 : grid[j * GW + i];
  const idx = new Map(rooms.map((r, i) => [r.id, i]));
  const openSet = new Set();
  for (const [a, b] of E.open) { openSet.add(a + '|' + b); openSet.add(b + '|' + a); }
  const isOpen = (a, b) => a >= 0 && b >= 0 && openSet.has(rooms[a].id + '|' + rooms[b].id);
  const wallH = k => k < 0 ? 0 : (rooms[k].wallH || rooms[k].h);
  const isExt = (a, b) => a < 0 || b < 0 || (rooms[a].cond === false) !== (rooms[b].cond === false);

  // wall runs along grid lines
  const runs = [], headers = [];
  function scan(o) {
    const N = o === 'v' ? GW : GH, M = o === 'v' ? GH : GW;
    for (let n = 0; n <= N; n++) {
      let start = 0, pa = -2, pb = -2;
      for (let m = 0; m <= M; m++) {
        let a = -2, b = -2;
        if (m < M) { a = o === 'v' ? cell(n - 1, m) : cell(m, n - 1); b = o === 'v' ? cell(n, m) : cell(m, n); }
        if (a !== pa || b !== pb) {
          if (pa !== pb && pa !== -2) {
            const pos = (o === 'v' ? minX : minY) + n / S, off = o === 'v' ? minY : minX;
            const rec = { o, pos, a: off + start / S, b: off + m / S, A: pa, B: pb };
            if (isOpen(pa, pb)) {
              const lo = Math.min(rooms[pa].h, rooms[pb].h), hi = Math.max(wallH(pa), wallH(pb));
              if (hi - lo > 0.01) headers.push({ ...rec, z0: lo, z1: hi, t: intT });
            } else {
              rec.ext = isExt(pa, pb); rec.t = rec.ext ? extT : intT; rec.h = Math.max(wallH(pa), wallH(pb));
              runs.push(rec);
            }
          }
          start = m; pa = a; pb = b;
        }
      }
    }
  }
  scan('v'); scan('h');

  // cut doors and windows out of the runs; anything that does not fit is reported and skipped
  const cuts = [];
  for (const [o, pos, a, b, opt] of E.doors) cuts.push({ o, pos, a, b, kind: 'door', type: opt.t || 'door', head: opt.ht || 6.67, sill: 0, opt, id: opt.id });
  for (const [o, pos, a, b, sill, head, id] of E.windows) cuts.push({ o, pos, a, b, kind: 'window', type: 'window', sill, head, opt: {}, id });
  const pieces = [], openings = [];
  const label = c => (c.kind === 'window' ? 'A window' : 'A door') + roomNameFor(plan, c.id);
  for (const r of runs) {
    const mine = cuts.filter(c => !c.done && c.o === r.o && Math.abs(c.pos - r.pos) < EPS && c.a >= r.a - EPS && c.b <= r.b + EPS).sort((p, q) => p.a - q.a);
    let at = r.a, capA = true;
    for (const c of mine) {
      c.done = true;
      if (c.a < at - EPS) { problems.push({ level: 'error', code: 'opening-overlap', msg: `${label(c)} overlaps another opening on the same wall.`, openings: [c.id], rooms: roomIdsFor(plan, c.id) }); continue; }
      let head = c.head;
      if (head > r.h + EPS) { problems.push({ level: 'warn', code: 'opening-tall', msg: `${label(c)} is taller than its wall (${head.toFixed(2)} ft vs ${r.h} ft); it is drawn at wall height.`, openings: [c.id], rooms: roomIdsFor(plan, c.id) }); head = r.h; }
      if (c.a - at > 0.01) pieces.push({ ...r, a: at, b: c.a, capA, capB: false });
      openings.push({ id: c.id, o: r.o, pos: r.pos, a: c.a, b: c.b, kind: c.kind, type: c.type, sill: c.sill, head, h: r.h, t: r.t, ext: r.ext, A: r.A, B: r.B, opt: c.opt });
      at = c.b; capA = false;
    }
    if (r.b - at > 0.01) pieces.push({ ...r, a: at, b: r.b, capA, capB: true });
  }
  for (const c of cuts) if (!c.done) {
    const op = plan.openings.find(o => o.id === c.id);
    const room = op && plan.rooms.find(q => q.id === op.room);
    const edgeLen = room ? ((op.side === 'N' || op.side === 'S') ? room.r[2] - room.r[0] : room.r[3] - room.r[1]) : 0;
    const why = op && (op.at < -EPS || op.at + op.w > edgeLen + EPS) ? 'runs past the end of its wall' : 'is not on a single wall (the wall may be open, or it spans two rooms)';
    problems.push({ level: 'error', code: 'opening-off-wall', msg: `${label(c)} ${why}. Move it or change its width.`, openings: [c.id], rooms: roomIdsFor(plan, c.id) });
  }

  // areas (to wall centrelines)
  const sched = rooms.map(r => ({ id: r.id, name: r.name, type: r.type, w: r.r[2] - r.r[0], d: r.r[3] - r.r[1], area: (r.r[2] - r.r[0]) * (r.r[3] - r.r[1]), h: r.h, floor: r.floor, cond: r.cond !== false }));
  const living = sched.filter(s => s.cond).reduce((s, q) => s + q.area, 0);
  const garageA = sched.filter(s => !s.cond).reduce((s, q) => s + q.area, 0);
  return { bounds: [minX, minY, maxX, maxY], pieces, runs, openings, headers, sched, living, garageA, problems, overlaps, grid: { GW, GH, minX, minY, S, data: grid }, roomIndex: idx, E };
}

function roomIdsFor(plan, opId) { const op = plan.openings.find(o => o.id === opId); return op ? [op.room] : []; }
function roomNameFor(plan, opId) {
  const op = plan.openings.find(o => o.id === opId); if (!op) return '';
  const r = plan.rooms.find(q => q.id === op.room); return r ? ` in ${r.name}` : '';
}

// Rectangle of a wall piece in plan: [x0,y0,x1,y1]; ends with caps are extended by half a thickness to close corners.
export function wrect(w, extend = true) {
  const e0 = extend && w.capA ? w.t / 2 : 0, e1 = extend && w.capB ? w.t / 2 : 0;
  return w.o === 'v' ? [w.pos - w.t / 2, w.a - e0, w.pos + w.t / 2, w.b + e1] : [w.a - e0, w.pos - w.t / 2, w.b + e1, w.pos + w.t / 2];
}
export const roomCells = (model, k) => { const g = model.grid; let n = 0; for (let i = 0; i < g.data.length; i++) if (g.data[i] === k) n++; return n; };
