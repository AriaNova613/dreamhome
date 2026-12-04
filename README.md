# Everhall Plan

A free, browser-only home floor-plan designer. A visitor lays out rooms themselves and instantly gets a
to-scale floor plan, a walkable 3D model, a DXF CAD file, a room schedule (CSV) and a rough build-cost range.
A **Site** mode places the house on its lot: lot shape, north, street side, setbacks, landscaping, land clearing
and an optional ground image, with a site-plan export and the whole lot in 3D.

- **No AI, no backend, no accounts, no analytics, no cookies, no network calls.** Zero per-use running cost.
- All user data stays in the browser: `localStorage` autosave plus Save/Open of a project `.json` file.
- **Concept only - not for construction or permit.** Every plan export and the landing page say so.

## Run locally

Any static file server works; there is no build step and nothing to install.

```sh
# from this folder
python -m http.server 8766 --bind 127.0.0.1
# then open http://127.0.0.1:8766/
```

Opening `index.html` straight from disk (`file://`) will not work: browsers block ES modules there.

### Tests

The core engine is pure ES modules (no DOM), tested with Node's built-in runner (Node 18+):

```sh
node --test          # from this folder
```

Covers (core.test.js) wall derivation, open walls/headers, garage (unheated) walls, areas, door and window cuts, bad-opening
reporting, overlap flags, every plan check, the cost estimate, import normalisation, and SVG/DXF/CSV output plus
model, roof and check results for every template. `site.test.js` covers default-lot migration of phase-1 files,
polygon area, edge classification, the setback envelope, coverage, hard surfaces, clearing area (with overlap and
clipping), deterministic tree scatter, house placement transforms, every site check, ground-image calibration,
site cost, and site SVG/DXF output for each template.

## Pages

| Page | What it is |
|---|---|
| `index.html` | Landing page: what it does, 3 templates (rendered live from the engine), how it works, privacy, disclaimer. |
| `app.html` | The editor. `app.html?template=bungalow2|family3|home4` opens a template (previous plan stays in Undo). |
| `walk.html` | 3D walkthrough of the autosaved plan, or `walk.html?template=...`. Walk, dollhouse, time of day, minimap, go-to-room. |
| `print.html` | Print view: dimensioned floor plan, site plan, room schedule, cost summary and plan notes. |

## File map

```
index.html  app.html  walk.html  print.html
css/site.css            landing page styles
css/app.css             editor styles (desktop, tablet drawers, phone view-mostly)
img/icon.svg            favicon / logo mark
js/core/                PURE modules - no DOM, run in browser and Node
  plan.js               plan schema, emptyPlan, normalizePlan (import validation), opening geometry, toEngine()
  model.js              computeModel(): grid rasterisation, wall runs, door/window cuts, headers, areas, problems
  roof.js               autoRoofs(): flat roof slabs at wall height with a 2 ft overhang, merged into rectangles
  checks.js             runChecks(): advisory plain-language checks
  cost.js               estimate(): tier rate x area + garage rate, x soft multiplier, +/-25 % range
  svg.js                planBody() (live editor drawing) and planSvg() (export with dims, title block, scale bar)
  dxf.js                planDxf() (R12 ASCII, layered) and scheduleCsv()
  presets.js            room types (default size, ceiling, floor, minimums) and the furniture catalogue
  templates.js          the three generic starter plans
  units.js              ft-in / metric formatting, snapping, lot area (sq ft + acres / m2 + ha)
  geom.js               polygon helpers: area, point-in-polygon, crossings, per-edge inset, seeded random
  site.js               site layer: default lot + migration, house placement transforms, element catalogue,
                        lot edges (front/rear/side), setback envelope, metrics, clearing area, tree scatter,
                        advisory site checks, site cost placeholders
  ground.js             ground-image interface (see below): pixel<->site transforms, two-point calibration
  sitesvg.js            siteBody() (live editor) and siteSvg() (site-plan export with edge lengths, areas table)
js/app/
  editor.js             editor UI: SVG canvas, House/Site mode switch, tools, drag/resize, panels, undo/redo, autosave
  site-editor.js        Site mode: lot corners, house move/rotate, landscape elements, clearings, ground image
  exports.js            browser downloads: SVG, PNG (SVG rasterised on a canvas), DXF, CSV, JSON, print
  storage.js            localStorage autosave, units preference, ?template= handling, download helper
js/viewer/viewer3d.js   three.js walkthrough, built from any plan
vendor/three/           three.js 0.160.0 (MIT, LICENSE included): three.module.min.js + OrbitControls, Sky, RoomEnvironment
tests/core.test.js      node --test suite
package.json            "type": "module" so Node treats the .js files as ES modules; no dependencies
```

