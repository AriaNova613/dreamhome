// Small 2D geometry helpers for polygons and polylines. Points are [x, y] in feet. Pure, no DOM.
export const rectPts = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
export function signedArea(pts) { let s = 0; for (let i = 0, n = pts.length; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; }
export const polyArea = pts => Math.abs(signedArea(pts));
export function polyLen(pts, closed = false) { let s = 0; const n = pts.length; for (let i = 0; i < n - (closed ? 0 : 1); i++) { const a = pts[i], b = pts[(i + 1) % n]; s += Math.hypot(b[0] - a[0], b[1] - a[1]); } return s; }
export function bbox(pts) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return [x0, y0, x1, y1]; }
export function centroid(pts) {
  const A = signedArea(pts); if (Math.abs(A) < 1e-9) { const n = pts.length; return [pts.reduce((s, p) => s + p[0], 0) / n, pts.reduce((s, p) => s + p[1], 0) / n]; }
  let cx = 0, cy = 0; for (let i = 0, n = pts.length; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n], f = a[0] * b[1] - b[0] * a[1]; cx += (a[0] + b[0]) * f; cy += (a[1] + b[1]) * f; }
  return [cx / (6 * A), cy / (6 * A)];
}
export function pointInPoly(p, pts) {
  let inside = false; const [x, y] = p;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function distToSeg(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
export function distToBoundary(p, pts, closed = true) { let d = Infinity; const n = pts.length; for (let i = 0; i < n - (closed ? 0 : 1); i++) d = Math.min(d, distToSeg(p, pts[i], pts[(i + 1) % n])); return d; }
const orient = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
// proper crossing of segments ab and cd (touching endpoints does not count)
export function segsCross(a, b, c, d) { const o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b); return o1 * o2 < 0 && o3 * o4 < 0; }
export function edges(pts, closed = true) { const out = []; for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) out.push([pts[i], pts[(i + 1) % pts.length]]); return out; }
// true when polygon/polyline `inner` lies inside polygon `outer` (all points inside or on the boundary, no edge crossings)
export function insidePoly(inner, outer, closed = true, tol = 0.01) {
  for (const p of inner) if (!pointInPoly(p, outer) && distToBoundary(p, outer) > tol) return false;
  for (const [a, b] of edges(inner, closed)) for (const [c, d] of edges(outer)) if (segsCross(a, b, c, d)) return false;
  return true;
}
// Inset a polygon by a distance per edge (edge i runs from pts[i] to pts[i+1]). Returns null when it collapses.
// Exact for convex lots; fine for gently irregular ones.
export function offsetPolygon(pts, dists) {
  const n = pts.length, sgn = signedArea(pts) > 0 ? 1 : -1, lines = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const nrm = [-d[1] * sgn, d[0] * sgn], o = dists[i];
    lines.push({ p: [a[0] + nrm[0] * o, a[1] + nrm[1] * o], d });
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const L1 = lines[(i - 1 + n) % n], L2 = lines[i], den = L1.d[0] * L2.d[1] - L1.d[1] * L2.d[0];
    if (Math.abs(den) < 1e-9) { out.push(L2.p); continue; }
    const t = ((L2.p[0] - L1.p[0]) * L2.d[1] - (L2.p[1] - L1.p[1]) * L2.d[0]) / den;
    out.push([L1.p[0] + L1.d[0] * t, L1.p[1] + L1.d[1] * t]);
  }
  for (let i = 0; i < n; i++) { // an edge that flipped direction means the setbacks overlap there
    const a = out[i], b = out[(i + 1) % n], d = lines[i].d;
    if ((b[0] - a[0]) * d[0] + (b[1] - a[1]) * d[1] <= 1e-9) return null;
  }
  const s2 = signedArea(out);
  if (Math.sign(s2) !== sgn || Math.abs(s2) >= Math.abs(signedArea(pts)) + 1e-6 || Math.abs(s2) < 1) return null;
  for (const [a, b] of edges(out)) for (const [c, d] of edges(out)) if (a !== c && segsCross(a, b, c, d)) return null;
  return out;
}
// Deterministic pseudo-random generator (mulberry32).
export function rng(seed) { let s = seed >>> 0; return () => { s = s + 0x6D2B79F5 >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const r2 = v => Math.round(v * 100) / 100;
