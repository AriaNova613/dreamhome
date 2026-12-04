// Site mode for the editor: lot, setbacks, house placement, landscape elements, clearings and the ground image.
// Plugs into editor.js through the context object E (state, history, rendering and UI helpers).
import { SITE_ITEMS, COVERS, STREET, newItem, hitItem, moveItem, itemMetric, itemBox, houseRects, houseToSite, siteToHouse, houseTransform, houseInverseTransform, siteMetrics, scatterTrees, lotEdges, envelope, estimateSiteCost } from '../core/site.js';
import { siteBody } from '../core/sitesvg.js';
import { planBody } from '../core/svg.js';
import { polyArea, bbox, centroid, pointInPoly, rectPts } from '../core/geom.js';
import { calibrate, placeGround, groundCorners, groundTransform, MAX_PX } from '../core/ground.js';
import { fmtLen, fmtArea, fmtLand, fmtMoney, ftin, snap } from '../core/units.js';

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r2 = v => Math.round(v * 100) / 100;
export const PALETTE = [
  ['driveway', 'Driveway'], ['path', 'Path'], ['patio', 'Patio / deck'], ['lawn', 'Lawn'], ['bed', 'Garden bed'],
  ['treeDec', 'Tree (deciduous)'], ['treeCon', 'Tree (conifer)'], ['hedge', 'Hedge'], ['fence', 'Fence'], ['pool', 'Pool'], ['shed', 'Shed / outbuilding'], ['clear', 'Clearing (box)'],
];

