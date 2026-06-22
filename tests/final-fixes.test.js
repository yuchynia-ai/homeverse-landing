import test from "node:test";
import assert from "node:assert/strict";

import { createSourceSvgTransform } from "../plan-transform.js";
import { calculateClearance } from "../plan-clearance.js";
import { polygonInteriorPoint, polygonInside } from "../plan-geometry.js";
import { mutateFurniture } from "../plan-operations.js";
import { restoreEditorState } from "../plan-editor-state.js";
import { createPlanModel, parsePlan, validatePlanModel } from "../plan-model.js";
import { resolveCalibration } from "../plan-calibration.js";
import { renderFurnitureSymbol } from "../furniture-symbols.js";

const validModel = () => ({
  ...createPlanModel(),
  calibration: {
    primary: { pixelsPerMillimetre: 0.1 },
    secondary: { pixelsPerMillimetre: 0.1 },
    status: "pass",
  },
  sourceTransform: { originX: 0, originY: 0, pixelsPerMillimetre: 0.1, sourceWidth: 900, sourceHeight: 680, analysisWidth: 900, analysisHeight: 680, viewBoxWidth: 900, viewBoxHeight: 680, preserveAspectRatio: "xMidYMid meet" },
  rooms: [{ id: "room-manual-1", confirmed: true, closed: true, polygon: [
    { x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 4000 }, { x: 0, y: 4000 },
  ] }],
  candidatesReviewed: true,
  editorReview: { candidates: [], reviewComplete: true, view: "overlay", sourceOpacity: 0.42 },
});

test("source pixels map through 2x bitmap analysis and centred SVG letterboxing", () => {
  const transform = createSourceSvgTransform({
    sourceWidth: 1800, sourceHeight: 1360,
    analysisWidth: 900, analysisHeight: 680,
    viewBoxWidth: 1200, viewBoxHeight: 680,
    preserveAspectRatio: "xMidYMid meet",
    pixelsPerMillimetre: 0.2,
  });
  assert.deepEqual(transform.analysisToSvg({ x: 0, y: 0 }), { x: 150, y: 0 });
  assert.deepEqual(transform.analysisToSource({ x: 450, y: 340 }), { x: 900, y: 680 });
  assert.deepEqual(transform.sourceToMillimetres({ x: 900, y: 680 }), { x: 2250, y: 1700 });
});

test("clearance is measured from rotated polygons to walls fixtures and furniture", () => {
  const item = { cx: 2000, cy: 2000, width: 1000, depth: 1000, rotation: 45 };
  const result = calculateClearance({
    item,
    room: { polygon: [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 5000 }, { x: 0, y: 5000 }] },
    walls: [], fixtures: [], furniture: [],
  });
  assert.equal(Math.round(result.minimumMillimetres), 1293);
  assert.equal(result.blocked, false);
});

test("every furniture mutation is blocked until the V2 domain model is valid", () => {
  const invalid = createPlanModel();
  assert.equal(mutateFurniture(invalid, { type: "add", item: { id: "f1" } }).ok, false);
  assert.equal(mutateFurniture(invalid, { type: "move", id: "f1", centre: { x: 1, y: 1 } }).ok, false);
  assert.equal(mutateFurniture(invalid, { type: "rotate", id: "f1", angle: 90 }).ok, false);
  const model = validModel();
  const item = { id: "f1", productId: "p1", roomId: "room-manual-1", cx: 1000, cy: 1000, width: 500, depth: 500, rotation: 0 };
  const added = mutateFurniture(model, { type: "add", item });
  assert.equal(added.ok, true);
  assert.equal(added.model.furniture[0].roomId, "room-manual-1");
});

test("concave manual room provides a contained furniture centre", () => {
  const polygon = [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 1000 }, { x: 1000, y: 1000 }, { x: 1000, y: 4000 }, { x: 0, y: 4000 }];
  const centre = polygonInteriorPoint(polygon);
  assert.equal(polygonInside([{ x: centre.x - 10, y: centre.y - 10 }, { x: centre.x + 10, y: centre.y - 10 }, { x: centre.x + 10, y: centre.y + 10 }, { x: centre.x - 10, y: centre.y + 10 }], polygon), true);
});

test("restored V2 recomputes calibration and rejects inconsistent numeric geometry", () => {
  const model = validModel();
  model.calibration.status = "pass";
  model.calibration.secondary.pixelsPerMillimetre = 0.2;
  assert.equal(validatePlanModel(model).valid, false);
  const malformed = structuredClone(validModel());
  malformed.walls.push({ id: "w1", a: { x: "bad", y: 0 }, b: { x: 1, y: 1 }, thickness: 90, confirmed: true });
  assert.throws(() => parsePlan(JSON.stringify(malformed)), /Invalid wall geometry/);
});

test("legacy restored architectural elements reconstruct candidates but require review again", () => {
  const model = validModel();
  model.editorReview = null;
  model.walls = [{ id: "w1", a: { x: 0, y: 0 }, b: { x: 1000, y: 0 }, thickness: 90, confirmed: true }];
  const state = restoreEditorState(model);
  assert.equal(state.candidates.length, 1);
  assert.equal(state.candidates[0].id, "w1");
  assert.equal(state.reviewComplete, false);
});

test("persisted SVG ids and labels are escaped", () => {
  const html = renderFurnitureSymbol({
    product: { name: '<script id="x">', category: "Sofa" },
    item: { id: 'f" onload="bad', cx: 1, cy: 2, width: 3, depth: 4, rotation: 0 },
  });
  assert.doesNotMatch(html, /<script|onload="bad/);
  assert.match(html, /&lt;script/);
});

test("8-20 percent warning requires explicit confirmation and over 20 remains blocked", () => {
  const primary = { pixelsPerMillimetre: 0.1 };
  const secondary = { pixelsPerMillimetre: 0.115 };
  assert.equal(resolveCalibration({ primary, secondary, warningConfirmed: false }).status, "warning");
  assert.equal(resolveCalibration({ primary, secondary, warningConfirmed: true }).status, "pass");
  assert.equal(resolveCalibration({ primary, secondary: { pixelsPerMillimetre: 0.13 }, warningConfirmed: true }).status, "blocked");
});
