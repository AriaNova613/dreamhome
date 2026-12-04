// Ground image interface. Any source (an uploaded aerial screenshot today; a map-tile renderer later) only has to
// produce this object:
//   { src: 'data:image/...',  // image data (inline data URL only; remote URLs are rejected so the app makes no network calls)
//     pxW, pxH,               // image size in pixels
//     ftPerPx,                // scale
//     x, y,                   // site position (ft) of the image centre
//     rot,                    // rotation in degrees, clockwise on screen
//     opacity }               // 2D display opacity 0..1
// Pure, no DOM.
export const MAX_PX = 2048;

export function imageToSite(g, u, v) { // pixel (u, v) from the image's top-left -> site feet
  const a = g.rot * Math.PI / 180, dx = (u - g.pxW / 2) * g.ftPerPx, dy = (v - g.pxH / 2) * g.ftPerPx;
  return [g.x + dx * Math.cos(a) - dy * Math.sin(a), g.y + dx * Math.sin(a) + dy * Math.cos(a)];
}
export function siteToImage(g, X, Y) {
  const a = g.rot * Math.PI / 180, dx = X - g.x, dy = Y - g.y;
  return [(dx * Math.cos(a) + dy * Math.sin(a)) / g.ftPerPx + g.pxW / 2, (-dx * Math.sin(a) + dy * Math.cos(a)) / g.ftPerPx + g.pxH / 2];
}
export const groundCorners = g => [[0, 0], [g.pxW, 0], [g.pxW, g.pxH], [0, g.pxH]].map(([u, v]) => imageToSite(g, u, v));
// SVG transform that maps image pixels onto site feet.
export const groundTransform = g => `translate(${g.x} ${g.y}) rotate(${g.rot}) scale(${g.ftPerPx}) translate(${-g.pxW / 2} ${-g.pxH / 2})`;

// Calibrate scale from two site points the user clicked (A, B) and the real distance between them.
// Point A stays where it is on the ground; the image scales around it.
export function calibrate(g, A, B, realFt) {
  const pa = siteToImage(g, A[0], A[1]), pb = siteToImage(g, B[0], B[1]), px = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
  if (!(px > 0) || !(realFt > 0)) throw new Error('Pick two different points and a distance above zero.');
  const out = { ...g, ftPerPx: realFt / px };
  const moved = imageToSite(out, pa[0], pa[1]);
  out.x += A[0] - moved[0]; out.y += A[1] - moved[1];
  return out;
}
// Default placement: centre the image on the lot and size it to about 1.3x the lot width.
export function placeGround(src, pxW, pxH, lotBox) {
  const w = (lotBox[2] - lotBox[0]) * 1.3 || 100;
  return { src, pxW, pxH, ftPerPx: w / pxW, x: (lotBox[0] + lotBox[2]) / 2, y: (lotBox[1] + lotBox[3]) / 2, rot: 0, opacity: 0.7 };
}
export const SRC_OK = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
export function normalizeGround(g) {
  if (!g || typeof g !== 'object') return null;
  const n = (v, d) => (typeof v === 'number' && isFinite(v)) ? v : d;
  const src = typeof g.src === 'string' && SRC_OK.test(g.src) ? g.src : '';
  if (!src && !g.omitted) return null;
  return { src, pxW: Math.max(1, n(g.pxW, 1)), pxH: Math.max(1, n(g.pxH, 1)), ftPerPx: Math.max(1e-4, n(g.ftPerPx, 0.1)), x: n(g.x, 0), y: n(g.y, 0), rot: n(g.rot, 0) % 360, opacity: Math.min(1, Math.max(0.05, n(g.opacity, 0.7))), ...(src ? {} : { omitted: true }) };
}