export function createSiteEditor(E) {
  const { S, $ } = E;
  let treeKey = '', treeCache = [];
  const site = () => S.plan.site;
  const trees = () => {
    const s = site(), key = JSON.stringify([s.lot, s.cover, s.seed, s.clears, s.items, s.house, S.plan.rooms.map(r => r.r)]);
    if (key !== treeKey) { treeKey = key; treeCache = scatterTrees(S.plan); }
    return treeCache;
  };
  const findItem = id => site().items.find(i => i.id === id) || site().clears.find(c => c.id === id);
  const selObj = () => { const s = S.siteSel; if (!s) return null; if (s.kind === 'lot' || s.kind === 'house' || s.kind === 'ground') return s; return findItem(s.id) ? s : null; };
  const ptsOf = sel => sel.kind === 'lot' ? site().lot : sel.kind === 'clear' ? findItem(sel.id).pts : sel.kind === 'item' ? findItem(sel.id).pts : null;
  const closedOf = sel => sel.kind !== 'item' || SITE_ITEMS[findItem(sel.id).kind].geom === 'poly';

  // ---------------------------------------------------------------- drawing
  function render() {
    const s = site(), img = $('groundImg'), g = s.ground;
    if (g && g.src) {
      if (img.getAttribute('href') !== g.src) img.setAttribute('href', g.src);
      img.setAttribute('width', g.pxW); img.setAttribute('height', g.pxH); img.setAttribute('transform', groundTransform(g));
      img.setAttribute('opacity', S.mode === 'site' ? g.opacity : g.opacity * 0.5); img.style.display = '';
    } else img.style.display = 'none';
    const houseMode = S.mode !== 'site';
    $('groundLayer').setAttribute('transform', houseMode ? houseInverseTransform(s.house) : '');
    const b = siteBody(S.plan, S.model, { units: S.units, trees: trees(), envelope: true });
    const sl = $('siteLayer');
    sl.setAttribute('transform', houseMode ? houseInverseTransform(s.house) : '');
    sl.setAttribute('opacity', houseMode ? '0.4' : '1');
    sl.innerHTML = b.defs + b.ground + (houseMode ? b.top : '');
    $('siteTop').innerHTML = houseMode ? '' : b.top;
    if (!houseMode) $('planLayer').innerHTML = `<g transform="${houseTransform(s.house)}" class="house-locked">${planBody(S.plan, S.model, { units: S.units, furniture: false })}</g>`;
  }
  function overlay() {
    const s = site(), v = S.view, px = n => n / v.s, o = [], sw = 'vector-effect="non-scaling-stroke"';
    const label = (x, y, text, col = '#1f3a34') => { const fs = px(12), w = text.length * fs * 0.58 + px(10); o.push(`<g pointer-events="none"><rect x="${x - w / 2}" y="${y - fs * 0.95}" width="${w}" height="${fs * 1.45}" rx="${px(4)}" fill="#fff" stroke="${col}" stroke-width="1" ${sw}/><text x="${x}" y="${y + fs * 0.05}" font-size="${fs}" text-anchor="middle" fill="${col}" font-weight="600">${esc(text)}</text></g>`); };
    const handle = (x, y, on, round) => o.push(round ? `<circle cx="${x}" cy="${y}" r="${px(5)}" fill="${on ? '#2a7de1' : '#fff'}" stroke="#2a7de1" stroke-width="1.5" ${sw}/>` : `<rect x="${x - px(5)}" y="${y - px(5)}" width="${px(10)}" height="${px(10)}" fill="${on ? '#2a7de1' : '#fff'}" stroke="#2a7de1" stroke-width="1.5" ${sw}/>`);
    const plus = (x, y) => o.push(`<g opacity=".85"><circle cx="${x}" cy="${y}" r="${px(5)}" fill="#fff" stroke="#2a7de1" stroke-width="1" stroke-dasharray="2 2" ${sw}/><path d="M${x - px(3)} ${y}h${px(6)}M${x} ${y - px(3)}v${px(6)}" stroke="#2a7de1" stroke-width="1.2" ${sw}/></g>`);
    // lot edge lengths are always shown in site mode
    for (const e of lotEdges(s)) { const mx = (e.a[0] + e.b[0]) / 2 + e.out[0] * px(16), my = (e.a[1] + e.b[1]) / 2 + e.out[1] * px(16); label(mx, my, `${fmtLen(e.len, S.units)}${e.cls === 'front' ? ' street' : ''}`, '#7d3c2a'); }
    // problems
    const bad = new Set(); for (const c of S.checks) if (c.level === 'warn' && c.site) c.site.forEach(id => bad.add(id));
    for (const id of bad) { const it = findItem(id); if (!it) continue; const b = itemBox(it); o.push(`<rect x="${b[0] - px(3)}" y="${b[1] - px(3)}" width="${b[2] - b[0] + px(6)}" height="${b[3] - b[1] + px(6)}" fill="none" stroke="#c0261c" stroke-width="1.5" stroke-dasharray="5 3" ${sw}/>`); }
    if (S.flash && performance.now() < S.flashUntil) for (const id of S.flash) { const it = findItem(id); if (it) { const b = itemBox(it); o.push(`<rect x="${b[0]}" y="${b[1]}" width="${b[2] - b[0]}" height="${b[3] - b[1]}" fill="rgba(255,190,40,.3)" stroke="#e39b00" stroke-width="3" ${sw}/>`); } }
    if (S.flashHouse && performance.now() < S.flashUntil) for (const h of houseRects(S.plan)) o.push(`<rect x="${h.r[0]}" y="${h.r[1]}" width="${h.r[2] - h.r[0]}" height="${h.r[3] - h.r[1]}" fill="rgba(255,190,40,.3)" stroke="#e39b00" stroke-width="2" ${sw}/>`);
    // hover
    if (S.hover && S.hover.site && (!S.siteSel || S.siteSel.id !== S.hover.site)) { const it = findItem(S.hover.site); if (it) { const b = itemBox(it); o.push(`<rect x="${b[0]}" y="${b[1]}" width="${b[2] - b[0]}" height="${b[3] - b[1]}" fill="none" stroke="#2a7de1" stroke-width="1" opacity=".6" ${sw}/>`); } }
    // ground image frame (image tools)
    if (s.ground && s.ground.src && (S.tool === 'image' || S.tool === 'calib' || (S.siteSel && S.siteSel.kind === 'ground'))) o.push(`<polygon points="${groundCorners(s.ground).map(p => p.join(',')).join(' ')}" fill="none" stroke="#b05ad8" stroke-width="1.5" stroke-dasharray="6 3" ${sw}/>`);
    if (S.calib) { const [a, b] = S.calib.pts; if (a) handle(a[0], a[1], true, true); if (b) { handle(b[0], b[1], true, true); o.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#b05ad8" stroke-width="2" ${sw}/>`); label((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - px(14), 'Type the real distance in the panel', '#b05ad8'); } }
    if (S.draw && S.draw.pts.length) { const p = S.draw.pts; o.push(`<polyline points="${[...p, S.draw.cursor || p[p.length - 1]].map(q => q.join(',')).join(' ')}" fill="rgba(168,140,85,.2)" stroke="#a88c55" stroke-width="2" stroke-dasharray="5 3" ${sw}/>`); p.forEach((q, i) => handle(q[0], q[1], i === 0, true)); }
    // selection
    const sel = selObj();
    if (sel) {
      if (sel.kind === 'house') {
        for (const h of houseRects(S.plan)) o.push(`<rect x="${h.r[0]}" y="${h.r[1]}" width="${h.r[2] - h.r[0]}" height="${h.r[3] - h.r[1]}" fill="rgba(42,125,225,.08)" stroke="#2a7de1" stroke-width="1.5" ${sw}/>`);
        const b = houseBox(); label((b[0] + b[2]) / 2, b[1] - px(14), 'House: drag to move, rotate in the panel', '#2a7de1');
      } else if (sel.kind === 'item' && findItem(sel.id).kind === 'tree') {
        const t = findItem(sel.id); o.push(`<circle cx="${t.x}" cy="${t.y}" r="${t.d / 2}" fill="none" stroke="#2a7de1" stroke-width="2" ${sw}/>`); handle(t.x + t.d / 2, t.y, false, true);
        label(t.x, t.y - t.d / 2 - px(10), `${t.type} tree, canopy ${ftin(t.d)}`, '#2a7de1');
      } else if (sel.kind !== 'ground') {
        const pts = ptsOf(sel), closed = closedOf(sel);
        o.push(`<${closed ? 'polygon' : 'polyline'} points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="#2a7de1" stroke-width="2" ${sw}/>`);
        const n = pts.length;
        for (let i = 0; i < n - (closed ? 0 : 1); i++) { const a = pts[i], b = pts[(i + 1) % n]; plus((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
        pts.forEach((p, i) => handle(p[0], p[1], S.vert === i));
        if (sel.kind !== 'lot') { const it = findItem(sel.id), c = closed ? centroid(pts) : pts[Math.floor(n / 2)]; const m = sel.kind === 'clear' ? { area: polyArea(pts) } : itemMetric(it); label(c[0], c[1], m.len !== undefined ? `${fmtLen(m.len, S.units)} long` : fmtArea(m.area, S.units), '#2a7de1'); }
      }
    }
    return o.join('');
  }
  const houseBox = () => { const r = houseRects(S.plan); if (!r.length) return [site().house.x, site().house.y, site().house.x + 1, site().house.y + 1]; return [Math.min(...r.map(h => h.r[0])), Math.min(...r.map(h => h.r[1])), Math.max(...r.map(h => h.r[2])), Math.max(...r.map(h => h.r[3]))]; };

  // ---------------------------------------------------------------- pointer
  function handleAt(p) {
    const sel = selObj(); if (!sel) return null; const tol = 9 / S.view.s;
    if (sel.kind === 'item' && findItem(sel.id).kind === 'tree') { const t = findItem(sel.id); return Math.hypot(p.x - t.x - t.d / 2, p.y - t.y) <= tol ? { type: 'radius' } : null; }
    if (sel.kind === 'house' || sel.kind === 'ground') return null;
    const pts = ptsOf(sel), closed = closedOf(sel), n = pts.length;
    for (let i = 0; i < n; i++) if (Math.abs(pts[i][0] - p.x) <= tol && Math.abs(pts[i][1] - p.y) <= tol) return { type: 'vert', i };
    for (let i = 0; i < n - (closed ? 0 : 1); i++) { const a = pts[i], b = pts[(i + 1) % n]; if (Math.hypot((a[0] + b[0]) / 2 - p.x, (a[1] + b[1]) / 2 - p.y) <= tol) return { type: 'mid', i }; }
    return null;
  }
  function hit(p) {
    const s = site(), tol = 5 / S.view.s, q = [p.x, p.y];
    const its = [...s.items.filter(i => i.kind === 'tree'), ...s.items.filter(i => i.kind !== 'tree').reverse()];
    for (const it of its) if (hitItem(it, q, tol)) return { kind: 'item', id: it.id };
    if (houseRects(S.plan).some(h => p.x >= h.r[0] && p.x <= h.r[2] && p.y >= h.r[1] && p.y <= h.r[3])) return { kind: 'house' };
    for (const c of [...s.clears].reverse()) if (pointInPoly(q, c.pts)) return { kind: 'clear', id: c.id };
    if (pointInPoly(q, s.lot)) return { kind: 'lot' };
    return null;
  }
  function down(e, p) {
    const s = site(), q = [snap(p.x), snap(p.y)];
    if (S.tool === 'calib') {
      if (!S.calib || S.calib.pts.length >= 2) S.calib = { pts: [] };
      S.calib.pts.push([p.x, p.y]); E.renderOverlay(); E.showTab('sel'); E.renderPanels();
      if (S.calib.pts.length === 2) { E.setHint('Now type the real distance between the two points in the panel.'); setTimeout(() => { const f = document.querySelector('#pane-sel input[data-g=dist]'); if (f) f.focus(); }, 50); }
      else E.setHint('Click the second point.');
      return null;
    }
    if (S.tool === 'image' && s.ground) return { kind: 'site-image', start: p, x: s.ground.x, y: s.ground.y, prev: E.snapshot() };
    if (S.tool === 'draw') {
      const d = S.draw || (S.draw = { pts: [] });
      if (d.pts.length >= 3 && Math.hypot(d.pts[0][0] - q[0], d.pts[0][1] - q[1]) * S.view.s < 10) { finishDraw(); return null; }
      d.pts.push(q); E.renderOverlay(); E.setHint(d.pts.length < 3 ? 'Keep clicking to outline the clearing.' : 'Click the first point (or press Enter) to finish. Esc cancels.');
      return null;
    }
    const h = handleAt(p), sel = selObj();
    if (h) {
      const prev = E.snapshot();
      if (h.type === 'radius') return { kind: 'site-radius', id: sel.id, prev };
      const pts = ptsOf(sel);
      if (h.type === 'mid') { const a = pts[h.i], b = pts[(h.i + 1) % pts.length]; pts.splice(h.i + 1, 0, [snap((a[0] + b[0]) / 2), snap((a[1] + b[1]) / 2)]); S.vert = h.i + 1; return { kind: 'site-vert', sel, i: h.i + 1, prev, moved: true }; }
      S.vert = h.i; E.renderOverlay(); E.renderPanels();
      return { kind: 'site-vert', sel, i: h.i, prev };
    }
    const t = hit(p);
    if (!t) { S.siteSel = null; S.vert = null; E.renderOverlay(); E.renderPanels(); return null; }
    if (!S.siteSel || S.siteSel.kind !== t.kind || S.siteSel.id !== t.id) S.vert = null;
    S.siteSel = t; E.showTab('sel'); E.renderOverlay(); E.renderPanels();
    const prev = E.snapshot();
    if (t.kind === 'item' || t.kind === 'clear') { const it = findItem(t.id); return { kind: 'site-move', id: t.id, start: p, orig: JSON.parse(JSON.stringify(it)), prev }; }
    if (t.kind === 'house') return { kind: 'site-house', start: p, x: s.house.x, y: s.house.y, prev };
    return null; // lot: pan
  }
  function move(d, p) {
    const s = site();
    if (d.kind === 'site-image') { if (!d.moved && Math.hypot(p.x - d.start.x, p.y - d.start.y) * S.view.s < 3) return; d.moved = true; s.ground.x = d.x + p.x - d.start.x; s.ground.y = d.y + p.y - d.start.y; E.renderCanvas(); return; }
    if (d.kind === 'site-move') {
      if (!d.moved && Math.hypot(p.x - d.start.x, p.y - d.start.y) * S.view.s < 4) return;
      d.moved = true; const it = findItem(d.id), dx = snap(p.x - d.start.x), dy = snap(p.y - d.start.y);
      if (d.orig.pts) it.pts = d.orig.pts.map(([x, y]) => [x + dx, y + dy]); else { it.x = d.orig.x + dx; it.y = d.orig.y + dy; }
      E.renderCanvas(); return;
    }
    if (d.kind === 'site-vert') { d.moved = true; ptsOf(d.sel)[d.i] = [snap(p.x), snap(p.y)]; E.renderCanvas(); E.setHint(d.sel.kind === 'lot' ? `Lot ${fmtLand(polyArea(s.lot), S.units)}` : ''); return; }
    if (d.kind === 'site-radius') { d.moved = true; const t = findItem(d.id); t.d = Math.max(2, Math.min(120, snap(2 * Math.hypot(p.x - t.x, p.y - t.y)))); E.renderCanvas(); return; }
    if (d.kind === 'site-house') {
      if (!d.moved && Math.hypot(p.x - d.start.x, p.y - d.start.y) * S.view.s < 4) return;
      d.moved = true; s.house.x = d.x + snap(p.x - d.start.x); s.house.y = d.y + snap(p.y - d.start.y); E.liveRefresh(); return;
    }
  }
  function hover(p) {
    if (S.tool === 'draw' && S.draw) { S.draw.cursor = [snap(p.x), snap(p.y)]; E.renderOverlay(); return; }
    const h = handleAt(p), t = h ? null : hit(p);
    E.cv.style.cursor = S.tool === 'calib' || S.tool === 'draw' ? 'crosshair' : S.tool === 'image' ? 'move' : h ? 'pointer' : t && t.kind !== 'lot' ? 'move' : 'default';
    const id = t && t.id || null; if (id !== (S.hover && S.hover.site)) { S.hover = id ? { site: id } : null; E.renderOverlay(); }
  }
  function finishDraw() {
    const d = S.draw; S.draw = null;
    if (d && d.pts.length >= 3 && polyArea(d.pts) > 1) { const id = E.nextId('c'); E.change(plan => plan.site.clears.push({ id, pts: d.pts })); S.siteSel = { kind: 'clear', id }; E.setTool('select'); E.renderPanels(); E.toast('Clearing added. Trees inside it are removed.'); }
    else { E.setTool('select'); E.renderOverlay(); }
  }

  // ---------------------------------------------------------------- actions
  function add(key) {
    const b = E.rect(); let cx = snap(S.view.x0 + b.width / 2 / S.view.s), cy = snap(S.view.y0 + b.height / 2 / S.view.s);
    // keep new elements off the house: drop them in the yard between the house and the street side
    const hb = houseBox(), sz = key === 'clear' ? [50, 40] : [(SITE_ITEMS[key] || SITE_ITEMS.tree).w || 20, (SITE_ITEMS[key] || SITE_ITEMS.tree).d || 20];
    if (cx > hb[0] - sz[0] / 2 - 2 && cx < hb[2] + sz[0] / 2 + 2 && cy > hb[1] - sz[1] / 2 - 2 && cy < hb[3] + sz[1] / 2 + 2) {
      const lb = bbox(site().lot), st = site().street;
      if (st === 'N') cy = snap(hb[1] - sz[1] / 2 - 4); else if (st === 'E') cx = snap(hb[2] + sz[0] / 2 + 4); else if (st === 'W') cx = snap(hb[0] - sz[0] / 2 - 4); else cy = snap(Math.min(hb[3] + sz[1] / 2 + 4, lb[3] - sz[1] / 2 - 1));
      E.ensureVisible([cx - sz[0] / 2, cy - sz[1] / 2, cx + sz[0] / 2, cy + sz[1] / 2]);
    }
    if (key === 'clear') { const id = E.nextId('c'); E.change(plan => plan.site.clears.push({ id, pts: rectPts(cx - 25, cy - 20, cx + 25, cy + 20) })); S.siteSel = { kind: 'clear', id }; }
    else {
      const kind = key === 'treeDec' || key === 'treeCon' ? 'tree' : key, extra = key === 'treeCon' ? { type: 'conifer' } : key === 'treeDec' ? { type: 'deciduous' } : {};
      const id = E.nextId('s'); E.change(plan => plan.site.items.push({ id, ...newItem(kind, cx, cy, extra) })); S.siteSel = { kind: 'item', id };
    }
    S.vert = null; E.setTool('select'); E.showTab('sel'); E.renderPanels(); E.renderOverlay(); E.closeDrawers();
  }
  function del() {
    const sel = selObj(); if (!sel) return;
    if (S.vert != null && (sel.kind === 'lot' || sel.kind === 'clear' || sel.kind === 'item') && ptsOf(sel)) return removePoint();
    if (sel.kind === 'item' || sel.kind === 'clear') { E.change(plan => { plan.site.items = plan.site.items.filter(i => i.id !== sel.id); plan.site.clears = plan.site.clears.filter(i => i.id !== sel.id); }); S.siteSel = null; E.renderPanels(); E.toast('Deleted. Undo brings it back.'); }
    else if (sel.kind === 'ground') removeImage();
  }
  function removePoint() {
    const sel = selObj(), pts = ptsOf(sel), min = closedOf(sel) ? 3 : 2;
    if (pts.length <= min) { E.toast(`A shape needs at least ${min} points.`, true); return; }
    const i = S.vert != null ? S.vert : pts.length - 1;
    E.change(() => { ptsOf(selObj()).splice(i, 1); }); S.vert = null; E.renderPanels();
  }
  function addPoint() {
    const sel = selObj(), pts = ptsOf(sel), closed = closedOf(sel); let best = 0, bl = -1;
    for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) { const a = pts[i], b = pts[(i + 1) % pts.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > bl) { bl = l; best = i; } }
    E.change(() => { const p = ptsOf(selObj()), a = p[best], b = p[(best + 1) % p.length]; p.splice(best + 1, 0, [snap((a[0] + b[0]) / 2), snap((a[1] + b[1]) / 2)]); }); S.vert = best + 1; E.renderPanels();
  }
  function nudge(dx, dy) {
    const sel = selObj(); if (!sel) return;
    if (sel.kind === 'house') E.change(plan => { plan.site.house.x += dx; plan.site.house.y += dy; });
    else if (sel.kind === 'item' || sel.kind === 'clear') E.change(() => { const it = findItem(sel.id); if (S.vert != null && it.pts) it.pts[S.vert] = [it.pts[S.vert][0] + dx, it.pts[S.vert][1] + dy]; else if (it.pts) it.pts = it.pts.map(([x, y]) => [x + dx, y + dy]); else moveItem(it, dx, dy); });
    else if (sel.kind === 'lot' && S.vert != null) E.change(plan => { const p = plan.site.lot[S.vert]; plan.site.lot[S.vert] = [p[0] + dx, p[1] + dy]; });
  }
  function rotateHouse(step) {
    const b = houseBox(), c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
    E.change(plan => {
      const h = plan.site.house, hc = siteToHouse(h, c[0], c[1]);
      h.rot = ((h.rot + step) % 360 + 360) % 360;
      const nc = houseToSite(h, hc[0], hc[1]); h.x = snap(h.x + c[0] - nc[0]); h.y = snap(h.y + c[1] - nc[1]);
    });
  }
  function removeImage() { E.change(plan => { plan.site.ground = null; }); S.siteSel = null; if (S.tool === 'image' || S.tool === 'calib') E.setTool('select'); E.renderPanels(); }
  async function uploadImage(file) {
    if (!file || !/^image\//.test(file.type)) { E.toast('Choose an image file (PNG, JPEG or WebP).', true); return; }
    try {
      const url = URL.createObjectURL(file), img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('That image could not be read.')); img.src = url; });
      URL.revokeObjectURL(url);
      const k = Math.min(1, MAX_PX / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
      const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h);
      let src = c.toDataURL('image/jpeg', 0.85); if (src.length > 2.6e6) src = c.toDataURL('image/jpeg', 0.65);
      E.change(plan => { plan.site.ground = placeGround(src, w, h, bbox(plan.site.lot)); });
      S.siteSel = { kind: 'ground' }; E.renderPanels(); E.renderCanvas();
      E.toast(`Image placed (${w} x ${h} px, about ${Math.round(src.length * 0.75 / 1024)} KB). Calibrate its scale next.${src.length > 3e6 ? ' It is large: browser autosave may not keep it, so use Save file.' : ''}`);
    } catch (err) { E.toast(err.message, true); }
  }

  // ---------------------------------------------------------------- panel
  const field = (label, input, unit = '') => `<div class="field"><label>${label}</label><div class="row">${input}${unit ? `<span class="unit">${unit}</span>` : ''}</div></div>`;
  const num = (k, v, step, min, max) => `<input type="number" data-g="${k}" value="${r2(v)}" step="${step}"${min !== undefined ? ` min="${min}"` : ''}${max !== undefined ? ` max="${max}"` : ''}>`;
  const opts = (o, cur) => Object.entries(o).map(([k, v]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${esc(v)}</option>`).join('');
  function panel(el) {
    const s = site(), sel = selObj(), m = siteMetrics(S.plan, S.model);
    if (S.calib && S.calib.pts.length === 2) {
      const [a, b] = S.calib.pts;
      el.innerHTML = `<h2>Calibrate image scale</h2><p class="note">You picked two points ${ftin(Math.hypot(b[0] - a[0], b[1] - a[1]))} apart at the current scale. Type their real distance (for example a lot line from your survey or a known building length).</p>
        ${field('Real distance', num('dist', Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) * 10) / 10, 0.1, 0.1), 'ft')}
        <div class="btn-row"><button data-sa="calib-apply">Apply scale</button><button data-sa="calib-cancel">Cancel</button></div>`;
      return;
    }
    if (sel && sel.kind === 'house') {
      const h = s.house;
      el.innerHTML = `<h2>House on the lot</h2><p class="note">Drag the house to move it. Edit rooms in House mode.</p>
        ${field('Position x', num('hx', h.x, 0.5), 'ft')}${field('Position y', num('hy', h.y, 0.5), 'ft')}${field('Rotation', `<b>${h.rot}°</b>`)}
        <div class="btn-row"><button data-sa="rot-l">Rotate 90° left</button><button data-sa="rot-r">Rotate 90° right</button></div>
        <hr class="divider"><div class="kv"><span>Footprint (incl. garage)</span><b>${fmtArea(m.footprint, S.units)}</b></div><div class="kv"><span>Lot coverage</span><b>${m.coverage.toFixed(1)}%</b></div>`;
      return;
    }
    if (sel && (sel.kind === 'item' || sel.kind === 'clear')) {
      const it = findItem(sel.id);
      if (sel.kind === 'clear') {
        el.innerHTML = `<h2>Clearing</h2><p class="note">Everything inside is treated as cleared: no trees in 2D or 3D. Drag corners to reshape, click a + to add a corner.</p>
          <div class="kv"><span>Outline area</span><b>${fmtLand(polyArea(it.pts), S.units)}</b></div><div class="kv"><span>All clearings (inside lot)</span><b>${fmtLand(m.cleared, S.units)}</b></div>
          <div class="btn-row"><button data-sa="add-pt">Add point</button><button data-sa="rm-pt">Remove ${S.vert != null ? 'selected' : 'last'} point</button><button data-sa="del" class="danger">Delete clearing</button></div>`;
        return;
      }
      const d = SITE_ITEMS[it.kind], mt = itemMetric(it);
      el.innerHTML = `<h2>${esc(d.label)}</h2><p class="note">${d.geom === 'point' ? 'Drag to move; drag the round handle to change the canopy.' : 'Drag to move. Drag square handles to reshape; click a + to add a point.'}</p>
        <div class="kv"><span>${mt.len !== undefined ? 'Length' : 'Area'}</span><b>${mt.len !== undefined ? fmtLen(mt.len, S.units) : fmtArea(mt.area, S.units)}</b></div>
        ${it.kind === 'tree' ? field('Type', `<select data-g="ttype">${opts({ deciduous: 'Deciduous', conifer: 'Conifer' }, it.type)}</select>`) + field('Canopy', num('td', it.d, 0.5, 2, 120), 'ft across') : ''}
        ${d.geom === 'line' ? field('Width', num('lw', it.w, 0.25, 0.25, 40), 'ft') : ''}
        ${d.h ? field('Height', num('ih', it.h, 0.5, 1, 30), 'ft') : ''}
        ${it.kind === 'patio' ? field('Surface', `<select data-g="mat">${opts({ pavers: 'Pavers / stone', deck: 'Wood deck' }, it.mat)}</select>`) : ''}
        ${it.kind === 'driveway' ? field('Surface', `<select data-g="mat">${opts({ paved: 'Paved', gravel: 'Gravel' }, it.mat)}</select>`) : ''}
        <div class="btn-row">${d.geom !== 'point' ? `<button data-sa="add-pt">Add point</button><button data-sa="rm-pt">Remove ${S.vert != null ? 'selected' : 'last'} point</button>` : ''}<button data-sa="dup">Duplicate</button><button data-sa="del" class="danger">Delete</button></div>`;
      return;
    }
    const g = s.ground, b = bbox(s.lot), env = envelope(s);
    el.innerHTML = `<h2>Lot</h2><p class="note">${sel && sel.kind === 'lot' ? 'Drag the square corners to reshape; click a + to add a corner; select a corner and press Delete to remove it.' : 'Click inside the lot to edit its corners. Use the left panel to add landscape elements.'}</p>
      <div class="totals"><div class="muted small">Lot area</div><div class="big">${fmtLand(m.lotArea, S.units)}</div>
        <div class="kv"><span>Lot coverage (buildings)</span><b>${m.coverage.toFixed(1)}%</b></div><div class="kv"><span>Hard surfaces</span><b>${fmtArea(m.hard, S.units)}</b></div>
        <div class="kv"><span>Cleared</span><b>${fmtLand(m.cleared, S.units)}</b></div><div class="kv"><span>Buildable area (inside setbacks)</span><b>${env ? fmtArea(polyArea(env), S.units) : 'none'}</b></div></div>
      ${sel && sel.kind === 'lot' && S.vert != null ? `<div class="btn-row" style="margin:0 0 8px"><button data-sa="rm-pt">Remove selected corner</button></div>` : ''}
      <h3>Rectangle lot</h3>${field('Width', num('lw0', b[2] - b[0], 1, 10), 'ft')}${field('Depth', num('ld0', b[3] - b[1], 1, 10), 'ft')}
      <div class="btn-row" style="margin-top:0"><button data-sa="rect">Make rectangle W x D</button></div>
      <hr class="divider"><h3>Orientation</h3>
      ${field("North points", num("north", s.northDeg, 5, 0, 359), "° (0 = up)")}
      ${field('Street side', `<select data-g="street">${opts(STREET, s.street)}</select>`)}
      <hr class="divider"><h3>Setbacks (your local rules)</h3>
      ${field('Front', num('sbf', s.setbacks.front, 1, 0), 'ft')}${field('Rear', num('sbr', s.setbacks.rear, 1, 0), 'ft')}${field('Sides', num('sbs', s.setbacks.side, 1, 0), 'ft')}
      ${field('Flag coverage over', num('covmax', s.coverageMax, 1, 1, 100), '%')}
      <hr class="divider"><h3>Ground cover</h3>
      ${field('Starting cover', `<select data-g="cover">${opts(COVERS, s.cover)}</select>`)}
      ${s.cover === 'wooded' ? `<p class="note">Trees are scattered outside clearings, the house and hard surfaces. ${trees().length} trees now.</p><div class="btn-row" style="margin-top:4px"><button data-sa="reseed">New tree layout</button><button data-sa="draw">Draw a clearing</button></div>` : `<div class="btn-row" style="margin-top:4px"><button data-sa="draw">Draw a clearing</button></div>`}
      <hr class="divider"><h3>Ground image</h3>
      <p class="note">Optional: an image of your lot (for example an aerial screenshot you have the right to use). It stays in this project; nothing is uploaded anywhere.</p>
      ${g && g.omitted ? '<p class="note" style="color:#b0261c">The image was too big for browser autosave and was not kept. Open your saved project file, or upload it again.</p>' : ''}
      ${g && g.src ? `${field('Opacity', `<input type="range" data-g="gop" min="0.1" max="1" step="0.05" value="${g.opacity}">`)}${field('Rotation', num('grot', g.rot, 0.5), '°')}${field('Scale', `<b>${(g.ftPerPx * 12).toFixed(2)}</b>`, 'in per pixel')}
        <div class="btn-row"><button data-sa="calib">Calibrate scale (2 points)</button><button data-sa="img-move">${S.tool === 'image' ? 'Done moving' : 'Move image'}</button><button data-sa="img-del" class="danger">Remove image</button></div>` : ''}
      <div class="btn-row"><label class="filebtn">${g && g.src ? 'Replace image' : 'Upload image'}<input type="file" accept="image/png,image/jpeg,image/webp" data-g="upload" hidden></label></div>`;
  }
  function panelChange(t) {
    const k = t.dataset.g; if (!k) return false;
    if (k === 'upload') { uploadImage(t.files[0]); t.value = ''; return true; }
    const v = t.type === 'number' || t.type === 'range' ? parseFloat(t.value) : t.value;
    if ((t.type === 'number' || t.type === 'range') && !isFinite(v)) { E.renderPanels(); return true; }
    if (k === 'dist') return true;
    const sel = selObj(), it = sel && sel.id ? findItem(sel.id) : null;
    E.change(plan => {
      const s = plan.site;
      switch (k) {
        case 'hx': s.house.x = snap(v); break; case 'hy': s.house.y = snap(v); break;
        case 'ttype': it.type = v; break; case 'td': it.d = Math.max(2, Math.min(120, v)); break;
        case 'lw': it.w = Math.max(0.25, Math.min(40, v)); break; case 'ih': it.h = Math.max(1, Math.min(30, v)); break; case 'mat': it.mat = v; break;
        case 'north': s.northDeg = ((Math.round(v) % 360) + 360) % 360; break; case 'street': s.street = v; break;
        case 'sbf': s.setbacks.front = Math.max(0, v); break; case 'sbr': s.setbacks.rear = Math.max(0, v); break; case 'sbs': s.setbacks.side = Math.max(0, v); break;
        case 'covmax': s.coverageMax = Math.max(1, Math.min(100, v)); break; case 'cover': s.cover = v; break;
        case 'gop': s.ground.opacity = v; break; case 'grot': s.ground.rot = v; break;
      }
    });
    return true;
  }
  function panelClick(a) {
    const act = a.dataset.sa; if (!act) return false;
    const sel = selObj();
    if (act === 'rot-l') rotateHouse(-90); else if (act === 'rot-r') rotateHouse(90);
    else if (act === 'del') del(); else if (act === 'add-pt') addPoint(); else if (act === 'rm-pt') removePoint();
    else if (act === 'dup') { const it = findItem(sel.id), id = E.nextId('s'); E.change(plan => { const c = JSON.parse(JSON.stringify(it)); c.id = id; moveItem(c, 5, 5); plan.site.items.push(c); }); S.siteSel = { kind: 'item', id }; E.renderPanels(); }
    else if (act === 'rect') { const w = parseFloat(document.querySelector('#pane-sel [data-g=lw0]').value), d = parseFloat(document.querySelector('#pane-sel [data-g=ld0]').value); if (w > 1 && d > 1) { const b = bbox(site().lot); E.change(plan => { plan.site.lot = rectPts(b[0], b[1], b[0] + w, b[1] + d); }); S.vert = null; } }
    else if (act === 'reseed') E.change(plan => { plan.site.seed = (plan.site.seed % 100000) + 1; });
    else if (act === 'draw') { S.draw = { pts: [] }; E.setTool('draw'); }
    else if (act === 'calib') { S.calib = { pts: [] }; E.setTool('calib'); }
    else if (act === 'calib-cancel') { S.calib = null; E.setTool('select'); E.renderPanels(); }
    else if (act === 'calib-apply') {
      const dist = parseFloat(document.querySelector('#pane-sel [data-g=dist]').value);
      try { const [A, B] = S.calib.pts; E.change(plan => { plan.site.ground = calibrate(plan.site.ground, A, B, dist); }); S.calib = null; E.setTool('select'); S.siteSel = { kind: 'ground' }; E.renderPanels(); E.toast(`Scale set: ${(site().ground.ftPerPx * 12).toFixed(2)} in per pixel.`); }
      catch (err) { E.toast(err.message, true); }
    }
    else if (act === 'img-move') { E.setTool(S.tool === 'image' ? 'select' : 'image'); E.renderPanels(); }
    else if (act === 'img-del') removeImage();
    return true;
  }
  function key(e, k) {
    if (S.tool === 'draw' && k === 'enter') { finishDraw(); return true; }
    if (k === 'escape' && (S.draw || S.calib)) { S.draw = null; S.calib = null; E.setTool('select'); E.renderPanels(); return true; }
    return false;
  }
  // site part of the cost panel
  function costHtml(numIn, fieldFn) {
    const c = S.plan.cost.site, m = siteMetrics(S.plan, S.model), e = estimateSiteCost(m, c);
    return `<hr class="divider"><h3>Site work (optional)</h3>
      <label class="chip${c.on ? ' on' : ''}" style="margin-bottom:8px"><input type="checkbox" data-f="site-on"${c.on ? ' checked' : ''}> Include site work</label>
      <p class="note"><b>Rough placeholders only.</b> Replace every rate with local quotes. Land purchase price is not included.</p>
      ${c.on ? `<div class="kv"><span>Clearing ${m.clearedAcres.toFixed(2)} ac × ${fmtMoney(c.clearingPerAcre)}</span><b>${fmtMoney(e.clearing)}</b></div>
        <div class="kv"><span>Driveway ${Math.round(m.driveway)} sf × ${fmtMoney(c.drivewayPerSf)}</span><b>${fmtMoney(e.driveway)}</b></div>
        <div class="kv"><span>Patios + paths ${Math.round(m.patio + m.path)} sf × ${fmtMoney(c.patioPerSf)}</span><b>${fmtMoney(e.patio)}</b></div>
        <div class="kv"><span>Fence ${Math.round(m.fenceLen)} lf × ${fmtMoney(c.fencePerLf)}</span><b>${fmtMoney(e.fence)}</b></div>
        <div class="kv"><span>Landscaping allowance</span><b>${fmtMoney(e.landscaping)}</b></div>
        <div class="kv"><span>Site work total</span><b>${fmtMoney(e.total)}</b></div>
        ${fieldFn('Clearing', numIn('site-clearingPerAcre', c.clearingPerAcre, 500, 0), '$/acre')}${fieldFn('Driveway', numIn('site-drivewayPerSf', c.drivewayPerSf, 1, 0), '$/sf')}
        ${fieldFn('Patio / path', numIn('site-patioPerSf', c.patioPerSf, 1, 0), '$/sf')}${fieldFn('Fence', numIn('site-fencePerLf', c.fencePerLf, 1, 0), '$/lin ft')}${fieldFn('Landscaping', numIn('site-landscaping', c.landscaping, 500, 0), '$ total')}
        <p class="note">Pools, sheds, septic, well, utilities, grading and permits are not included.</p>` : ''}`;
  }
  function selectFromCheck(c) {
    if (c.site && c.site.length && findItem(c.site[0])) { S.siteSel = { kind: findItem(c.site[0]).pts && site().clears.some(x => x.id === c.site[0]) ? 'clear' : 'item', id: c.site[0] }; S.flash = c.site; S.flashHouse = false; const b = itemBox(findItem(c.site[0])); E.ensureVisible(b); }
    else { S.siteSel = { kind: 'house' }; S.flash = []; S.flashHouse = true; E.ensureVisible(houseBox()); }
    S.flashUntil = performance.now() + 1600; E.renderOverlay(); setTimeout(E.renderOverlay, 1650);
  }
  const lotBox = () => { const b = bbox(site().lot), h = houseBox(); return [Math.min(b[0], h[0]), Math.min(b[1], h[1]), Math.max(b[2], h[2]), Math.max(b[3], h[3])]; };
  return { render, overlay, down, move, hover, add, del, nudge, panel, panelChange, panelClick, key, costHtml, selectFromCheck, lotBox, trees };
}