three.js is vendored (from the npm package `three@0.160.0`), so the site has no CDN dependency. `walk.html`
maps the bare `three` import with an import map using relative paths.

## Data format (project `.json`)

Units are feet. x runs east, y runs south (plan north is up). Rooms are rectangles on a 0.5 ft grid measured to
wall centrelines.

```jsonc
{
  "format": "everhall-plan", "version": 1,
  "meta": { "title": "My plan", "extT": 1, "intT": 0.5 },   // exterior / interior wall thickness (ft)
  "rooms": [
    { "id": "r1", "type": "bedroom", "name": "Bedroom 2", "r": [0, 0, 12, 12], "h": 9, "floor": "wood" },
    { "id": "r2", "type": "garage", "name": "Garage", "r": [12, 0, 34, 22], "h": 10, "floor": "slab", "cond": false }
  ],
  "open": [["r3", "r4"]],                                     // pairs of touching rooms with no wall between
  "openings": [
    // attached to one room's edge: side N|E|S|W, "at" = offset (ft) from the edge's west/north end
    { "id": "o1", "kind": "door", "room": "r1", "side": "E", "at": 8, "w": 2.667,
      "type": "door", "head": 6.67, "swing": "in", "hinge": "a" },   // type: door|double|entry|pocket|slider|opening|garage
    { "id": "o2", "kind": "window", "room": "r1", "side": "N", "at": 4, "w": 5, "sill": 2.5, "head": 7 }
  ],
  "furn": [ { "id": "f1", "kind": "bedQueen", "type": "bed", "r": [4, 0.5, 9, 7.17], "d": "S", "opt": {} } ],
  "cost": { "tier": "mid", "rates": { "mid": 475, "high": 650, "luxury": 725 }, "garageRate": 175, "soft": 1.4,
            "site": { "on": false, "clearingPerAcre": 8000, "drivewayPerSf": 12, "patioPerSf": 30, "fencePerLf": 45, "landscaping": 15000 } },
  "site": {
    "lot": [[-20, -35], [72, -35], [72, 57], [-20, 57]],   // polygon in site feet (x right, y down the screen)
    "northDeg": 0,                    // direction north points, degrees clockwise from screen-up (arrow + 3D sun)
    "street": "S",                    // S|N|E|W: which side of the lot faces the street (bottom/top/right/left)
    "house": { "x": 0, "y": 0, "rot": 0 },   // where the house plan's origin sits on the lot; rot in 0/90/180/270
    "setbacks": { "front": 25, "rear": 25, "side": 8 },
    "coverageMax": 35,                // % lot coverage above which a check fires
    "cover": "grass",                 // grass | meadow | wooded (wooded = procedural trees)
    "seed": 1,                        // tree-scatter seed (deterministic)
    "items": [
      { "id": "s1", "kind": "driveway", "mat": "paved", "pts": [[32, 38], [42, 38], [42, 57], [32, 57]] },
      { "id": "s2", "kind": "path", "w": 4, "pts": [[23.75, 28], [23.75, 57]] },          // polyline + width
      { "id": "s3", "kind": "tree", "type": "conifer", "x": 62, "y": 45, "d": 16 },      // canopy diameter
      { "id": "s4", "kind": "fence", "w": 0.5, "h": 6, "pts": [[-19, -34], [71, -34]] }
      // also: patio (mat pavers|deck), lawn, bed, pool, shed (h), hedge (w, h)
    ],
    "clears": [ { "id": "c1", "pts": [[-10, -22], [120, -22], [120, 56], [-10, 56]] } ],
    "ground": null                    // or a ground image, see below
  }
}
```

