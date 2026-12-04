// Room presets and the furniture catalogue. Sizes in feet (w = east-west, d = north-south).
// minArea / minDim feed the advisory "small for its type" check; they are rules of thumb, not code minimums.
export const ROOM_TYPES = {
  bedroom:  { label: 'Bedroom',          w: 12, d: 12, h: 9,  floor: 'wood',     group: 'sleep',   minArea: 70,  minDim: 7 },
  primary:  { label: 'Primary bedroom',  w: 14, d: 15, h: 9,  floor: 'wood',     group: 'sleep',   minArea: 120, minDim: 10 },
  ensuite:  { label: 'Ensuite',          w: 9,  d: 10, h: 9,  floor: 'tile',     group: 'wet',     minArea: 40,  minDim: 5 },
  bath:     { label: 'Bathroom',         w: 8,  d: 9,  h: 9,  floor: 'tile',     group: 'wet',     minArea: 35,  minDim: 5 },
  powder:   { label: 'Powder room',      w: 5,  d: 6,  h: 9,  floor: 'tile',     group: 'wet',     minArea: 18,  minDim: 3 },
  kitchen:  { label: 'Kitchen',          w: 14, d: 13, h: 9,  floor: 'tile',     group: 'living',  minArea: 70,  minDim: 7 },
  living:   { label: 'Living room',      w: 16, d: 18, h: 9,  floor: 'wood',     group: 'living',  minArea: 120, minDim: 10 },
  family:   { label: 'Family room',      w: 16, d: 16, h: 9,  floor: 'wood',     group: 'living',  minArea: 120, minDim: 10 },
  dining:   { label: 'Dining room',      w: 12, d: 13, h: 9,  floor: 'wood',     group: 'living',  minArea: 80,  minDim: 8 },
  office:   { label: 'Office',           w: 11, d: 11, h: 9,  floor: 'wood',     group: 'living',  minArea: 60,  minDim: 7 },
  den:      { label: 'Den / flex',       w: 11, d: 11, h: 9,  floor: 'wood',     group: 'living',  minArea: 60,  minDim: 7 },
  gym:      { label: 'Gym / rec room',   w: 14, d: 14, h: 9,  floor: 'rubber',   group: 'living',  minArea: 80,  minDim: 8 },
  foyer:    { label: 'Foyer',            w: 8,  d: 10, h: 9,  floor: 'tile',     group: 'circ',    minArea: 30,  minDim: 4 },
  hall:     { label: 'Hall',             w: 4,  d: 12, h: 9,  floor: 'wood',     group: 'circ',    minArea: 0,   minDim: 3 },
  mudroom:  { label: 'Mudroom',          w: 8,  d: 8,  h: 9,  floor: 'tile',     group: 'service', minArea: 30,  minDim: 5 },
  laundry:  { label: 'Laundry',          w: 7,  d: 8,  h: 9,  floor: 'tile',     group: 'service', minArea: 25,  minDim: 3 },
  pantry:   { label: 'Pantry',           w: 5,  d: 6,  h: 9,  floor: 'tile',     group: 'service', minArea: 12,  minDim: 3 },
  wic:      { label: 'Walk-in closet',   w: 6,  d: 8,  h: 9,  floor: 'carpet',   group: 'service', minArea: 20,  minDim: 4 },
  closet:   { label: 'Closet / linen',   w: 4,  d: 4,  h: 9,  floor: 'wood',     group: 'service', minArea: 0,   minDim: 2 },
  storage:  { label: 'Storage',          w: 6,  d: 6,  h: 9,  floor: 'concrete', group: 'service', minArea: 0,   minDim: 2 },
  mech:     { label: 'Mechanical',       w: 7,  d: 8,  h: 9,  floor: 'concrete', group: 'service', minArea: 30,  minDim: 4 },
  garage:   { label: 'Garage',           w: 22, d: 22, h: 10, floor: 'slab',     group: 'garage',  minArea: 200, minDim: 10, cond: false },
};
export const CLOSET_TYPES = new Set(['closet', 'wic', 'pantry', 'storage', 'mech']);
export const BEDROOM_TYPES = new Set(['bedroom', 'primary']);
export const FLOORS = { wood: 'Wood', tile: 'Tile', carpet: 'Carpet', concrete: 'Polished concrete', rubber: 'Rubber', slab: 'Concrete slab' };
export const GROUP_FILL = { sleep: '#eef3fa', wet: '#e9f4f6', living: '#fbf6ee', circ: '#f7f7f5', service: '#f2f1ee', garage: '#ebebe8' };

