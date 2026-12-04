// Site drawing: siteBody() for the live editor and siteSvg() for the site-plan export. Pure string output, no DOM.
import { SITE_ITEMS, envelope, lotEdges, siteMetrics, scatterTrees, standingTrees, houseTransform } from './site.js';
import { groundTransform } from './ground.js';
import { planBody, DISCLAIMER } from './svg.js';
import { bbox, centroid } from './geom.js';
import { fmtLen, fmtArea, fmtLand } from './units.js';

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n2 = v => +(+v).toFixed(2);
const P = pts => pts.map(p => `${n2(p[0])},${n2(p[1])}`).join(' ');
export const COVER_FILL = { grass: '#dfe9cf', meadow: '#e8e4c6', wooded: '#cfdcc4' };
const DEFS = `<defs>
<pattern id="ehClear" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="3" fill="#efe6d2"/><path d="M0 0V3" stroke="#d8c8a6" stroke-width="0.5"/></pattern>
<pattern id="ehDeck" width="0.6" height="6" patternUnits="userSpaceOnUse"><rect width="0.6" height="6" fill="#d9bf96"/><path d="M0 0V6" stroke="#b99a6c" stroke-width="0.08"/></pattern>
<pattern id="ehPavers" width="2" height="2" patternUnits="userSpaceOnUse"><rect width="2" height="2" fill="#e4ddd0"/><path d="M0 0H2M0 0V2" stroke="#c9bfae" stroke-width="0.08"/></pattern>
<pattern id="ehGravel" width="2" height="2" patternUnits="userSpaceOnUse"><rect width="2" height="2" fill="#d8d3c8"/><circle cx="0.5" cy="0.6" r="0.18" fill="#b9b2a5"/><circle cx="1.4" cy="1.5" r="0.15" fill="#aaa397"/></pattern>
</defs>`;

