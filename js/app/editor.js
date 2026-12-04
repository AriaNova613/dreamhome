// Everhall Plan editor: 2D plan canvas, tools, panels, undo/redo, autosave. Runs entirely in the browser.
import { ROOM_TYPES, FURNITURE, FLOORS, GROUP_FILL, DIRECTED, CLOSET_TYPES } from '../core/presets.js';
import { emptyPlan, clonePlan, nextId, normalizePlan, openingSeg, roomEdge, neighbours, isOpenPair, rectsOverlap, DOOR_TYPES, DEFAULT_COST } from '../core/plan.js';
import { computeModel } from '../core/model.js';
import { planBody } from '../core/svg.js';
import { runChecks } from '../core/checks.js';
import { estimate, TIERS } from '../core/cost.js';
import { TEMPLATES } from '../core/templates.js';
import { ftin, fmtLen, fmtArea, fmtAreaShort, fmtMoney, snap } from '../core/units.js';
import { planFromUrl, saveAutosave, getUnits, setUnits } from './storage.js';
import { exportPlan } from './exports.js';
import { createSiteEditor, PALETTE as SITE_PALETTE } from './site-editor.js';
import { houseToSite, siteMetrics } from '../core/site.js';
import { fmtLand } from '../core/units.js';

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r3 = v => Math.round(v * 1000) / 1000;
const MIN_ROOM = 1.5;

// ------------------------------------------------------------------ state
const S = {
  plan: null, model: null, checks: [], sel: null, tool: 'select', units: getUnits(),
  view: { x0: -10, y0: -10, s: 10 }, past: [], future: [], hover: null, flash: null, flashUntil: 0, tab: 'sel',
  mode: 'house', siteSel: null, vert: null, calib: null, draw: null,
};
const cv = $('cv'), world = $('world'), planLayer = $('planLayer'), overlay = $('overlay');
const SE = createSiteEditor({ S, $, cv, change, snapshot, renderCanvas, renderOverlay, renderPanels: () => renderPanels(), liveRefresh, setHint, toast, rect, showTab, setTool, ensureVisible, closeDrawers, nextId: p => nextId(S.plan, p) });
const SITE_CODES = new Set(['house-lot', 'setback', 'item-outside', 'clear-outside', 'driveway-street', 'no-driveway', 'coverage', 'tree-cleared', 'tree-house', 'no-envelope', 'lot']);

function init() {
  const { plan, source, key } = planFromUrl();
  if (source === 'template') {
    const prev = planFromUrlAutosave();
    S.plan = plan; if (prev && prev.rooms.length) S.past.push(prev);
    history.replaceState(null, '', location.pathname);
    toast(`Loaded the "${TEMPLATES[key].title}" template.${prev && prev.rooms.length ? ' Undo brings back your previous plan.' : ''}`);
  } else S.plan = plan || emptyPlan();
  if (S.plan.site && S.plan.site.ground && S.plan.site.ground.omitted) setTimeout(() => toast('Your ground image was too big for browser storage and was not kept. Open your saved project file to get it back.', true), 600);
  S.model = computeModel(S.plan); S.checks = runChecks(S.plan, S.model);
  buildPalettes(); bindUi(); setTool('select');
  refresh(true); fitView();
  if (!S.plan.rooms.length) setHint('');
}
function planFromUrlAutosave() { try { const s = localStorage.getItem('everhall.plan.v1'); return s ? normalizePlan(JSON.parse(s)) : null; } catch (e) { return null; } }

// ------------------------------------------------------------------ history + refresh
let saveTimer = 0;
function snapshot() { return clonePlan(S.plan); }
function pushHistory(prev) { S.past.push(prev); if (S.past.length > 150) S.past.shift(); S.future = []; }
function change(fn, keepSel = true) { const prev = snapshot(); fn(S.plan); pushHistory(prev); if (!keepSel) S.sel = null; refresh(); }
function undo() { if (!S.past.length) return; S.future.push(snapshot()); S.plan = S.past.pop(); validateSel(); refresh(); }
function redo() { if (!S.future.length) return; S.past.push(snapshot()); S.plan = S.future.pop(); validateSel(); refresh(); }
function replacePlan(p, msg) { pushHistory(snapshot()); S.plan = p; S.sel = null; S.siteSel = null; S.vert = null; refresh(); fitView(); if (msg) toast(msg); }
function validateSel() { if (S.sel && !findSel()) S.sel = null; const ss = S.siteSel; if (ss && ss.id && !S.plan.site.items.some(i => i.id === ss.id) && !S.plan.site.clears.some(i => i.id === ss.id)) S.siteSel = null; if (ss && ss.kind === 'ground' && !S.plan.site.ground) S.siteSel = null; S.vert = null; }
function findSel() {
  if (!S.sel) return null;
  const list = S.sel.kind === 'room' ? S.plan.rooms : S.sel.kind === 'opening' ? S.plan.openings : S.plan.furn;
  return list.find(x => x.id === S.sel.id) || null;
}
function refresh(light = false) {
  S.model = computeModel(S.plan);
  S.checks = runChecks(S.plan, S.model);
  renderCanvas();
  if (!light || light === true) renderPanels();
  $('title').value = S.plan.meta.title;
  $('bUndo').disabled = !S.past.length; $('bRedo').disabled = !S.future.length;
  $('empty').hidden = S.plan.rooms.length > 0;
  clearTimeout(saveTimer); saveTimer = setTimeout(() => { S.saved = saveAutosave(S.plan); renderStatus(); }, 350);
}
function liveRefresh() { S.model = computeModel(S.plan); renderCanvas(); }

// ------------------------------------------------------------------ view transform
function rect() { return cv.getBoundingClientRect(); }
function toPlan(e) { const b = rect(); return { x: S.view.x0 + (e.clientX - b.left) / S.view.s, y: S.view.y0 + (e.clientY - b.top) / S.view.s }; }
function fitView() {
  const b = rect(); if (!b.width) return;
  let [x0, y0, x1, y1] = S.mode === 'site' ? SE.lotBox() : S.plan.rooms.length ? S.model.bounds : [0, 0, 40, 30];
  const padL = 30, padT = 70, padB = 50, padR = 30;
  const s = Math.max(1.5, Math.min(60, Math.min((b.width - padL - padR) / (x1 - x0 + 4), (b.height - padT - padB) / (y1 - y0 + 4))));
  S.view.s = s;
  S.view.x0 = (x0 + x1) / 2 - (b.width / s) / 2;
  S.view.y0 = (y0 + y1) / 2 - ((b.height - padT - padB) / s) / 2 - padT / s;
  renderCanvas();
}
function zoomAt(f, cx, cy) {
  const b = rect(); if (cx === undefined) { cx = b.left + b.width / 2; cy = b.top + b.height / 2; }
  const p = { x: S.view.x0 + (cx - b.left) / S.view.s, y: S.view.y0 + (cy - b.top) / S.view.s };
  const s = Math.max(1.5, Math.min(120, S.view.s * f));
  S.view.s = s; S.view.x0 = p.x - (cx - b.left) / s; S.view.y0 = p.y - (cy - b.top) / s;
  renderCanvas();
}
function ensureVisible(r) {
  const b = rect(), v = S.view, x1 = v.x0 + b.width / v.s, y1 = v.y0 + b.height / v.s;
  if (r[0] < v.x0 || r[2] > x1 || r[1] < v.y0 + 60 / v.s || r[3] > y1 - 40 / v.s) {
    v.x0 = (r[0] + r[2]) / 2 - b.width / v.s / 2; v.y0 = (r[1] + r[3]) / 2 - b.height / v.s / 2; renderCanvas();
  }
}

