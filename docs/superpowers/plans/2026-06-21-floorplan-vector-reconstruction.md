# HomeVerse Floor Plan Vector Reconstruction Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a browser-only, scale-verified vector floor-plan workflow where users confirm scale, correct redrawn architectural elements, place rotatable top-view furniture symbols, and review product photography in a right-side whole-home board.

**Architecture:** Pure ES modules own calibration, geometry, persistence, vector candidates, and furniture symbols; `planner.js` coordinates DOM state only. All persisted spatial values use millimetres, while an SVG view transform converts millimetres to screen coordinates without separate horizontal and vertical scaling.

**Tech Stack:** Static HTML/CSS, browser ES modules, SVG, Canvas 2D, Tesseract.js/PDF.js already used by the project, Node.js built-in test runner.

## Global Constraints

- Keep the application deployable as a static site; do not add a backend or cloud vision API.
- Preserve the original uploaded image as a read-only comparison layer.
- Store all spatial coordinates and dimensions in millimetres.
- Use one `pixelsPerMillimetre` value for both axes; never stretch furniture or geometry independently by width and height.
- Block furniture placement until scale validation passes and vector candidates are confirmed.
- Never render product photos inside the floor plan.
- Render furniture as category-specific top-view SVG symbols with exact width and depth.
- Compute collision and containment from rotated polygons, including arbitrary angles.
- Preserve the user's existing uncommitted `products.js` change; do not stage or rewrite it.

---

## File Structure

- `package.json`: enables ES modules and the Node test command.
- `plan-calibration.js`: unit conversion and scale validation.
- `plan-model.js`: versioned millimetre model, persistence, and legacy product-list migration.
- `plan-geometry.js`: rotation, polygon intersection, containment, and distance helpers.
- `plan-vectorizer.js`: image-line candidate extraction and typed architectural candidates.
- `plan-editor-state.js`: pure editor reducer, candidate confirmation, undo, and readiness checks.
- `furniture-symbols.js`: category-specific top-view SVG markup.
- `planner.js`: browser orchestration and DOM event handlers.
- `planner.html`: calibration/editor controls, layered SVG workspace, and right-side furniture board.
- `planner.css`: calibration, vector-editor, symbol, and furniture-board presentation.
- `tests/*.test.js`: pure module regression tests.

### Task 1: Scale calibration gate

**Files:**
- Create: `package.json`
- Create: `plan-calibration.js`
- Create: `tests/plan-calibration.test.js`

**Interfaces:**
- Produces: `toMillimetres(value, unit) -> number`
- Produces: `calibrationFromReference({ pixelLength, value, unit }) -> CalibrationReference`
- Produces: `validateCalibration({ primary, secondary, inferred }) -> CalibrationResult`
- `CalibrationResult` is `{ status: "pass"|"warning"|"blocked", pixelsPerMillimetre, errorPercent, reasons, evidence }`.

- [ ] **Step 1: Add the test command and failing calibration tests**

```json
{
  "name": "homeverse-static",
  "private": true,
  "type": "module",
  "scripts": { "test": "node --test tests/*.test.js" }
}
```

```js
// tests/plan-calibration.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { calibrationFromReference, toMillimetres, validateCalibration } from "../plan-calibration.js";

test("normalises explicit units", () => {
  assert.equal(toMillimetres(4200, "mm"), 4200);
  assert.equal(toMillimetres(420, "cm"), 4200);
  assert.equal(toMillimetres(4.2, "m"), 4200);
});

test("blocks short and implausible references", () => {
  assert.throws(() => calibrationFromReference({ pixelLength: 39, value: 4.2, unit: "m" }), /40 pixels/);
  assert.throws(() => calibrationFromReference({ pixelLength: 200, value: 4200, unit: "m" }), /300mm and 30m/);
});

test("uses one scale and enforces the 8 and 20 percent thresholds", () => {
  const primary = calibrationFromReference({ pixelLength: 420, value: 4.2, unit: "m" });
  assert.equal(validateCalibration({ primary, secondary: { ...primary, pixelsPerMillimetre: 0.108 } }).status, "pass");
  assert.equal(validateCalibration({ primary, secondary: { ...primary, pixelsPerMillimetre: 0.115 } }).status, "warning");
  assert.equal(validateCalibration({ primary, secondary: { ...primary, pixelsPerMillimetre: 0.125 } }).status, "blocked");
});

test("requires a second reference without independent inferred evidence", () => {
  const primary = calibrationFromReference({ pixelLength: 420, value: 4.2, unit: "m" });
  assert.equal(validateCalibration({ primary }).status, "blocked");
});
```

- [ ] **Step 2: Run the focused test and verify RED**

Run: `node --test tests/plan-calibration.test.js`

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `plan-calibration.js`.

