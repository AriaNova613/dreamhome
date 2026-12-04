// Run from the everhall folder:  node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyPlan, normalizePlan, clonePlan, openingSeg } from '../js/core/plan.js';
import { computeModel, wrect } from '../js/core/model.js';
import { runChecks } from '../js/core/checks.js';
import { estimate } from '../js/core/cost.js';
import { autoRoofs } from '../js/core/roof.js';
import { planSvg, planBody, DISCLAIMER } from '../js/core/svg.js';
import { planDxf, scheduleCsv } from '../js/core/dxf.js';
import { TEMPLATES } from '../js/core/templates.js';
import { ftin } from '../js/core/units.js';

// Two 10x10 rooms side by side: A [0,0,10,10], B [10,0,20,10]
function twoRooms() {
  const p = emptyPlan('Test');
  p.rooms.push({ id: 'A', type: 'bedroom', name: 'Room A', r: [0, 0, 10, 10], h: 9, floor: 'wood' });
  p.rooms.push({ id: 'B', type: 'living', name: 'Room B', r: [10, 0, 20, 10], h: 9, floor: 'wood' });
  return p;
}
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

test('ftin formats feet and inches', () => {
  assert.equal(ftin(12.5), `12'-6"`);
  assert.equal(ftin(2 + 8 / 12), `2'-8"`);
  assert.equal(ftin(9.999), `10'-0"`);
});

test('wall derivation: exterior and interior walls between two rooms', () => {
  const m = computeModel(twoRooms());
  assert.deepEqual(m.bounds, [0, 0, 20, 10]);
  const ext = m.runs.filter(r => r.ext), int = m.runs.filter(r => !r.ext);
  assert.equal(int.length, 1, 'one interior wall');
  assert.equal(int[0].o, 'v'); assert.equal(int[0].pos, 10); assert.equal(int[0].a, 0); assert.equal(int[0].b, 10); assert.equal(int[0].t, 0.5);
  // perimeter: top and bottom split per room (2+2), left and right (1+1)
  assert.equal(ext.length, 6);
  const perim = ext.reduce((s, r) => s + (r.b - r.a), 0);
  assert.equal(perim, 60);
  assert.ok(ext.every(r => r.t === 1 && r.h === 9));
});

test('open pair removes the wall and adds a header when ceilings differ', () => {
  const p = twoRooms(); p.open.push(['A', 'B']);
  let m = computeModel(p);
  assert.equal(m.runs.filter(r => !r.ext).length, 0);
  assert.equal(m.headers.length, 0);
  p.rooms[1].h = 11; m = computeModel(p);
  assert.equal(m.headers.length, 1); assert.equal(m.headers[0].z0, 9); assert.equal(m.headers[0].z1, 11);
});

test('garage (unheated) next to a heated room gets an exterior-grade wall', () => {
  const p = twoRooms(); p.rooms[1].type = 'garage'; p.rooms[1].cond = false;
  const m = computeModel(p);
  const mid = m.runs.find(r => r.o === 'v' && r.pos === 10);
  assert.ok(mid.ext); assert.equal(mid.t, 1);
  assert.equal(m.living, 100); assert.equal(m.garageA, 100);
});

test('areas and schedule', () => {
  const m = computeModel(twoRooms());
  assert.equal(m.living, 200);
  assert.deepEqual(m.sched.map(s => s.area), [100, 100]);
});

test('door and window cuts split wall pieces correctly', () => {
  const p = twoRooms();
  p.openings.push({ id: 'd1', kind: 'door', room: 'A', side: 'E', at: 3, w: 3, type: 'door', head: 6.67, swing: 'in', hinge: 'a' });
  p.openings.push({ id: 'w1', kind: 'window', room: 'A', side: 'N', at: 2, w: 4, sill: 3, head: 7 });
  const m = computeModel(p);
  assert.equal(m.problems.length, 0, JSON.stringify(m.problems));
  const d = m.openings.find(o => o.id === 'd1');
  assert.equal(d.o, 'v'); assert.equal(d.pos, 10); assert.equal(d.a, 3); assert.equal(d.b, 6);
  assert.equal(d.opt.side, -1, 'swing in to room A (west of the wall) is toward -x');
  const midPieces = m.pieces.filter(w => w.o === 'v' && w.pos === 10).sort((a, b) => a.a - b.a);
  assert.deepEqual(midPieces.map(w => [w.a, w.b]), [[0, 3], [6, 10]]);
  assert.equal(midPieces[0].capA, true); assert.equal(midPieces[0].capB, false);
  const w = m.openings.find(o => o.id === 'w1');
  assert.equal(w.o, 'h'); assert.equal(w.pos, 0); assert.equal(w.a, 2); assert.equal(w.b, 6); assert.ok(w.ext);
  const top = m.pieces.filter(x => x.o === 'h' && x.pos === 0 && x.b <= 10).sort((a, b) => a.a - b.a);
  assert.deepEqual(top.map(x => [x.a, x.b]), [[0, 2], [6, 10]]);
  // wall rectangle includes the end cap
  assert.deepEqual(wrect(top[0]), [-0.5, -0.5, 2, 0.5]);
});