// ------------------------------------------------------------------ canvas rendering
function renderGrid() {
  const b = rect(), v = S.view, x1 = v.x0 + b.width / v.s, y1 = v.y0 + b.height / v.s;
  const minor = v.s >= 9 ? 1 : v.s >= 4 ? 5 : 10, major = minor === 1 ? 5 : minor * 5;
  const path = (step, skip) => {
    let d = '';
    for (let x = Math.ceil(v.x0 / step) * step; x <= x1; x += step) { if (skip && Math.abs(x / skip - Math.round(x / skip)) < 1e-6) continue; const X = r3((x - v.x0) * v.s); d += `M${X} 0V${r3(b.height)}`; }
    for (let y = Math.ceil(v.y0 / step) * step; y <= y1; y += step) { if (skip && Math.abs(y / skip - Math.round(y / skip)) < 1e-6) continue; const Y = r3((y - v.y0) * v.s); d += `M0 ${Y}H${r3(b.width)}`; }
    return d;
  };
  $('gridMinor').setAttribute('d', path(minor, major)); $('gridMajor').setAttribute('d', path(major));
}
function renderCanvas() {
  const v = S.view;
  world.setAttribute('transform', `matrix(${v.s} 0 0 ${v.s} ${r3(-v.x0 * v.s)} ${r3(-v.y0 * v.s)})`);
  renderGrid();
  SE.render();
  if (S.mode !== 'site') planLayer.innerHTML = planBody(S.plan, S.model, { units: S.units });
  renderOverlay();
}
function renderOverlay() {
  if (S.mode === 'site') { overlay.innerHTML = SE.overlay(); return; }
  const v = S.view, px = n => n / v.s, o = [];
  const sw = 'vector-effect="non-scaling-stroke"';
  // problems: rooms and openings involved in errors
  const errRooms = new Set(), errOps = new Set();
  for (const c of S.checks) if (c.level === 'error') { (c.rooms || []).forEach(id => errRooms.add(id)); (c.openings || []).forEach(id => errOps.add(id)); }
  for (const [a, b] of S.model.overlaps) {
    const A = S.plan.rooms.find(r => r.id === a), B = S.plan.rooms.find(r => r.id === b);
    const x0 = Math.max(A.r[0], B.r[0]), y0 = Math.max(A.r[1], B.r[1]), x1 = Math.min(A.r[2], B.r[2]), y1 = Math.min(A.r[3], B.r[3]);
    o.push(`<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="rgba(200,30,20,.28)" stroke="#c0261c" stroke-width="2" ${sw}/>`);
  }
  for (const r of S.plan.rooms) if (errRooms.has(r.id)) o.push(`<rect x="${r.r[0]}" y="${r.r[1]}" width="${r.r[2] - r.r[0]}" height="${r.r[3] - r.r[1]}" fill="none" stroke="#c0261c" stroke-width="2" stroke-dasharray="6 4" ${sw}/>`);
  // openings that could not be cut are drawn here so they stay visible and selectable
  const cut = new Set(S.model.openings.map(x => x.id));
  for (const op of S.plan.openings) {
    if (cut.has(op.id)) continue;
    const s = openingSeg(S.plan, op); if (!s) continue;
    const [x1, y1, x2, y2] = s.o === 'v' ? [s.pos, s.a, s.pos, s.b] : [s.a, s.pos, s.b, s.pos];
    o.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#c0261c" stroke-width="5" stroke-linecap="round" stroke-dasharray="4 3" ${sw}/>`);
  }
  // flash (from checks list)
  if (S.flash && performance.now() < S.flashUntil) for (const id of S.flash) { const r = S.plan.rooms.find(q => q.id === id); if (r) o.push(`<rect x="${r.r[0]}" y="${r.r[1]}" width="${r.r[2] - r.r[0]}" height="${r.r[3] - r.r[1]}" fill="rgba(255,190,40,.35)" stroke="#e39b00" stroke-width="3" ${sw}/>`); }
  // hover preview for tools
  const h = S.hover;
  if (h && h.kind === 'place') {
    const s = h.seg, col = h.ok ? (h.op === 'window' ? '#2a6f97' : '#1f3a34') : '#c0261c';
    const [x1, y1, x2, y2] = s.o === 'v' ? [s.pos, s.a, s.pos, s.b] : [s.a, s.pos, s.b, s.pos];
    o.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="7" stroke-linecap="butt" opacity=".8" ${sw}/>`);
    label(o, (x1 + x2) / 2, (y1 + y2) / 2 - px(16), `${h.op === 'window' ? 'Window' : 'Door'} ${ftin(s.b - s.a)}${h.ok ? '' : ' - no wall here'}`, col);
  }
  if (h && h.kind === 'edge') {
    const s = h.seg, [x1, y1, x2, y2] = s.o === 'v' ? [s.pos, s.a, s.pos, s.b] : [s.a, s.pos, s.b, s.pos];
    o.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${h.open ? '#1f3a34' : '#2a7de1'}" stroke-width="7" opacity=".7" ${sw}/>`);
    label(o, (x1 + x2) / 2, (y1 + y2) / 2 - px(16), h.open ? `Close wall: ${h.names}` : `Open up: ${h.names}`, '#1f3a34');
  }
  if (h && h.kind === 'hoverRoom' && (!S.sel || S.sel.id !== h.id)) { const r = S.plan.rooms.find(q => q.id === h.id); if (r) o.push(`<rect x="${r.r[0]}" y="${r.r[1]}" width="${r.r[2] - r.r[0]}" height="${r.r[3] - r.r[1]}" fill="none" stroke="#2a7de1" stroke-width="1.5" opacity=".6" ${sw}/>`); }
  // selection
  const it = findSel();
  if (it && S.sel.kind === 'room') {
    const [x0, y0, x1, y1] = it.r;
    o.push(`<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="rgba(42,125,225,.07)" stroke="#2a7de1" stroke-width="2" ${sw}/>`);
    for (const hd of handles(it)) o.push(`<rect x="${hd.x - px(5)}" y="${hd.y - px(5)}" width="${px(10)}" height="${px(10)}" fill="#fff" stroke="#2a7de1" stroke-width="1.5" ${sw}/>`);
    // live dimensions
    dimLine(o, x0, y0 - px(22), x1, y0 - px(22), fmtLen(x1 - x0, S.units));
    dimLine(o, x0 - px(22), y0, x0 - px(22), y1, fmtLen(y1 - y0, S.units), true);
    label(o, (x0 + x1) / 2, y1 + px(20), fmtAreaShort((x1 - x0) * (y1 - y0), S.units), '#2a7de1');
  } else if (it && S.sel.kind === 'opening') {
    const s = openingSeg(S.plan, it);
    if (s) {
      const [x1, y1, x2, y2] = s.o === 'v' ? [s.pos, s.a, s.pos, s.b] : [s.a, s.pos, s.b, s.pos];
      const pad = px(7);
      const rr = s.o === 'v' ? [s.pos - pad, s.a, s.pos + pad, s.b] : [s.a, s.pos - pad, s.b, s.pos + pad];
      o.push(`<rect x="${rr[0]}" y="${rr[1]}" width="${rr[2] - rr[0]}" height="${rr[3] - rr[1]}" fill="rgba(42,125,225,.15)" stroke="#2a7de1" stroke-width="2" ${sw}/>`);
      label(o, (x1 + x2) / 2, (y1 + y2) / 2 - px(18), ftin(s.b - s.a), '#2a7de1');
    }
  } else if (it && S.sel.kind === 'furn') {
    const [x0, y0, x1, y1] = it.r;
    o.push(`<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="rgba(42,125,225,.1)" stroke="#2a7de1" stroke-width="2" stroke-dasharray="5 3" ${sw}/>`);
    label(o, (x0 + x1) / 2, y0 - px(10), `${FURNITURE[it.kind] ? FURNITURE[it.kind].label : it.type} ${ftin(x1 - x0)} x ${ftin(y1 - y0)}`, '#2a7de1');
  }
  overlay.innerHTML = o.join('');
  function label(arr, x, y, text, col) {
    const fs = px(12), w = text.length * fs * 0.58 + px(10);
    arr.push(`<g pointer-events="none"><rect x="${x - w / 2}" y="${y - fs * 0.95}" width="${w}" height="${fs * 1.45}" rx="${px(4)}" fill="#fff" stroke="${col}" stroke-width="1" ${sw}/><text x="${x}" y="${y + fs * 0.05}" font-size="${fs}" text-anchor="middle" fill="${col}" font-weight="600">${esc(text)}</text></g>`);
  }
  function dimLine(arr, x1, y1, x2, y2, text, vert) {
    arr.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#2a7de1" stroke-width="1" ${sw}/>`);
    const t = px(5);
    if (vert) arr.push(`<path d="M${x1 - t} ${y1}h${2 * t}M${x2 - t} ${y2}h${2 * t}" stroke="#2a7de1" stroke-width="1" ${sw}/>`);
    else arr.push(`<path d="M${x1} ${y1 - t}v${2 * t}M${x2} ${y2 - t}v${2 * t}" stroke="#2a7de1" stroke-width="1" ${sw}/>`);
    const fs = px(12), cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, w = text.length * fs * 0.58 + px(8);
    arr.push(`<g pointer-events="none"${vert ? ` transform="rotate(-90 ${cx} ${cy})"` : ''}><rect x="${cx - w / 2}" y="${cy - fs * 0.8}" width="${w}" height="${fs * 1.4}" rx="${px(3)}" fill="#2a7de1"/><text x="${cx}" y="${cy + fs * 0.35}" font-size="${fs}" text-anchor="middle" fill="#fff" font-weight="600">${esc(text)}</text></g>`);
  }
}
function handles(r) {
  const [x0, y0, x1, y1] = r.r, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return [{ k: 'nw', x: x0, y: y0 }, { k: 'n', x: cx, y: y0 }, { k: 'ne', x: x1, y: y0 }, { k: 'e', x: x1, y: cy }, { k: 'se', x: x1, y: y1 }, { k: 's', x: cx, y: y1 }, { k: 'sw', x: x0, y: y1 }, { k: 'w', x: x0, y: cy }];
}