- [ ] **Step 3: Implement explicit unit conversion and validation**

```js
// plan-calibration.js
const UNIT_FACTORS = Object.freeze({ mm: 1, cm: 10, m: 1000 });

export function toMillimetres(value, unit) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0 || !UNIT_FACTORS[unit]) throw new Error("Enter a positive length and explicit unit");
  return number * UNIT_FACTORS[unit];
}

export function calibrationFromReference({ pixelLength, value, unit }) {
  if (!Number.isFinite(pixelLength) || pixelLength < 40) throw new Error("Calibration line must be at least 40 pixels");
  const millimetres = toMillimetres(value, unit);
  if (millimetres < 300 || millimetres > 30000) throw new Error("Residential reference must be between 300mm and 30m");
  return { pixelLength, millimetres, unit, inputValue: Number(value), pixelsPerMillimetre: pixelLength / millimetres };
}

function differencePercent(a, b) {
  return Math.abs(a - b) / ((a + b) / 2) * 100;
}

export function validateCalibration({ primary, secondary = null, inferred = null }) {
  const comparison = secondary || inferred;
  if (!primary || !comparison) return { status: "blocked", pixelsPerMillimetre: primary?.pixelsPerMillimetre || null, errorPercent: null, reasons: ["Add a second known length"], evidence: "single-reference" };
  const errorPercent = differencePercent(primary.pixelsPerMillimetre, comparison.pixelsPerMillimetre);
  const status = errorPercent <= 8 ? "pass" : errorPercent <= 20 ? "warning" : "blocked";
  return {
    status,
    pixelsPerMillimetre: (primary.pixelsPerMillimetre + comparison.pixelsPerMillimetre) / 2,
    errorPercent,
    reasons: status === "pass" ? [] : [status === "warning" ? "Scale references differ; confirm the preview" : "Scale references conflict; re-enter the unit or endpoints"],
    evidence: secondary ? "double-reference" : "inferred-reference",
  };
}
```

- [ ] **Step 4: Verify GREEN**

Run: `npm test`

Expected: 4 tests pass.

- [ ] **Step 5: Commit the calibration unit**

Run: `git add package.json plan-calibration.js tests/plan-calibration.test.js && git commit -m "feat: add verified floor plan calibration"`

### Task 2: Versioned millimetre model and safe legacy migration

**Files:**
- Create: `plan-model.js`
- Create: `tests/plan-model.test.js`

**Interfaces:**
- Consumes: `CalibrationResult` from Task 1.
- Produces: `createPlanModel() -> PlanModelV2`
- Produces: `validatePlanModel(model) -> { valid, reasons }`
- Produces: `migrateLegacyPlan({ placements, productsById }) -> { model, retainedProductIds }`
- Produces: `serializePlan(model)` and `parsePlan(json)`.

- [ ] **Step 1: Write failing model tests**

```js
// tests/plan-model.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { createPlanModel, migrateLegacyPlan, parsePlan, serializePlan, validatePlanModel } from "../plan-model.js";

test("round-trips millimetre geometry without drift", () => {
  const model = createPlanModel();
  model.walls.push({ id: "w1", a: { x: 0, y: 0 }, b: { x: 4200, y: 0 }, thickness: 90, confirmed: true });
  assert.deepEqual(parsePlan(serializePlan(model)).walls[0], model.walls[0]);
});

test("legacy migration retains products but discards percentage positions", () => {
  const result = migrateLegacyPlan({ placements: [{ productId: "34913", x: 11, y: 24, w: 24, h: 12 }], productsById: new Map([["34913", {}]]) });
  assert.deepEqual(result.retainedProductIds, ["34913"]);
  assert.deepEqual(result.model.furniture, []);
});

test("placement stays blocked until scale, closure, and candidates pass", () => {
  const result = validatePlanModel(createPlanModel());
  assert.equal(result.valid, false);
  assert.deepEqual(result.reasons, ["Scale is not verified", "No closed room is confirmed", "Vector candidates require review"]);
});
```

- [ ] **Step 2: Run the test and verify RED**

Run: `node --test tests/plan-model.test.js`

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `plan-model.js`.

- [ ] **Step 3: Implement the V2 schema and migration**

```js
// plan-model.js
export const PLAN_VERSION = 2;

export function createPlanModel() {
  return { version: PLAN_VERSION, calibration: null, sourceTransform: null, walls: [], openings: [], fixtures: [], rooms: [], candidatesReviewed: false, furniture: [] };
}

export function validatePlanModel(model) {
  const reasons = [];
  if (model.calibration?.status !== "pass") reasons.push("Scale is not verified");
  if (!model.rooms.some((room) => room.confirmed && room.closed)) reasons.push("No closed room is confirmed");
  if (!model.candidatesReviewed) reasons.push("Vector candidates require review");
  return { valid: reasons.length === 0, reasons };
}

export function serializePlan(model) { return JSON.stringify(model); }

export function parsePlan(json) {
  const model = JSON.parse(json);
  if (model.version !== PLAN_VERSION) throw new Error("Unsupported plan version");
  return model;
}

export function migrateLegacyPlan({ placements = [], productsById = new Map() }) {
  const retainedProductIds = [...new Set(placements.map((item) => item.productId).filter((id) => productsById.has(id)))];
  return { model: createPlanModel(), retainedProductIds };
}
```

