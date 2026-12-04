// Walkthrough viewer: builds a 3D model from any plan (ported from the original walkthrough).
// Plan coordinates: x east, y south, feet. three.js: X = x, Y = up, Z = y.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';
import { Sky } from 'three/addons/Sky.js';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { computeModel, wrect } from '../core/model.js';
import { autoRoofs } from '../core/roof.js';
import { chairs as chairsFor } from '../core/svg.js';
import { fmtLen, fmtArea } from '../core/units.js';

export function startViewer(plan, el, opts = {}) {
  const units = opts.units || 'imperial';
  const MODEL = computeModel(plan), rooms = plan.rooms, FURN = MODEL.E.furn;
  if (!rooms.length) throw new Error('This plan has no rooms yet. Add rooms in the editor first.');
  const [bx0, by0, bx1, by1] = MODEL.bounds, BCX = (bx0 + bx1) / 2, BCY = (by0 + by1) / 2, BSZ = Math.max(bx1 - bx0, by1 - by0);
  const roomAt = (x, y) => rooms.find(r => x >= r.r[0] && x < r.r[2] && y >= r.r[1] && y < r.r[3]);
  const mobile = matchMedia('(pointer:coarse)').matches;
  let seed = 12345;
  const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

  // ------------------------------------------------------------ renderer
  const canvas = el.canvas;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.85;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  const camera = new THREE.PerspectiveCamera(72, 1, 0.25, 6000);
  camera.rotation.order = 'YXZ';

  // ------------------------------------------------------------ textures + materials
  function tex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }
  const noise = (g, w, h, n, a, sz) => { for (let i = 0; i < n; i++) { g.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`; const s = sz * (0.3 + rnd()); g.beginPath(); g.arc(rnd() * w, rnd() * h, s, 0, 7); g.fill(); } };
  const tConcrete = tex(512, 512, (g, w, h) => { g.fillStyle = '#a3a5a4'; g.fillRect(0, 0, w, h); noise(g, w, h, 900, 0.035, 60); noise(g, w, h, 3000, 0.03, 6); g.strokeStyle = 'rgba(40,40,40,.35)'; g.lineWidth = 2; g.strokeRect(0, 0, w, h); });
  const tWood = tex(512, 512, (g, w, h) => { for (let i = 0; i < 8; i++) { const v = 150 + rnd() * 40; g.fillStyle = `rgb(${v + 30},${v - 8},${v - 62})`; g.fillRect(i * 64, 0, 64, h); for (let k = 0; k < 14; k++) { g.strokeStyle = `rgba(70,40,15,${0.05 + rnd() * 0.1})`; g.beginPath(); const x = i * 64 + rnd() * 64; g.moveTo(x, 0); g.bezierCurveTo(x + 5, h / 3, x - 5, 2 * h / 3, x + 2, h); g.stroke(); } g.fillStyle = 'rgba(40,20,5,.5)'; g.fillRect(i * 64, 0, 1.5, h); } });
  const tStone = tex(512, 512, (g, w, h) => { g.fillStyle = '#4c4944'; g.fillRect(0, 0, w, h); const rh = 512 / 8; for (let r = 0; r < 8; r++) { let x = -rnd() * 60; while (x < w) { const bw = 50 + rnd() * 110, v = 120 + rnd() * 60; g.fillStyle = `rgb(${v + 8},${v + 2},${v - 10})`; g.fillRect(x + 2, r * rh + 2, bw - 4, rh - 4); x += bw; } } noise(g, w, h, 2500, 0.05, 5); });
  const tTile = tex(512, 512, (g, w, h) => { g.fillStyle = '#dcdfdc'; g.fillRect(0, 0, w, h); noise(g, w, h, 1200, 0.02, 10); g.strokeStyle = 'rgba(120,120,120,.45)'; g.lineWidth = 3; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 128); g.lineTo(w, i * 128); g.stroke(); } });
  const tGrass = tex(256, 256, (g, w, h) => { g.fillStyle = '#6d8b4f'; g.fillRect(0, 0, w, h); noise(g, w, h, 5000, 0.06, 3); });
  const std = (o, uv) => { const m = new THREE.MeshStandardMaterial(o); m.userData.uv = uv || 8; return m; };
  const MATS = {
    white: std({ color: 0xf5f3ee, roughness: 0.93, emissive: 0xf5f3ee, emissiveIntensity: 0.08 }), garageWall: std({ color: 0xd9d7d2, roughness: 0.95 }),
    tilew: std({ color: 0xd4dadb, roughness: 0.3 }), ext: std({ color: 0xd8d1c3, roughness: 0.9 }), stone: std({ map: tStone, roughness: 0.85 }, 6),
    concrete: std({ map: tConcrete, roughness: 0.24, metalness: 0.0, envMapIntensity: 0.75 }, 12),
    slab: std({ map: tConcrete, roughness: 0.8, color: 0xcccccc }, 12), edge: std({ color: 0x8d8d8a, roughness: 0.9 }),
    carpet: std({ color: 0x8b8478, roughness: 1 }), rubber: std({ color: 0x2f3234, roughness: 0.9 }), tile: std({ map: tTile, roughness: 0.3, envMapIntensity: 1 }, 4),
    woodFloor: std({ map: tWood, roughness: 0.55 }, 6),
    ceil: std({ color: 0xfafaf8, roughness: 1, emissive: 0xf3efe6, emissiveIntensity: 0.42 }),
    wood: std({ map: tWood, roughness: 0.6, side: THREE.DoubleSide }, 6), woodDark: std({ map: tWood, color: 0x8a6a52, roughness: 0.6 }, 6),
    cab: std({ map: tWood, color: 0xd9c3a8, roughness: 0.55 }, 5),
    cabWhite: std({ color: 0xeeece7, roughness: 0.6 }), dark: std({ color: 0x232325, roughness: 0.6 }), black: std({ color: 0x0c0c0d, roughness: 0.5 }),
    quartz: std({ color: 0xf4f2ee, roughness: 0.12, envMapIntensity: 1.2 }), steel: std({ color: 0xb8bbbe, roughness: 0.32, metalness: 0.85 }),
    frame: std({ color: 0x1d1d1e, roughness: 0.5, metalness: 0.6 }),
    glass: std({ color: 0xbcd6e2, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.16, envMapIntensity: 1.6, depthWrite: false, side: THREE.DoubleSide }),
    mirror: std({ color: 0xdfe8ea, roughness: 0.03, metalness: 1, envMapIntensity: 1.4 }),
    fabric: std({ color: 0x8c8f8d, roughness: 1 }), fabric2: std({ color: 0xb9b4a9, roughness: 1 }), leather: std({ color: 0x3a2d29, roughness: 0.8 }),
    linen: std({ color: 0xf0ece5, roughness: 1 }), duvet: std({ color: 0x9fb0b6, roughness: 1 }), rug: std({ color: 0xcdc6b8, roughness: 1 }),
    ceramic: std({ color: 0xffffff, roughness: 0.12 }),
    roofTop: std({ color: 0x2f3134, roughness: 0.7, side: THREE.DoubleSide }), fascia: std({ color: 0x25221f, roughness: 0.6, side: THREE.DoubleSide }), soffit: std({ map: tWood, color: 0xe2c9a6, roughness: 0.7, side: THREE.DoubleSide }, 6),
    paving: std({ map: tConcrete, roughness: 0.85, color: 0xb9b2a6 }, 10), drive: std({ color: 0x7e7e7c, roughness: 0.9 }), grass: std({ map: tGrass, roughness: 1 }, 14),
    fire: new THREE.MeshBasicMaterial({ color: 0xff8a2b, toneMapped: false }), glow: new THREE.MeshBasicMaterial({ color: 0xfff2cf, toneMapped: false }),
    green: std({ color: 0x27ae60, roughness: 0.6 }),
    car0: std({ color: 0x24303c, roughness: 0.25, metalness: 0.7 }), car1: std({ color: 0xb9bcc0, roughness: 0.25, metalness: 0.8 }), car2: std({ color: 0x7a1f1f, roughness: 0.25, metalness: 0.6 }),
  };
  for (const k of ['fire', 'glow']) MATS[k].userData.uv = 8;

  // ------------------------------------------------------------ geometry batching (one mesh per material)
  class Batch {
    constructor() { this.b = new Map(); this.group = new THREE.Group(); scene.add(this.group); }
    _g(m) { if (!MATS[m]) throw new Error('no material ' + m); let g = this.b.get(m); if (!g) { g = { p: [], n: [], u: [] }; this.b.set(m, g); } return g; }
    tri(m, P0, P1, P2) {
      const g = this._g(m), ax = P1[0] - P0[0], ay = P1[1] - P0[1], az = P1[2] - P0[2], bx = P2[0] - P0[0], by = P2[1] - P0[1], bz = P2[2] - P0[2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const sc = MATS[m].userData.uv || 8;
      for (const p of [P0, P1, P2]) {
        g.p.push(p[0], p[1], p[2]); g.n.push(nx, ny, nz);
        if (Math.abs(ny) > 0.6) g.u.push(p[0] / sc, p[2] / sc); else if (Math.abs(nx) > Math.abs(nz)) g.u.push(p[2] / sc, p[1] / sc); else g.u.push(p[0] / sc, p[1] / sc);
      }
    }
    quad(m, P0, P1, P2, P3) { this.tri(m, P0, P1, P2); this.tri(m, P0, P2, P3); }
    box(x0, y0, x1, y1, h0, h1, m) {
      const X0 = Math.min(x0, x1), X1 = Math.max(x0, x1), Z0 = Math.min(y0, y1), Z1 = Math.max(y0, y1), Y0 = h0, Y1 = h1;
      const f = k => typeof m === 'string' ? m : (m[k] !== undefined ? m[k] : m.all);
      let k;
      if (k = f('px')) this.quad(k, [X1, Y0, Z1], [X1, Y0, Z0], [X1, Y1, Z0], [X1, Y1, Z1]);
      if (k = f('nx')) this.quad(k, [X0, Y0, Z0], [X0, Y0, Z1], [X0, Y1, Z1], [X0, Y1, Z0]);
      if (k = f('pz')) this.quad(k, [X0, Y0, Z1], [X1, Y0, Z1], [X1, Y1, Z1], [X0, Y1, Z1]);
      if (k = f('nz')) this.quad(k, [X1, Y0, Z0], [X0, Y0, Z0], [X0, Y1, Z0], [X1, Y1, Z0]);
      if (k = f('top')) this.quad(k, [X0, Y1, Z1], [X1, Y1, Z1], [X1, Y1, Z0], [X0, Y1, Z0]);
      if (k = f('bot')) this.quad(k, [X0, Y0, Z0], [X1, Y0, Z0], [X1, Y0, Z1], [X0, Y0, Z1]);
    }
    build(cast = true) {
      for (const [m, g] of this.b) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.u, 2));
        const mesh = new THREE.Mesh(geo, MATS[m]);
        mesh.castShadow = cast && !MATS[m].transparent && !MATS[m].isMeshBasicMaterial; mesh.receiveShadow = true;
        if (MATS[m].transparent) mesh.renderOrder = 2;
        this.group.add(mesh);
      }
      return this.group;
    }
  }
  const main = new Batch(), ceil = new Batch(), roof = new Batch(), site = new Batch();
  const solid = [];   // collision rectangles [x0,y0,x1,y1]
  const lights = [];  // warm interior lights [x, y, height, intensity, colour]

  // ------------------------------------------------------------ floors, ceilings, pot lights
  const FLOOR_MAT = { wood: 'woodFloor', tile: 'tile', carpet: 'carpet', concrete: 'concrete', rubber: 'rubber', slab: 'slab' };
  const wallMat = k => k < 0 ? 'ext' : (rooms[k].cond === false ? 'garageWall' : 'white');
  const pots = [];
  for (const r of rooms) {
    const [x0, y0, x1, y1] = r.r;
    main.box(x0, y0, x1, y1, -0.6, 0, { top: FLOOR_MAT[r.floor] || 'concrete', all: 'edge', bot: null });
    ceil.box(x0, y0, x1, y1, r.h - 0.03, r.h, { bot: 'ceil', all: null });
    if (r.cond === false) continue;
    const nx = Math.max(1, Math.round((x1 - x0) / 5.5)), ny = Math.max(1, Math.round((y1 - y0) / 5.5));
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) pots.push([x0 + (x1 - x0) * (i + 0.5) / nx, r.h - 0.06, y0 + (y1 - y0) * (j + 0.5) / ny]);
  }
  // ------------------------------------------------------------ walls, doors, windows
  const sides = w => { const a = wallMat(w.A), b = wallMat(w.B), e = w.ext ? 'ext' : 'white'; return w.o === 'v' ? { nx: a, px: b, all: e, top: 'white' } : { nz: a, pz: b, all: e, top: 'white' }; };
  for (const w of MODEL.pieces) { const r = wrect(w); main.box(r[0], r[1], r[2], r[3], 0, w.h, sides(w)); solid.push(r); }
  for (const h of MODEL.headers) { const r = h.o === 'v' ? [h.pos - h.t / 2, h.a, h.pos + h.t / 2, h.b] : [h.a, h.pos - h.t / 2, h.b, h.pos + h.t / 2]; main.box(r[0], r[1], r[2], r[3], h.z0, h.z1, 'white'); }
  for (const o of MODEL.openings) {
    const v = o.o === 'v', t = o.t, w = o.b - o.a;
    const R = (a, b, off0, off1) => v ? [o.pos + off0, a, o.pos + off1, b] : [a, o.pos + off0, b, o.pos + off1];
    const full = R(o.a, o.b, -t / 2, t / 2), sm = sides(o);
    if (o.h - o.head > 0.02) main.box(full[0], full[1], full[2], full[3], o.head, o.h, sm);
    const glassPane = (a, b, z0, z1) => {
      let r = R(a, b, -0.04, 0.04); main.box(r[0], r[1], r[2], r[3], z0, z1, 'glass');
      const fr = 0.16, d = Math.min(0.22, t / 2 - 0.02);
      for (const [fa, fb, f0, f1] of [[a, b, z0, z0 + fr], [a, b, z1 - fr, z1], [a, a + fr, z0, z1], [b - fr, b, z0, z1]]) { r = R(fa, fb, -d, d); main.box(r[0], r[1], r[2], r[3], f0, f1, 'frame'); }
      const n = Math.ceil((b - a) / 4.6);
      for (let i = 1; i < n; i++) { const m = a + (b - a) * i / n; r = R(m - 0.07, m + 0.07, -d, d); main.box(r[0], r[1], r[2], r[3], z0, z1, 'frame'); }
    };
    if (o.kind === 'window') {
      if (o.sill > 0.02) main.box(full[0], full[1], full[2], full[3], 0, o.sill, sm);
      glassPane(o.a, o.b, o.sill, o.head); solid.push(full); continue;
    }
    const side = o.opt.side || 1, hingeB = o.opt.hinge === 'b';
    const leaf = (hinge, dir, len, th, mat, ht) => { // door leaf standing open at 90 degrees
      const e0 = dir > 0 ? hinge : hinge - th, r = v ? [o.pos + side * t / 2, e0, o.pos + side * (t / 2 + len), e0 + th] : [e0, o.pos + side * t / 2, e0 + th, o.pos + side * (t / 2 + len)];
      main.box(r[0], r[1], r[2], r[3], 0.03, ht, mat);
    };
    const ht = o.head - 0.06;
    if (o.type === 'door') { if (o.opt.dbl) { leaf(o.a, 1, w / 2, 0.14, 'cabWhite', ht); leaf(o.b, -1, w / 2, 0.14, 'cabWhite', ht); } else leaf(hingeB ? o.b : o.a, hingeB ? -1 : 1, w, 0.14, 'cabWhite', ht); }
    else if (o.type === 'entry') leaf(hingeB ? o.b : o.a, hingeB ? -1 : 1, w, 0.25, 'woodDark', ht);
    else if (o.type === 'slider') { const m = (o.a + o.b) / 2; glassPane(o.a, m + 0.2, 0, o.head); solid.push(R(o.a, m + 0.2, -t / 2, t / 2)); }
    else if (o.type === 'garage') { const r = R(o.a, o.b, -0.15, 0.15); main.box(r[0], r[1], r[2], r[3], 0, o.head, 'dark'); solid.push(full); }
  }
  // automatic flat roof with overhangs
  for (const [x0, y0, x1, y1, z] of autoRoofs(MODEL)) roof.box(x0, y0, x1, y1, z, z + 1, { top: 'roofTop', bot: 'soffit', all: 'fascia' });

  // ------------------------------------------------------------ outdoor paving at exterior doors
  const outward = o => { // direction pointing outside from an exterior opening: [dx, dy]
    if (o.o === 'v') return o.A < 0 ? [-1, 0] : [1, 0];
    return o.A < 0 ? [0, -1] : [0, 1];
  };
  const slabs = [];
  for (const o of MODEL.openings) {
    if (o.kind !== 'door' || (o.A >= 0 && o.B >= 0)) continue;
    const [dx, dy] = outward(o), deep = o.type === 'garage' ? 22 : (o.type === 'slider' ? 10 : (o.type === 'entry' ? 16 : 5)), pad = o.type === 'garage' ? 1 : 1.5;
    const a = o.a - pad, b = o.b + pad, p0 = o.pos + (dx + dy) * o.t / 2, p1 = o.pos + (dx + dy) * deep;
    slabs.push({ r: o.o === 'v' ? [Math.min(p0, p1), a, Math.max(p0, p1), b] : [a, Math.min(p0, p1), b, Math.max(p0, p1)], mat: o.type === 'garage' ? 'drive' : 'paving' });
  }
  for (const s of slabs) site.box(s.r[0], s.r[1], s.r[2], s.r[3], -0.6, -0.1, { top: s.mat, all: 'edge', bot: null });

  // ------------------------------------------------------------ furniture
  const B = (r, h0, h1, m) => main.box(r[0], r[1], r[2], r[3], h0, h1, m);
  function ori(x0, y0, x1, y1, d) { // u: 0 = back, 1 = front (direction d); v: across
    return (u0, u1, v0, v1) => {
      let ax, bx, ay, by;
      if (d === 'S') { ay = y0 + (y1 - y0) * u0; by = y0 + (y1 - y0) * u1; ax = x0 + (x1 - x0) * v0; bx = x0 + (x1 - x0) * v1; }
      else if (d === 'N') { ay = y1 - (y1 - y0) * u0; by = y1 - (y1 - y0) * u1; ax = x0 + (x1 - x0) * v0; bx = x0 + (x1 - x0) * v1; }
      else if (d === 'E') { ax = x0 + (x1 - x0) * u0; bx = x0 + (x1 - x0) * u1; ay = y0 + (y1 - y0) * v0; by = y0 + (y1 - y0) * v1; }
      else { ax = x1 - (x1 - x0) * u0; bx = x1 - (x1 - x0) * u1; ay = y0 + (y1 - y0) * v0; by = y0 + (y1 - y0) * v1; }
      return [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)];
    };
  }
  const depthOf = (x0, y0, x1, y1, d) => (d === 'N' || d === 'S') ? y1 - y0 : x1 - x0;
  const widthOf = (x0, y0, x1, y1, d) => (d === 'N' || d === 'S') ? x1 - x0 : y1 - y0;
  function backSide(x0, y0, x1, y1) { // which way an item faces when its back is against the nearest wall
    const r = roomAt((x0 + x1) / 2, (y0 + y1) / 2); if (!r) return 'S';
    if (x1 - x0 >= y1 - y0) return (y0 - r.r[1]) <= (r.r[3] - y1) ? 'S' : 'N';
    return (x0 - r.r[0]) <= (r.r[2] - x1) ? 'E' : 'W';
  }
  const pendant = (x, y, h, top) => { main.box(x - 0.03, y - 0.03, x + 0.03, y + 0.03, h + 0.8, top, 'dark'); main.box(x - 0.3, y - 0.3, x + 0.3, y + 0.3, h, h + 0.9, { all: 'steel', bot: 'glow' }); };
  const legs = (x0, y0, x1, y1, h, m, s = 0.2) => { for (const [a, b] of [[x0, y0], [x1 - s, y0], [x0, y1 - s], [x1 - s, y1 - s]]) main.box(a, b, a + s, b + s, 0, h, m); };
  const SOLID = new Set(['bed', 'sofa', 'armchair', 'dining', 'island', 'counter', 'tall', 'range', 'tub', 'vanity', 'toilet', 'wd', 'shelves', 'closet', 'car', 'fireplace', 'desk', 'table', 'media', 'bench']);
  const ceilAt = (x, y) => { const r = roomAt(x, y); return r ? r.h : 9; };

  for (const [type, x0, y0, x1, y1, o = {}] of FURN) {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = x1 - x0, d = y1 - y0, rect = [x0, y0, x1, y1];
    if (SOLID.has(type)) solid.push(rect);
    switch (type) {
      case 'rug': B(rect, 0, 0.05, 'rug'); break;
      case 'bed': {
        const f = ori(x0, y0, x1, y1, o.d);
        B(f(0, 0.04, 0, 1), 0, 4.2, 'fabric'); B(f(0.04, 1, 0, 1), 0.25, 1.1, 'woodDark'); B(f(0.05, 0.99, 0.02, 0.98), 1.1, 2.0, 'linen');
        B(f(0.36, 1, 0.01, 0.99), 2.0, 2.12, 'duvet'); B(f(0.08, 0.27, 0.07, 0.47), 2.0, 2.45, 'linen'); B(f(0.08, 0.27, 0.53, 0.93), 2.0, 2.45, 'linen');
        break;
      }
      case 'sofa': case 'armchair': {
        const f = ori(x0, y0, x1, y1, o.d), W = widthOf(x0, y0, x1, y1, o.d), a = 0.6 / W, m = type === 'armchair' ? 'fabric2' : 'fabric';
        B(f(0, 1, 0, 1), 0.25, 1.35, m); B(f(0, 0.27, 0, 1), 1.35, 2.7, m); B(f(0.27, 1, 0, a), 1.35, 2.05, m); B(f(0.27, 1, 1 - a, 1), 1.35, 2.05, m);
        B(f(0.29, 0.98, a + 0.01, 1 - a - 0.01), 1.35, 1.6, 'fabric2');
        break;
      }
      case 'table': { const h = o.h || 2.5; B(rect, h - 0.15, h, 'woodDark'); legs(x0 + 0.2, y0 + 0.2, x1 - 0.2, y1 - 0.2, h - 0.15, 'dark'); break; }
      case 'desk': B(rect, 2.4, 2.55, 'woodDark'); B(w >= d ? [x0, y0, x0 + 0.15, y1] : [x0, y0, x1, y0 + 0.15], 0, 2.4, 'woodDark'); B(w >= d ? [x1 - 0.15, y0, x1, y1] : [x0, y1 - 0.15, x1, y1], 0, 2.4, 'woodDark'); break;
      case 'chair': B([cx - 0.75, cy - 0.75, cx + 0.75, cy + 0.75], 1.4, 1.6, 'leather'); B([cx - 0.75, cy + 0.6, cx + 0.75, cy + 0.75], 1.6, 3.4, 'leather'); B([cx - 0.1, cy - 0.1, cx + 0.1, cy + 0.1], 0, 1.4, 'dark'); break;
      case 'dining': {
        const long = d >= w;
        B(rect, 2.35, 2.55, 'wood');
        if (long) { B([x0 + 0.7, y0 + 1.2, x1 - 0.7, y0 + 1.5], 0, 2.35, 'dark'); B([x0 + 0.7, y1 - 1.5, x1 - 0.7, y1 - 1.2], 0, 2.35, 'dark'); }
        else { B([x0 + 1.2, y0 + 0.7, x0 + 1.5, y1 - 0.7], 0, 2.35, 'dark'); B([x1 - 1.5, y0 + 0.7, x1 - 1.2, y1 - 0.7], 0, 2.35, 'dark'); }
        for (const c of chairsFor(x0, y0, x1, y1, o.seats || 6)) {
          const f = ori(c[0], c[1], c[2], c[3], c[4]);
          B(f(0.12, 1, 0.06, 0.94), 1.35, 1.55, 'leather'); B(f(0, 0.12, 0.06, 0.94), 0.9, 3.1, 'leather'); legs(c[0] + 0.15, c[1] + 0.15, c[2] - 0.15, c[3] - 0.15, 1.35, 'dark', 0.1);
        }
        const top = ceilAt(cx, cy);
        for (const t of [0.3, 0.7]) pendant(long ? cx : x0 + w * t, long ? y0 + d * t : cy, Math.min(6.6, top - 1.5), top);
        lights.push([cx, cy, Math.min(6.3, top - 1.8), 50, 0xffd9a8]);
        break;
      }
      case 'island': {
        const long = d >= w, top = ceilAt(cx, cy);
        B(rect, 2.9, 3.1, 'quartz');
        if (long) { B([x0, y0, x1, y0 + 0.2], 0, 2.9, 'quartz'); B([x0, y1 - 0.2, x1, y1], 0, 2.9, 'quartz'); B([x0 + 0.1, y0 + 0.2, x1 - 1.2, y1 - 0.2], 0.3, 2.9, 'dark'); }
        else { B([x0, y0, x0 + 0.2, y1], 0, 2.9, 'quartz'); B([x1 - 0.2, y0, x1, y1], 0, 2.9, 'quartz'); B([x0 + 0.2, y0 + 0.1, x1 - 0.2, y1 - 1.2], 0.3, 2.9, 'dark'); }
        B([cx - 0.9, cy - 0.7, cx + 0.9, cy + 0.7], 3.1, 3.12, 'steel');
        for (const t of [0.25, 0.5, 0.75]) pendant(long ? cx : x0 + w * t, long ? y0 + d * t : cy, Math.min(6.4, top - 1.5), top);
        lights.push([cx, cy, Math.min(6.2, top - 1.8), 45, 0xffe2b8]);
        break;
      }
      case 'counter': {
        const bs = backSide(x0, y0, x1, y1), f = ori(x0, y0, x1, y1, bs), D = depthOf(x0, y0, x1, y1, bs);
        B(rect, 0.3, 2.9, 'cab'); B(f(0, 1 - 0.25 / D, 0, 1), 0, 0.3, 'black'); B(rect, 2.9, 3.05, 'quartz');
        if (o.upper) { B(f(0, 1.1 / D, 0, 1), 4.7, 7.4, 'cab'); B(f(0, 0.06 / D, 0, 1), 3.05, 4.7, 'tilew'); }
        break;
      }
      case 'tall': B(rect, 0, o.h || 7, o.steel ? 'steel' : 'cab'); break;
      case 'range': {
        const f = ori(x0, y0, x1, y1, o.d || 'S');
        B(rect, 0, 3.06, 'steel'); B(f(0.1, 0.95, 0.04, 0.96), 3.06, 3.1, 'black'); B(f(0, 0.85, 0, 1), 6.2, 7.0, 'steel');
        break;
      }
      case 'vanity': {
        const bs = backSide(x0, y0, x1, y1), f = ori(x0, y0, x1, y1, bs), D = depthOf(x0, y0, x1, y1, bs);
        B(rect, 0.7, 2.65, 'cab'); B(rect, 2.65, 2.8, 'quartz'); B(f(-0.25 / D, -0.2 / D, 0.06, 0.94), 3.3, 6.5, 'mirror');
        break;
      }
      case 'toilet': { const f = ori(x0, y0, x1, y1, o.d); B(f(0, 0.3, 0.05, 0.95), 0, 2.6, 'ceramic'); B(f(0.3, 1, 0.1, 0.9), 0, 1.35, 'ceramic'); break; }
      case 'tub': {
        const t = 0.22, h = 1.8;
        B([x0, y0, x1, y0 + t], 0, h, 'ceramic'); B([x0, y1 - t, x1, y1], 0, h, 'ceramic'); B([x0, y0, x0 + t, y1], 0, h, 'ceramic'); B([x1 - t, y0, x1, y1], 0, h, 'ceramic'); B([x0 + t, y0 + t, x1 - t, y1 - t], 0, 0.5, 'ceramic');
        break;
      }
      case 'shower': {
        const f = ori(x0, y0, x1, y1, o.d);
        B(rect, 0, 0.03, 'tilew'); B(f(0.985, 1, 0.24, 0.76), 0, 7.0, 'glass'); B(f(0.98, 1, 0.24, 0.76), 7.0, 7.1, 'steel');
        for (const v of [0.12, 0.88]) B(f(0, 0.12, v - 0.04, v + 0.04), 6.6, 6.65, 'steel');
        break;
      }
      case 'wd': {
        if (w > d) { B([x0, y0, cx - 0.04, y1], 0, 3.2, 'ceramic'); B([cx + 0.04, y0, x1, y1], 0, 3.2, 'ceramic'); }
        else { B([x0, y0, x1, cy - 0.04], 0, 3.2, 'ceramic'); B([x0, cy + 0.04, x1, y1], 0, 3.2, 'ceramic'); }
        break;
      }
      case 'bench': B(rect, 1.3, 1.5, 'woodDark'); legs(x0, y0, x1, y1, 1.3, 'dark', 0.15); break;
      case 'shelves': {
        const h = Math.min(o.h || 7, ceilAt(cx, cy) - 0.2), bs = backSide(x0, y0, x1, y1), f = ori(x0, y0, x1, y1, bs), D = depthOf(x0, y0, x1, y1, bs);
        B(f(0, 0.08 / D, 0, 1), 0, h, 'cabWhite'); B(f(0, 1, 0, 0.012), 0, h, 'cabWhite'); B(f(0, 1, 0.988, 1), 0, h, 'cabWhite');
        for (let z = 0.2; z <= h; z += 1.35) B(rect, z, z + 0.1, 'cabWhite');
        break;
      }
      case 'closet': B(rect, 0, Math.min(8, ceilAt(cx, cy) - 0.5), 'cabWhite'); break;
      case 'media': {
        const f = ori(x0, y0, x1, y1, o.d || 'S');
        B(rect, 0, 1.8, 'woodDark'); B(f(0.05, 0.2, 0.05, 0.95), 2.4, 5.6, 'black');
        break;
      }
      case 'fireplace': {
        const f = ori(x0, y0, x1, y1, o.d || 'S'), top = ceilAt(cx, cy);
        B(rect, 0, top - 0.05, 'stone'); B(f(0.99, 1.06, 0.2, 0.8), 1.2, 3.6, 'black'); B(f(1.0, 1.08, 0.28, 0.72), 1.4, 2.4, 'fire');
        B(f(1, 1.3, -0.05, 1.05), 4.4, 4.7, 'woodDark');
        lights.push([cx, cy, 2.2, 30, 0xff9a4a]);
        break;
      }
      case 'car': {
        const m = 'car' + (Number(o.id && o.id.replace(/\D/g, '')) % 3 || 0), long = d >= w;
        if (long) { B([x0, y0 + 0.2, x1, y1 - 0.2], 0.75, 2.7, m); B([x0 + 0.35, y0 + d * 0.28, x1 - 0.35, y1 - d * 0.2], 2.7, 4.4, 'black'); for (const [a, b] of [[x0 - 0.05, y0 + 2], [x1 - 0.75, y0 + 2], [x0 - 0.05, y1 - 4.2], [x1 - 0.75, y1 - 4.2]]) B([a, b, a + 0.8, b + 2.2], 0, 2.2, 'black'); }
        else { B([x0 + 0.2, y0, x1 - 0.2, y1], 0.75, 2.7, m); B([x0 + w * 0.2, y0 + 0.35, x1 - w * 0.28, y1 - 0.35], 2.7, 4.4, 'black'); for (const [a, b] of [[x0 + 2, y0 - 0.05], [x0 + 2, y1 - 0.75], [x1 - 4.2, y0 - 0.05], [x1 - 4.2, y1 - 0.75]]) B([a, b, a + 2.2, b + 0.8], 0, 2.2, 'black'); }
        break;
      }
      default: B(rect, 0, 2.5, 'cabWhite');
    }
  }

  // ------------------------------------------------------------ site: ground, trees
  site.box(BCX - 1000, BCY - 1000, BCX + 1000, BCY + 1000, -1, -0.32, { top: 'grass', all: null });
  main.build(); ceil.build(); roof.build(); site.build(false);
  {
    const cone = new THREE.ConeGeometry(1, 1, 7), trunk = new THREE.CylinderGeometry(0.5, 0.7, 1, 6), ball = new THREE.IcosahedronGeometry(1, 1);
    const n = 120, mc = new THREE.InstancedMesh(cone, std({ color: 0x33543a, roughness: 1 }), n), mt = new THREE.InstancedMesh(trunk, std({ color: 0x5a4636, roughness: 1 }), n), mb = new THREE.InstancedMesh(ball, std({ color: 0x5f8546, roughness: 1 }), n);
    const dm = new THREE.Object3D(); let ic = 0, ib = 0;
    const clear = 90;
    for (let i = 0; i < n; i++) {
      let x, y; do { x = BCX - 330 + rnd() * 660; y = BCY - 330 + rnd() * 660; } while (x > bx0 - clear && x < bx1 + clear && y > by0 - clear && y < by1 + clear);
      const hgt = 22 + rnd() * 26, conifer = rnd() > 0.45;
      dm.position.set(x, hgt * 0.15, y); dm.scale.set(1.2, hgt * 0.3, 1.2); dm.updateMatrix(); mt.setMatrixAt(i, dm.matrix);
      if (conifer) { dm.position.set(x, hgt * 0.6, y); dm.scale.set(hgt * 0.26, hgt * 0.85, hgt * 0.26); dm.updateMatrix(); mc.setMatrixAt(ic++, dm.matrix); }
      else { dm.position.set(x, hgt * 0.6, y); dm.scale.set(hgt * 0.36, hgt * 0.42, hgt * 0.36); dm.updateMatrix(); mb.setMatrixAt(ib++, dm.matrix); }
    }
    mc.count = ic; mb.count = ib; for (const m of [mc, mt, mb]) { m.castShadow = false; scene.add(m); }
  }
  if (pots.length) {
    const g = new THREE.CircleGeometry(0.2, 12); g.rotateX(Math.PI / 2);
    const im = new THREE.InstancedMesh(g, MATS.glow, pots.length), dm = new THREE.Object3D();
    pots.forEach((p, i) => { dm.position.set(p[0], p[1], p[2]); dm.updateMatrix(); im.setMatrixAt(i, dm.matrix); });
    ceil.group.add(im);
  }
  // room labels (dollhouse view only)
  const labels = new THREE.Group(); labels.visible = false; scene.add(labels);
  for (const r of rooms) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 96; const g = c.getContext('2d');
    g.font = 'bold 44px Arial, sans-serif'; g.textAlign = 'center'; g.lineWidth = 9; g.strokeStyle = 'rgba(255,255,255,.95)'; g.strokeText(r.name, 256, 62); g.fillStyle = '#16181a'; g.fillText(r.name, 256, 62);
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, depthTest: false, transparent: true }));
    const sc = Math.max(6, Math.min(16, (r.r[2] - r.r[0]) * 1.1));
    sp.scale.set(sc, sc * 96 / 512, 1); sp.position.set((r.r[0] + r.r[2]) / 2, Math.max(...rooms.map(q => q.h)) + 1, (r.r[1] + r.r[3]) / 2); sp.renderOrder = 5; labels.add(sp);
  }

  // ------------------------------------------------------------ lighting, sky, time of day
  const hemi = new THREE.HemisphereLight(0xffffff, 0x9a917f, 1.15); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2dc, 3.2); sun.castShadow = true;
  sun.shadow.mapSize.set(mobile ? 2048 : 4096, mobile ? 2048 : 4096);
  const half = BSZ / 2 + 30;
  Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 10, far: 900 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06;
  scene.add(sun); scene.add(sun.target);
  lights.sort((a, b) => b[3] - a[3]);
  for (const [x, y, h, i, c] of lights.slice(0, 6)) { const p = new THREE.PointLight(c, i, 36, 2); p.position.set(x, h, y); scene.add(p); }
  const sky = new Sky(); sky.scale.setScalar(4500); scene.add(sky);
  Object.assign(sky.material.uniforms.turbidity, { value: 3 }); Object.assign(sky.material.uniforms.rayleigh, { value: 1.1 });
  Object.assign(sky.material.uniforms.mieCoefficient, { value: 0.004 }); Object.assign(sky.material.uniforms.mieDirectionalG, { value: 0.8 });
  const TIMES = [
    { name: 'Afternoon', dir: [-0.55, 0.62, 0.56], sun: 3.2, hemi: 1.15, col: 0xfff2dc, exp: 0.85 },
    { name: 'Evening', dir: [-0.86, 0.2, 0.47], sun: 2.6, hemi: 0.75, col: 0xffb877, exp: 0.95 },
    { name: 'Morning', dir: [0.8, 0.42, 0.42], sun: 3.0, hemi: 1.05, col: 0xffeacc, exp: 0.85 },
    { name: 'Noon', dir: [0.05, 0.9, 0.43], sun: 3.4, hemi: 1.25, col: 0xffffff, exp: 0.8 },
  ];
  let timeIdx = 0;
  function setTime(i) {
    timeIdx = i; const t = TIMES[i], d = new THREE.Vector3(...t.dir).normalize(), c = new THREE.Vector3(BCX, 0, BCY);
    sun.position.copy(c).addScaledVector(d, 420); sun.target.position.copy(c); sun.target.updateMatrixWorld();
    sun.intensity = t.sun; sun.color.set(t.col); hemi.intensity = t.hemi; renderer.toneMappingExposure = t.exp;
    sky.material.uniforms.sunPosition.value.copy(d); renderer.shadowMap.needsUpdate = true;
    if (el.bSun) el.bSun.textContent = 'Time: ' + t.name;
  }
  setTime(0);

  // ------------------------------------------------------------ start point and views
  const ext = MODEL.openings.filter(o => o.kind === 'door' && (o.A < 0 || o.B < 0));
  const front = ext.find(o => o.type === 'entry') || ext.find(o => o.type !== 'garage') || ext[0];
  let start;
  if (front) {
    const [dx, dy] = outward(front), m = (front.a + front.b) / 2, dist = 18;
    const x = front.o === 'v' ? front.pos + dx * dist : m, y = front.o === 'h' ? front.pos + dy * dist : m;
    start = [x, y, (Math.atan2(-dx, dy) * 180 / Math.PI + 360) % 360];
  } else start = [BCX, by1 + 25, 0];
  const yawTo = (dx, dy) => (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;
  start[2] = yawTo(front ? ((front.o === 'v' ? front.pos : (front.a + front.b) / 2) - start[0]) : 0, front ? ((front.o === 'h' ? front.pos : (front.a + front.b) / 2) - start[1]) : -1);
  const views = [['Outside, at the front', ...start]];
  for (const r of rooms) {
    if (r.type === 'closet' || r.type === 'storage') continue;
    const cx = (r.r[0] + r.r[2]) / 2, cy = (r.r[1] + r.r[3]) / 2;
    const longX = (r.r[2] - r.r[0]) >= (r.r[3] - r.r[1]);
    // stand a little off-centre and look along the long side
    const x = longX ? r.r[0] + Math.min(2.5, (r.r[2] - r.r[0]) * 0.2) : cx, y = longX ? cy : r.r[1] + Math.min(2.5, (r.r[3] - r.r[1]) * 0.2);
    views.push([r.name, x, y, longX ? 90 : 180]);
  }

  // ------------------------------------------------------------ walking, dollhouse, UI
  const st = { mode: 'walk', x: start[0], y: start[1], yaw: start[2], pitch: 0, keys: new Set(), mv: [0, 0] };
  const EYE = 5.5, RAD = 0.7;
  const blocked = (x, y) => { for (const s of solid) if (x > s[0] - RAD && x < s[2] + RAD && y > s[1] - RAD && y < s[3] + RAD) return true; return false; };
  const orbit = new OrbitControls(camera, canvas); orbit.enabled = false; orbit.target.set(BCX, 0, BCY); orbit.maxPolarAngle = Math.PI * 0.48; orbit.minDistance = 20; orbit.maxDistance = BSZ * 4 + 100;
  function setMode(m) {
    st.mode = m; const doll = m === 'doll';
    ceil.group.visible = !doll; roof.group.visible = !doll; labels.visible = doll; orbit.enabled = doll;
    el.bWalk && el.bWalk.classList.toggle('on', !doll); el.bDoll && el.bDoll.classList.toggle('on', doll);
    if (doll) { if (document.pointerLockElement) document.exitPointerLock(); camera.position.set(BCX, BSZ * 0.6 + 12, BCY + BSZ * 0.62 + 12); camera.lookAt(BCX, 0, BCY); orbit.target.set(BCX, 0, BCY); orbit.update(); }
    renderer.shadowMap.needsUpdate = true;
  }
  function goTo(x, y, yaw) { st.x = x; st.y = y; if (yaw !== undefined) { st.yaw = yaw; st.pitch = 0; } if (st.mode !== 'walk') setMode('walk'); }
  if (el.bWalk) el.bWalk.onclick = () => setMode('walk');
  if (el.bDoll) el.bDoll.onclick = () => setMode('doll');
  if (el.bSun) el.bSun.onclick = () => setTime((timeIdx + 1) % TIMES.length);
  if (el.views) {
    const sel = el.views;
    views.forEach((v, i) => { const o = document.createElement('option'); o.value = i; o.textContent = v[0]; sel.appendChild(o); });
    sel.onchange = () => { if (sel.value !== '') { const v = views[+sel.value]; goTo(v[1], v[2], v[3]); } sel.value = ''; sel.blur(); };
  }
  const ac = new AbortController(), sig = { signal: ac.signal };
  addEventListener('keydown', e => { if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; st.keys.add(e.code); if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault(); }, sig);
  addEventListener('keyup', e => st.keys.delete(e.code), sig);
  addEventListener('blur', () => st.keys.clear(), sig);
  let drag = false, moved = 0;
  canvas.addEventListener('mousedown', () => { drag = true; moved = 0; }, sig);
  addEventListener('mouseup', () => { if (drag && moved < 4 && st.mode === 'walk' && !mobile && !document.pointerLockElement && canvas.requestPointerLock) { try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* not available */ } } drag = false; }, sig);
  addEventListener('mousemove', e => {
    if (st.mode !== 'walk') return;
    const locked = document.pointerLockElement === canvas;
    if (!locked && !drag) return;
    moved += Math.abs(e.movementX) + Math.abs(e.movementY);
    const k = locked ? 0.11 : -0.2;
    st.yaw += e.movementX * k; st.pitch = Math.max(-80, Math.min(80, st.pitch - e.movementY * k));
  }, sig);
  canvas.addEventListener('dblclick', e => {
    if (st.mode !== 'doll') return;
    const b = canvas.getBoundingClientRect();
    const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1), camera);
    const p = new THREE.Vector3(); if (rc.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p)) goTo(p.x, p.z);
  }, sig);
  // touch: left thumb moves, right thumb looks
  const joy = el.joy, knob = joy && joy.firstElementChild; let tMove = null, tLook = null;
  canvas.addEventListener('touchstart', e => {
    if (st.mode !== 'walk') return; e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.clientX < innerWidth * 0.45 && !tMove) { tMove = { id: t.identifier, x: t.clientX, y: t.clientY }; if (joy) { joy.style.display = 'block'; joy.style.left = (t.clientX - 55) + 'px'; joy.style.top = (t.clientY - 55) + 'px'; knob.style.transform = ''; } }
      else if (!tLook) tLook = { id: t.identifier, x: t.clientX, y: t.clientY };
    }
  }, { passive: false, signal: ac.signal });
  canvas.addEventListener('touchmove', e => {
    if (st.mode !== 'walk') return; e.preventDefault();
    for (const t of e.changedTouches) {
      if (tMove && t.identifier === tMove.id) { let dx = (t.clientX - tMove.x) / 50, dy = (t.clientY - tMove.y) / 50; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } st.mv = [dx, -dy]; if (knob) knob.style.transform = `translate(${dx * 35}px,${dy * 35}px)`; }
      if (tLook && t.identifier === tLook.id) { st.yaw += (t.clientX - tLook.x) * 0.28; st.pitch = Math.max(-80, Math.min(80, st.pitch - (t.clientY - tLook.y) * 0.22)); tLook.x = t.clientX; tLook.y = t.clientY; }
    }
  }, { passive: false, signal: ac.signal });
  const tEnd = e => { for (const t of e.changedTouches) { if (tMove && t.identifier === tMove.id) { tMove = null; st.mv = [0, 0]; if (joy) joy.style.display = 'none'; } if (tLook && t.identifier === tLook.id) tLook = null; } };
  canvas.addEventListener('touchend', tEnd, sig); canvas.addEventListener('touchcancel', tEnd, sig);

  // minimap
  const mapc = el.map, mg = mapc && mapc.getContext('2d');
  const MB = [bx0 - 8, by0 - 8, bx1 + 8, by1 + 8];
  if (mapc) { const asp = (MB[3] - MB[1]) / (MB[2] - MB[0]); mapc.width = 760; mapc.height = Math.round(Math.min(760, Math.max(300, 760 * asp))); }
  const MS = mapc ? Math.min(mapc.width / (MB[2] - MB[0]), mapc.height / (MB[3] - MB[1])) : 1;
  const OX = mapc ? (mapc.width - (MB[2] - MB[0]) * MS) / 2 : 0, OY = mapc ? (mapc.height - (MB[3] - MB[1]) * MS) / 2 : 0;
  const mx = x => OX + (x - MB[0]) * MS, my = y => OY + (y - MB[1]) * MS;
  const mapBase = document.createElement('canvas');
  if (mapc) {
    mapBase.width = mapc.width; mapBase.height = mapc.height;
    const g = mapBase.getContext('2d'); g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(0, 0, mapc.width, mapc.height);
    g.fillStyle = '#b9b4a8'; for (const s of slabs) g.fillRect(mx(s.r[0]), my(s.r[1]), (s.r[2] - s.r[0]) * MS, (s.r[3] - s.r[1]) * MS);
    for (const r of rooms) { g.fillStyle = r.cond === false ? '#d8d6d0' : '#f6f3ec'; g.fillRect(mx(r.r[0]), my(r.r[1]), (r.r[2] - r.r[0]) * MS, (r.r[3] - r.r[1]) * MS); }
    g.fillStyle = '#17191b'; for (const w of MODEL.pieces) { const r = wrect(w); g.fillRect(mx(r[0]), my(r[1]), Math.max(1.5, (r[2] - r[0]) * MS), Math.max(1.5, (r[3] - r[1]) * MS)); }
    g.fillStyle = '#3d8fc0'; for (const o of MODEL.openings) if (o.kind === 'window' || o.type === 'slider') { const r = o.o === 'v' ? [o.pos - 0.4, o.a, o.pos + 0.4, o.b] : [o.a, o.pos - 0.4, o.b, o.pos + 0.4]; g.fillRect(mx(r[0]), my(r[1]), (r[2] - r[0]) * MS, (r[3] - r[1]) * MS); }
    mapc.addEventListener('click', e => { const b = mapc.getBoundingClientRect(), x = MB[0] + ((e.clientX - b.left) / b.width * mapc.width - OX) / MS, y = MB[1] + ((e.clientY - b.top) / b.height * mapc.height - OY) / MS; goTo(x, y); }, sig);
  }
  function drawMap() {
    if (!mapc) return;
    mg.clearRect(0, 0, mapc.width, mapc.height); mg.drawImage(mapBase, 0, 0);
    if (st.mode !== 'walk') return;
    const a = st.yaw * Math.PI / 180, px = mx(st.x), py = my(st.y);
    mg.save(); mg.translate(px, py); mg.rotate(a); mg.fillStyle = 'rgba(232,60,40,.25)'; mg.beginPath(); mg.moveTo(0, 0); mg.lineTo(-38, -70); mg.lineTo(38, -70); mg.fill();
    mg.fillStyle = '#e83c28'; mg.beginPath(); mg.moveTo(0, -15); mg.lineTo(9, 9); mg.lineTo(-9, 9); mg.fill(); mg.restore();
  }
  function hud() {
    if (!el.room) return;
    if (st.mode === 'doll') { el.room.textContent = 'Dollhouse view'; el.sub.textContent = `About ${fmtArea(MODEL.living, units)} heated, roof lifted off`; return; }
    const r = roomAt(st.x, st.y);
    if (!r) { el.room.textContent = 'Outside'; el.sub.textContent = 'Site, orientation and landscaping are placeholders'; return; }
    el.room.textContent = r.name;
    el.sub.textContent = `${fmtLen(r.r[2] - r.r[0], units)} x ${fmtLen(r.r[3] - r.r[1], units)}, ceiling ${fmtLen(r.h, units)}`;
  }
  function resize() { const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  addEventListener('resize', resize, sig); resize();

  let last = performance.now(), frame = 0, raf = 0, alive = true;
  function tick(now) {
    if (!alive) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (st.mode === 'walk') {
      const K = st.keys; let f = st.mv[1], s = st.mv[0];
      if (K.has('KeyW') || K.has('ArrowUp')) f += 1; if (K.has('KeyS') || K.has('ArrowDown')) f -= 1;
      if (K.has('KeyD')) s += 1; if (K.has('KeyA')) s -= 1;
      if (K.has('ArrowLeft')) st.yaw -= 90 * dt; if (K.has('ArrowRight')) st.yaw += 90 * dt;
      const sp = (K.has('ShiftLeft') || K.has('ShiftRight') ? 20 : 8.5) * dt, a = st.yaw * Math.PI / 180;
      const dx = (Math.sin(a) * f + Math.cos(a) * s) * sp, dy = (-Math.cos(a) * f + Math.sin(a) * s) * sp;
      if (dx || dy) { const free = blocked(st.x, st.y); if (free || !blocked(st.x + dx, st.y)) st.x += dx; if (free || !blocked(st.x, st.y + dy)) st.y += dy; }
      camera.position.set(st.x, EYE, st.y); camera.rotation.set(st.pitch * Math.PI / 180, -a, 0);
    } else orbit.update();
    renderer.render(scene, camera);
    if (frame++ % 6 === 0) { drawMap(); hud(); }
    raf = requestAnimationFrame(tick);
  }
  raf = requestAnimationFrame(tick);
  function dispose() {
    alive = false; cancelAnimationFrame(raf); ac.abort(); orbit.dispose();
    scene.traverse(o => { if (o.geometry) o.geometry.dispose(); const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach(x => { if (x.map) x.map.dispose(); x.dispose(); }); });
    renderer.dispose();
  }
  return { st, goTo, setMode, setTime, renderer, scene, camera, views, dispose, model: MODEL };
}