// ------------------------------------------------------------------ hit testing
function hitHandle(p) {
  const it = findSel(); if (!it || S.sel.kind !== 'room') return null;
  const tol = 9 / S.view.s;
  return handles(it).find(h => Math.abs(h.x - p.x) <= tol && Math.abs(h.y - p.y) <= tol) || null;
}
function hitOpening(p) {
  const tol = 7 / S.view.s; let best = null, bd = Infinity;
  for (const op of S.plan.openings) {
    const s = openingSeg(S.plan, op); if (!s) continue;
    const along = s.o === 'v' ? p.y : p.x, perp = Math.abs((s.o === 'v' ? p.x : p.y) - s.pos);
    if (along < s.a - tol || along > s.b + tol) continue;
    const d = perp; if (d < 0.6 + tol && d < bd) { bd = d; best = op; }
  }
  return best;
}
function hitFurn(p) { for (let i = S.plan.furn.length - 1; i >= 0; i--) { const f = S.plan.furn[i]; if (p.x >= f.r[0] && p.x <= f.r[2] && p.y >= f.r[1] && p.y <= f.r[3]) return f; } return null; }
function hitRoom(p) { for (let i = S.plan.rooms.length - 1; i >= 0; i--) { const r = S.plan.rooms[i]; if (p.x >= r.r[0] && p.x <= r.r[2] && p.y >= r.r[1] && p.y <= r.r[3]) return r; } return null; }

// Nearest room edge to a point (for placing doors/windows and opening walls).
function nearestEdge(p, maxDist) {
  let best = null;
  for (const r of S.plan.rooms) {
    const inside = p.x >= r.r[0] && p.x <= r.r[2] && p.y >= r.r[1] && p.y <= r.r[3];
    for (const side of 'NESW') {
      const e = roomEdge(r, side), along = e.o === 'v' ? p.y : p.x, perp = (e.o === 'v' ? p.x : p.y) - e.pos;
      if (along < e.a0 || along > e.a1) continue;
      const d = Math.abs(perp) - (inside ? 0.01 : 0); // prefer the room the pointer is inside
      if (d <= maxDist && (!best || d < best.d)) best = { d, room: r, side, e, along };
    }
  }
  return best;
}
function placement(p, kind) {
  const ne = nearestEdge(p, 1.6 + 6 / S.view.s); if (!ne) return null;
  const { room, side, e, along } = ne, len = e.a1 - e.a0;
  const exterior = isExteriorAt(e, along);
  let type = 'door', w = 2 + 8 / 12;
  if (kind === 'door') {
    if (CLOSET_TYPES.has(room.type)) w = 2.5;
    if (exterior && room.type === 'garage') { type = 'garage'; w = 9; }
    else if (exterior && !S.plan.openings.some(o => o.type === 'entry')) { type = 'entry'; w = 3; }
    else if (exterior) w = 3;
  } else w = Math.min(4, len - 1);
  w = Math.max(1, Math.min(w, len));
  const at = Math.max(0, Math.min(len - w, snap(along - e.a0 - w / 2, 0.25)));
  const seg = { o: e.o, pos: e.pos, a: e.a0 + at, b: e.a0 + at + w };
  // valid if a wall run holds the whole segment and no existing opening overlaps it
  const run = S.model.runs.find(r => r.o === seg.o && Math.abs(r.pos - seg.pos) < 1e-6 && seg.a >= r.a - 1e-6 && seg.b <= r.b + 1e-6);
  const clash = S.plan.openings.some(op => { const s = openingSeg(S.plan, op); return s && s.o === seg.o && Math.abs(s.pos - seg.pos) < 1e-6 && s.a < seg.b - 1e-6 && seg.a < s.b - 1e-6; });
  return { kind: 'place', op: kind, room, side, at, w, type, seg, exterior, ok: !!run && !clash };
}
function isExteriorAt(e, along) {
  const g = S.model.grid; if (!g) return true;
  const probe = (x, y) => { const i = Math.floor((x - g.minX) * g.S), j = Math.floor((y - g.minY) * g.S); return (i < 0 || j < 0 || i >= g.GW || j >= g.GH) ? -1 : g.data[j * g.GW + i]; };
  const off = 0.25 * -e.inward; // step outside the room across the edge
  const k = e.o === 'v' ? probe(e.pos + off, along) : probe(along, e.pos + off);
  return k < 0;
}
function sharedEdge(p) {
  const ne = nearestEdge(p, 1.6 + 6 / S.view.s); if (!ne) return null;
  const { room, e } = ne;
  const other = S.plan.rooms.find(q => q !== room && neighbours(S.plan, room).includes(q) && (() => {
    const f = roomEdge(q, e.o === 'v' ? (e.inward > 0 ? 'E' : 'W') : (e.inward > 0 ? 'S' : 'N'));
    return Math.abs(f.pos - e.pos) < 1e-6 && ne.along >= f.a0 && ne.along <= f.a1;
  })());
  if (!other) return null;
  const f = roomEdge(other, e.o === 'v' ? (e.inward > 0 ? 'E' : 'W') : (e.inward > 0 ? 'S' : 'N'));
  return { kind: 'edge', a: room, b: other, seg: { o: e.o, pos: e.pos, a: Math.max(e.a0, f.a0), b: Math.min(e.a1, f.a1) }, open: isOpenPair(S.plan, room.id, other.id), names: `${room.name} / ${other.name}` };
}

