import test from "node:test";
import assert from "node:assert/strict";
import {
  createPlanModel,
  migrateLegacyPlan,
  parsePlan,
  serializePlan,
  validatePlanModel,
} from "../plan-model.js";
import * as planModelApi from "../plan-model.js";
import { calibrationFromReference, validateCalibration } from "../plan-calibration.js";
import { createEditorState, reduceEditor } from "../plan-editor-state.js";

function completeEmptyReview(model) {
  model.candidatesReviewed = true;
  model.editorReview = { candidates: [], reviewComplete: true, view: "overlay", sourceOpacity: 0.42 };
}

function addCompleteTransform(model, scale = 0.2) {
  model.sourceTransform = {
    originX: 0, originY: 0, pixelsPerMillimetre: scale,
    sourceWidth: 900, sourceHeight: 680, analysisWidth: 900, analysisHeight: 680,
    viewBoxWidth: 900, viewBoxHeight: 680, preserveAspectRatio: "xMidYMid meet",
  };
}

test("round-trips millimetre geometry without drift", () => {
  const model = createPlanModel();
  model.walls.push({
    id: "w1",
    a: { x: 0, y: 0 },
    b: { x: 4200, y: 0 },
    thickness: 90,
    confirmed: true,
  });

  assert.deepEqual(parsePlan(serializePlan(model)).walls[0], model.walls[0]);
});

test("legacy migration retains products but discards percentage positions", () => {
  const result = migrateLegacyPlan({
    placements: [{ productId: "34913", x: 11, y: 24, w: 24, h: 12 }],
    productsById: new Map([["34913", {}]]),
  });

  assert.deepEqual(result.retainedProductIds, ["34913"]);
  assert.deepEqual(result.model.furniture, []);
});

test("placement stays blocked until scale, closure, and candidates pass", () => {
  const result = validatePlanModel(createPlanModel());

  assert.equal(result.valid, false);
  assert.deepEqual(result.reasons, [
    "Scale is not verified",
    "No closed room is confirmed",
    "Vector candidates require review",
  ]);
});

test("a calibrated reviewed closed room makes furnishing reachable", () => {
  const model = createPlanModel();
  model.calibration = { status: "pass", pixelsPerMillimetre: 0.2 };
  addCompleteTransform(model);
  model.rooms = [{ id: "room-1", closed: true, confirmed: true, polygon: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }] }];
  completeEmptyReview(model);

  assert.deepEqual(validatePlanModel(model), { valid: true, reasons: [] });
});

test("confirmed closed wall review derives the V2 room required for furnishing", () => {
  assert.equal(typeof planModelApi.closedRoomFromWalls, "function");
  const room = planModelApi.closedRoomFromWalls([
    { a: { x: 0, y: 0 }, b: { x: 4000, y: 0 } },
    { a: { x: 4000, y: 0 }, b: { x: 4000, y: 3000 } },
    { a: { x: 4000, y: 3000 }, b: { x: 0, y: 3000 } },
    { a: { x: 0, y: 3000 }, b: { x: 0, y: 0 } },
  ]);
  const model = createPlanModel();
  model.calibration = { status: "pass" };
  addCompleteTransform(model);
  completeEmptyReview(model);
  model.rooms = [room];

  assert.equal(room.closed, true);
  assert.equal(room.confirmed, true);
  assert.equal(room.polygon.length, 4);
  assert.equal(validatePlanModel(model).valid, true);
});

test("furnishing stays blocked after one reference and opens after a matching second reference", () => {
  const model = createPlanModel();
  const primary = calibrationFromReference({ pixelLength: 600, value: 3000, unit: "mm" });
  model.calibration = validateCalibration({ primary });
  addCompleteTransform(model);
  model.rooms = [{ id: "room-1", closed: true, confirmed: true, polygon: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 0, y: 3000 }] }];
  completeEmptyReview(model);
  assert.equal(validatePlanModel(model).valid, false);

  const secondary = calibrationFromReference({ pixelLength: 800, value: 400, unit: "cm" });
  model.calibration = validateCalibration({ primary, secondary });
  assert.equal(validatePlanModel(model).valid, true);
});

test("V2 furniture helpers update movement and rotation then remove the item", () => {
  assert.equal(typeof planModelApi.upsertFurniture, "function");
  assert.equal(typeof planModelApi.removeFurniture, "function");
  const initial = createPlanModel();
  const added = planModelApi.upsertFurniture(initial, { id: "chair-1", x: 100, y: 200, width: 900, depth: 800, rotation: 0 });
  const moved = planModelApi.upsertFurniture(added, { id: "chair-1", x: 350, y: 420, width: 900, depth: 800, rotation: 90 });

  assert.deepEqual(initial.furniture, []);
  assert.deepEqual(moved.furniture, [{ id: "chair-1", x: 350, y: 420, width: 900, depth: 800, rotation: 90 }]);
  assert.deepEqual(planModelApi.removeFurniture(moved, "chair-1").furniture, []);
});

test("confirmed detected room plus explicit empty review and valid scale reaches furnishing", () => {
  const editor = reduceEditor(createEditorState([]), { type: "complete-review" });
  const model = createPlanModel();
  model.calibration = { status: "pass" };
  addCompleteTransform(model);
  model.rooms = [{ id: "room-1", closed: true, confirmed: true, polygon: [{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 0, y: 2500 }] }];
  model.candidatesReviewed = editor.reviewComplete;
  model.editorReview = { candidates: editor.candidates, reviewComplete: editor.reviewComplete, view: editor.view, sourceOpacity: editor.sourceOpacity };

  assert.equal(validatePlanModel(model).valid, true);
});

test("focus-only OCR detection cannot become a confirmed V2 room polygon", () => {
  assert.equal(typeof planModelApi.roomPolygonFromDetection, "function");
  assert.deepEqual(planModelApi.roomPolygonFromDetection({
    detected: { focus: { left: 10, top: 10, width: 30, height: 20 } },
    pixelsPerMillimetre: 0.2,
    canvas: { width: 900, height: 680 },
  }), []);

  assert.equal(planModelApi.roomPolygonFromDetection({
    detected: { polygon: "10,10 40,10 40,30 10,30" },
    pixelsPerMillimetre: 0.2,
    canvas: { width: 900, height: 680 },
  }).length, 4);
});
