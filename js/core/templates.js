// Starter templates: generic, invented layouts (no real house). Written compactly and expanded by build().
// rooms:    [id, type, name, x0, y0, x1, y1, ceiling]
// doors:    [roomId, side, start (absolute ft along the wall), width, {type, head, swing, hinge}]
// windows:  [roomId, side, start, width, sill, head]
// furniture [catalogue key, x0, y0, x1, y1, facing]
import { emptyPlan, roomEdge } from './plan.js';
import { defaultSite, newItem } from './site.js';
import { rectPts } from './geom.js';
import { ROOM_TYPES, FURNITURE } from './presets.js';

function build(t) {
  const p = emptyPlan(t.title);
  for (const [id, type, name, x0, y0, x1, y1, h] of t.rooms) {
    const r = { id, type, name, r: [x0, y0, x1, y1], h: h || ROOM_TYPES[type].h, floor: ROOM_TYPES[type].floor };
    if (ROOM_TYPES[type].cond === false) r.cond = false;
    p.rooms.push(r);
  }
  p.open = t.open.map(x => [...x]);
  let n = 0;
  const at = (room, side, start) => start - roomEdge(p.rooms.find(r => r.id === room), side).a0;
  for (const [room, side, start, w, o = {}] of t.doors) {
    const type = o.type || 'door';
    p.openings.push({ id: 'o' + (++n), kind: 'door', room, side, at: at(room, side, start), w, type, head: o.head || (type === 'entry' ? 7 : type === 'garage' ? 8 : type === 'slider' ? 7 : 6.67), swing: o.swing || 'in', hinge: o.hinge || 'a' });
  }
  for (const [room, side, start, w, sill, head] of t.windows) p.openings.push({ id: 'o' + (++n), kind: 'window', room, side, at: at(room, side, start), w, sill, head });
  let f = 0;
  for (const [kind, x0, y0, x1, y1, d] of t.furn) {
    const c = FURNITURE[kind];
    p.furn.push({ id: 'f' + (++f), kind, type: c.type, r: [x0, y0, x1, y1], d: d || c.dir || 'S', opt: { ...(c.opt || {}) } });
  }
  // site: default lot around the house, then the template's landscape
  const ts = t.site || {};
  p.site = defaultSite(p.rooms, ts.margin);
  if (ts.cover) p.site.cover = ts.cover;
  if (ts.seed) p.site.seed = ts.seed;
  let si = 0;
  for (const [kind, geo, extra] of ts.items || []) {
    const it = { id: 's' + (++si), ...newItem(kind, 0, 0, extra) };
    if (kind === 'tree') { it.x = geo[0]; it.y = geo[1]; } else it.pts = geo.length === 4 && typeof geo[0] === 'number' ? rectPts(...geo) : geo;
    p.site.items.push(it);
  }
  for (const r of ts.clears || []) p.site.clears.push({ id: 'c' + (++si), pts: rectPts(...r) });
  return p;
}

const W = 2 + 8 / 12; // standard 2'-8" door