// Furniture: type is the drawing/3D kind, d = direction the item faces (back is on the opposite side).
export const FURNITURE = {
  bedQueen:  { label: 'Queen bed',        type: 'bed',      w: 5,    d: 6.67, dir: 'S' },
  bedKing:   { label: 'King bed',         type: 'bed',      w: 6.33, d: 6.67, dir: 'S' },
  bedTwin:   { label: 'Twin bed',         type: 'bed',      w: 3.25, d: 6.5,  dir: 'S' },
  sofa:      { label: 'Sofa',             type: 'sofa',     w: 7,    d: 3,    dir: 'S' },
  armchair:  { label: 'Armchair',         type: 'armchair', w: 3,    d: 3,    dir: 'S' },
  coffee:    { label: 'Coffee table',     type: 'table',    w: 4,    d: 2,    opt: { h: 1.4 } },
  dining6:   { label: 'Dining table (6)', type: 'dining',   w: 3.5,  d: 6,    opt: { seats: 6 } },
  dining8:   { label: 'Dining table (8)', type: 'dining',   w: 3.5,  d: 8,    opt: { seats: 8 } },
  desk:      { label: 'Desk',             type: 'desk',     w: 5,    d: 2.5 },
  chair:     { label: 'Desk chair',       type: 'chair',    w: 1.8,  d: 1.8 },
  island:    { label: 'Kitchen island',   type: 'island',   w: 4,    d: 8 },
  counter:   { label: 'Counter run',      type: 'counter',  w: 8,    d: 2,    opt: { upper: true } },
  fridge:    { label: 'Fridge',           type: 'tall',     w: 3,    d: 2.5,  opt: { steel: true } },
  range:     { label: 'Range',            type: 'range',    w: 2.5,  d: 2.2,  dir: 'S' },
  vanity:    { label: 'Vanity',           type: 'vanity',   w: 5,    d: 2 },
  toilet:    { label: 'Toilet',           type: 'toilet',   w: 1.7,  d: 2.5,  dir: 'S' },
  tub:       { label: 'Bathtub',          type: 'tub',      w: 5,    d: 2.67 },
  shower:    { label: 'Shower',           type: 'shower',   w: 4,    d: 3,    dir: 'S' },
  wd:        { label: 'Washer + dryer',   type: 'wd',       w: 5.5,  d: 2.5 },
  shelves:   { label: 'Shelving',         type: 'shelves',  w: 4,    d: 1.3 },
  wardrobe:  { label: 'Closet rod/shelf', type: 'closet',   w: 6,    d: 2 },
  bench:     { label: 'Bench',            type: 'bench',    w: 4,    d: 1.5 },
  rug:       { label: 'Rug',              type: 'rug',      w: 8,    d: 10 },
  media:     { label: 'TV / media unit',  type: 'media',    w: 6,    d: 1.5,  dir: 'S' },
  fireplace: { label: 'Fireplace',        type: 'fireplace', w: 6,   d: 2,    dir: 'S' },
  car:       { label: 'Car',              type: 'car',      w: 6.5,  d: 15.5 },
};
// Items whose orientation is drawn from `d`; the rest orient themselves against the nearest wall.
export const DIRECTED = new Set(['bed', 'sofa', 'armchair', 'toilet', 'shower', 'range', 'media', 'fireplace']);