// ------------------------------------------------------------------ pointer interaction
const pointers = new Map();
let drag = null, spaceDown = false;
cv.addEventListener('pointerdown', e => {
  cv.focus({ preventScroll: true });
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  cv.setPointerCapture(e.pointerId);
  if (pointers.size === 2) { startPinch(); return; }
  if (pointers.size > 2) return;
  const p = toPlan(e);
  if (e.button === 1 || e.button === 2 || spaceDown) { startPan(e); return; }
  if (S.mode === 'site') { const d = SE.down(e, p); if (d) drag = d; else if (S.tool === 'select') startPan(e); return; }
  if (S.tool === 'door' || S.tool === 'window') {
    const pl = placement(p, S.tool);
    if (pl && pl.ok) {
      const id = nextId(S.plan, 'o');
      change(plan => {
        const op = { id, kind: pl.op, room: pl.room.id, side: pl.side, at: pl.at, w: pl.w };
        if (pl.op === 'window') { op.sill = 2.5; op.head = Math.min(7, pl.room.h - 0.5); }
        else { op.type = pl.type; op.head = pl.type === 'garage' ? Math.min(8, pl.room.h - 0.5) : pl.type === 'entry' ? 7 : 6.67; op.swing = 'in'; op.hinge = 'a'; }
        plan.openings.push(op);
      });
      S.sel = { kind: 'opening', id }; showTab('sel'); refresh();
    } else if (pl) toast('That part of the wall is open or already has an opening. Try another spot.', true);
    else toast('Click close to a wall.', true);
    return;
  }
  if (S.tool === 'open') {
    const se = sharedEdge(p);
    if (se) change(plan => {
      const i = plan.open.findIndex(q => (q[0] === se.a.id && q[1] === se.b.id) || (q[0] === se.b.id && q[1] === se.a.id));
      if (i >= 0) plan.open.splice(i, 1); else plan.open.push([se.a.id, se.b.id]);
    });
    else toast('Click on a wall shared by two rooms.', true);
    S.hover = sharedEdge(p); renderOverlay();
    return;
  }
  // select tool
  const hd = hitHandle(p);
  if (hd) { const r = findSel(); drag = { kind: 'resize', h: hd.k, id: r.id, orig: [...r.r], ops: S.plan.openings.filter(o => o.room === r.id).map(o => ({ o, at: o.at })), prev: snapshot(), moved: false }; return; }
  const op = hitOpening(p);
  if (op) { select('opening', op.id); drag = { kind: 'opening', id: op.id, start: p, at: op.at, prev: snapshot(), moved: false }; return; }
  const f = hitFurn(p);
  if (f && !(S.sel && S.sel.kind === 'room' && e.altKey)) { select('furn', f.id); drag = { kind: 'furn', id: f.id, start: p, orig: [...f.r], prev: snapshot(), moved: false }; return; }
  const r = hitRoom(p);
  if (r) {
    select('room', r.id);
    const inside = S.plan.furn.filter(q => { const cx = (q.r[0] + q.r[2]) / 2, cy = (q.r[1] + q.r[3]) / 2; return cx >= r.r[0] && cx <= r.r[2] && cy >= r.r[1] && cy <= r.r[3]; }).map(q => ({ q, r: [...q.r] }));
    drag = { kind: 'room', id: r.id, start: p, orig: [...r.r], furn: inside, prev: snapshot(), moved: false };
    return;
  }
  if (S.sel) { S.sel = null; renderOverlay(); renderPanels(); }
  startPan(e);
});
function startPan(e) { drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, x0: S.view.x0, y0: S.view.y0 }; cv.classList.add('panning'); }
function startPinch() {
  const [a, b] = [...pointers.values()];
  drag = { kind: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, s: S.view.s, x0: S.view.x0, y0: S.view.y0, prev: drag && drag.prev, cancel: drag };
  if (drag.cancel && drag.cancel.moved && drag.cancel.prev) { S.plan = drag.cancel.prev; S.model = computeModel(S.plan); } // abandon a half-done edit
}
cv.addEventListener('pointermove', e => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const p = toPlan(e);
  if (!drag) { hover(p, e); return; }
  if (drag.kind === 'pan') { S.view.x0 = drag.x0 - (e.clientX - drag.sx) / S.view.s; S.view.y0 = drag.y0 - (e.clientY - drag.sy) / S.view.s; renderCanvas(); return; }
  if (drag.kind === 'pinch') {
    if (pointers.size < 2) return;
    const [a, b] = [...pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, bx = rect();
    const s = Math.max(1.5, Math.min(120, drag.s * d / drag.d));
    const px0 = drag.x0 + (drag.mx - bx.left) / drag.s, py0 = drag.y0 + (drag.my - bx.top) / drag.s;
    S.view.s = s; S.view.x0 = px0 - (mx - bx.left) / s; S.view.y0 = py0 - (my - bx.top) / s; renderCanvas(); return;
  }
  if (drag.kind.startsWith('site-')) { SE.move(drag, p); return; }
  if (drag.kind === 'room') {
    const r = S.plan.rooms.find(q => q.id === drag.id), dx = snap(p.x - drag.start.x), dy = snap(p.y - drag.start.y);
    if (!drag.moved && Math.hypot(p.x - drag.start.x, p.y - drag.start.y) * S.view.s < 4) return;
    drag.moved = true;
    r.r = [drag.orig[0] + dx, drag.orig[1] + dy, drag.orig[2] + dx, drag.orig[3] + dy];
    for (const { q, r: fr } of drag.furn) q.r = [fr[0] + dx, fr[1] + dy, fr[2] + dx, fr[3] + dy];
    liveRefresh(); setHint(overlapHint(r)); return;
  }
  if (drag.kind === 'resize') {
    const r = S.plan.rooms.find(q => q.id === drag.id), o = drag.orig, k = drag.h; let [x0, y0, x1, y1] = o;
    if (k.includes('w')) x0 = Math.min(snap(p.x), x1 - MIN_ROOM); if (k.includes('e')) x1 = Math.max(snap(p.x), x0 + MIN_ROOM);
    if (k.includes('n')) y0 = Math.min(snap(p.y), y1 - MIN_ROOM); if (k.includes('s')) y1 = Math.max(snap(p.y), y0 + MIN_ROOM);
    drag.moved = true; r.r = [x0, y0, x1, y1];
    for (const { o: op, at } of drag.ops) op.at = at - ((op.side === 'N' || op.side === 'S') ? x0 - o[0] : y0 - o[1]);
    liveRefresh(); setHint(`${fmtLen(x1 - x0, S.units)} x ${fmtLen(y1 - y0, S.units)}  (${fmtAreaShort((x1 - x0) * (y1 - y0), S.units)})${overlapHint(r) ? ' - ' + overlapHint(r) : ''}`); return;
  }
  if (drag.kind === 'furn') {
    const f = S.plan.furn.find(q => q.id === drag.id), dx = snap(p.x - drag.start.x, 0.25), dy = snap(p.y - drag.start.y, 0.25);
    if (!drag.moved && Math.hypot(p.x - drag.start.x, p.y - drag.start.y) * S.view.s < 3) return;
    drag.moved = true; f.r = [drag.orig[0] + dx, drag.orig[1] + dy, drag.orig[2] + dx, drag.orig[3] + dy]; liveRefresh(); return;
  }
  if (drag.kind === 'opening') {
    const op = S.plan.openings.find(q => q.id === drag.id), s = openingSeg(S.plan, op), len = s.edge.a1 - s.edge.a0;
    const d = (s.o === 'v' ? p.y - drag.start.y : p.x - drag.start.x);
    if (!drag.moved && Math.abs(d) * S.view.s < 3) return;
    drag.moved = true; op.at = Math.max(0, Math.min(len - op.w, snap(drag.at + d, 0.25))); liveRefresh(); return;
  }
});
function endPointer(e) {
  pointers.delete(e.pointerId);
  if (!drag) return;
  if (drag.kind === 'pinch') { if (pointers.size === 0) drag = null; return; }
  if (drag.kind === 'pan') cv.classList.remove('panning');
  else if (drag.moved) { pushHistory(drag.prev); setHint(''); refresh(); }
  drag = null;
}
cv.addEventListener('pointerup', endPointer);
cv.addEventListener('pointercancel', endPointer);
cv.addEventListener('pointerleave', () => { if (!drag && S.hover) { S.hover = null; renderOverlay(); } });
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('wheel', e => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)), e.clientX, e.clientY); }, { passive: false });
cv.addEventListener('dblclick', e => { if (S.mode === 'site') return; const r = hitRoom(toPlan(e)); if (r && S.tool === 'select') { select('room', r.id); showTab('sel'); const n = document.querySelector('#pane-sel input[data-f=name]'); if (n) { n.focus(); n.select(); } } });

