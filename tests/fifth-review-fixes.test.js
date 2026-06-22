import test from "node:test";
import assert from "node:assert/strict";

import { createPlanModel, parsePlan, validatePlanModel } from "../plan-model.js";
import { fixtureCollisionIssues } from "../furniture-workflow.js";

function reviewedModel() {
  const model = createPlanModel();
  model.calibration = { status: "pass", pixelsPerMillimetre: 0.1 };
  model.sourceTransform = { originX: 0, originY: 0, pixelsPerMillimetre: 0.1, sourceWidth: 900, sourceHeight: 680, analysisWidth: 900, analysisHeight: 680, viewBoxWidth: 900, viewBoxHeight: 680, preserveAspectRatio: "xMidYMid meet" };
  model.rooms = [{ id: "r1", closed: true, confirmed: true, polygon: [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 0, y: 5000 }] }];
  model.candidatesReviewed = true;
  model.editorReview = { candidates: [], reviewComplete: true, view: "overlay", sourceOpacity: 0.42 };
  return model;
}

const architecturalCases = [
  ["walls", { id: "w1", a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, thickness: 90, confirmed: false }],
  ["openings", { id: "o1", type: "door", centre: { x: 50, y: 0 }, confirmed: false }],
  ["fixtures", { id: "fx1", centre: { x: 50, y: 50 }, confirmed: false }],
];

test("completed review rejects any unconfirmed element in all architectural collections", () => {
  for (const [collection, element] of architecturalCases) {
    const model = reviewedModel();
    model[collection].push(element);
    assert.equal(validatePlanModel(model).valid, false, collection);
  }
});

test("parse requires boolean confirmed on walls openings and fixtures", () => {
  for (const [collection, element] of architecturalCases) {
    const model = reviewedModel();
    model.calibration = null;
    model.sourceTransform = null;
    model.candidatesReviewed = false;
    model.editorReview.reviewComplete = false;
    const missing = { ...element };
    delete missing.confirmed;
    model[collection].push(missing);
    assert.throws(() => parsePlan(JSON.stringify(model)), /confirmed/i, collection);
  }
});

test("concave L fixture does not collide with furniture in its notch but collides on its arm", () => {
  const fixture = { label: "L fixture", polygon: [
    { x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 1000 },
    { x: 1000, y: 1000 }, { x: 1000, y: 3000 }, { x: 0, y: 3000 },
  ] };
  const notch = { id: "notch", cx: 2000, cy: 2000, width: 500, depth: 500, rotation: 0 };
  const arm = { id: "arm", cx: 500, cy: 2000, width: 500, depth: 500, rotation: 0 };
  assert.deepEqual(fixtureCollisionIssues(notch, [fixture]), []);
  assert.deepEqual(fixtureCollisionIssues(arm, [fixture]), ["Overlaps L fixture"]);
});

test("shared polygon collision still handles ordinary convex footprints", () => {
  const fixture = { label: "bench", polygon: [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }, { x: 0, y: 1000 }] };
  const item = { id: "f1", cx: 800, cy: 800, width: 500, depth: 500, rotation: 0 };
  assert.deepEqual(fixtureCollisionIssues(item, [fixture]), ["Overlaps bench"]);
});