const T1 = {
  title: 'Two-bedroom bungalow',
  rooms: [
    ['primary', 'primary', 'Primary bedroom', 0, 0, 14, 14], ['wic', 'wic', 'Walk-in closet', 14, 0, 18, 8],
    ['ensuite', 'ensuite', 'Ensuite', 0, 14, 9, 22], ['laundry', 'laundry', 'Laundry', 9, 14, 14, 22],
    ['mud', 'mudroom', 'Mudroom', 0, 22, 14, 27], ['hall', 'hall', 'Hall', 14, 8, 18, 27],
    ['bed2', 'bedroom', 'Bedroom 2', 18, 0, 30, 12], ['bath', 'bath', 'Bathroom', 18, 12, 30, 19],
    ['foyer', 'foyer', 'Foyer', 18, 19, 30, 27],
    ['kitchen', 'kitchen', 'Kitchen', 30, 0, 42, 13, 10], ['dining', 'dining', 'Dining', 42, 0, 52, 13, 10],
    ['living', 'living', 'Living room', 30, 13, 52, 27, 10],
  ],
  open: [['hall', 'foyer'], ['foyer', 'living'], ['kitchen', 'dining'], ['kitchen', 'living'], ['dining', 'living']],
  doors: [
    ['wic', 'W', 2, 2.5], ['primary', 'E', 10, W, { hinge: 'b' }], ['ensuite', 'N', 2, W], ['laundry', 'E', 15, W],
    ['mud', 'E', 23, W], ['mud', 'S', 4, 3], ['bed2', 'W', 8.5, W, { hinge: 'b' }], ['bath', 'W', 13, W],
    ['foyer', 'S', 22, 3.5, { type: 'entry' }], ['living', 'E', 17, 6, { type: 'slider' }],
  ],
  windows: [
    ['primary', 'N', 2, 4, 2.5, 7], ['primary', 'W', 6, 5, 2.5, 7], ['ensuite', 'W', 16, 3, 4.5, 7], ['mud', 'W', 23, 2.5, 4, 7],
    ['bed2', 'N', 21, 5, 2.5, 7], ['kitchen', 'N', 33, 6, 3.5, 7], ['dining', 'N', 44, 6, 2.5, 7.5], ['dining', 'E', 4, 5, 2.5, 7.5],
    ['living', 'S', 34, 12, 1.5, 8],
  ],
  furn: [
    ['bedQueen', 8, 0.5, 13, 7.17, 'S'], ['shelves', 16.5, 0.4, 17.7, 7.6],
    ['shower', 5.5, 14.3, 8.7, 18.3, 'W'], ['vanity', 1, 19.7, 6, 21.7], ['toilet', 0.3, 16.5, 2.8, 18.2, 'E'],
    ['wd', 9.3, 15.5, 11.8, 21], ['bench', 8, 25.3, 12, 26.7],
    ['bedQueen', 21.5, 0.5, 26.5, 7.17, 'S'], ['wardrobe', 27.8, 4, 29.8, 10],
    ['tub', 18.3, 16.1, 23.3, 18.77], ['vanity', 24, 12.3, 29, 14.3], ['toilet', 27.2, 16.5, 29.7, 18.2, 'W'],
    ['fridge', 30.3, 0.3, 32.8, 3.3], ['counter', 33, 0.3, 41.7, 2.3], ['island', 33.5, 5, 41.5, 9],
    ['dining6', 44, 4.7, 50, 8.2],
    ['rug', 35, 17, 45, 25.5], ['sofa', 36.5, 23, 43.5, 26, 'N'], ['coffee', 38, 20, 42, 22], ['armchair', 46, 18, 49, 21, 'W'], ['media', 37, 14, 43, 15.5, 'S'],
  ],
  site: {
    cover: 'grass',
    items: [
      ['path', [[23.75, 28], [23.75, 57]]], ['driveway', [32, 38, 42, 57]], ['patio', [53, 14, 65, 26]],
      ['bed', [0, 28.5, 18, 31.5]], ['lawn', [-15, 34, 18, 52]], ['fence', [[-19, -34], [71, -34]]],
      ['tree', [-10, 45]], ['tree', [62, 45], { type: 'conifer' }], ['tree', [60, -25]],
    ],
  },
};