- [ ] **Step 4: Verify model tests and full suite**

Run: `npm test`

Expected: 7 tests pass.

- [ ] **Step 5: Commit the model unit**

Run: `git add plan-model.js tests/plan-model.test.js && git commit -m "feat: add millimetre plan model"`

### Task 3: Rotated geometry and clearance calculations

**Files:**
- Create: `plan-geometry.js`
- Create: `tests/plan-geometry.test.js`

**Interfaces:**
- Produces: `furniturePolygon(item) -> Point[]`
- Produces: `polygonsIntersect(a, b) -> boolean`
- Produces: `polygonInside(inner, outer) -> boolean`
- Produces: `nearestSegmentDistance(polygon, wall) -> number`.

- [ ] **Step 1: Write failing rotated-geometry tests**

```js
// tests/plan-geometry.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { furniturePolygon, polygonsIntersect } from "../plan-geometry.js";

const rounded = (points) => points.map(({ x, y }) => [Math.round(x), Math.round(y)]);

test("rotates a 2800 by 1120 sofa around its centre", () => {
  assert.deepEqual(rounded(furniturePolygon({ cx: 2000, cy: 2000, width: 2800, depth: 1120, rotation: 90 })), [[2560,600],[2560,3400],[1440,3400],[1440,600]]);
});

test("detects overlap for arbitrary rotated furniture polygons", () => {
  const sofa = furniturePolygon({ cx: 2000, cy: 2000, width: 2800, depth: 1120, rotation: 45 });
  const table = furniturePolygon({ cx: 3200, cy: 2000, width: 880, depth: 880, rotation: 0 });
  assert.equal(polygonsIntersect(sofa, table), true);
});
```

- [ ] **Step 2: Run the geometry test and verify RED**

Run: `node --test tests/plan-geometry.test.js`

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `plan-geometry.js`.

- [ ] **Step 3: Implement rotation and separating-axis intersection**

```js
// plan-geometry.js
export function furniturePolygon({ cx, cy, width, depth, rotation = 0 }) {
  const radians = rotation * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return [[-width/2,-depth/2],[width/2,-depth/2],[width/2,depth/2],[-width/2,depth/2]].map(([x,y]) => ({ x: cx + x*cos - y*sin, y: cy + x*sin + y*cos }));
}

function axes(polygon) {
  return polygon.map((point, index) => {
    const next = polygon[(index + 1) % polygon.length];
    const dx = next.x - point.x;
    const dy = next.y - point.y;
    const length = Math.hypot(dx, dy) || 1;
    return { x: -dy / length, y: dx / length };
  });
}

function projection(polygon, axis) {
  const values = polygon.map((point) => point.x * axis.x + point.y * axis.y);
  return { min: Math.min(...values), max: Math.max(...values) };
}

export function polygonsIntersect(a, b) {
  return [...axes(a), ...axes(b)].every((axis) => {
    const pa = projection(a, axis);
    const pb = projection(b, axis);
    return pa.max >= pb.min && pb.max >= pa.min;
  });
}

export function polygonInside(inner, outer) {
  return inner.every((point) => {
    let inside = false;
    for (let i = 0, j = outer.length - 1; i < outer.length; j = i++) {
      const a = outer[i], b = outer[j];
      if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x-a.x)*(point.y-a.y)/((b.y-a.y)||1e-9)+a.x) inside = !inside;
    }
    return inside;
  });
}
```

- [ ] **Step 4: Add and test `nearestSegmentDistance` with point-to-segment projection**

```js
test("measures the nearest furniture corner to a wall segment", () => {
  const sofa = [{x:560,y:600},{x:3360,y:600},{x:3360,y:1720},{x:560,y:1720}];
  assert.equal(nearestSegmentDistance(sofa, { a:{x:0,y:0}, b:{x:0,y:3000} }), 560);
});
```

```js
function pointSegmentDistance(point, { a, b }) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((point.x-a.x)*dx + (point.y-a.y)*dy) / (dx*dx + dy*dy || 1)));
  return Math.hypot(point.x - (a.x + t*dx), point.y - (a.y + t*dy));
}
export function nearestSegmentDistance(polygon, wall) {
  return Math.min(...polygon.map((point) => pointSegmentDistance(point, wall)));
}
```