function hover(p) {
  if (S.mode === 'site') { SE.hover(p); return; }
  let h = null;
  if (S.tool === 'door' || S.tool === 'window') h = placement(p, S.tool);
  else if (S.tool === 'open') h = sharedEdge(p);
  else {
    const hd = hitHandle(p);
    cv.style.cursor = hd ? ({ n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize' })[hd.k] : (hitOpening(p) || hitFurn(p) || hitRoom(p) ? 'move' : 'default');
    const r = !hd && hitRoom(p); if (r) h = { kind: 'hoverRoom', id: r.id };
  }
  const key = JSON.stringify(h && (h.seg || h.id));
  if (key !== S.hoverKey) { S.hoverKey = key; S.hover = h; renderOverlay(); }
}
function overlapHint(r) { const o = S.plan.rooms.find(q => q !== r && rectsOverlap(q.r, r.r)); return o ? `Overlaps ${o.name}` : ''; }
function setHint(t) { $('hint').textContent = t || ''; }

// ------------------------------------------------------------------ actions
function select(kind, id) { S.sel = id ? { kind, id } : null; renderOverlay(); renderPanels(); }
function setTool(t) {
  S.tool = t; S.hover = null; S.hoverKey = null;
  document.querySelectorAll('.tool[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  cv.setAttribute('class', 'tool-' + t); cv.style.cursor = '';
  setHint({ door: 'Click a wall to add a door. Esc to finish.', window: 'Click an outside wall to add a window. Esc to finish.', open: 'Click the wall between two rooms to open it up (no wall) or close it again.', select: '', image: 'Drag anywhere to move the ground image. Esc when done.', calib: 'Click the first of two points whose real distance you know.', draw: 'Click to outline the clearing; click the first point or press Enter to finish.' }[t] || '');
  renderOverlay();
}
function deleteSel() {
  if (S.mode === 'site') { SE.del(); return; }
  const it = findSel(); if (!it) return;
  const { kind, id } = S.sel;
  change(plan => {
    if (kind === 'room') {
      const r = plan.rooms.find(q => q.id === id);
      plan.rooms = plan.rooms.filter(q => q.id !== id);
      plan.openings = plan.openings.filter(o => o.room !== id);
      plan.open = plan.open.filter(p => p[0] !== id && p[1] !== id);
      plan.furn = plan.furn.filter(q => { const cx = (q.r[0] + q.r[2]) / 2, cy = (q.r[1] + q.r[3]) / 2; return !(cx >= r.r[0] && cx <= r.r[2] && cy >= r.r[1] && cy <= r.r[3]); });
    } else if (kind === 'opening') plan.openings = plan.openings.filter(o => o.id !== id);
    else plan.furn = plan.furn.filter(o => o.id !== id);
  }, false);
  toast('Deleted. Undo (Ctrl+Z) to bring it back.');
}
function freeSpot(w, d, prefer) {
  const ok = r => !S.plan.rooms.some(q => rectsOverlap(q.r, r));
  if (prefer && ok([prefer[0], prefer[1], prefer[0] + w, prefer[1] + d])) return prefer;
  if (!S.plan.rooms.length) return [0, 0];
  const [x0, y0, x1, y1] = S.model.bounds;
  for (let y = y0; y <= y1; y += 0.5) if (ok([x1, y, x1 + w, y + d])) return [x1, y];
  return [x1 + 2, y0];
}
function addRoom(type) {
  const t = ROOM_TYPES[type], b = rect();
  const cx = snap(S.view.x0 + b.width / 2 / S.view.s - t.w / 2), cy = snap(S.view.y0 + b.height / 2 / S.view.s - t.d / 2);
  const [x, y] = freeSpot(t.w, t.d, S.plan.rooms.length ? null : [cx, cy]);
  const id = nextId(S.plan, 'r');
  let name = t.label;
  if (type === 'bedroom') name = 'Bedroom ' + (S.plan.rooms.filter(r => r.type === 'bedroom').length + 2);
  else if (S.plan.rooms.some(r => r.name === name)) { let i = 2; while (S.plan.rooms.some(r => r.name === `${t.label} ${i}`)) i++; name = `${t.label} ${i}`; }
  change(plan => { const r = { id, type, name, r: [x, y, x + t.w, y + t.d], h: t.h, floor: t.floor }; if (t.cond === false) r.cond = false; plan.rooms.push(r); });
  S.sel = { kind: 'room', id }; setTool('select'); showTab('sel'); refresh();
  if (S.plan.rooms.length === 1) fitView(); else ensureVisible([x, y, x + t.w, y + t.d]);
  closeDrawers();
}
function addFurniture(kind) {
  const c = FURNITURE[kind], it = findSel();
  let room = it && S.sel.kind === 'room' ? it : (it && S.sel.kind === 'furn' ? hitRoom({ x: (it.r[0] + it.r[2]) / 2, y: (it.r[1] + it.r[3]) / 2 }) : null);
  let cx, cy;
  if (room) { cx = (room.r[0] + room.r[2]) / 2; cy = (room.r[1] + room.r[3]) / 2; }
  else { const b = rect(); cx = S.view.x0 + b.width / 2 / S.view.s; cy = S.view.y0 + b.height / 2 / S.view.s; }
  const x0 = snap(cx - c.w / 2, 0.25), y0 = snap(cy - c.d / 2, 0.25), id = nextId(S.plan, 'f');
  change(plan => plan.furn.push({ id, kind, type: c.type, r: [x0, y0, x0 + c.w, y0 + c.d], d: c.dir || 'S', opt: { ...(c.opt || {}) } }));
  S.sel = { kind: 'furn', id }; setTool('select'); showTab('sel'); refresh(); closeDrawers();
}
function rotateFurn(f) {
  const cx = (f.r[0] + f.r[2]) / 2, cy = (f.r[1] + f.r[3]) / 2, w = f.r[2] - f.r[0], d = f.r[3] - f.r[1];
  f.r = [snap(cx - d / 2, 0.25), snap(cy - w / 2, 0.25), 0, 0]; f.r[2] = r3(f.r[0] + d); f.r[3] = r3(f.r[1] + w);
  f.d = { N: 'E', E: 'S', S: 'W', W: 'N' }[f.d] || 'S';
}
function duplicateSel() {
  const it = findSel(); if (!it) return;
  if (S.sel.kind === 'room') {
    const w = it.r[2] - it.r[0], d = it.r[3] - it.r[1], [x, y] = freeSpot(w, d, [it.r[2], it.r[1]]), id = nextId(S.plan, 'r');
    change(plan => plan.rooms.push({ ...clonePlan(it), id, name: it.name + ' copy', r: [x, y, x + w, y + d] }));
    S.sel = { kind: 'room', id }; refresh(); ensureVisible([x, y, x + w, y + d]);
  } else if (S.sel.kind === 'furn') {
    const id = nextId(S.plan, 'f');
    change(plan => plan.furn.push({ ...clonePlan(it), id, r: it.r.map((v, i) => r3(v + (i % 2 ? 0 : 1))) }));
    S.sel = { kind: 'furn', id }; refresh();
  }
}
function nudge(dx, dy) {
  if (S.mode === 'site') { SE.nudge(dx, dy); return; }
  const it = findSel(); if (!it) return;
  change(plan => {
    if (S.sel.kind === 'room') {
      for (const q of plan.furn) { const cx = (q.r[0] + q.r[2]) / 2, cy = (q.r[1] + q.r[3]) / 2; if (cx >= it.r[0] && cx <= it.r[2] && cy >= it.r[1] && cy <= it.r[3]) q.r = [q.r[0] + dx, q.r[1] + dy, q.r[2] + dx, q.r[3] + dy]; }
      it.r = [it.r[0] + dx, it.r[1] + dy, it.r[2] + dx, it.r[3] + dy];
    } else if (S.sel.kind === 'furn') it.r = [it.r[0] + dx / 2, it.r[1] + dy / 2, it.r[2] + dx / 2, it.r[3] + dy / 2].map(r3);
    else { const s = openingSeg(plan, it), len = s.edge.a1 - s.edge.a0; it.at = Math.max(0, Math.min(len - it.w, it.at + (s.o === 'v' ? dy : dx) / 2)); }
  });
}

// ------------------------------------------------------------------ panels
function showTab(t) {
  S.tab = t;
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  for (const k of ['sel', 'rooms', 'cost', 'checks']) $('pane-' + k).hidden = k !== t;
}
function renderPanels() { renderSel(); renderRooms(); renderCost(); renderChecks(); renderStatus(); }
const field = (label, input, unit = '') => `<div class="field"><label>${label}</label><div class="row">${input}${unit ? `<span class="unit">${unit}</span>` : ''}</div></div>`;
const numIn = (f, v, step, min, max) => `<input type="number" data-f="${f}" value="${r3(v)}" step="${step}" min="${min}"${max !== undefined ? ` max="${max}"` : ''}>`;
const opts = (obj, cur) => Object.entries(obj).map(([k, v]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${esc(typeof v === 'string' ? v : v.label)}</option>`).join('');
const inch = v => Math.round(v * 12 * 10) / 10;

function renderSel() {
  if (S.mode === 'site') { SE.panel($('pane-sel')); return; }
  const el = $('pane-sel'), it = findSel();
  if (!it) {
    el.innerHTML = `<h2>${S.plan.rooms.length ? 'Nothing selected' : 'Welcome'}</h2>
      <p class="note">Click a room, door, window or piece of furniture to edit it. Drag rooms to move them and drag the square handles to resize. Everything snaps to a 6-inch grid; sizes are to wall centrelines.</p>
      <ul class="help-list">
        <li><b>Add a room</b> from the list on the left.</li>
        <li><b>Door</b> / <b>Window</b> tool: click a wall.</li>
        <li><b>Open wall</b> tool: click between two rooms to remove the wall.</li>
        <li>Pan: drag empty space. Zoom: mouse wheel or pinch.</li>
        <li><kbd>Del</kbd> delete, <kbd>Ctrl</kbd>+<kbd>D</kbd> duplicate, <kbd>R</kbd> rotate furniture, arrows nudge, <kbd>Ctrl</kbd>+<kbd>Z</kbd> undo.</li>
      </ul>
      <hr class="divider"><p class="note">Your plan saves automatically in this browser only. Use <b>Save file</b> to keep a copy or move it to another device.</p>`;
    return;
  }
  const k = S.sel.kind;
  if (k === 'room') {
    const w = it.r[2] - it.r[0], d = it.r[3] - it.r[1], nb = neighbours(S.plan, it);
    const nOps = S.plan.openings.filter(o => o.room === it.id);
    el.innerHTML = `<h2>${esc(it.name)}</h2><p class="note">${esc(ROOM_TYPES[it.type].label)} · ${fmtArea(w * d, S.units)}</p>
      ${field('Name', `<input type="text" data-f="name" value="${esc(it.name)}" maxlength="60">`)}
      ${field('Type', `<select data-f="type">${opts(ROOM_TYPES, it.type)}</select>`)}
      ${field('Width (E-W)', numIn('w', w, 0.5, MIN_ROOM), `ft · ${fmtLen(w, S.units)}`)}
      ${field('Depth (N-S)', numIn('d', d, 0.5, MIN_ROOM), `ft · ${fmtLen(d, S.units)}`)}
      ${field('Ceiling', numIn('h', it.h, 0.5, 7, 20), `ft · ${fmtLen(it.h, S.units)}`)}
      ${field('Floor', `<select data-f="floor">${opts(FLOORS, it.floor)}</select>`)}
      ${field('Heated', `<label class="chip${it.cond !== false ? ' on' : ''}"><input type="checkbox" data-f="cond"${it.cond !== false ? ' checked' : ''}> Living space</label>`)}
      <hr class="divider"><h3>Open to (no wall)</h3>
      ${nb.length ? `<div class="chips">${nb.map(q => `<label class="chip${isOpenPair(S.plan, it.id, q.id) ? ' on' : ''}"><input type="checkbox" data-open="${esc(q.id)}"${isOpenPair(S.plan, it.id, q.id) ? ' checked' : ''}> ${esc(q.name)}</label>`).join('')}</div>` : '<p class="note">No touching rooms yet. Place another room against this one to share a wall.</p>'}
      <p class="note">${nOps.filter(o => o.kind === 'door').length} door(s), ${nOps.filter(o => o.kind === 'window').length} window(s) placed from this room.</p>
      <div class="btn-row"><button data-act="dup">Duplicate</button><button data-act="del" class="danger">Delete room</button></div>`;
  } else if (k === 'opening') {
    const s = openingSeg(S.plan, it), room = S.plan.rooms.find(r => r.id === it.room), len = s ? s.edge.a1 - s.edge.a0 : 0;
    const isDoor = it.kind === 'door';
    el.innerHTML = `<h2>${isDoor ? esc(DOOR_TYPES[it.type]) : 'Window'}</h2><p class="note">On the ${({ N: 'north', S: 'south', E: 'east', W: 'west' })[it.side]} wall of ${esc(room.name)}. Drag it along the wall to move it.</p>
      ${isDoor ? field('Type', `<select data-f="otype">${opts(DOOR_TYPES, it.type)}</select>`) : ''}
      ${field('Width', numIn('ow', inch(it.w), 1, 12, Math.round(len * 12)), `in · ${ftin(it.w)}`)}
      ${!isDoor ? field('Sill height', numIn('sill', inch(it.sill), 1, 0, 120), `in · ${ftin(it.sill)}`) : ''}
      ${field('Head height', numIn('head', inch(it.head), 1, 24, Math.round(room.h * 12)), `in · ${ftin(it.head)}`)}
      ${field('From corner', numIn('at', it.at, 0.25, 0, r3(len - it.w)), `ft · wall is ${ftin(len)}`)}
      ${isDoor && ['door', 'entry', 'double'].includes(it.type) ? `<div class="btn-row"><button data-act="swing">Swing ${it.swing === 'in' ? 'out' : 'in'}</button>${it.type !== 'double' ? '<button data-act="hinge">Flip hinge side</button>' : ''}</div>` : ''}
      <div class="btn-row"><button data-act="del" class="danger">Delete ${isDoor ? 'door' : 'window'}</button></div>`;
  } else {
    const c = FURNITURE[it.kind] || { label: it.type }, w = it.r[2] - it.r[0], d = it.r[3] - it.r[1];
    el.innerHTML = `<h2>${esc(c.label)}</h2><p class="note">Drag to move. Furniture is for scale and the 3D view; it is not checked for fit.</p>
      ${field('Width (E-W)', numIn('fw', w, 0.25, 0.5, 40), `ft · ${ftin(w)}`)}
      ${field('Depth (N-S)', numIn('fd', d, 0.25, 0.5, 40), `ft · ${ftin(d)}`)}
      ${it.type === 'dining' ? field('Seats', numIn('seats', it.opt.seats || 6, 2, 2, 16)) : ''}
      ${DIRECTED.has(it.type) ? field('Faces', `<select data-f="dir">${opts({ N: 'North (up)', E: 'East (right)', S: 'South (down)', W: 'West (left)' }, it.d)}</select>`) : ''}
      <div class="btn-row"><button data-act="rot">Rotate 90°</button><button data-act="dup">Duplicate</button><button data-act="del" class="danger">Delete</button></div>`;
  }
}
// property edits (delegated)
$('pane-sel').addEventListener('change', e => {
  if (S.mode === 'site') { SE.panelChange(e.target); return; }
  const t = e.target, it = findSel(); if (!it) return;
  const f = t.dataset.f, v = t.type === 'number' ? parseFloat(t.value) : t.value;
  if (t.dataset.open) { const other = t.dataset.open; change(plan => { const i = plan.open.findIndex(q => (q[0] === it.id && q[1] === other) || (q[1] === it.id && q[0] === other)); if (t.checked && i < 0) plan.open.push([it.id, other]); if (!t.checked && i >= 0) plan.open.splice(i, 1); }); return; }
  if (t.type === 'number' && !isFinite(v)) { renderSel(); return; }
  change(() => {
    switch (f) {
      case 'name': it.name = String(v).trim().slice(0, 60) || ROOM_TYPES[it.type].label; break;
      case 'type': { const old = ROOM_TYPES[it.type]; if (it.name === old.label) it.name = ROOM_TYPES[v].label; it.type = v; if (ROOM_TYPES[v].cond === false) it.cond = false; else if (old.cond === false) delete it.cond; if (it.floor === old.floor) it.floor = ROOM_TYPES[v].floor; break; }
      case 'w': it.r[2] = it.r[0] + Math.max(MIN_ROOM, snap(v)); break;
      case 'd': it.r[3] = it.r[1] + Math.max(MIN_ROOM, snap(v)); break;
      case 'h': it.h = Math.max(7, Math.min(20, snap(v))); break;
      case 'floor': it.floor = v; break;
      case 'cond': if (t.checked) delete it.cond; else it.cond = false; break;
      case 'otype': { it.type = v; if (v === 'garage') it.w = Math.max(it.w, 8); if (v === 'slider') it.w = Math.max(it.w, 5); if (v === 'double') it.w = Math.max(it.w, 5); break; }
      case 'ow': { const s = openingSeg(S.plan, it), len = s.edge.a1 - s.edge.a0; it.w = Math.max(1, Math.min(len, v / 12)); it.at = Math.max(0, Math.min(it.at, len - it.w)); break; }
      case 'sill': it.sill = Math.max(0, v / 12); if (it.head < it.sill + 1) it.head = it.sill + 1; break;
      case 'head': it.head = Math.max(2, v / 12); if (it.kind === 'window' && it.sill > it.head - 1) it.sill = Math.max(0, it.head - 1); break;
      case 'at': { const s = openingSeg(S.plan, it), len = s.edge.a1 - s.edge.a0; it.at = Math.max(0, Math.min(len - it.w, v)); break; }
      case 'fw': it.r[2] = r3(it.r[0] + Math.max(0.5, v)); break;
      case 'fd': it.r[3] = r3(it.r[1] + Math.max(0.5, v)); break;
      case 'seats': it.opt.seats = Math.max(2, Math.min(16, Math.round(v / 2) * 2)); break;
      case 'dir': it.d = v; break;
    }
  });
});
$('pane-sel').addEventListener('click', e => {
  if (S.mode === 'site') { const a = e.target.closest('[data-sa]'); if (a) SE.panelClick(a); return; }
  const a = e.target.closest('[data-act]'); if (!a) return; const it = findSel(); if (!it) return;
  const act = a.dataset.act;
  if (act === 'del') deleteSel();
  else if (act === 'dup') duplicateSel();
  else if (act === 'rot') change(() => rotateFurn(it));
  else if (act === 'swing') change(() => { it.swing = it.swing === 'in' ? 'out' : 'in'; });
  else if (act === 'hinge') change(() => { it.hinge = it.hinge === 'a' ? 'b' : 'a'; });
});

function renderRooms() {
  const m = S.model, rooms = S.plan.rooms;
  const beds = rooms.filter(r => r.type === 'bedroom' || r.type === 'primary').length, baths = rooms.filter(r => r.type === 'bath' || r.type === 'ensuite').length, powders = rooms.filter(r => r.type === 'powder').length;
  $('pane-rooms').innerHTML = `<div class="totals"><div class="muted small">Heated living area</div><div class="big">${fmtArea(m.living, S.units)}</div>
    <div class="kv"><span>Garage / unheated</span><b>${fmtArea(m.garageA, S.units)}</b></div>
    <div class="kv"><span>Bedrooms / baths</span><b>${beds} / ${baths}${powders ? ` + ${powders} powder` : ''}</b></div>
    ${rooms.length ? `<div class="kv"><span>Overall size</span><b>${fmtLen(m.bounds[2] - m.bounds[0], S.units)} x ${fmtLen(m.bounds[3] - m.bounds[1], S.units)}</b></div>` : ''}</div>
    ${rooms.length ? `<ul class="room-list">${rooms.map(r => { const w = r.r[2] - r.r[0], d = r.r[3] - r.r[1]; return `<li data-id="${esc(r.id)}" class="${S.sel && S.sel.id === r.id ? 'on' : ''}"><i style="background:${GROUP_FILL[ROOM_TYPES[r.type].group]}"></i><span>${esc(r.name)}<br><span class="dim">${fmtLen(w, S.units)} x ${fmtLen(d, S.units)}${r.cond === false ? ' · unheated' : ''}</span></span><b>${fmtAreaShort(w * d, S.units)}</b></li>`; }).join('')}</ul>` : '<p class="note">No rooms yet.</p>'}
    <p class="note">Areas are measured to wall centrelines, the usual way for early planning. Finished floor area is a little smaller.</p>`;
}
$('pane-rooms').addEventListener('click', e => { const li = e.target.closest('li[data-id]'); if (!li) return; select('room', li.dataset.id); const r = S.plan.rooms.find(q => q.id === li.dataset.id); ensureVisible(r.r); showTab('sel'); });

function renderCost() {
  const c = S.plan.cost, e = estimate(S.model, c);
  $('pane-cost').innerHTML = `<h2>Rough build cost</h2><p class="note">A planning guide with editable assumptions, not a quote. Rates are in Canadian dollars per square foot of area to wall centrelines. <b>Land is not included.</b></p>
    <h3 style="margin-top:12px">Finish level</h3>
    <div class="seg" role="radiogroup">${Object.entries(TIERS).map(([k, v]) => `<button data-tier="${k}" class="${c.tier === k ? 'on' : ''}" role="radio" aria-checked="${c.tier === k}">${v}</button>`).join('')}</div>
    <div class="cost-out"><div class="small">All-in estimate (${TIERS[c.tier].toLowerCase()})</div><div class="big">${fmtMoney(e.low)} – ${fmtMoney(e.high)}</div>
      <div class="kv"><span>Middle of range</span><b>${fmtMoney(e.allIn)}</b></div><div class="kv"><span>All-in per heated sq ft</span><b>${fmtMoney(e.perSf)}</b></div></div>
    <div class="kv"><span>Main floor ${Math.round(S.model.living).toLocaleString('en-CA')} sf × ${fmtMoney(e.rate)}</span><b>${fmtMoney(e.mainHard)}</b></div>
    <div class="kv"><span>Garage ${Math.round(S.model.garageA).toLocaleString('en-CA')} sf × ${fmtMoney(c.garageRate)}</span><b>${fmtMoney(e.garageHard)}</b></div>
    <div class="kv"><span>Hard cost</span><b>${fmtMoney(e.hard)}</b></div>
    <div class="kv"><span>× soft-cost multiplier ${c.soft}</span><b>${fmtMoney(e.allIn)}</b></div>
    <div class="kv"><span>Range ±25%</span><b>${fmtMoney(e.low)} – ${fmtMoney(e.high)}</b></div>
    <hr class="divider"><h3>Assumptions (edit me)</h3>
    ${field('Mid-range', numIn('rate-mid', c.rates.mid, 5, 0), '$/sf')}
    ${field('High-end', numIn('rate-high', c.rates.high, 5, 0), '$/sf')}
    ${field('Luxury', numIn('rate-luxury', c.rates.luxury, 5, 0), '$/sf')}
    ${field('Garage', numIn('garage', c.garageRate, 5, 0), '$/sf')}
    ${field('Soft costs ×', numIn('soft', c.soft, 0.05, 1, 5), '')}
    <p class="note">The soft-cost multiplier covers design, engineering, permits, contingency and tax on top of construction. Rates vary a lot by region, site, foundation, design complexity and market; get real quotes before you rely on any number.</p>
    ${SE.costHtml(numIn, field)}
    <div class="btn-row"><button data-act="cost-reset">Reset to defaults</button></div>`;
}
$('pane-cost').addEventListener('click', e => {
  const t = e.target.closest('[data-tier]'); if (t) change(plan => { plan.cost.tier = t.dataset.tier; });
  if (e.target.closest('[data-act=cost-reset]')) change(plan => { plan.cost = clonePlan(DEFAULT_COST); });
});
$('pane-cost').addEventListener('change', e => {
  const f = e.target.dataset.f;
  if (f === 'site-on') { change(plan => { plan.cost.site.on = e.target.checked; }); return; }
  const v = parseFloat(e.target.value); if (!f || !isFinite(v)) { renderCost(); return; }
  if (f.startsWith('site-')) { change(plan => { plan.cost.site[f.slice(5)] = Math.max(0, v); }); return; }
  change(plan => { if (f.startsWith('rate-')) plan.cost.rates[f.slice(5)] = Math.max(0, v); else if (f === 'garage') plan.cost.garageRate = Math.max(0, v); else if (f === 'soft') plan.cost.soft = Math.max(1, Math.min(5, v)); });
});

function renderChecks() {
  const list = S.checks, errs = list.filter(c => c.level === 'error').length, warns = list.filter(c => c.level === 'warn').length;
  const b = $('checkBadge'); b.textContent = errs + warns || ''; b.className = 'badge' + (errs ? ' err' : warns ? ' warn' : '');
  $('pane-checks').innerHTML = `<h2>Plan checks</h2><p class="note">Plain-language rules of thumb to catch slips. They do <b>not</b> confirm building-code compliance; a designer, architect or building official must review real plans.</p>
    <div style="margin-top:10px">${list.length ? list.map(c => `<div class="check ${c.level}"${c.rooms && c.rooms.length ? ` data-rooms="${esc(c.rooms.join(','))}"` : ''}${c.openings && c.openings.length ? ` data-op="${esc(c.openings[0])}"` : ''}${c.site && c.site.length ? ` data-site="${esc(c.site.join(','))}"` : ''}${SITE_CODES.has(c.code) ? ` data-code="${esc(c.code)}" data-rooms="${esc((c.rooms || []).join(','))}"` : ''}><span class="ic">${c.level === 'error' ? '!' : c.level === 'warn' ? '!' : 'i'}</span><span>${esc(c.msg)}</span></div>`).join('') : '<p class="note">Nothing to flag.</p>'}</div>
    ${!errs && !warns && S.plan.rooms.length ? '<p class="note">No warnings. That only means none of these simple checks fired.</p>' : ''}`;
}
$('pane-checks').addEventListener('click', e => {
  const c = e.target.closest('.check'); if (!c) return;
  if (c.dataset.code) { if (c.dataset.code === 'lot' || c.dataset.code === 'coverage' || c.dataset.code === 'no-envelope' || c.dataset.code === 'no-driveway') { setMode('site'); S.siteSel = { kind: 'lot' }; renderPanels(); showTab('sel'); return; } setMode('site'); SE.selectFromCheck({ site: (c.dataset.site || '').split(',').filter(Boolean) }); renderPanels(); return; }
  if (S.mode === 'site') setMode('house');
  const ids = (c.dataset.rooms || '').split(',').filter(Boolean);
  if (c.dataset.op && S.plan.openings.some(o => o.id === c.dataset.op)) S.sel = { kind: 'opening', id: c.dataset.op };
  else if (ids.length) S.sel = { kind: 'room', id: ids[0] };
  if (ids.length) {
    const rs = S.plan.rooms.filter(r => ids.includes(r.id));
    const bb = [Math.min(...rs.map(r => r.r[0])), Math.min(...rs.map(r => r.r[1])), Math.max(...rs.map(r => r.r[2])), Math.max(...rs.map(r => r.r[3]))];
    ensureVisible(bb); S.flash = ids; S.flashUntil = performance.now() + 1600;
    renderOverlay(); setTimeout(renderOverlay, 1650);
  }
  renderSel(); renderStatus();
});

function renderStatus() {
  const m = S.model, errs = S.checks.filter(c => c.level === 'error').length;
  const saveMsg = S.saved === false ? 'Not saved (browser storage blocked or full) - use Save file' : S.saved === 'no-image' ? 'Autosaved without the ground image (too big) - use Save file' : 'Autosaved in this browser';
  if (S.mode === 'site') { const sm = siteMetrics(S.plan, m); $('status').innerHTML = `<span>Lot <b>${fmtLand(sm.lotArea, S.units)}</b></span><span>Coverage <b>${sm.coverage.toFixed(1)}%</b></span>${sm.cleared ? `<span>Cleared <b>${fmtLand(sm.cleared, S.units)}</b></span>` : ''}<span class="muted">${saveMsg}</span><span class="disc">Concept only - not for construction or permit</span>`; return; }
  $('status').innerHTML = `<span>Heated <b>${fmtArea(m.living, S.units)}</b></span>${m.garageA ? `<span>Garage <b>${fmtArea(m.garageA, S.units)}</b></span>` : ''}<span>${S.plan.rooms.length} rooms</span>
    ${errs ? `<span class="pill" data-go="checks">${errs} problem${errs > 1 ? 's' : ''}</span>` : ''}<span class="muted">${saveMsg}</span><span class="disc">Concept only - not for construction or permit</span>`;
}
$('status').addEventListener('click', e => { if (e.target.closest('[data-go=checks]')) { showTab('checks'); openRight(); } });

// ------------------------------------------------------------------ palettes, dialogs, top bar
function buildPalettes() {
  $('roomPresets').innerHTML = Object.entries(ROOM_TYPES).map(([k, t]) => `<button data-room="${k}" title="${esc(t.label)} ${t.w}' x ${t.d}'"><i style="background:${GROUP_FILL[t.group]}"></i>${esc(t.label)}</button>`).join('');
  $('furnPalette').innerHTML = Object.entries(FURNITURE).map(([k, f]) => `<button data-furn="${k}">${esc(f.label)}</button>`).join('');
  $('roomPresets').addEventListener('click', e => { const b = e.target.closest('[data-room]'); if (b) addRoom(b.dataset.room); });
  $('furnPalette').addEventListener('click', e => { const b = e.target.closest('[data-furn]'); if (b) addFurniture(b.dataset.furn); });
  $('sitePalette').innerHTML = SITE_PALETTE.map(([k, l]) => `<button data-siteadd="${k}">${esc(l)}</button>`).join('');
  $('sitePalette').addEventListener('click', e => { const b = e.target.closest('[data-siteadd]'); if (b) SE.add(b.dataset.siteadd); });
  $('drawClear').onclick = () => { if (S.mode !== 'site') setMode('site'); S.draw = { pts: [] }; setTool('draw'); closeDrawers(); };
  const thumb = p => { const m = computeModel(p), [x0, y0, x1, y1] = m.bounds; return `<svg viewBox="${x0 - 2} ${y0 - 2} ${x1 - x0 + 4} ${y1 - y0 + 4}" font-family="Arial, sans-serif">${planBody(p, m, { labels: false })}</svg>`; };
  $('tplGrid').innerHTML = Object.entries(TEMPLATES).map(([k, t]) => { const p = t.make(), m = computeModel(p); return `<button class="tpl" value="${k}">${thumb(p)}<b>${esc(t.title)}</b><span>${fmtArea(m.living, 'imperial')}${m.garageA ? ' + garage' : ''} · ${esc(t.blurb)}</span></button>`; }).join('')
    + `<button class="tpl" value="blank"><svg viewBox="0 0 40 24"><rect x="1" y="1" width="38" height="22" fill="none" stroke="#bbb" stroke-dasharray="1 1" stroke-width=".3"/></svg><b>Blank plan</b><span>Start from nothing and add rooms yourself.</span></button>`;
}
function bindUi() {
  document.querySelectorAll('.tool[data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));
  document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
  $('zIn').onclick = () => zoomAt(1.25); $('zOut').onclick = () => zoomAt(0.8); $('zFit').onclick = fitView;
  $('bUndo').onclick = undo; $('bRedo').onclick = redo;
  const dlg = $('dlgTemplates');
  $('bNew').onclick = () => dlg.showModal(); $('emptyTemplates').onclick = () => dlg.showModal();
  dlg.addEventListener('close', () => {
    const v = dlg.returnValue; dlg.returnValue = '';
    if (v === 'blank') replacePlan(emptyPlan(), 'Started a blank plan. Undo brings back the previous one.');
    else if (TEMPLATES[v]) replacePlan(TEMPLATES[v].make(), `Loaded "${TEMPLATES[v].title}". Undo brings back the previous plan.`);
  });
  $('bOpen').onclick = () => $('fileIn').click();
  $('fileIn').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { if (f.size > 5e6) throw new Error('That file is too large to be a plan.'); const p = normalizePlan(JSON.parse(await f.text())); replacePlan(p, `Opened "${p.meta.title}".`); }
    catch (err) { toast('Could not open that file: ' + (err instanceof SyntaxError ? 'it is not valid JSON.' : err.message), true); }
  };
  $('bSave').onclick = () => { exportPlan('json', S.plan); toast('Saved a .json copy to your downloads.'); };
  $('title').addEventListener('change', e => change(plan => { plan.meta.title = e.target.value.trim().slice(0, 120) || 'Untitled plan'; }));
  $('title').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
  const unitsBtn = () => { $('bUnits').textContent = S.units === 'metric' ? 'Metric' : 'ft-in'; };
  unitsBtn();
  $('bUnits').onclick = () => { S.units = S.units === 'metric' ? 'imperial' : 'metric'; setUnits(S.units); unitsBtn(); renderCanvas(); renderPanels(); };
  const menu = $('exportMenu');
  $('bExport').onclick = e => { e.stopPropagation(); menu.classList.toggle('open'); $('bExport').setAttribute('aria-expanded', menu.classList.contains('open')); };
  document.addEventListener('click', () => menu.classList.remove('open'));
  menu.querySelectorAll('[data-export]').forEach(b => b.onclick = async () => {
    menu.classList.remove('open');
    if (!S.plan.rooms.length && !b.dataset.export.startsWith('site')) { toast('Add some rooms first.', true); return; }
    try { S.saved = saveAutosave(S.plan); await exportPlan(b.dataset.export, S.plan, S.units); if (b.dataset.export !== 'print') toast('Export ready in your downloads.'); }
    catch (err) { toast(err.message, true); }
  });
  $('bWalk').addEventListener('click', e => { if (!S.plan.rooms.length) { e.preventDefault(); toast('Add some rooms first.', true); return; } S.saved = saveAutosave(S.plan); });
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => showTab(b.dataset.tab));
  $('tLeft').onclick = () => { $('left').classList.toggle('open'); $('right').classList.remove('open'); };
  $('tRight').onclick = () => { $('right').classList.toggle('open'); $('left').classList.remove('open'); };
  addEventListener('resize', () => renderCanvas());
  addEventListener('keydown', onKey);
  addEventListener('keyup', e => { if (e.code === 'Space') { spaceDown = false; cv.classList.remove('panning'); } });
  addEventListener('beforeunload', () => saveAutosave(S.plan));
}
// House / Site mode switch
function setMode(m) {
  if (S.mode === m) return;
  S.mode = m; S.sel = null; S.siteSel = null; S.vert = null; S.calib = null; S.draw = null; S.hover = null;
  document.body.dataset.mode = m;
  document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  setTool('select'); renderPanels(); fitView();
}
function closeDrawers() { $('left').classList.remove('open'); }
function openRight() { if (matchMedia('(max-width: 960px)').matches) $('right').classList.add('open'); }
function onKey(e) {
  const tag = e.target && e.target.tagName;
  if (/INPUT|SELECT|TEXTAREA/.test(tag) || (e.target && e.target.isContentEditable) || $('dlgTemplates').open) return;
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && k === 'y') { e.preventDefault(); redo(); return; }
  if (mod && k === 'd') { e.preventDefault(); if (S.mode === 'site') { const b = document.querySelector('#pane-sel [data-sa=dup]'); if (b) b.click(); } else duplicateSel(); return; }
  if (mod && k === 's') { e.preventDefault(); $('bSave').click(); return; }
  if (mod) return;
  if (e.code === 'Space') { spaceDown = true; e.preventDefault(); return; }
  if (S.mode === 'site' && SE.key(e, k)) { e.preventDefault(); return; }
  if (k === 'delete' || k === 'backspace') { e.preventDefault(); deleteSel(); return; }
  if (k === 'escape') { if (S.tool !== 'select') setTool('select'); else if (S.mode === 'site') { S.siteSel = null; S.vert = null; renderOverlay(); renderPanels(); } else select(null); return; }
  if (k === 'v') setTool('select'); else if (S.mode === 'site') { if (k === 'f') fitView(); }
  else if (k === 'd') setTool('door'); else if (k === 'w') setTool('window'); else if (k === 'o') setTool('open'); else if (k === 'f') fitView();
  else if (k === 'r') { const it = findSel(); if (it && S.sel.kind === 'furn') change(() => rotateFurn(it)); }
  else if (k.startsWith('arrow')) { e.preventDefault(); const d = 0.5; nudge(k === 'arrowleft' ? -d : k === 'arrowright' ? d : 0, k === 'arrowup' ? -d : k === 'arrowdown' ? d : 0); }
}
let toastT = 0;
function toast(msg, err) { const t = $('toast'); t.textContent = msg; t.className = 'toast show' + (err ? ' err' : ''); clearTimeout(toastT); toastT = setTimeout(() => t.className = 'toast', err ? 4200 : 2800); }

init();
window.__everhall = { S, refresh, select, setTool, setMode, addRoom, addFurniture, fitView, undo, redo, change, SE };