// trees: optional precomputed scatterTrees(plan) result (the editor caches it)
export function siteBody(plan, model, opts = {}) {
  const s = plan.site, g = [], t = [], units = opts.units || 'imperial';
  const sel = opts.selected || null;
  const hasImg = !!(s.ground && s.ground.src);
  g.push(`<polygon points="${P(s.lot)}" fill="${COVER_FILL[s.cover]}" fill-opacity="${hasImg ? 0.18 : 1}" stroke="none"/>`);
  if (opts.groundImage && s.ground && s.ground.src) {
    if (opts.clipGround) g.push(`<clipPath id="ehLotClip"><polygon points="${P(s.lot)}"/></clipPath>`);
    g.push(`<g${opts.clipGround ? ' clip-path="url(#ehLotClip)"' : ''}><image href="${s.ground.src}" width="${s.ground.pxW}" height="${s.ground.pxH}" transform="${groundTransform(s.ground)}" opacity="${opts.groundOpacity ?? s.ground.opacity}" preserveAspectRatio="none"/></g>`);
  }
  for (const c of s.clears) g.push(`<polygon points="${P(c.pts)}" fill="url(#ehClear)" fill-opacity="${s.ground && s.ground.src ? 0.55 : 1}" stroke="#a88c55" stroke-width="0.25" stroke-dasharray="1.5 0.8" data-site="${esc(c.id)}"/>`);
  const order = ['lawn', 'bed', 'driveway', 'patio', 'pool', 'path', 'shed', 'hedge', 'fence'];
  for (const kind of order) for (const it of s.items.filter(i => i.kind === kind)) {
    const id = `data-site="${esc(it.id)}"`;
    switch (kind) {
      case 'lawn': g.push(`<polygon points="${P(it.pts)}" fill="#b9d89a" stroke="#8fb36b" stroke-width="0.15" ${id}/>`); break;
      case 'bed': g.push(`<polygon points="${P(it.pts)}" fill="#a3866a" stroke="#7a5f45" stroke-width="0.15" ${id}/>`); for (let k = 0; k < it.pts.length; k++) { const a = it.pts[k], b = it.pts[(k + 1) % it.pts.length]; g.push(`<circle cx="${n2((a[0] + b[0]) / 2 * 0.7 + centroid(it.pts)[0] * 0.3)}" cy="${n2((a[1] + b[1]) / 2 * 0.7 + centroid(it.pts)[1] * 0.3)}" r="0.9" fill="#6f9a4e"/>`); } break;
      case 'driveway': g.push(`<polygon points="${P(it.pts)}" fill="${it.mat === 'gravel' ? 'url(#ehGravel)' : '#c9c6bf'}" stroke="#8d8a83" stroke-width="0.2" ${id}/>`); break;
      case 'patio': g.push(`<polygon points="${P(it.pts)}" fill="url(#${it.mat === 'deck' ? 'ehDeck' : 'ehPavers'})" stroke="#9c8f78" stroke-width="0.2" ${id}/>`); break;
      case 'pool': g.push(`<polygon points="${P(it.pts)}" fill="#8fd0e6" stroke="#d9d4c8" stroke-width="1.2" stroke-linejoin="round" ${id}/>`); break;
      case 'path': g.push(`<polyline points="${P(it.pts)}" fill="none" stroke="#bfb8aa" stroke-width="${it.w}" stroke-linejoin="round" ${id}/><polyline points="${P(it.pts)}" fill="none" stroke="#e7e1d5" stroke-width="${Math.max(0.1, it.w - 0.4)}" stroke-linejoin="round" pointer-events="none"/>`); break;
      case 'shed': { const b = bbox(it.pts); g.push(`<polygon points="${P(it.pts)}" fill="#9d9a93" stroke="#333" stroke-width="0.3" ${id}/><path d="M${n2(b[0])} ${n2(b[1])}L${n2(b[2])} ${n2(b[3])}M${n2(b[2])} ${n2(b[1])}L${n2(b[0])} ${n2(b[3])}" stroke="#77746e" stroke-width="0.12" pointer-events="none"/>`); break; }
      case 'hedge': g.push(`<polyline points="${P(it.pts)}" fill="none" stroke="#4f7a3a" stroke-width="${it.w}" stroke-linecap="round" stroke-linejoin="round" ${id}/>`); break;
      case 'fence': g.push(`<polyline points="${P(it.pts)}" fill="none" stroke="#5a4636" stroke-width="0.35" ${id}/><polyline points="${P(it.pts)}" fill="none" stroke="#5a4636" stroke-width="1.1" stroke-dasharray="0.3 7.7" pointer-events="none"/>`); break;
    }
  }
  // lot line and buildable envelope
  g.push(`<polygon points="${P(s.lot)}" fill="none" stroke="#7d3c2a" stroke-width="${opts.lotStroke || 0.45}" stroke-dasharray="4 1 1 1" pointer-events="none"/>`);
  const env = envelope(s);
  if (env && opts.envelope !== false) g.push(`<polygon points="${P(env)}" fill="none" stroke="#c06a2b" stroke-width="0.25" stroke-dasharray="1.2 0.8" pointer-events="none"/>`);
  // trees on top
  const trees = [...(opts.trees || scatterTrees(plan)).map(x => ({ ...x, auto: true })), ...standingTrees(plan)];
  for (const tr of trees) {
    const r = tr.d / 2, id = tr.auto ? '' : ` data-site="${esc(tr.id)}"`;
    if (tr.type === 'conifer') t.push(`<circle cx="${n2(tr.x)}" cy="${n2(tr.y)}" r="${n2(r)}" fill="#3f6b45" fill-opacity="0.78" stroke="#2c4d31" stroke-width="0.15"${id}/><circle cx="${n2(tr.x)}" cy="${n2(tr.y)}" r="${n2(r * 0.18)}" fill="#2c4d31" pointer-events="none"/>`);
    else t.push(`<circle cx="${n2(tr.x)}" cy="${n2(tr.y)}" r="${n2(r)}" fill="#6d9a52" fill-opacity="0.7" stroke="#4d7539" stroke-width="0.15"${id}/><circle cx="${n2(tr.x)}" cy="${n2(tr.y)}" r="0.4" fill="#5a4636" pointer-events="none"/>`);
  }
  if (sel) void sel;
  return { defs: DEFS, ground: g.join(''), top: t.join(''), units };
}