Run: `npm test`

Expected: all calibration, model, and geometry tests pass.

- [ ] **Step 5: Commit the geometry unit**

Run: `git add plan-geometry.js tests/plan-geometry.test.js && git commit -m "feat: add rotated furniture geometry"`

### Task 4: Furniture top-view symbol library

**Files:**
- Create: `furniture-symbols.js`
- Create: `tests/furniture-symbols.test.js`

**Interfaces:**
- Consumes: product `{ category, name, dimensions }`.
- Produces: `symbolKindForCategory(category) -> "sofa"|"chair"|"bed"|"table"|"desk"|"generic"`
- Produces: `renderFurnitureSymbol({ product, item, selected }) -> string`.

- [ ] **Step 1: Write failing symbol tests**

```js
// tests/furniture-symbols.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { renderFurnitureSymbol, symbolKindForCategory } from "../furniture-symbols.js";

test("maps product categories to recognisable top views", () => {
  assert.equal(symbolKindForCategory("Sofa"), "sofa");
  assert.equal(symbolKindForCategory("Bed"), "bed");
  assert.equal(symbolKindForCategory("Coffee Table"), "table");
});

test("renders dimensions and no product image", () => {
  const html = renderFurnitureSymbol({ product: { name: "Lawrence Modular Leather Sofa", category: "Sofa" }, item: { id: "f1", width: 2800, depth: 1120, rotation: 45 }, selected: true });
  assert.match(html, /2800 × 1120 mm/);
  assert.match(html, /data-symbol-kind="sofa"/);
  assert.doesNotMatch(html, /<image|<img/);
});
```

- [ ] **Step 2: Run the symbol test and verify RED**

Run: `node --test tests/furniture-symbols.test.js`

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `furniture-symbols.js`.

- [ ] **Step 3: Implement the category map and SVG groups**

Implement one SVG `<g>` per category using a `0 0 100 100` internal view box. Use rectangles and lines for sofa cushions, a mattress and pillows for beds, circles/ellipses for round tables, and rectangles for desks. Wrap the symbol in an outer `<g data-furniture-id>` transformed around the furniture centre; render the label in a separate unrotated `<g>`.

```js
const CATEGORY_KIND = { Sofa:"sofa", "Accent Chair":"chair", Bed:"bed", "Dining Table":"table", "Coffee Table":"table", Desk:"desk" };
export const symbolKindForCategory = (category) => CATEGORY_KIND[category] || "generic";

export function renderFurnitureSymbol({ product, item, selected = false }) {
  const kind = symbolKindForCategory(product.category);
  const body = kind === "sofa"
    ? '<rect x="2" y="8" width="96" height="84" rx="8"/><line x1="33" y1="10" x2="33" y2="90"/><line x1="66" y1="10" x2="66" y2="90"/>'
    : kind === "bed"
      ? '<rect x="2" y="2" width="96" height="96" rx="4"/><rect x="9" y="8" width="36" height="22" rx="5"/><rect x="55" y="8" width="36" height="22" rx="5"/>'
      : kind === "table"
        ? '<rect x="4" y="4" width="92" height="92" rx="46"/>'
        : '<rect x="3" y="3" width="94" height="94" rx="6"/>';
  return `<g data-furniture-id="${item.id}" data-symbol-kind="${kind}" class="furniture-symbol${selected ? " selected" : ""}" transform="translate(${item.cx} ${item.cy}) rotate(${item.rotation})"><svg x="${-item.width/2}" y="${-item.depth/2}" width="${item.width}" height="${item.depth}" viewBox="0 0 100 100" preserveAspectRatio="none">${body}</svg></g><g class="furniture-label" transform="translate(${item.cx} ${item.cy + item.depth/2 + 140})"><text text-anchor="middle">${product.name.split(" ").slice(0,2).join(" ")} · ${item.width} × ${item.depth} mm</text></g>`;
}
```

- [ ] **Step 4: Verify GREEN**

Run: `npm test`

Expected: all tests pass and the symbol output contains no image tag.

- [ ] **Step 5: Commit the symbol unit**

Run: `git add furniture-symbols.js tests/furniture-symbols.test.js && git commit -m "feat: add top-view furniture symbols"`

### Task 5: Vector candidates and editor state

**Files:**
- Create: `plan-vectorizer.js`
- Create: `plan-editor-state.js`
- Create: `tests/plan-vectorizer.test.js`
- Create: `tests/plan-editor-state.test.js`

**Interfaces:**
- Consumes: grayscale image bytes and `sourceTransform`.
- Produces: `mergeCollinearSegments(segments, tolerance) -> Segment[]`
- Produces: `buildVectorCandidates({ segments, labels, sourceTransform }) -> Candidate[]`
- Produces: `createEditorState(candidates)`, `reduceEditor(state, action)`, and `editorReadiness(state)`.

