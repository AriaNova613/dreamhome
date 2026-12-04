// SVG floor-plan writer (ported from the original build script). Pure string output, no DOM.
// planBody() draws floors, furniture, walls, openings and labels in plan feet; the editor reuses it live.
// planSvg() wraps it with dimensions, north arrow, scale bar and title block for export.
import { wrect } from './model.js';
import { ROOM_TYPES, GROUP_FILL } from './presets.js';
import { ftin, fmtLen, fmtAreaShort, fmtArea } from './units.js';

export const DISCLAIMER = 'CONCEPT ONLY - NOT FOR CONSTRUCTION OR PERMIT';
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n2 = v => +(+v).toFixed(3);

export function chairs(x0, y0, x1, y1, seats = 6) {
  const out = [], long = (y1 - y0) >= (x1 - x0), L = long ? y1 - y0 : x1 - x0, per = Math.max(0, Math.floor((seats - 2) / 2)), c = 1.6;
  for (let i = 0; i < per; i++) {
    const t = (long ? y0 : x0) + L * (i + 0.5) / per - c / 2;
    if (long) { out.push([x0 - c - 0.15, t, x0 - 0.15, t + c, 'E']); out.push([x1 + 0.15, t, x1 + c + 0.15, t + c, 'W']); }
    else { out.push([t, y0 - c - 0.15, t + c, y0 - 0.15, 'S']); out.push([t, y1 + 0.15, t + c, y1 + c + 0.15, 'N']); }
  }
  const mx = (x0 + x1) / 2 - c / 2, my = (y0 + y1) / 2 - c / 2;
  if (long) { out.push([mx, y0 - c - 0.15, mx + c, y0 - 0.15, 'S']); out.push([mx, y1 + 0.15, mx + c, y1 + c + 0.15, 'N']); }
  else { out.push([x0 - c - 0.15, my, x0 - 0.15, my + c, 'E']); out.push([x1 + 0.15, my, x1 + c + 0.15, my + c, 'W']); }
  return out;
}