export function siteSvg(plan, model, opts = {}) {
  const s = plan.site, units = opts.units || 'imperial', PX = opts.px || 6;
  const lb = bbox(s.lot), m = siteMetrics(plan, model);
  const W = lb[2] - lb[0], H = lb[3] - lb[1], k = Math.min(3, Math.max(0.7, Math.max(W, H) / 110));
  const X0 = lb[0] - 14 * k, Y0 = lb[1] - 16 * k, TBH = 30 * k, X1 = Math.max(lb[2] + 14 * k, X0 + 150 * k), Y1 = lb[3] + 14 * k + TBH;
  const o = [];
  const T = (txt, x, y, size, attr = '') => o.push(`<text x="${n2(x)}" y="${n2(y)}" font-size="${n2(size)}" ${attr}>${esc(txt)}</text>`);
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n2(X0)} ${n2(Y0)} ${n2(X1 - X0)} ${n2(Y1 - Y0)}" width="${Math.round((X1 - X0) * PX)}" height="${Math.round((Y1 - Y0) * PX)}" font-family="Arial, Helvetica, sans-serif" text-anchor="middle">`);
  o.push(`<title>${esc(plan.meta.title)} - concept site plan</title>`);
  const b = siteBody(plan, model, { units, groundImage: opts.groundImage !== false, groundOpacity: 0.55, clipGround: true });
  o.push(b.defs, `<rect x="${n2(X0)}" y="${n2(Y0)}" width="${n2(X1 - X0)}" height="${n2(Y1 - Y0)}" fill="#fff"/>`, b.ground);
  if (plan.rooms.length) o.push(`<g transform="${houseTransform(s.house)}">${planBody(plan, model, { units, furniture: false, labels: true })}</g>`);
  o.push(b.top);
  // lot edge lengths
  for (const e of lotEdges(s)) {
    const mx = (e.a[0] + e.b[0]) / 2 + e.out[0] * 2.6 * k, my = (e.a[1] + e.b[1]) / 2 + e.out[1] * 2.6 * k;
    let ang = Math.atan2(e.b[1] - e.a[1], e.b[0] - e.a[0]) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
    T(`${fmtLen(e.len, units)}${e.cls === 'front' ? ' (street)' : ''}`, mx, my + 0.4 * k, 1.3 * k, `fill="#7d3c2a" font-weight="bold" transform="rotate(${n2(ang)} ${n2(mx)} ${n2(my)})"`);
  }
  const sv = { S: [0, 1], N: [0, -1], E: [1, 0], W: [-1, 0] }[s.street];
  const cx = (lb[0] + lb[2]) / 2, cy = (lb[1] + lb[3]) / 2;
  T('STREET', cx + sv[0] * (W / 2 + 8 * k), cy + sv[1] * (H / 2 + 8 * k) + 0.5 * k, 1.5 * k, `fill="#888" letter-spacing="0.4"${sv[0] ? ` transform="rotate(-90 ${n2(cx + sv[0] * (W / 2 + 8 * k))} ${n2(cy)})"` : ''}`);
  // north arrow and scale bar
  o.push(`<g transform="translate(${n2(X1 - 7 * k)} ${n2(Y0 + 7 * k)}) scale(${n2(k)}) rotate(${n2(s.northDeg)})"><circle r="3.6" fill="#fff" stroke="#333" stroke-width="0.15"/><path d="M0 -3.2 L1.3 2 L0 1.1 L-1.3 2 Z" fill="#222"/><text y="-4.2" font-size="1.6" font-weight="bold">N</text></g>`);
  const TB = lb[3] + 12 * k, tx = X0 + 2 * k, A = 'text-anchor="start"';
  o.push(`<rect x="${n2(X0 + k)}" y="${n2(TB)}" width="${n2(X1 - X0 - 2 * k)}" height="${n2(TBH)}" fill="#fff" stroke="#222" stroke-width="0.2"/>`);
  T(`${plan.meta.title} - concept site plan`, tx, TB + 3 * k, 2 * k, A + ' font-weight="bold" fill="#111"');
  const rows = [['Lot', fmtLand(m.lotArea, units)], ['House footprint (incl. garage)', fmtArea(m.footprint, units)], ['Sheds / outbuildings', fmtArea(m.sheds, units)], ['Lot coverage (buildings)', `${m.coverage.toFixed(1)}%`],
    ['Hard surfaces (driveway, paths, patios)', fmtArea(m.hard, units)], ['Pool', fmtArea(m.pool, units)], ['Lawn', fmtArea(m.lawn, units)], ['Cleared area', fmtLand(m.cleared, units)]];
  rows.forEach(([a, v], i) => { const col = i < 4 ? 0 : 1, y = TB + (6 + (i % 4) * 2.1) * k, x = tx + col * 70 * k; T(a, x, y, 1.15 * k, A + ' fill="#444"'); T(v, x + 64 * k, y, 1.15 * k, 'text-anchor="end" font-weight="bold" fill="#111"'); });
  T(`Setbacks drawn (dashed orange): front ${fmtLen(s.setbacks.front, units)}, rear ${fmtLen(s.setbacks.rear, units)}, side ${fmtLen(s.setbacks.side, units)}. Lot line dash-dot. Ground cover: ${s.cover}. Areas to centrelines; cleared area is approximate.`, tx, TB + 15.4 * k, 1.05 * k, A + ' fill="#333"');
  T(`${DISCLAIMER}. Not a survey. Lot lines, setbacks and areas are user inputs; zoning, grading, drainage and septic/well rules are not checked.`, tx, TB + 17.8 * k, 1.1 * k, A + ' font-weight="bold" fill="#b0261c"');
  T(`Made with Everhall Plan${opts.date ? '  |  ' + opts.date : ''}`, tx, TB + 19.8 * k, 1 * k, A + ' fill="#666"');
  const mStep = units === 'metric' ? (k > 1.5 ? 10 : 5) : 0, step = units === 'metric' ? mStep / 0.3048 : (k > 1.5 ? 25 : 10);
  o.push(`<g transform="translate(${n2(tx)} ${n2(TB + 23 * k)})">`);
  for (let i = 0; i < 4; i++) o.push(`<rect x="${n2(i * step)}" y="0" width="${n2(step)}" height="${n2(0.9 * k)}" fill="${i % 2 ? '#fff' : '#222'}" stroke="#222" stroke-width="0.1"/>`);
  for (let i = 0; i <= 4; i++) T(units === 'metric' ? `${i * mStep}${i === 4 ? ' m' : ''}` : `${i * step}${i === 4 ? ' ft' : ''}`, i * step, 2.6 * k, 1 * k, 'fill="#333"');
  o.push('</g></svg>');
  return o.join('\n');
}
export { SITE_ITEMS };