- [ ] **Step 1: Write synthetic failing tests**

Test that two nearly horizontal segments with a 6px gap merge, a 17° segment remains angled, wall/door/window/fixture candidates retain `confirmed:false`, confirmation turns one candidate green-state, undo restores it, and readiness stays blocked while any candidate is unresolved.

```js
test("merges near-collinear wall runs without flattening real angled walls", () => {
  const merged = mergeCollinearSegments([{a:{x:0,y:10},b:{x:100,y:11}},{a:{x:106,y:10},b:{x:200,y:10}},{a:{x:0,y:50},b:{x:100,y:81}}], 8);
  assert.equal(merged.length, 2);
  assert.notEqual(merged[1].a.y, merged[1].b.y);
});
```

- [ ] **Step 2: Run both tests and verify RED**

Run: `node --test tests/plan-vectorizer.test.js tests/plan-editor-state.test.js`

Expected: FAIL because both modules are missing.

- [ ] **Step 3: Implement deterministic candidate construction**

`plan-vectorizer.js` must keep image processing separate from the source image. Implement `mergeCollinearSegments` using angle difference ≤2° and endpoint gap ≤ tolerance. Implement `buildVectorCandidates` to convert pixel segments through `sourceTransform`, pair parallel nearby lines into wall candidates, attach opening labels to the nearest wall, and emit unclassified rectangles as unresolved fixture candidates. Every candidate receives `{ id, type, geometry, confidence, confirmed:false }`.

```js
const angle = ({a,b}) => Math.atan2(b.y-a.y,b.x-a.x);
const gap = (left,right) => Math.hypot(left.b.x-right.a.x,left.b.y-right.a.y);
export function mergeCollinearSegments(segments, tolerance = 8) {
  const sorted = [...segments].sort((x,y) => x.a.x-y.a.x || x.a.y-y.a.y);
  return sorted.reduce((out, segment) => {
    const last = out.at(-1);
    const closeAngle = last && Math.abs(angle(last)-angle(segment)) <= 2*Math.PI/180;
    if (last && closeAngle && gap(last,segment) <= tolerance) last.b = segment.b;
    else out.push(structuredClone(segment));
    return out;
  }, []);
}
export function buildVectorCandidates({ segments, labels = [], sourceTransform }) {
  const toMm = ({x,y}) => ({ x:(x-sourceTransform.originX)/sourceTransform.pixelsPerMillimetre, y:(y-sourceTransform.originY)/sourceTransform.pixelsPerMillimetre });
  const walls = mergeCollinearSegments(segments).map((line,index) => ({ id:`wall-${index+1}`, type:"wall", geometry:{a:toMm(line.a),b:toMm(line.b),thickness:90}, confidence:"medium", confirmed:false }));
  const labelled = labels.filter((item) => /door|window|robe|island|air\s*con/i.test(item.text)).map((item,index) => ({ id:`label-${index+1}`, type:/door/i.test(item.text)?"door":/window/i.test(item.text)?"window":"fixture", geometry:{ centre:toMm(item.centre), label:item.text }, confidence:"low", confirmed:false }));
  return [...walls,...labelled];
}
```

- [ ] **Step 4: Implement the pure editor reducer**

```js
export function createEditorState(candidates = []) { return { candidates, history: [], view:"overlay", sourceOpacity:.42 }; }
export function reduceEditor(state, action) {
  if (action.type === "undo") return state.history.length ? state.history.at(-1) : state;
  const previous = { ...state, history: state.history };
  let next = state;
  if (action.type === "confirm") next = { ...state, candidates: state.candidates.map((item) => item.id === action.id ? { ...item, confirmed:true } : item) };
  if (action.type === "delete") next = { ...state, candidates: state.candidates.filter((item) => item.id !== action.id) };
  if (action.type === "set-view") next = { ...state, view: action.view };
  if (action.type === "set-opacity") next = { ...state, sourceOpacity: Math.max(0, Math.min(1, action.value)) };
  return next === state ? state : { ...next, history: [...state.history, previous] };
}
export function editorReadiness(state) {
  const unresolved = state.candidates.filter((item) => !item.confirmed);
  return { ready: unresolved.length === 0, unresolved };
}
```

- [ ] **Step 5: Verify GREEN and commit**

Run: `npm test`

Expected: all tests pass.

Run: `git add plan-vectorizer.js plan-editor-state.js tests/plan-vectorizer.test.js tests/plan-editor-state.test.js && git commit -m "feat: add vector plan candidate editor"`

### Task 6: Calibration and vector-editor browser workflow

**Files:**
- Modify: `planner.html`
- Modify: `planner.css`
- Modify: `planner.js`