export function planBody(plan, model, opts = {}) {
  const units = opts.units || 'imperial', colour = opts.colour !== false;
  const s = [];
  const R = (x0, y0, x1, y1, attr) => s.push(`<rect x="${n2(x0)}" y="${n2(y0)}" width="${n2(x1 - x0)}" height="${n2(y1 - y0)}" ${attr}/>`);
  const L = (x0, y0, x1, y1, attr) => s.push(`<line x1="${n2(x0)}" y1="${n2(y0)}" x2="${n2(x1)}" y2="${n2(y1)}" ${attr}/>`);
  const T = (txt, x, y, size, attr = '') => s.push(`<text x="${n2(x)}" y="${n2(y)}" font-size="${n2(size)}" ${attr}>${esc(txt)}</text>`);
  const rooms = plan.rooms;
  // floors
  for (const r of rooms) {
    const g = (ROOM_TYPES[r.type] || ROOM_TYPES.den).group;
    const fill = colour ? GROUP_FILL[g] : (r.cond === false ? '#f4f4f2' : (r.floor === 'tile' ? '#f1f5f7' : '#fff'));
    R(r.r[0], r.r[1], r.r[2], r.r[3], `fill="${fill}" data-room="${esc(r.id)}"`);
  }
  // furniture
  if (opts.furniture !== false) {
    const FS = 'fill="none" stroke="#9a9a9a" stroke-width="0.07"', FF = 'fill="#ececea" stroke="#9a9a9a" stroke-width="0.07"';
    for (const [type, x0, y0, x1, y1, o = {}] of model.E.furn) {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = x1 - x0, d = y1 - y0;
      switch (type) {
        case 'rug': R(x0, y0, x1, y1, 'fill="none" stroke="#bbb" stroke-width="0.06" stroke-dasharray="0.4 0.3"'); break;
        case 'bed': {
          R(x0, y0, x1, y1, FS + ' rx="0.25"'); const p = Math.min(1.6, Math.max(w, d) * 0.24);
          if (o.d === 'W') { R(x1 - p, y0 + 0.3, x1 - 0.3, cy - 0.15, FS); R(x1 - p, cy + 0.15, x1 - 0.3, y1 - 0.3, FS); L(x1 - p - 0.5, y0, x1 - p - 0.5, y1, FS); }
          if (o.d === 'E') { R(x0 + 0.3, y0 + 0.3, x0 + p, cy - 0.15, FS); R(x0 + 0.3, cy + 0.15, x0 + p, y1 - 0.3, FS); L(x0 + p + 0.5, y0, x0 + p + 0.5, y1, FS); }
          if (o.d === 'S') { R(x0 + 0.3, y0 + 0.3, cx - 0.15, y0 + p, FS); R(cx + 0.15, y0 + 0.3, x1 - 0.3, y0 + p, FS); L(x0, y0 + p + 0.5, x1, y0 + p + 0.5, FS); }
          if (o.d === 'N') { R(x0 + 0.3, y1 - p, cx - 0.15, y1 - 0.3, FS); R(cx + 0.15, y1 - p, x1 - 0.3, y1 - 0.3, FS); L(x0, y1 - p - 0.5, x1, y1 - p - 0.5, FS); }
          break;
        }
        case 'toilet': {
          const tk = 0.7;
          if (o.d === 'E') { R(x0, y0, x0 + tk, y1, FS); s.push(`<ellipse cx="${n2(x0 + tk + (w - tk) / 2)}" cy="${n2(cy)}" rx="${n2((w - tk) / 2)}" ry="${n2(d / 2 - 0.1)}" ${FS}/>`); }
          else if (o.d === 'W') { R(x1 - tk, y0, x1, y1, FS); s.push(`<ellipse cx="${n2(x0 + (w - tk) / 2)}" cy="${n2(cy)}" rx="${n2((w - tk) / 2)}" ry="${n2(d / 2 - 0.1)}" ${FS}/>`); }
          else if (o.d === 'S') { R(x0, y0, x1, y0 + tk, FS); s.push(`<ellipse cx="${n2(cx)}" cy="${n2(y0 + tk + (d - tk) / 2)}" rx="${n2(w / 2 - 0.1)}" ry="${n2((d - tk) / 2)}" ${FS}/>`); }
          else { R(x0, y1 - tk, x1, y1, FS); s.push(`<ellipse cx="${n2(cx)}" cy="${n2(y0 + (d - tk) / 2)}" rx="${n2(w / 2 - 0.1)}" ry="${n2((d - tk) / 2)}" ${FS}/>`); }
          break;
        }
        case 'tub': R(x0, y0, x1, y1, FS); R(x0 + 0.25, y0 + 0.25, x1 - 0.25, y1 - 0.25, FS + ` rx="${n2(Math.max(0.1, Math.min(w, d) / 2 - 0.3))}"`); break;
        case 'shower': R(x0, y0, x1, y1, 'fill="#e8eef1" stroke="#9a9a9a" stroke-width="0.07" stroke-dasharray="0.5 0.25"'); L(x0, y0, x1, y1, FS); L(x0, y1, x1, y0, FS); break;
        case 'dining': R(x0, y0, x1, y1, FF); for (const c of chairs(x0, y0, x1, y1, o.seats)) R(c[0], c[1], c[2], c[3], FS + ' rx="0.2"'); break;
        case 'sofa': case 'armchair': {
          R(x0, y0, x1, y1, FS + ' rx="0.3"'); const b = 0.9;
          if (o.d === 'S') L(x0, y0 + b, x1, y0 + b, FS); if (o.d === 'N') L(x0, y1 - b, x1, y1 - b, FS);
          if (o.d === 'E') L(x0 + b, y0, x0 + b, y1, FS); if (o.d === 'W') L(x1 - b, y0, x1 - b, y1, FS);
          break;
        }
        case 'car': R(x0, y0, x1, y1, 'fill="none" stroke="#b5b5b5" stroke-width="0.07" stroke-dasharray="0.5 0.3" rx="1.2"'); break;
        case 'fireplace': R(x0, y0, x1, y1, 'fill="#8a8580" stroke="#222" stroke-width="0.1"'); break;
        case 'media': R(x0, y0, x1, y1, FF); break;
        case 'island': R(x0, y0, x1, y1, 'fill="#e2e2df" stroke="#555" stroke-width="0.1"'); s.push(`<circle cx="${n2(cx)}" cy="${n2(cy)}" r="0.55" ${FS}/>`); break;
        case 'range': R(x0, y0, x1, y1, FF); for (const [u, v] of [[.3, .3], [.7, .3], [.3, .7], [.7, .7]]) s.push(`<circle cx="${n2(x0 + w * u)}" cy="${n2(y0 + d * v)}" r="${n2(Math.min(w, d) * 0.14)}" ${FS}/>`); break;
        case 'wd': R(x0, y0, x1, y1, FF); if (w > d) { L(cx, y0, cx, y1, FS); s.push(`<circle cx="${n2(x0 + w / 4)}" cy="${n2(cy)}" r="${n2(Math.min(0.7, d / 3))}" ${FS}/><circle cx="${n2(x0 + 3 * w / 4)}" cy="${n2(cy)}" r="${n2(Math.min(0.7, d / 3))}" ${FS}/>`); } else { L(x0, cy, x1, cy, FS); s.push(`<circle cx="${n2(cx)}" cy="${n2(y0 + d / 4)}" r="${n2(Math.min(0.7, w / 3))}" ${FS}/><circle cx="${n2(cx)}" cy="${n2(y0 + 3 * d / 4)}" r="${n2(Math.min(0.7, w / 3))}" ${FS}/>`); } break;
        case 'chair': s.push(`<circle cx="${n2(cx)}" cy="${n2(cy)}" r="${n2(Math.min(w, d) / 2)}" ${FS}/>`); break;
        case 'vanity': R(x0, y0, x1, y1, FF); s.push(`<ellipse cx="${n2(cx)}" cy="${n2(cy)}" rx="${n2(Math.min(w, d) * 0.3)}" ry="${n2(Math.min(w, d) * 0.22)}" ${FS}/>`); break;
        default: R(x0, y0, x1, y1, FF);
      }
    }
  }
  // walls
  for (const w of model.pieces) { const r = wrect(w); R(r[0], r[1], r[2], r[3], `fill="${w.ext ? '#111' : '#3a3a3a'}"`); }
  for (const h of model.headers) {
    if (h.o === 'v') L(h.pos, h.a, h.pos, h.b, 'stroke="#999" stroke-width="0.06" stroke-dasharray="0.4 0.3"'); else L(h.a, h.pos, h.b, h.pos, 'stroke="#999" stroke-width="0.06" stroke-dasharray="0.4 0.3"');
  }
  // openings
  const TH = 'stroke="#111" stroke-width="0.07" fill="none"';
  for (const o of model.openings) {
    const t = o.t, v = o.o === 'v', w = o.b - o.a;
    const pt = (along, off) => v ? [o.pos + off, along] : [along, o.pos + off];
    s.push(`<g data-opening="${esc(o.id)}">`);
    if (o.kind === 'window') {
      const r = v ? [o.pos - t / 2, o.a, o.pos + t / 2, o.b] : [o.a, o.pos - t / 2, o.b, o.pos + t / 2];
      R(r[0], r[1], r[2], r[3], 'fill="#fff" stroke="#111" stroke-width="0.07"');
      const [p1, p2] = [pt(o.a, 0), pt(o.b, 0)]; L(p1[0], p1[1], p2[0], p2[1], 'stroke="#2a6f97" stroke-width="0.12"');
      s.push('</g>'); continue;
    }
    const side = o.opt.side || 1, hingeAt = o.opt.hinge === 'b' ? o.b : o.a, freeAt = o.opt.hinge === 'b' ? o.a : o.b;
    const swing = (hinge, free, len) => {
      const H = pt(hinge, 0), Tp = pt(hinge, side * len), C = pt(free, 0);
      const cross = (Tp[0] - H[0]) * (C[1] - H[1]) - (Tp[1] - H[1]) * (C[0] - H[0]);
      L(H[0], H[1], Tp[0], Tp[1], 'stroke="#111" stroke-width="0.14"');
      s.push(`<path d="M${n2(Tp[0])} ${n2(Tp[1])} A${n2(len)} ${n2(len)} 0 0 ${cross > 0 ? 1 : 0} ${n2(C[0])} ${n2(C[1])}" stroke="#777" stroke-width="0.05" fill="none"/>`);
    };
    for (const e of [o.a, o.b]) { const [a1, a2] = [pt(e, -t / 2), pt(e, t / 2)]; L(a1[0], a1[1], a2[0], a2[1], TH); }
    if (o.type === 'opening') { for (const off of [-t / 2, t / 2]) { const [a1, a2] = [pt(o.a, off), pt(o.b, off)]; L(a1[0], a1[1], a2[0], a2[1], 'stroke="#777" stroke-width="0.05" stroke-dasharray="0.5 0.3"'); } }
    else if (o.type === 'slider') { const m = (o.a + o.b) / 2; let [a1, a2] = [pt(o.a, -0.12), pt(m + 0.3, -0.12)]; L(a1[0], a1[1], a2[0], a2[1], 'stroke="#2a6f97" stroke-width="0.14"'); [a1, a2] = [pt(m - 0.3, 0.12), pt(o.b, 0.12)]; L(a1[0], a1[1], a2[0], a2[1], 'stroke="#2a6f97" stroke-width="0.14"'); }
    else if (o.type === 'pocket') { const [b1, b2] = [pt(o.a, 0), pt(o.a + w * 0.45, 0)]; L(b1[0], b1[1], b2[0], b2[1], 'stroke="#111" stroke-width="0.12"'); const [c1, c2] = [pt(o.a - w * 0.5, 0), pt(o.a, 0)]; L(c1[0], c1[1], c2[0], c2[1], 'stroke="#fff" stroke-width="0.12" stroke-dasharray="0.35 0.25"'); }
    else if (o.type === 'garage') { const [a1, a2] = [pt(o.a, 0), pt(o.b, 0)]; L(a1[0], a1[1], a2[0], a2[1], 'stroke="#111" stroke-width="0.1" stroke-dasharray="0.8 0.4"'); }
    else if (o.opt.dbl) { swing(o.a, (o.a + o.b) / 2, w / 2); swing(o.b, (o.a + o.b) / 2, w / 2); }
    else swing(hingeAt, freeAt, w);
    s.push('</g>');
  }
  // room labels
  if (opts.labels !== false) for (const r of rooms) {
    const q = model.sched.find(x => x.id === r.id), w = r.r[2] - r.r[0], d = r.r[3] - r.r[1], m = Math.min(w, d);
    const fs_ = m >= 12 ? 1.0 : (m >= 7.5 ? 0.8 : (m >= 4.5 ? 0.6 : 0.45));
    const rot = d > w * 1.6 && w < 6;
    const span = rot ? d : w, maxc = Math.max(4, Math.floor(span / (fs_ * 0.62)));
    const lines = []; let cur = '';
    for (const wd of r.name.toUpperCase().split(' ')) { if ((cur + ' ' + wd).trim().length > maxc && cur) { lines.push(cur); cur = wd; } else cur = (cur + ' ' + wd).trim(); }
    lines.push(cur);
    const sub = [];
    if (m >= 6.5) sub.push(`${fmtLen(w, units)} x ${fmtLen(d, units)}`);
    if (m >= 4) sub.push(fmtAreaShort(q.area, units) + (m >= 7.5 ? `  clg ${fmtLen(r.h, units)}` : ''));
    const cx = (r.r[0] + r.r[2]) / 2, cy = (r.r[1] + r.r[3]) / 2;
    const total = lines.length * fs_ * 1.1 + sub.length * fs_ * 0.95;
    let y = cy - total / 2 + fs_ * 0.9;
    s.push(`<g${rot ? ` transform="rotate(-90 ${n2(cx)} ${n2(cy)})"` : ''} text-anchor="middle" pointer-events="none">`);
    for (const ln of lines) { T(ln, cx, y, fs_, 'font-weight="bold" fill="#111" stroke="#fff" stroke-width="0.22" paint-order="stroke"'); y += fs_ * 1.1; }
    for (const ln of sub) { T(ln, cx, y, fs_ * 0.78, 'fill="#444" stroke="#fff" stroke-width="0.18" paint-order="stroke"'); y += fs_ * 0.95; }
    s.push('</g>');
  }
  return s.join('\n');
}