const T2 = {
  title: 'Three-bedroom family bungalow',
  rooms: [
    ['bed2', 'bedroom', 'Bedroom 2', 0, 0, 13, 12], ['bath', 'bath', 'Main bath', 0, 12, 13, 21], ['bed3', 'bedroom', 'Bedroom 3', 0, 21, 13, 34],
    ['linen', 'closet', 'Linen', 13, 0, 17, 5], ['hall', 'hall', 'Hall', 13, 5, 17, 30], ['storage', 'storage', 'Storage', 13, 30, 17, 34],
    ['kitchen', 'kitchen', 'Kitchen', 17, 0, 31, 13, 10], ['dining', 'dining', 'Dining', 31, 0, 45, 13, 10],
    ['den', 'den', 'Den', 17, 13, 27, 22], ['foyer', 'foyer', 'Foyer', 17, 22, 27, 34], ['living', 'living', 'Living room', 27, 13, 45, 34, 10],
    ['laundry', 'laundry', 'Laundry', 45, 0, 53, 9], ['vest', 'hall', 'Suite hall', 45, 9, 53, 16],
    ['ensuite', 'ensuite', 'Ensuite', 53, 0, 64, 10], ['wic', 'wic', 'Walk-in closet', 53, 10, 64, 16],
    ['primary', 'primary', 'Primary bedroom', 45, 16, 64, 34],
  ],
  open: [['hall', 'foyer'], ['foyer', 'living'], ['kitchen', 'dining'], ['kitchen', 'living'], ['dining', 'living']],
  doors: [
    ['linen', 'S', 13.75, 2.5], ['bed2', 'E', 8, W, { hinge: 'b' }], ['bath', 'E', 14, W], ['bed3', 'E', 22, W], ['storage', 'N', 13.75, 2.5],
    ['den', 'S', 19, W], ['foyer', 'S', 20, 3.5, { type: 'entry' }],
    ['laundry', 'N', 47, 3], ['laundry', 'S', 49, W], ['vest', 'W', 9.5, W], ['primary', 'N', 46, W],
    ['wic', 'S', 58, 2.5], ['ensuite', 'S', 59, W], ['living', 'S', 34, 6, { type: 'slider' }],
  ],
  windows: [
    ['bed2', 'N', 4, 5, 2.5, 7], ['bed2', 'W', 3, 5, 2.5, 7], ['bath', 'W', 15, 3, 4.5, 7], ['bed3', 'W', 25, 5, 2.5, 7], ['bed3', 'S', 4, 5, 2.5, 7],
    ['kitchen', 'N', 20, 8, 3.5, 7], ['dining', 'N', 35, 6, 2.5, 7.5], ['living', 'S', 28.5, 4.5, 1.5, 8], ['living', 'S', 41, 3, 1.5, 8],
    ['primary', 'S', 49, 8, 2.5, 7], ['primary', 'E', 30.5, 3, 2.5, 7], ['ensuite', 'E', 5, 3, 4.5, 7], ['ensuite', 'N', 56, 3.5, 5, 7],
  ],
  furn: [
    ['bedQueen', 4, 0.5, 9, 7.17, 'S'], ['wardrobe', 10.8, 4, 12.8, 10],
    ['tub', 0.3, 18.1, 5.3, 20.77], ['vanity', 5, 12.3, 10, 14.3], ['toilet', 10.3, 18.5, 12.8, 20.2, 'W'],
    ['bedQueen', 4, 21.5, 9, 28.17, 'S'], ['wardrobe', 10.8, 26, 12.8, 32],
    ['fridge', 17.3, 0.3, 19.8, 3.3], ['counter', 20, 0.3, 30.7, 2.3], ['island', 20.5, 5.5, 28.5, 9.5],
    ['dining8', 34, 4.7, 42, 8.2],
    ['rug', 30, 18, 42, 28.5], ['sofa', 32, 26, 39, 29, 'N'], ['coffee', 33.5, 22.5, 37.5, 24.5], ['armchair', 40, 21, 43, 24, 'W'], ['media', 32.5, 15.5, 38.5, 17, 'S'],
    ['desk', 18, 13.4, 23, 15.9], ['armchair', 23.5, 14, 26.5, 17, 'W'],
    ['wd', 50.2, 0.3, 52.7, 5.8],
    ['bedKing', 57, 22, 63.67, 28.33, 'W'], ['armchair', 47, 29, 50, 32, 'E'],
    ['shelves', 53.3, 10.3, 63.7, 11.6], ['shelves', 53.3, 14.4, 57.5, 15.7],
    ['vanity', 53.3, 1, 55.3, 7], ['shower', 60.2, 0.3, 63.7, 4.3, 'W'], ['toilet', 56, 0.3, 57.7, 2.8, 'S'],
  ],
  site: {
    cover: 'grass',
    items: [
      ['path', [[21.75, 35], [21.75, 64]]], ['driveway', [48, 40, 60, 64]], ['patio', [30, 35, 44, 45], { mat: 'deck' }],
      ['lawn', [-14, 38, 16, 58]], ['hedge', [[-18, -30], [-18, 55]]], ['fence', [[-19, -34], [83, -34]]],
      ['tree', [-8, 48]], ['tree', [70, 50], { type: 'conifer' }], ['tree', [30, -22]], ['tree', [70, -22], { type: 'conifer' }],
    ],
  },
};