### Site layer notes

- **Backward compatible.** A file without `site` (phase-1 projects) gets a default rectangular lot around the house:
  20 ft each side, 35 ft behind, 30 ft in front, street at the bottom, house at the origin. Templates use the same
  default plus their own landscape.
- **Frames.** Rooms stay in the house plan's own frame. `site.house` places and rotates it (90 degree steps) on the
  lot; `houseToSite()` / `siteToHouse()` convert. The DXF writes everything in site coordinates.
- **Lot edges** are classed front/rear/side by comparing each edge's outward direction with the street side; each
  gets its own setback. The buildable envelope insets each edge (exact for convex lots, good for gently irregular
  ones; if setbacks overlap it reports "no buildable area").
- **Coverage** = (house footprint incl. garage + sheds) / lot area, all to centrelines. **Hard surfaces** =
  driveway + paths + patios/decks. **Cleared area** = union of clearings inside the lot, sampled on a grid (exact for
  grid-aligned rectangles, otherwise within about 1%).
- **Trees on a wooded lot** are scattered on a jittered 20 ft grid from `seed`, skipping clearings, the house plus
  12 ft, every area element plus 4 ft, line elements, and user trees. Every candidate draws the same random numbers
  whether kept or not, so adding a clearing removes trees without reshuffling the rest. User trees inside a
  clearing count as removed (and are flagged).

### Ground image interface

`plan.site.ground` is a small, source-agnostic object (`js/core/ground.js`):

```jsonc
{ "src": "data:image/jpeg;base64,...", "pxW": 2048, "pxH": 1365,
  "ftPerPx": 0.0736, "x": 37.2, "y": 14.5, "rot": 12, "opacity": 0.7 }
```

`src` must be an inline `data:image/...` URL; anything else (for example an `https://` URL) is dropped on import so
the app never makes a network request. Uploaded images are downscaled to at most 2048 px on the long side and
stored as JPEG inside the project. Scale is set by clicking two points and typing their real distance
(`calibrate()` keeps the first point fixed). A future map-tile source would only need to produce the same object.
If browser storage is full, autosave keeps the plan without the image (`"omitted": true`) and tells the user to use
Save file, which always contains the image.

How walls are made (same method as the original build script): rooms are rasterised onto a 0.5 ft grid; a wall is
placed wherever two neighbouring cells belong to different rooms, or a room and outside, unless the pair is in
`open`. A wall is *exterior* (thicker) when one side is outside or when it separates heated from unheated space
(`cond: false`, e.g. garage). Where two open rooms have different ceilings, a header (bulkhead) is drawn.
Openings are cut from the wall run they sit on; openings that do not fit on one wall, overlap another opening, or
run past the end of their wall are reported as problems (red in the editor) instead of breaking the model.
`toEngine()` converts this editable format into the tuple format the wall/CAD/3D code uses
(`[o, pos, from, to, {...}]`), so moving a room carries its doors and windows with it.

DXF layers: `A-WALL-EXT`, `A-WALL-INT`, `A-DOOR`, `A-GLAZ`, `A-FURN`, `A-AREA` (room outlines), `A-ANNO`, plus site
layers `L-LOT` (with edge lengths on `L-ANNO`), `L-SETBACK`, `L-HARD` (driveway, paths, patios), `L-PLANT` (lawn,
beds, hedges, tree circles), `L-CLEAR`, `L-FENCE`, `L-POOL`, `L-BLDG` (sheds). Units are feet in site coordinates,
y flipped so screen-up is +y.

## Deploying to a subdomain (generic)

The folder is a plain static site; every URL inside it is relative, so it works unchanged at a domain root,
a subdomain or a sub-path.