**Interfaces:**
- Consumes Tasks 1, 2, and 5 modules.
- Produces DOM states `upload`, `calibrate-primary`, `calibrate-secondary`, `review-vector`, and `furnish`.

- [ ] **Step 1: Add a failing static contract test**

Create `tests/planner-markup.test.js` that reads `planner.html` and asserts the presence of `#calibration-panel`, explicit `#calibration-unit`, `#vector-toolbar`, three view buttons, `#source-plan-layer`, `#vector-plan-layer`, and `type="module" src="planner.js"`. It must also assert that `#furniture-layer` is an SVG group rather than the current absolute-positioned `<div>`.

Run: `node --test tests/planner-markup.test.js`

Expected: FAIL because the new controls are absent.

- [ ] **Step 2: Replace the workspace layers and add calibration controls**

In `planner.html`, replace the current sample/image/annotation/furniture stack with a single `<svg id="plan-canvas">` containing `<image id="source-plan-layer">`, `<g id="vector-plan-layer">`, `<g id="fixture-layer">`, `<g id="furniture-layer">`, and `<g id="measurement-layer">`. Add primary/secondary calibration fields with a required native `<select id="calibration-unit">` containing `mm`, `cm`, `m`. Add view buttons with `data-plan-view="vector|source|overlay"`, opacity range, confirm/delete/undo tools, and a disabled “Continue to furniture” button.

```html
<section id="calibration-panel" class="calibration-panel">
  <strong>Confirm drawing scale</strong>
  <label>Known length <input id="calibration-value" type="number" min="0" step="any"><select id="calibration-unit" required><option value="mm">mm</option><option value="cm">cm</option><option value="m">m</option></select></label>
  <button id="save-reference" type="button">Use this reference</button>
  <p id="calibration-result"></p><ul id="workflow-blockers"></ul>
</section>
<div id="vector-toolbar"><button data-plan-view="vector">Redrawn</button><button data-plan-view="source">Original</button><button data-plan-view="overlay">Overlay</button><input id="source-opacity" type="range" min="0" max="1" step=".05" value=".42"><button id="confirm-candidate">Confirm</button><button id="delete-candidate">Delete</button><button id="undo-vector-edit">Undo</button></div>
<svg id="plan-canvas"><image id="source-plan-layer"/><g id="vector-plan-layer"></g><g id="fixture-layer"></g><g id="furniture-layer"></g><g id="measurement-layer"></g></svg>
<button id="continue-to-furniture" type="button" disabled>Continue to furniture</button>
```

- [ ] **Step 3: Wire the state machine in `planner.js`**

Convert `planner.js` to an ES module. Import the pure modules. Replace percentage placement creation with millimetre items. The calibration click handler collects two source-image pixel points, calls `calibrationFromReference`, then validates against OCR inference or the secondary line. `setWorkflowState(name)` must disable the furniture library unless `validatePlanModel(model).valid` is true and must list all blocking reasons in `#workflow-blockers`.

Delete the existing `buildFallbackDetection()` behavior that inserts typical room sizes. If OCR or line extraction fails, set `editorState = createEditorState([])`, retain the original image, show “Automatic extraction could not produce reliable geometry”, and enter manual wall drawing. No guessed room dimension may be stored in the V2 model.

```js
import { calibrationFromReference, validateCalibration } from "./plan-calibration.js";
import { createPlanModel, validatePlanModel } from "./plan-model.js";
import { createEditorState, editorReadiness, reduceEditor } from "./plan-editor-state.js";
let workflowState = "upload", model = createPlanModel(), editorState = createEditorState(), referencePoints = [];
function setWorkflowState(name) {
  workflowState = name;
  document.body.dataset.workflow = name;
  const validation = validatePlanModel(model);
  document.querySelector("#workflow-blockers").innerHTML = validation.reasons.map((reason) => `<li>${reason}</li>`).join("");
  document.querySelector("#continue-to-furniture").disabled = !validation.valid;
  document.querySelector(".furniture-library").inert = !validation.valid;
}
function commitReference(value, unit) {
  const [a,b] = referencePoints.slice(-2);
  const reference = calibrationFromReference({ pixelLength:Math.hypot(b.x-a.x,b.y-a.y), value, unit });
  const result = validateCalibration(model.calibration?.primary ? {primary:model.calibration.primary,secondary:reference} : {primary:reference,inferred:model.calibration?.inferred});
  model.calibration = { ...result, primary:model.calibration?.primary || reference, secondary:model.calibration?.primary ? reference : null };
  setWorkflowState(result.status === "pass" ? "review-vector" : "calibrate-secondary");
}
```

- [ ] **Step 4: Render source/vector/overlay views without mutating the model**