test('bad openings are reported, not thrown', () => {
  const p = twoRooms(); p.open.push(['A', 'B']);
  p.openings.push({ id: 'd1', kind: 'door', room: 'A', side: 'E', at: 3, w: 3, type: 'door', head: 6.67, swing: 'in', hinge: 'a' }); // wall is open
  p.openings.push({ id: 'd2', kind: 'door', room: 'A', side: 'N', at: 9, w: 3, type: 'door', head: 6.67, swing: 'in', hinge: 'a' }); // past the end
  p.openings.push({ id: 'w1', kind: 'window', room: 'B', side: 'N', at: 1, w: 4, sill: 3, head: 12 }); // too tall
  p.openings.push({ id: 'w2', kind: 'window', room: 'B', side: 'N', at: 3, w: 4, sill: 3, head: 7 }); // overlaps w1
  const m = computeModel(p);
  const codes = m.problems.map(x => x.code).sort();
  assert.deepEqual(codes, ['opening-off-wall', 'opening-off-wall', 'opening-overlap', 'opening-tall']);
  assert.equal(m.openings.find(o => o.id === 'w1').head, 9);
});

test('overlapping rooms are flagged as errors', () => {
  const p = twoRooms(); p.rooms[1].r = [8, 0, 18, 10];
  const m = computeModel(p);
  const o = m.problems.find(x => x.code === 'overlap');
  assert.ok(o); assert.deepEqual(o.rooms, ['A', 'B']); assert.match(o.msg, /20 sq ft/);
});

test('plan checks: bedroom window, access, narrow door, narrow hall, reachability, glazing', () => {
  const p = emptyPlan('Checks');
  p.rooms.push({ id: 'F', type: 'foyer', name: 'Foyer', r: [0, 0, 10, 10], h: 9, floor: 'tile' });
  p.rooms.push({ id: 'H', type: 'hall', name: 'Hall', r: [10, 0, 12.5, 10], h: 9, floor: 'wood' });
  p.rooms.push({ id: 'B', type: 'bedroom', name: 'Bedroom', r: [12.5, 0, 24.5, 10], h: 9, floor: 'wood' });
  p.rooms.push({ id: 'X', type: 'den', name: 'Den', r: [0, 10, 10, 20], h: 9, floor: 'wood' });
  p.rooms.push({ id: 'P', type: 'powder', name: 'Tiny bath', r: [10, 10, 13, 13], h: 9, floor: 'tile' });
  p.open.push(['F', 'H']);
  p.openings.push({ id: 'e', kind: 'door', room: 'F', side: 'N', at: 3, w: 3, type: 'entry', head: 7, swing: 'in', hinge: 'a' });
  p.openings.push({ id: 'd', kind: 'door', room: 'B', side: 'W', at: 2, w: 2.5, type: 'door', head: 6.67, swing: 'in', hinge: 'a' });
  p.openings.push({ id: 'w', kind: 'window', room: 'F', side: 'W', at: 2, w: 4, sill: 3, head: 7 });
  const m = computeModel(p), c = runChecks(p, m), codes = c.map(x => x.code);
  assert.ok(codes.includes('bedroom-window'));
  assert.ok(codes.includes('door-narrow'));
  assert.ok(codes.includes('hall-narrow'));
  assert.ok(c.some(x => x.code === 'no-access' && x.rooms[0] === 'X'));
  assert.ok(c.some(x => x.code === 'small-room' && x.rooms[0] === 'P'));
  assert.ok(codes.includes('glazing'));
  // make the den reachable only from the bedroom side: add a door between den and tiny bath; tiny bath is not linked to the entry
  p.openings.push({ id: 'd2', kind: 'door', room: 'X', side: 'E', at: 0.25, w: 2.67, type: 'door', head: 6.67, swing: 'in', hinge: 'a' });
  const c2 = runChecks(p, computeModel(p));
  assert.ok(c2.some(x => x.code === 'unreachable' && x.rooms[0] === 'X'));
  // adding a window clears the bedroom warning
  p.openings.push({ id: 'w2', kind: 'window', room: 'B', side: 'E', at: 2, w: 4, sill: 2.5, head: 7 });
  assert.ok(!runChecks(p, computeModel(p)).some(x => x.code === 'bedroom-window'));
});