1. Copy the whole folder to any static host (object storage + CDN, a static-site host, or a plain web server).
   The `tests/`, `package.json` and `README.md` files are harmless but can be left out.
2. Make sure `.js` files are served as `text/javascript` (default almost everywhere) and that `index.html` is the
   directory index.
3. Point the subdomain's DNS record at the host per the host's instructions and enable HTTPS.
4. Recommended: after each update, either set short cache lifetimes for `.html/.js/.css` or add a version query
   string (`?v=2`) to the script/style tags, so returning visitors do not mix old and new modules.
5. Optional: a strict Content-Security-Policy works (`default-src 'self'; img-src 'self' data: blob:;
   style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'`); inline scripts are used in
   `index.html`, `walk.html` and `print.html`.

No server-side code, database, environment variables or API keys are needed.

## Choices made (and why)

- **SVG editor canvas** that reuses the export drawing code (`planBody`), so what you edit is what you export.
- **Doors/windows are attached to a room edge** (`room`, `side`, `at`) rather than stored as absolute coordinates,
  so they move and resize with the room. Resizing from the west/north edge keeps them where they were in the world.
- **Overlaps are allowed but clearly flagged** (red fill, problem count, Checks tab) rather than blocked, so rooms can
  be dragged through each other on the way to a spot. Overlapping cells belong to the first room for walls/areas.
- **Door/window/hall dimensions in the panel are in inches** (32", 80") as people usually think of them; room sizes
  are decimal feet with a ft-in readout. The metric toggle changes all displayed values; stored data stays in feet.
- **First exterior door placed becomes the Entry door**; a door on a garage's exterior wall defaults to a garage door.
- **Default roof** is a flat roof at each room's wall height with a 2 ft overhang (no manual roof editing).
- **3D view opens in its own tab** (`walk.html`) from the autosave; "Reload plan" picks up later edits.
- **Areas are to wall centrelines**, the usual early-planning convention; this is stated wherever areas appear.
- **Checks** are rules of thumb (2'-8" doors, 3' halls, typical minimum room sizes in `presets.js`) and are labelled as
  advisory only, never as code compliance. Closets/pantries/storage are exempt from the door-width check.
- **Cost**: CAD per sq ft by tier (475 / 650 / 725), garage 175, soft multiplier 1.4, range +/-25 %, all editable
  and saved with the project. Land excluded and stated.
- Phone layout is view-mostly: the plan, panels (as drawers) and all exports work, but precise editing is meant for
  desktop or tablet.

## Known gaps

Site layer:
- Lot lines, setbacks and areas are user inputs, not a survey; nothing checks zoning, easements, grading,
  drainage, septic or well rules. Checks are advisory only.
- Flat ground only: no contours, slopes or retaining walls. Trees, ground covers and the 3D landscape are simple
  stand-ins.
- House rotation is limited to 90 degree steps; landscape elements cannot be rotated as a whole (move their points).
- The setback envelope is approximate for strongly concave lots.
- A ground image is stored inside the project, so projects with one are larger (typically 0.2 to 1.5 MB). Large
  images may not fit in browser autosave; Save file always keeps them.
- Elements can overlap each other and the house without warning (only trees on the house are flagged).

House:

- Single storey only; no stairs, basements or multiple floors.
- Rooms are rectangles only (L-shapes are made from two rooms marked open to each other).
- No manual roof editing, vaulted ceilings, or roof pitch; the 3D roof is a simple flat default.
- Doors and windows cannot be dragged from one wall to another (delete and re-place instead).
- No snapping of rooms to each other's edges beyond the 0.5 ft grid; no room rotation.
- Furniture is not collision-checked against walls in 2D; it is for scale only.
- Exterior site (lot lines, setbacks, driveway layout) is not modelled; the 3D ground, trees and paving are placeholders.
- DXF is R12 lines and text only (no blocks, hatches or dimensions entities).
- Accessibility: the canvas is mouse/touch-first; keyboard can nudge, delete and switch tools, but cannot create rooms
  on the canvas without the palette buttons.
- Not tested in Safari or Firefox (developed and verified in Chromium).