Implement `renderArchitecturalPlan(model, editorState)` to set only SVG visibility/opacity and generate wall, opening, fixture, room, and candidate paths. Orange is reserved for unresolved candidates; confirmed geometry uses dark green. Switching views dispatches `set-view` and must not serialize a different model.

```js
function renderArchitecturalPlan(model, state) {
  const source = document.querySelector("#source-plan-layer");
  source.style.display = state.view === "vector" ? "none" : "block";
  source.style.opacity = state.view === "source" ? "1" : String(state.sourceOpacity);
  document.querySelector("#vector-plan-layer").style.display = state.view === "source" ? "none" : "block";
  document.querySelector("#vector-plan-layer").innerHTML = state.candidates.map((item) => `<line data-candidate-id="${item.id}" class="vector-candidate ${item.confirmed ? "confirmed" : "unresolved"}" x1="${item.geometry.a?.x||0}" y1="${item.geometry.a?.y||0}" x2="${item.geometry.b?.x||0}" y2="${item.geometry.b?.y||0}"/>`).join("");
}
```

- [ ] **Step 5: Verify static contract and browser workflow**

Run: `npm test`

Expected: all tests pass.

Start: `python3 -m http.server 4173`

Browser check: upload `assets/holmview-floorplan-crop.png`, enter an intentionally wrong unit and observe blocking, then use two valid references and reach vector review. Confirm that source, vector, and overlay buttons work and the source opacity slider changes only the image layer.

- [ ] **Step 6: Commit the browser workflow**

Run: `git add planner.html planner.css planner.js tests/planner-markup.test.js && git commit -m "feat: add calibrated vector plan workflow"`

### Task 7: Rotatable furniture SVG and right-side whole-home board

**Files:**
- Modify: `planner.html`
- Modify: `planner.css`
- Modify: `planner.js`
- Create: `tests/planner-furniture-contract.test.js`

**Interfaces:**
- Consumes Tasks 3 and 4.
- Produces `addFurniture(productId)`, `moveFurniture(id, centreMm)`, `rotateFurniture(id, angle)`, `renderFurnitureLayer()`, and `renderFurnitureBoard(scope)`.

- [ ] **Step 1: Add failing furniture contract tests**

Assert that `planner.html` contains `#furniture-board`, `[data-board-scope="room"]`, `[data-board-scope="home"]`, `#rotation-angle`, and no `<img>` descendant in the SVG plan markup. Assert that `planner.js` imports `renderFurnitureSymbol`, `furniturePolygon`, and `polygonsIntersect`.

Run: `node --test tests/planner-furniture-contract.test.js`

Expected: FAIL because the right-side board and imports are absent.

- [ ] **Step 2: Replace placed product images with SVG symbols**

Use product dimensions parsed as millimetres to create `{ id, productId, roomId, cx, cy, width, depth, rotation }`. `renderFurnitureLayer()` maps items through `renderFurnitureSymbol`. Render selection handles and dimension lines in `#measurement-layer`; keep labels unrotated.

```js
import { renderFurnitureSymbol } from "./furniture-symbols.js";
import { furniturePolygon, polygonInside, polygonsIntersect } from "./plan-geometry.js";
function addFurniture(productId) {
  const product = productById(productId), {width,depth} = parseDimensions(product);
  model.furniture.push({ id:`f-${crypto.randomUUID()}`, productId, roomId:activeRoom, cx:roomCentre.x, cy:roomCentre.y, width, depth, rotation:0 });
  savePlanState(localStorage,model); renderFurnitureLayer(); renderFurnitureBoard(boardScope);
}
function renderFurnitureLayer() {
  document.querySelector("#furniture-layer").innerHTML = model.furniture.filter((item) => item.roomId === activeRoom).map((item) => renderFurnitureSymbol({product:productById(item.productId),item,selected:item.id===selectedFurnitureId})).join("");
}
```

- [ ] **Step 3: Implement drag and rotation in millimetres**

Convert pointer coordinates through the SVG current transformation matrix into model millimetres. Provide ±90° buttons, numeric angle input, and a rotation handle. After each move, call `furniturePolygon`; compare it with room, fixtures, and other furniture using the Task 3 geometry functions. Highlight errors without changing scale or item dimensions.

```js
function pointerToMillimetres(event) {
  const svg = document.querySelector("#plan-canvas"), point = new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM().inverse());
  return {x:point.x,y:point.y};
}
function rotateFurniture(id, angle) {
  const item = model.furniture.find((value) => value.id === id);
  item.rotation = ((Number(angle)%360)+360)%360;
  const polygon = furniturePolygon(item);
  item.issues = model.furniture.filter((other) => other.id !== id).filter((other) => polygonsIntersect(polygon,furniturePolygon(other))).map((other) => `Overlaps ${productById(other.productId).name}`);
  renderFurnitureLayer();
}
```

- [ ] **Step 4: Build the A-layout furniture board**

