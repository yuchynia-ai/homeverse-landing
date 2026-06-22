import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { createPlanModel, validatePlanModel } from "../plan-model.js";
import { fixtureFootprint } from "../furniture-workflow.js";
import { calculateClearance } from "../plan-clearance.js";
import { mutateFurniture } from "../plan-operations.js";

const completeTransform = (scale = 0.1) => ({
  originX: 0, originY: 0, pixelsPerMillimetre: scale,
  sourceWidth: 900, sourceHeight: 680, analysisWidth: 900, analysisHeight: 680,
  viewBoxWidth: 900, viewBoxHeight: 680, preserveAspectRatio: "xMidYMid meet",
});

function reviewedModel() {
  const model = createPlanModel();
  model.calibration = { status: "pass", pixelsPerMillimetre: 0.1 };
  model.sourceTransform = completeTransform();
  model.rooms = [{ id: "r1", closed: true, confirmed: true, polygon: [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 0, y: 5000 }] }];
  model.candidatesReviewed = true;
  model.editorReview = { candidates: [], reviewComplete: true, view: "overlay", sourceOpacity: 0.42 };
  return model;
}

test("completed review requires bidirectional exact architectural set equivalence", () => {
  for (const element of [
    { collection: "walls", value: { id: "w-extra", a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, thickness: 90, confirmed: true } },
    { collection: "fixtures", value: { id: "fx-extra", centre: { x: 50, y: 50 }, confirmed: true } },
    { collection: "openings", value: { id: "o-extra", type: "door", centre: { x: 50, y: 50 }, confirmed: true } },
  ]) {
    const model = reviewedModel();
    model[element.collection].push(element.value);
    assert.equal(validatePlanModel(model).valid, false, element.collection);
  }
});

test("candidate with wrong type cannot match an element sharing its id", () => {
  const model = reviewedModel();
  model.walls = [{ id: "same", a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, thickness: 90, confirmed: true }];
  model.editorReview.candidates = [{ id: "same", type: "fixture", confirmed: true, geometry: { centre: { x: 0, y: 0 } } }];
  assert.equal(validatePlanModel(model).valid, false);
});

test("fixture bounds define the shared 3000 by 1200 footprint", () => {
  const fixture = { id: "fx", geometry: { centre: { x: 0, y: 0 }, bounds: { x: 1000, y: 2000, width: 3000, height: 1200 } } };
  assert.deepEqual(fixtureFootprint(fixture), [
    { x: 1000, y: 2000 }, { x: 4000, y: 2000 }, { x: 4000, y: 3200 }, { x: 1000, y: 3200 },
  ]);
  const result = calculateClearance({
    item: { id: "f1", cx: 3600, cy: 2600, width: 500, depth: 500, rotation: 0 },
    room: null, fixtures: [fixture], furniture: [], walls: [],
  });
  assert.equal(result.minimumMillimetres, 0);
});

test("architectural rendering consumes the shared fixture footprint polygon", async () => {
  const script = await readFile(new URL("../planner.js", import.meta.url), "utf8");
  assert.match(script, /const footprint = fixtureFootprint\(fixture\)/);
  assert.match(script, /<polygon class="vector-fixture"/);
  assert.doesNotMatch(script, /<circle class="vector-fixture"/);
});

test("wall clearance subtracts half the wall thickness and clamps at zero", () => {
  const item = { id: "f1", cx: 1000, cy: 1000, width: 1000, depth: 1000, rotation: 0 };
  assert.equal(calculateClearance({ item, room: null, walls: [{ a: { x: 0, y: 0 }, b: { x: 0, y: 2000 }, thickness: 200 }] }).minimumMillimetres, 400);
  assert.equal(calculateClearance({ item, room: null, walls: [{ a: { x: 450, y: 0 }, b: { x: 450, y: 2000 }, thickness: 200 }] }).minimumMillimetres, 0);
});

test("domain gate rejects pass calibration without a complete source transform", () => {
  const model = reviewedModel();
  model.sourceTransform = null;
  assert.equal(validatePlanModel(model).valid, false);
  assert.equal(mutateFurniture(model, { type: "add", item: { id: "f1" } }).ok, false);
});