// Positions where walls meet one face of the building, used for the dimension strings.
function faceStops(model, o) {
  const [minX, minY, maxX, maxY] = model.bounds, rooms = model.E.rooms;
  const stops = new Set(o === 'v' ? [minX, maxX] : [minY, maxY]);
  for (const r of model.runs) {
    if (r.o !== o) continue;
    // first room edge along this wall's line, measured from the north (or west) face
    let face = Infinity;
    for (const q of rooms) {
      if (o === 'v' && q.r[0] <= r.pos + 1e-6 && q.r[2] >= r.pos - 1e-6) face = Math.min(face, q.r[1]);
      if (o === 'h' && q.r[1] <= r.pos + 1e-6 && q.r[3] >= r.pos - 1e-6) face = Math.min(face, q.r[0]);
    }
    if (Math.abs(r.a - face) < 1e-6) stops.add(r.pos);
  }
  const sorted = [...stops].sort((a, b) => a - b), out = [sorted[0]];
  for (const v of sorted.slice(1)) { if (v - out[out.length - 1] >= 1.5 || v === sorted[sorted.length - 1]) out.push(v); }
  if (out.length > 2 && out[out.length - 1] - out[out.length - 2] < 1.5) out.splice(out.length - 2, 1);
  return out;
}

export function planSvg(plan, model, opts = {}) {
  const units = opts.units || 'imperial', PX = opts.px || 12;
  if (!plan.rooms.length) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40" width="1000" height="400" font-family="Arial, Helvetica, sans-serif"><rect width="100" height="40" fill="#fff"/><text x="50" y="20" font-size="3" text-anchor="middle">Empty plan. ${DISCLAIMER}</text></svg>`;
  const [minX, minY, maxX, maxY] = model.bounds, PW = maxX - minX, PH = maxY - minY;
  const k = Math.min(1.4, Math.max(0.6, Math.max(PW, PH) / 90)); // text scale for the annotation
  const VX0 = minX - 12 * k, VY0 = minY - 12 * k, TBW = Math.max(PW + 14 * k, 90 * k), VX1 = Math.max(maxX + 8 * k, VX0 + TBW + 2 * k);
  const TB0 = maxY + 7 * k, TBH = 17 * k, VY1 = TB0 + TBH + 2 * k;
  const s = [];
  const R = (x0, y0, x1, y1, attr) => s.push(`<rect x="${n2(x0)}" y="${n2(y0)}" width="${n2(x1 - x0)}" height="${n2(y1 - y0)}" ${attr}/>`);
  const L = (x0, y0, x1, y1, attr) => s.push(`<line x1="${n2(x0)}" y1="${n2(y0)}" x2="${n2(x1)}" y2="${n2(y1)}" ${attr}/>`);
  const T = (txt, x, y, size, attr = '') => s.push(`<text x="${n2(x)}" y="${n2(y)}" font-size="${n2(size)}" ${attr}>${esc(txt)}</text>`);
  s.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n2(VX0)} ${n2(VY0)} ${n2(VX1 - VX0)} ${n2(VY1 - VY0)}" width="${Math.round((VX1 - VX0) * PX)}" height="${Math.round((VY1 - VY0) * PX)}" font-family="Arial, Helvetica, sans-serif" text-anchor="middle">`);
  s.push(`<title>${esc(plan.meta.title)} - concept floor plan</title>`);
  R(VX0, VY0, VX1, VY1, 'fill="#fff"');
  s.push(planBody(plan, model, { units, colour: opts.colour }));
  // dimensions
  const DS = 'stroke="#555" stroke-width="0.06"', ds = 0.85 * k;
  const dimH = (y, xs, up) => {
    L(xs[0], y, xs[xs.length - 1], y, DS);
    for (const x of xs) { L(x, y - 0.8, x, y + 0.8, DS); L(x - 0.4, y + 0.4, x + 0.4, y - 0.4, 'stroke="#222" stroke-width="0.12"'); }
    for (let i = 0; i < xs.length - 1; i++) if (xs[i + 1] - xs[i] >= 2.5 * k) T(fmtLen(xs[i + 1] - xs[i], units), (xs[i] + xs[i + 1]) / 2, y + (up ? -0.5 : 1.3), ds, 'fill="#333"');
  };
  const dimV = (x, ys) => {
    L(x, ys[0], x, ys[ys.length - 1], DS);
    for (const y of ys) { L(x - 0.8, y, x + 0.8, y, DS); L(x - 0.4, y + 0.4, x + 0.4, y - 0.4, 'stroke="#222" stroke-width="0.12"'); }
    for (let i = 0; i < ys.length - 1; i++) if (ys[i + 1] - ys[i] >= 2.5 * k) { const cy = (ys[i] + ys[i + 1]) / 2, tx = x - 0.5; T(fmtLen(ys[i + 1] - ys[i], units), tx, cy, ds, `fill="#333" transform="rotate(-90 ${n2(tx)} ${n2(cy)})"`); }
  };
  const xs = faceStops(model, 'v'), ys = faceStops(model, 'h');
  if (xs.length > 2) dimH(minY - 4 * k, xs, true);
  dimH(minY - 7.5 * k, [minX, maxX], true);
  if (ys.length > 2) dimV(minX - 4 * k, ys);
  dimV(minX - 7.5 * k, [minY, maxY]);
  // north arrow (direction set in Site mode)
  const nRot = plan.site ? plan.site.northDeg - plan.site.house.rot : 0;
  s.push(`<g transform="translate(${n2(VX1 - 5 * k)} ${n2(VY0 + 5 * k)}) scale(${n2(k)}) rotate(${n2(nRot)})"><circle r="3.2" fill="none" stroke="#333" stroke-width="0.12"/><path d="M0 -2.9 L1.2 1.8 L0 1 L-1.2 1.8 Z" fill="#222"/><text y="-3.8" font-size="1.4" font-weight="bold">N</text></g>`);
  // title block
  R(VX0 + k, TB0, VX0 + k + TBW, TB0 + TBH, 'fill="#fff" stroke="#222" stroke-width="0.15"');
  const tx = VX0 + 2 * k, A = 'text-anchor="start"';
  T(`${plan.meta.title} - concept floor plan`, tx, TB0 + 2.6 * k, 1.7 * k, A + ' font-weight="bold" fill="#111"');
  const rooms = plan.rooms.filter(r => r.cond !== false), beds = plan.rooms.filter(r => r.type === 'bedroom' || r.type === 'primary').length;
  const baths = plan.rooms.filter(r => r.type === 'bath' || r.type === 'ensuite').length, powders = plan.rooms.filter(r => r.type === 'powder').length;
  T(`Heated living area about ${fmtArea(model.living, units)}${model.garageA ? `, plus ${fmtArea(model.garageA, units)} garage/unheated` : ''} (to wall centrelines).  Overall ${fmtLen(PW, units)} x ${fmtLen(PH, units)}.`, tx, TB0 + 4.8 * k, 0.9 * k, A + ' fill="#333"');
  T(`${beds} bedroom${beds === 1 ? '' : 's'}, ${baths} bath${baths === 1 ? '' : 's'}${powders ? ` + ${powders} powder` : ''}, ${rooms.length} heated rooms.  Single storey.  Dimensions are to wall centrelines; clear sizes are about 6 in. smaller.`, tx, TB0 + 6.4 * k, 0.9 * k, A + ' fill="#333"');
  T(`${DISCLAIMER}.`, tx, TB0 + 8.6 * k, 1.0 * k, A + ' font-weight="bold" fill="#b0261c"');
  T('Structure, foundations, energy compliance and permit drawings need a qualified designer or architect and an engineer.', tx, TB0 + 10.2 * k, 0.85 * k, A + ' fill="#b0261c"');
  T(`Made with Everhall Plan${opts.date ? '  |  ' + opts.date : ''}  |  blue = glass  |  north arrow as set in Site mode`, tx, TB0 + 11.8 * k, 0.8 * k, A + ' fill="#666"');
  // scale bar
  const mStep = k > 1 ? 2 : 1, step = units === 'metric' ? mStep / 0.3048 : (k > 1 ? 10 : 5);
  s.push(`<g transform="translate(${n2(tx)} ${n2(TB0 + 13.6 * k)})">`);
  for (let i = 0; i < 4; i++) R(i * step, 0, i * step + step, 0.7 * k, `fill="${i % 2 ? '#fff' : '#222'}" stroke="#222" stroke-width="0.08"`);
  for (let i = 0; i <= 4; i++) T(units === 'metric' ? `${i * mStep}${i === 4 ? ' m' : ''}` : `${i * step}${i === 4 ? ' ft' : ''}`, i * step, 2.1 * k, 0.8 * k, 'fill="#333"');
  s.push('</g></svg>');
  return s.join('\n');
}

export { ftin };