Move product photography to `#furniture-board`. Room scope shows current-room placed and unplaced candidates. Home scope groups photographs by room. Clicking a photo selects its plan symbol; clicking a symbol scrolls and highlights its photo card. Cards show photo, name, dimensions, colour, quantity, and placement state.

```html
<section class="furniture-board-shell"><div class="board-scope"><button data-board-scope="room">Current room</button><button data-board-scope="home">Whole home</button></div><div id="furniture-board"></div></section>
```

```js
function renderFurnitureBoard(scope="room") {
  const items = scope === "room" ? model.furniture.filter((item) => item.roomId===activeRoom) : model.furniture;
  document.querySelector("#furniture-board").innerHTML = items.map((item) => { const product=productById(item.productId); return `<article class="furniture-photo-card" data-board-furniture-id="${item.id}"><img src="${product.image}" alt=""><div><strong>${product.name}</strong><small>${product.dimensions}</small><small>${product.colour}</small></div></article>`; }).join("");
}
```

- [ ] **Step 5: Verify tests and browser behavior**

Run: `npm test`

Expected: all tests pass.

Browser check: add the 2800×1120 sofa, rotate it to 45° and 90°, verify the symbol keeps exact proportions, labels remain upright, overlap warnings update, and no product photograph appears inside the SVG plan. Switch right board between room and home scopes.

- [ ] **Step 6: Commit the furniture workflow**

Run: `git add planner.html planner.css planner.js tests/planner-furniture-contract.test.js && git commit -m "feat: add rotatable furniture plan symbols"`

### Task 8: Persistence, migration notice, and full-flow verification

**Files:**
- Modify: `planner.js`
- Modify: `planner.html`
- Modify: `README.md`
- Create: `tests/planner-persistence.test.js`

**Interfaces:**
- Consumes: `serializePlan`, `parsePlan`, `migrateLegacyPlan`.
- Produces: V2 local storage key `homeversePlanV2` and migration notice UI.

- [ ] **Step 1: Write failing persistence tests**

Test `savePlanState(storage, model)` and `loadPlanState(storage, productsById)` with an in-memory storage object. Verify V2 round-trip, corrupt V2 recovery, and legacy migration retaining product IDs while discarding percentage coordinates.

- [ ] **Step 2: Implement persistence adapters and migration notice**

Store only V2 under `homeversePlanV2`. On first load, detect `homeversePlan`, call `migrateLegacyPlan`, retain the shortlist, and show: “The planner now uses verified real-world scale. Your furniture shortlist was kept, but old positions must be placed again.” Do not remove the legacy key until V2 saves successfully.

```js
export function savePlanState(storage, model) { storage.setItem("homeversePlanV2", serializePlan(model)); }
export function loadPlanState(storage, productsById) {
  const current = storage.getItem("homeversePlanV2");
  if (current) { try { return {model:parsePlan(current),retainedProductIds:[],migrated:false}; } catch { storage.removeItem("homeversePlanV2"); } }
  const legacy = JSON.parse(storage.getItem("homeversePlan") || "[]");
  const migrated = migrateLegacyPlan({placements:legacy,productsById});
  return {...migrated,migrated:legacy.length>0};
}
```

- [ ] **Step 3: Document the workflow and limitations**

Update `README.md` with local preview, test command, browser-only processing, supported file formats, mandatory scale confirmation, manual vector review, and the statement that output is planning guidance rather than construction measurement.

- [ ] **Step 4: Run complete automated verification**

Run: `npm test`

Expected: every test passes with zero failures and zero warnings.

Run: `git diff --check`

Expected: no whitespace errors. The existing unrelated `products.js` line-ending diff remains unstaged.

- [ ] **Step 5: Run end-to-end browser verification**

Using the in-app browser at `http://127.0.0.1:4173/planner.html`, verify: upload → wrong-unit block → two-reference pass → vector correction → unresolved candidate block → confirmation → furniture placement → 45° and 90° rotation → collision warning → source/vector/overlay switch → room/home photo-board switch → reload persistence. Check browser console logs and require zero errors.

- [ ] **Step 6: Commit documentation and persistence**

Run: `git add planner.js planner.html README.md tests/planner-persistence.test.js && git commit -m "feat: persist verified vector floor plans"`

## Final Acceptance Gate

- [ ] Run `npm test` and confirm all tests pass.
- [ ] Run `git diff --check` and confirm no new whitespace errors.
- [ ] Confirm `git status --short` contains no unintended files and does not stage the pre-existing `products.js` change.
- [ ] Use the browser to repeat the full flow with both the Holmview image and one synthetic simple plan.
- [ ] Confirm the plan contains no product photo, the furniture shape does not stretch, scale is blocked on bad units, rotation affects true collision geometry, and the original image remains available through the view switch.
