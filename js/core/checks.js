// Advisory plan checks in plain language. These are rules of thumb to catch obvious slips;
// they never establish building-code compliance. Pure, no DOM.
import { ROOM_TYPES, CLOSET_TYPES, BEDROOM_TYPES } from './presets.js';
import { neighbours, isOpenPair } from './plan.js';
import { ftin } from './units.js';
import { runSiteChecks } from './site.js';

export const MIN_DOOR = 2 + 8 / 12;   // 2'-8"
export const MIN_HALL = 3;            // 3'-0"

export function runChecks(plan, model) {
  const out = [...model.problems];
  const rooms = plan.rooms;
  if (!rooms.length) { out.push({ level: 'info', code: 'empty', msg: 'Add a room to get started.', rooms: [] }); return out; }
  const k = new Map(rooms.map((r, i) => [r.id, i]));
  const doors = model.openings.filter(o => o.kind === 'door');
  const windows = model.openings.filter(o => o.kind === 'window');
  const adj = rooms.map(() => new Set());
  for (const d of doors) if (d.A >= 0 && d.B >= 0) { adj[d.A].add(d.B); adj[d.B].add(d.A); }
  rooms.forEach((r, i) => { for (const q of neighbours(plan, r)) if (isOpenPair(plan, r.id, q.id)) adj[i].add(k.get(q.id)); });
  const extDoorsOf = i => doors.filter(d => (d.A === i && d.B < 0) || (d.B === i && d.A < 0));

  rooms.forEach((r, i) => {
    const t = ROOM_TYPES[r.type] || ROOM_TYPES.den, w = r.r[2] - r.r[0], d = r.r[3] - r.r[1], a = w * d;
    if (!adj[i].size && !extDoorsOf(i).length) out.push({ level: 'warn', code: 'no-access', msg: `${r.name} has no door or opening into it.`, rooms: [r.id] });
    if (BEDROOM_TYPES.has(r.type) && !windows.some(o => (o.A === i && o.B < 0) || (o.B === i && o.A < 0)))
      out.push({ level: 'warn', code: 'bedroom-window', msg: `${r.name} has no window to the outside. Bedrooms normally need one for light, air and emergency escape.`, rooms: [r.id] });
    if (r.type === 'hall' && Math.min(w, d) < MIN_HALL - 1e-6)
      out.push({ level: 'warn', code: 'hall-narrow', msg: `${r.name} is ${ftin(Math.min(w, d))} wide (centreline). Hallways under about 3 ft feel tight and may not meet code.`, rooms: [r.id] });
    else if (r.type !== 'hall' && (a < t.minArea - 1e-6 || Math.min(w, d) < t.minDim - 1e-6))
      out.push({ level: 'warn', code: 'small-room', msg: `${r.name} (${ftin(w)} x ${ftin(d)}) is small for a ${t.label.toLowerCase()}; a typical minimum is about ${t.minArea ? t.minArea + ' sq ft and ' : ''}${t.minDim} ft across.`, rooms: [r.id] });
  });

  for (const d of doors) {
    if (d.type === 'garage' || d.type === 'opening') continue;
    const sides = [d.A, d.B].filter(x => x >= 0).map(x => rooms[x]);
    if (sides.some(r => CLOSET_TYPES.has(r.type))) continue;
    if (d.b - d.a < MIN_DOOR - 0.01) {
      const names = sides.length === 2 ? `between ${sides[0].name} and ${sides[1].name}` : `to ${sides[0] ? sides[0].name : 'outside'}`;
      out.push({ level: 'warn', code: 'door-narrow', msg: `Door ${names} is ${ftin(d.b - d.a)} wide; 2'-8" or more is the usual minimum for main rooms.`, rooms: sides.map(r => r.id), openings: [d.id] });
    }
  }

  // reachability from the entry
  const cond = i => rooms[i].cond !== false;
  let starts = doors.filter(d => d.type === 'entry' && (d.A < 0 || d.B < 0)).map(d => d.A < 0 ? d.B : d.A);
  if (!starts.length) starts = doors.filter(d => (d.A < 0 || d.B < 0) && d.type !== 'garage' && cond(d.A < 0 ? d.B : d.A)).map(d => d.A < 0 ? d.B : d.A);
  if (!starts.length) starts = doors.filter(d => d.A < 0 || d.B < 0).map(d => d.A < 0 ? d.B : d.A);
  if (!starts.length) out.push({ level: 'warn', code: 'no-entry', msg: 'There is no door to the outside yet. Add an entry door on an exterior wall (Door tool, type "Entry door").', rooms: [] });
  else {
    const seen = new Set(starts), q = [...starts];
    while (q.length) { const i = q.shift(); for (const j of adj[i]) if (!seen.has(j)) { seen.add(j); q.push(j); } }
    rooms.forEach((r, i) => { if (!seen.has(i) && (adj[i].size || extDoorsOf(i).length)) out.push({ level: 'warn', code: 'unreachable', msg: `${r.name} cannot be reached from the entry through doors and openings.`, rooms: [r.id] }); });
  }

  // glazing share of exterior wall (information)
  let wallA = 0, glassA = 0;
  for (const r of model.runs) {
    const inside = r.A < 0 ? r.B : (r.B < 0 ? r.A : -1);
    if (inside < 0 || !cond(inside)) continue;
    wallA += (r.b - r.a) * r.h;
  }
  for (const o of model.openings) {
    const inside = o.A < 0 ? o.B : (o.B < 0 ? o.A : -1);
    if (inside < 0 || !cond(inside)) continue;
    if (o.kind === 'window') glassA += (o.b - o.a) * (o.head - o.sill);
    else if (o.type === 'slider') glassA += (o.b - o.a) * o.head;
  }
  if (wallA > 0) out.push({ level: 'info', code: 'glazing', msg: `Windows and glass doors are about ${Math.round(glassA / wallA * 100)}% of the heated exterior wall area (${Math.round(glassA)} of ${Math.round(wallA)} sq ft). Many homes land around 15-25%; more glass means more heat loss and gain.`, rooms: [] });
  if (plan.site) out.push(...runSiteChecks(plan, model));
  const order = { error: 0, warn: 1, info: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}