const T3 = {
  title: 'Four-bedroom home with office and garage',
  rooms: [
    ['bed2', 'bedroom', 'Bedroom 2', 0, 0, 14, 12], ['bath2', 'bath', 'Main bath', 0, 12, 14, 19],
    ['bed3', 'bedroom', 'Bedroom 3', 0, 19, 14, 30], ['bed4', 'bedroom', 'Bedroom 4', 0, 30, 14, 44],
    ['hall', 'hall', 'Bedroom hall', 14, 0, 18, 44],
    ['office', 'office', 'Office', 18, 0, 30, 12], ['powder', 'powder', 'Powder', 18, 12, 24, 19], ['pantry', 'pantry', 'Pantry', 24, 12, 30, 19],
    ['coat', 'closet', 'Coat', 18, 19, 23, 24], ['mech', 'mech', 'Mechanical', 23, 19, 30, 24], ['foyer', 'foyer', 'Foyer', 18, 24, 30, 44, 10],
    ['kitchen', 'kitchen', 'Kitchen', 30, 0, 46, 15, 10], ['dining', 'dining', 'Dining', 46, 0, 58, 15, 10],
    ['great', 'living', 'Great room', 30, 15, 52, 44, 11],
    ['mud', 'mudroom', 'Mudroom + laundry', 58, 0, 68, 15], ['garage', 'garage', 'Garage (2 car)', 68, 0, 92, 22],
    ['suite', 'hall', 'Suite hall', 52, 15, 58, 22], ['storage', 'storage', 'Storage', 58, 15, 68, 22],
    ['primary', 'primary', 'Primary bedroom', 52, 22, 68, 44], ['ensuite', 'ensuite', 'Ensuite', 68, 22, 80, 32], ['wic', 'wic', 'Walk-in closet', 68, 32, 80, 44],
  ],
  open: [['hall', 'foyer'], ['foyer', 'great'], ['kitchen', 'dining'], ['kitchen', 'great'], ['dining', 'great']],
  doors: [
    ['bed2', 'E', 8.5, W, { hinge: 'b' }], ['bath2', 'E', 14, W], ['bed3', 'E', 26, W, { hinge: 'b' }], ['bed4', 'E', 31, W],
    ['office', 'W', 8.5, W, { hinge: 'b' }], ['powder', 'W', 14, W], ['pantry', 'E', 12.25, 2.5], ['coat', 'S', 19, 2.5], ['mech', 'S', 25, W],
    ['foyer', 'S', 22, 3.5, { type: 'entry', head: 7.5 }],
    ['mud', 'W', 4, W], ['mud', 'E', 9, W], ['garage', 'E', 3, 16, { type: 'garage' }],
    ['suite', 'W', 16, W], ['storage', 'W', 16.5, 2.5], ['primary', 'N', 53, W], ['ensuite', 'W', 24, W], ['wic', 'W', 34, 2.5],
    ['great', 'S', 42, 8, { type: 'slider', head: 8 }],
  ],
  windows: [
    ['bed2', 'N', 4, 5, 2.5, 7], ['bed2', 'W', 3, 5, 2.5, 7], ['bath2', 'W', 14.5, 3, 4.5, 7], ['bed3', 'W', 22, 5, 2.5, 7],
    ['bed4', 'W', 34, 5, 2.5, 7], ['bed4', 'S', 4, 5, 2.5, 7], ['hall', 'N', 15, 2, 3, 7], ['hall', 'S', 15, 2, 3, 7],
    ['office', 'N', 21, 6, 2.5, 7], ['kitchen', 'N', 34, 8, 3.5, 7], ['dining', 'N', 49, 6, 2.5, 8], ['great', 'S', 33, 7, 1.5, 9],
    ['primary', 'S', 55, 8, 2.5, 7], ['ensuite', 'E', 25, 3, 4.5, 7], ['wic', 'E', 36, 3, 5, 7], ['mud', 'N', 61, 3, 4, 7], ['garage', 'N', 75, 5, 4.5, 7],
  ],
  furn: [
    ['bedQueen', 4.5, 0.5, 9.5, 7.17, 'S'], ['wardrobe', 11.8, 4, 13.8, 10],
    ['tub', 0.3, 16.1, 5.3, 18.77], ['vanity', 6, 12.3, 11, 14.3], ['toilet', 11.3, 17, 13.8, 18.7, 'W'],
    ['bedQueen', 4.5, 19.5, 9.5, 26.17, 'S'], ['bedQueen', 4.5, 30.5, 9.5, 37.17, 'S'], ['wardrobe', 11.8, 37, 13.8, 43],
    ['desk', 20, 0.4, 25, 2.9], ['chair', 21.6, 3.2, 23.4, 5], ['shelves', 28.6, 2, 29.9, 8],
    ['toilet', 21.5, 16.3, 23.2, 18.8, 'N'], ['vanity', 21.8, 12.3, 23.8, 15.3],
    ['bench', 28.2, 30, 29.7, 34],
    ['fridge', 30.3, 0.3, 33.3, 2.8], ['counter', 33.5, 0.3, 45.7, 2.3], ['island', 34, 6, 42, 10],
    ['dining8', 48, 5.5, 56, 9],
    ['rug', 34, 24, 46, 36], ['sofa', 36, 33, 43, 36, 'N'], ['coffee', 37.5, 29, 41.5, 31], ['armchair', 46, 27, 49, 30, 'W'], ['armchair', 46, 31, 49, 34, 'W'], ['media', 36.5, 21, 42.5, 22.5, 'S'],
    ['wd', 65.2, 0.3, 67.7, 5.8], ['bench', 59, 12, 63, 13.5],
    ['car', 73, 3.5, 88.5, 10], ['car', 73, 12.5, 88.5, 19],
    ['shelves', 64, 15.3, 67.7, 16.6], ['shelves', 66.4, 17, 67.7, 21.7],
    ['bedKing', 61, 30, 67.67, 36.33, 'W'], ['armchair', 53.5, 39.5, 56.5, 42.5, 'E'],
    ['shower', 76, 22.3, 79.7, 26.3, 'W'], ['tub', 74.7, 29.1, 79.7, 31.77], ['vanity', 68.3, 27.5, 70.3, 31.5], ['toilet', 72.3, 22.3, 74, 24.8, 'S'],
    ['shelves', 70.8, 32.3, 79.7, 33.6], ['shelves', 70.8, 42.4, 79.7, 43.7], ['shelves', 78.4, 34, 79.7, 42],
  ],
  site: {
    cover: 'wooded', seed: 7, margin: { front: 60, rear: 70, side: 40, sideR: 60 },
    clears: [[-22, -40, 128, 58]],
    items: [
      ['driveway', [[92.5, 2], [112, 2], [112, 104], [100, 104], [100, 20], [92.5, 20]]],
      ['path', [[23.75, 45], [23.75, 58], [99.5, 58]]], ['patio', [38, 45, 54, 55]], ['lawn', [-8, 46, 18, 55]],
      ['pool', [30, -30, 62, -14]], ['shed', [-8, -20, 2, -10]], ['fence', [[-39, -69], [151, -69]]], ['hedge', [[-20, -36], [-20, 56]]],
    ],
  },
};

export const TEMPLATES = {
  bungalow2: { title: T1.title, blurb: 'Compact two-bedroom bungalow with an open kitchen, dining and living room.', make: () => build(T1) },
  family3: { title: T2.title, blurb: 'Split-bedroom family bungalow: kids’ rooms on one side, primary suite on the other.', make: () => build(T2) },
  home4: { title: T3.title, blurb: 'Four bedrooms, home office, great room, mudroom and an attached two-car garage.', make: () => build(T3) },
};