test('cost estimate uses tier rate, garage rate, soft multiplier and +/-25% range', () => {
  const p = twoRooms(); p.rooms[1].cond = false;
  const m = computeModel(p);
  const e = estimate(m, { tier: 'high', rates: { mid: 475, high: 650, luxury: 725 }, garageRate: 175, soft: 1.4 });
  assert.equal(e.hard, 100 * 650 + 100 * 175);
  assert.ok(near(e.allIn, e.hard * 1.4));
  assert.ok(near(e.low, e.allIn * 0.75)); assert.ok(near(e.high, e.allIn * 1.25));
});

test('normalizePlan cleans imported data and round-trips templates', () => {
  assert.throws(() => normalizePlan(null)); assert.throws(() => normalizePlan({ format: 'other', rooms: [] }));
  const raw = { rooms: [{ id: 'a', type: 'nope', name: 'X', r: [10.3, 0, 0, 8.2], h: 50 }], openings: [{ room: 'missing', side: 'N' }], open: [['a', 'zz']] };
  const p = normalizePlan(raw);
  assert.deepEqual(p.rooms[0].r, [0, 0, 10.5, 8]); assert.equal(p.rooms[0].type, 'den'); assert.equal(p.rooms[0].h, 20);
  assert.equal(p.openings.length, 0); assert.equal(p.open.length, 0);
  for (const t of Object.values(TEMPLATES)) {
    const a = t.make(), b = normalizePlan(JSON.parse(JSON.stringify(a)));
    assert.deepEqual(b, a);
  }
});

for (const [key, t] of Object.entries(TEMPLATES)) {
  test(`template ${key}: clean model, checks, roofs, SVG and DXF`, () => {
    const p = t.make(), m = computeModel(p);
    assert.equal(m.problems.length, 0, JSON.stringify(m.problems));
    const warns = runChecks(p, m).filter(c => c.level !== 'info');
    assert.deepEqual(warns, [], 'templates should have no warnings');
    // every opening was cut, every room has an area
    assert.equal(m.openings.length, p.openings.length);
    assert.ok(m.living > 1000);
    // furniture stays inside its plan bounds
    for (const f of p.furn) assert.ok(f.r[0] >= m.bounds[0] && f.r[2] <= m.bounds[2] && f.r[1] >= m.bounds[1] && f.r[3] <= m.bounds[3], f.id);
    // every opening segment lies on its room edge
    for (const o of p.openings) { const s = openingSeg(p, o); assert.ok(s.a >= s.edge.a0 - 1e-6 && s.b <= s.edge.a1 + 1e-6, o.id); }
    // roofs cover the whole footprint
    const roofs = autoRoofs(m);
    for (const r of p.rooms) { const cx = (r.r[0] + r.r[2]) / 2, cy = (r.r[1] + r.r[3]) / 2; assert.ok(roofs.some(s => cx >= s[0] && cx <= s[2] && cy >= s[1] && cy <= s[3] && s[4] >= r.h), r.id); }
    const svg = planSvg(p, m, { date: '2026-01-01' });
    assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/); assert.match(svg, /<\/svg>$/);
    assert.ok(svg.includes(DISCLAIMER));
    for (const r of p.rooms) assert.ok(svg.includes(r.name.toUpperCase().split(' ')[0]), r.name);
    assert.equal((svg.match(/<svg/g) || []).length, 1);
    assert.ok(!/NaN|undefined/.test(svg), 'no NaN/undefined in SVG');
    assert.ok(planBody(p, m).length > 1000);
    const dxf = planDxf(p, m);
    assert.ok(dxf.startsWith('0\r\nSECTION\r\n2\r\nHEADER')); assert.ok(dxf.trimEnd().endsWith('EOF'));
    for (const layer of ['A-WALL-EXT', 'A-WALL-INT', 'A-DOOR', 'A-GLAZ', 'A-FURN', 'A-ANNO']) assert.ok(dxf.includes('\r\n' + layer + '\r\n'), layer);
    assert.ok(dxf.includes(DISCLAIMER)); assert.ok(!/NaN|undefined/.test(dxf));
    const lines = dxf.split('\r\n'); assert.equal(lines.length % 2, 1, 'DXF is group-code/value pairs plus trailing newline');
    const csv = scheduleCsv(p, m);
    assert.equal(csv.split('\r\n')[0].split(',')[0], 'Room');
    assert.ok(csv.includes(String(Math.round(m.living)))); assert.ok(csv.includes(DISCLAIMER));
  });
}

test('empty plan does not crash any writer', () => {
  const p = emptyPlan(), m = computeModel(p);
  assert.equal(m.living, 0); assert.deepEqual(autoRoofs(m), []);
  assert.ok(planSvg(p, m).includes(DISCLAIMER)); assert.ok(planDxf(p, m).includes('EOF'));
  assert.ok(runChecks(p, m).some(c => c.code === 'empty'));
  assert.deepEqual(clonePlan(p), p);
});
