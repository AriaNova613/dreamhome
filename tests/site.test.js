// Site layer tests. Run from the everhall folder:  node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyPlan, normalizePlan, clonePlan } from '../js/core/plan.js';
import { computeModel } from '../js/core/model.js';
import { runChecks } from '../js/core/checks.js';
import { polyArea, offsetPolygon, rectPts, pointInPoly, insidePoly } from '../js/core/geom.js';
import { defaultSite, envelope, lotEdges, siteMetrics, scatterTrees, standingTrees, runSiteChecks, houseToSite, siteToHouse, houseRects, newItem, estimateSiteCost, DEFAULT_SITE_COST, unionAreaInLot } from '../js/core/site.js';
import { calibrate, imageToSite, siteToImage, normalizeGround, groundCorners } from '../js/core/ground.js';
import { siteSvg } from '../js/core/sitesvg.js';
import { planDxf } from '../js/core/dxf.js';
import { DISCLAIMER } from '../js/core/svg.js';
import { TEMPLATES } from '../js/core/templates.js';

const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
// A 100 x 200 ft lot (street at the bottom) with a 40 x 30 house.
function lotPlan() {
  const p = emptyPlan('Site test');
  p.rooms.push({ id: 'A', type: 'living', name: 'Living', r: [0, 0, 40, 30], h: 9, floor: 'wood' });
  p.site = defaultSite(p.rooms);
  p.site.lot = rectPts(-30, -100, 70, 100);
  p.site.setbacks = { front: 25, rear: 20, side: 10 };
  return p;
}

test('phase-1 project (no site) migrates to a default lot around the house', () => {
  const old = { format: 'everhall-plan', version: 1, meta: { title: 'Old' }, rooms: [{ id: 'a', type: 'living', name: 'L', r: [0, 0, 30, 20], h: 9 }], openings: [], open: [], furn: [], cost: { tier: 'high' } };
  const p = normalizePlan(old);
  assert.ok(p.site, 'site created');
  assert.deepEqual(p.site.house, { x: 0, y: 0, rot: 0 });
  assert.equal(p.site.street, 'S'); assert.equal(p.site.northDeg, 0);
  for (const c of rectPts(0, 0, 30, 20)) assert.ok(pointInPoly(c, p.site.lot));
  assert.deepEqual(p.site.lot, rectPts(-20, -35, 50, 50));
  assert.equal(p.cost.tier, 'high'); assert.equal(p.cost.site.on, false); assert.equal(p.cost.site.clearingPerAcre, DEFAULT_SITE_COST.clearingPerAcre);
  const c = runChecks(p, computeModel(p));
  assert.ok(!c.some(x => ['house-lot', 'setback', 'coverage'].includes(x.code)), 'default lot satisfies default setbacks');
});

test('polygon area and edge classification', () => {
  assert.equal(polyArea(rectPts(0, 0, 10, 20)), 200);
  assert.equal(polyArea([[0, 0], [10, 0], [10, 5], [5, 5], [5, 10], [0, 10]]), 75); // L shape
  assert.equal(polyArea([[0, 0], [0, 10], [10, 10], [10, 0]]), 100); // either winding
  const p = lotPlan(), e = lotEdges(p.site);
  assert.deepEqual(e.map(x => x.cls), ['rear', 'side', 'front', 'side']);
  p.site.street = 'E';
  assert.deepEqual(lotEdges(p.site).map(x => x.cls), ['side', 'front', 'side', 'rear']);
});

test('setback envelope insets each edge by its own setback', () => {
  const p = lotPlan(), env = envelope(p.site);
  assert.deepEqual(env.map(q => q.map(v => Math.round(v * 1000) / 1000)), [[-20, -80], [60, -80], [60, 75], [-20, 75]]);
  assert.equal(offsetPolygon(rectPts(0, 0, 10, 10), [6, 6, 6, 6]), null, 'collapses');
  // irregular (trapezoid) lot still gives an envelope inside the lot
  const trap = [[0, 0], [100, 0], [80, 120], [20, 120]], env2 = offsetPolygon(trap, [10, 10, 10, 10]);
  assert.ok(env2 && insidePoly(env2, trap));
});

test('coverage, hard surfaces and clearing area', () => {
  const p = lotPlan(), m0 = siteMetrics(p, computeModel(p));
  assert.equal(m0.lotArea, 20000); assert.ok(near(m0.lotAcres, 20000 / 43560));
  assert.equal(m0.footprint, 1200); assert.ok(near(m0.coverage, 6));
  p.site.items.push({ id: 's1', ...newItem('shed', 50, -50) }, { id: 's2', ...newItem('driveway', 50, 60) }, { id: 's3', ...newItem('path', 0, 50) }, { id: 's4', ...newItem('fence', 0, -90) });
  p.site.clears.push({ id: 'c1', pts: rectPts(-30, -100, 20, -60) }, { id: 'c2', pts: rectPts(0, -80, 30, -50) }); // overlap 20x20 = 400
  p.site.clears.push({ id: 'c3', pts: rectPts(60, 80, 90, 110) }); // half outside the lot: inside part 10x20
  const m = siteMetrics(p, computeModel(p));
  assert.equal(m.sheds, 120); assert.ok(near(m.coverage, (1200 + 120) / 20000 * 100));
  assert.equal(m.driveway, 360); assert.equal(m.path, 64); assert.equal(m.hard, 424); assert.equal(m.fenceLen, 30);
  assert.equal(m.cleared, 2000 + 900 - 400 + 200);
  assert.equal(unionAreaInLot([], p.site.lot), 0);
});

