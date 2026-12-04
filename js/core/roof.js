// Automatic default roof: flat roof slabs (prairie style) over every room at its wall height, with an overhang
// past the exterior walls. Neighbouring rooms with the same height share one slab; taller rooms step up.
// Returns [[x0, y0, x1, y1, underside height], ...] in plan feet. Pure, no DOM.
export function autoRoofs(model, overhang = 2) {
  const g = model.grid; if (!g) return [];
  const rooms = model.E.rooms, S = g.S, M = Math.ceil(overhang * S);
  const W = g.GW + 2 * M, H = g.GH + 2 * M;
  const z = new Float32Array(W * H).fill(0);
  for (let j = 0; j < g.GH; j++) for (let i = 0; i < g.GW; i++) {
    const k = g.data[j * g.GW + i]; if (k < 0) continue;
    z[(j + M) * W + i + M] = rooms[k].wallH || rooms[k].h;
  }
  // overhang: outside cells within the overhang distance take the highest neighbouring roof
  const out = new Float32Array(z);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    if (z[j * W + i] > 0) continue;
    let best = 0;
    for (let dj = -M; dj <= M; dj++) { const jj = j + dj; if (jj < 0 || jj >= H) continue; for (let di = -M; di <= M; di++) { const ii = i + di; if (ii < 0 || ii >= W) continue; const v = z[jj * W + ii]; if (v > best) best = v; } }
    out[j * W + i] = best;
  }
  // greedy rectangles: horizontal runs per row, merged downwards when identical
  const slabs = [], open = new Map(); // key "i0|i1|z" -> slab
  for (let j = 0; j <= H; j++) {
    const rowRuns = [];
    if (j < H) {
      let i = 0;
      while (i < W) {
        const v = out[j * W + i]; if (v <= 0) { i++; continue; }
        let e = i; while (e < W && out[j * W + e] === v) e++;
        rowRuns.push([i, e, v]); i = e;
      }
    }
    const next = new Map();
    for (const [i0, i1, v] of rowRuns) {
      const key = i0 + '|' + i1 + '|' + v, s = open.get(key);
      if (s) { s.j1 = j + 1; next.set(key, s); open.delete(key); } else next.set(key, { i0, i1, j0: j, j1: j + 1, v });
    }
    for (const s of open.values()) slabs.push(s);
    open.clear(); for (const [k, s] of next) open.set(k, s);
  }
  for (const s of open.values()) slabs.push(s);
  const X = i => g.minX + (i - M) / S, Y = j => g.minY + (j - M) / S;
  return slabs.map(s => [X(s.i0), Y(s.j0), X(s.i1), Y(s.j1), s.v]);
}