test('tree scatter is deterministic and avoids clearings, the house and hard surfaces', () => {
  const p = lotPlan();
  assert.deepEqual(scatterTrees(p), [], 'grass lot has no trees');
  p.site.cover = 'wooded'; p.site.seed = 42;
  const a = scatterTrees(p), b = scatterTrees(clonePlan(p));
  assert.ok(a.length > 15); assert.deepEqual(a, b);
  p.site.seed = 43; assert.notDeepEqual(scatterTrees(p), a); p.site.seed = 42;
  const clear = rectPts(-30, -100, 70, -40);
  p.site.clears.push({ id: 'c1', pts: clear });
  p.site.items.push({ id: 's1', ...newItem('driveway', 50, 70) });
  const c = scatterTrees(p);
  assert.ok(c.length < a.length);
  for (const t of c) {
    assert.ok(pointInPoly([t.x, t.y], p.site.lot));
    assert.ok(!pointInPoly([t.x, t.y], clear), 'not in the clearing');
    assert.ok(!(t.x > -12 && t.x < 52 && t.y > -12 && t.y < 42), 'clear of the house plus margin');
    assert.ok(!pointInPoly([t.x, t.y], p.site.items[0].pts), 'not on the driveway');
  }
  // trees outside the new clearing and driveway are unchanged (clearing removes, does not reshuffle)
  const key = t => `${t.x},${t.y}`, kept = new Set(c.map(key));
  for (const t of a) if (!pointInPoly([t.x, t.y], clear) && t.y < 45) assert.ok(kept.has(key(t)), key(t));
  // user trees inside a clearing are treated as removed
  p.site.items.push({ id: 't1', ...newItem('tree', 0, -90) });
  assert.equal(standingTrees(p).length, 0);
});

test('house placement transforms round-trip and rotate in 90 degree steps', () => {
  for (const rot of [0, 90, 180, 270]) {
    const h = { x: 12, y: -7, rot };
    const [X, Y] = houseToSite(h, 3, 5), back = siteToHouse(h, X, Y);
    assert.ok(near(back[0], 3) && near(back[1], 5), `rot ${rot}`);
  }
  assert.deepEqual(houseToSite({ x: 0, y: 0, rot: 90 }, 10, 0).map(v => v + 0), [0, 10]);
  const p = lotPlan(); p.site.house = { x: 5, y: 5, rot: 90 };
  assert.deepEqual(houseRects(p)[0].r, [-25, 5, 5, 45]);
});

test('site checks: lot line, setbacks, outside elements, driveway, coverage, trees', () => {
  const p = lotPlan(), codes = () => runSiteChecks(p, computeModel(p)).map(c => c.code);
  assert.deepEqual(codes().filter(c => c !== 'lot'), []);
  p.site.house = { x: 0, y: 50, rot: 0 }; // house now 20 ft from the front line (y 80..100... house spans 50..80)
  assert.ok(codes().includes('setback'));
  const sb = runSiteChecks(p, computeModel(p)).find(c => c.code === 'setback');
  assert.match(sb.msg, /front lot line/); assert.deepEqual(sb.rooms, ['A']);
  p.site.house = { x: 50, y: 0, rot: 0 }; // sticks out of the east side
  assert.ok(codes().includes('house-lot'));
  p.site.house = { x: 0, y: 0, rot: 0 };
  p.site.items.push({ id: 's1', ...newItem('patio', 80, 0) });
  assert.ok(runSiteChecks(p, computeModel(p)).some(c => c.code === 'item-outside' && c.site[0] === 's1'));
  p.site.items = [{ id: 'd1', ...newItem('driveway', 50, 30) }];
  assert.ok(codes().includes('driveway-street'));
  p.site.items = [{ id: 'd1', kind: 'driveway', mat: 'paved', pts: rectPts(45, 40, 57, 100) }];
  assert.ok(!codes().includes('driveway-street'));
  p.site.coverageMax = 5; assert.ok(codes().includes('coverage')); p.site.coverageMax = 35;
  p.site.clears.push({ id: 'c1', pts: rectPts(-30, -100, 70, -50) });
  p.site.items.push({ id: 't1', ...newItem('tree', 0, -80) }, { id: 't2', ...newItem('tree', 10, 10) });
  const cs = runSiteChecks(p, computeModel(p));
  assert.ok(cs.some(c => c.code === 'tree-cleared' && c.site[0] === 't1'));
  assert.ok(cs.some(c => c.code === 'tree-house' && c.site[0] === 't2'));
  p.site.setbacks = { front: 120, rear: 120, side: 10 }; assert.ok(codes().includes('no-envelope'));
});

test('ground image interface: transforms and two-point calibration', () => {
  const g = { src: '', pxW: 1000, pxH: 500, ftPerPx: 0.2, x: 10, y: 20, rot: 30, opacity: 0.7 };
  const s = imageToSite(g, 123, 456), back = siteToImage(g, s[0], s[1]);
  assert.ok(near(back[0], 123) && near(back[1], 456));
  assert.ok(near(imageToSite(g, 500, 250)[0], 10) && near(imageToSite(g, 500, 250)[1], 20));
  const A = imageToSite(g, 100, 100), B = imageToSite(g, 400, 100); // 300 px apart = 60 ft at 0.2
  const c = calibrate(g, A, B, 90);
  assert.ok(near(c.ftPerPx, 0.3));
  const A2 = imageToSite(c, 100, 100), B2 = imageToSite(c, 400, 100);
  assert.ok(near(A2[0], A[0]) && near(A2[1], A[1]), 'point A stays put');
  assert.ok(near(Math.hypot(B2[0] - A2[0], B2[1] - A2[1]), 90));
  assert.throws(() => calibrate(g, A, A, 10));
  assert.equal(groundCorners(g).length, 4);
  assert.equal(normalizeGround({ src: 'https://example.com/x.png', pxW: 10, pxH: 10 }), null, 'remote images rejected');
  assert.equal(normalizeGround({ src: 'data:image/png;base64,AAAA', pxW: 10, pxH: 10, ftPerPx: 1 }).src, 'data:image/png;base64,AAAA');
});

test('clonePlan shares the ground image string and normalizePlan keeps site data', () => {
  const p = lotPlan(); p.site.ground = { src: 'data:image/png;base64,' + 'A'.repeat(1000), pxW: 10, pxH: 10, ftPerPx: 1, x: 0, y: 0, rot: 0, opacity: 0.5 };
  p.site.items.push({ id: 's1', ...newItem('hedge', 0, 60) }); p.site.clears.push({ id: 'c1', pts: rectPts(0, 50, 10, 60) });
  const c = clonePlan(p);
  assert.equal(c.site.ground.src, p.site.ground.src); assert.equal(p.site.ground.src.length, 1022);
  assert.deepEqual(normalizePlan(JSON.parse(JSON.stringify(p))).site, p.site);
});

test('site cost placeholders', () => {
  const e = estimateSiteCost({ clearedAcres: 0.5, driveway: 400, patio: 100, path: 50, fenceLen: 100 }, DEFAULT_SITE_COST);
  assert.equal(e.clearing, 4000); assert.equal(e.driveway, 4800); assert.equal(e.patio, 4500); assert.equal(e.fence, 4500);
  assert.equal(e.total, 4000 + 4800 + 4500 + 4500 + 15000);
});

for (const [key, t] of Object.entries(TEMPLATES)) {
  test(`template ${key}: site plan SVG and DXF site layers`, () => {
    const p = t.make(), m = computeModel(p), sm = siteMetrics(p, m);
    assert.ok(sm.lotArea > 5000 && sm.coverage > 5 && sm.coverage < 35);
    assert.ok(p.site.items.length >= 5);
    assert.deepEqual(runSiteChecks(p, m).filter(c => c.level !== 'info'), []);
    const svg = siteSvg(p, m, { date: '2026-01-01' });
    assert.match(svg, /^<svg xmlns/); assert.ok(svg.includes(DISCLAIMER)); assert.ok(svg.includes('concept site plan'));
    assert.ok(svg.includes('Lot coverage')); assert.ok(svg.includes('(street)'));
    assert.ok(!/NaN|undefined/.test(svg));
    const dxf = planDxf(p, m);
    for (const layer of ['L-LOT', 'L-SETBACK', 'L-HARD', 'L-PLANT', 'A-WALL-EXT']) assert.ok(dxf.includes('\r\n' + layer + '\r\n'), layer);
    if (p.site.clears.length) assert.ok(dxf.includes('\r\nL-CLEAR\r\n'));
    assert.ok(!/NaN|undefined/.test(dxf)); assert.equal(dxf.split('\r\n').length % 2, 1);
  });
}
test('wooded template has procedural trees outside its clearing', () => {
  const p = TEMPLATES.home4.make(), trees = scatterTrees(p);
  assert.ok(trees.length > 20);
  for (const t of trees) assert.ok(!pointInPoly([t.x, t.y], p.site.clears[0].pts));
});
test('north direction rotates the arrows on the house plan and site plan', async () => {
  const { planSvg } = await import('../js/core/svg.js');
  const p = TEMPLATES.bungalow2.make(); p.site.northDeg = 30; p.site.house.rot = 90;
  const m = computeModel(p);
  assert.ok(planSvg(p, m).includes('rotate(-60)'), 'house plan arrow = north minus house rotation');
  assert.ok(siteSvg(p, m).includes('rotate(30)'));
});
