import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { createPlanModel, parsePlan, validatePlanModel } from "../plan-model.js";
import { analyseRoomPlan } from "../plan-analysis.js";
import { calculateClearance } from "../plan-clearance.js";

test("older V2 without editorReview keeps recognised geometry and furniture but requires review", () => {
  const model = createPlanModel();
  delete model.editorReview;
  model.candidatesReviewed = true;
  model.walls = [{ id: "w1", a: { x: 0, y: 0 }, b: { x: 1000, y: 0 }, thickness: 90, confirmed: true }];
  model.rooms = [{ id: "r1", closed: true, confirmed: true, polygon: [{ x: 0, y: 0 }, { x: 2000, y: 0 }, { x: 0, y: 2000 }] }];
  model.furniture = [{ id: "f1", productId: "p1", roomId: "r1", cx: 500, cy: 500, width: 300, depth: 300, rotation: 0 }];
  const restored = parsePlan(JSON.stringify(model));
  assert.equal(restored.editorReview, null);
  assert.equal(restored.candidatesReviewed, false);
  assert.equal(restored.walls.length, 1);
  assert.equal(restored.rooms.length, 1);
  assert.equal(restored.furniture.length, 1);
});

test("contradictory completed review snapshot safely downgrades and cannot furnish", () => {
  const model = createPlanModel();
  model.candidatesReviewed = true;
  model.editorReview = {
    candidates: [{ id: "w-missing", type: "wall", confirmed: true, geometry: { a: { x: 0, y: 0 }, b: { x: 1, y: 0 }, thickness: 90 } }],
    reviewComplete: true, view: "overlay", sourceOpacity: 0.42,
  };
  model.walls = [{ id: "w-missing", a: { x: 0, y: 0 }, b: { x: 2, y: 0 }, thickness: 90, confirmed: true }];
  model.rooms = [{ id: "r1", closed: true, confirmed: true, polygon: [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 2 }] }];
  const restored = parsePlan(JSON.stringify(model));
  assert.equal(restored.candidatesReviewed, false);
  assert.equal(restored.editorReview.reviewComplete, false);
  assert.equal(validatePlanModel(restored).valid, false);
});

test("restored calibration applies the same minimum line and residential length rules", () => {
  const model = createPlanModel();
  model.calibration = {
    status: "pass",
    primary: { pixelLength: 1, millimetres: 10, unit: "mm", inputValue: 10, pixelsPerMillimetre: 0.1 },
    secondary: { pixelLength: 2, millimetres: 20, unit: "mm", inputValue: 20, pixelsPerMillimetre: 0.1 },
  };
  model.sourceTransform = { originX: 0, originY: 0, pixelsPerMillimetre: 0.1, sourceWidth: 10, sourceHeight: 10, analysisWidth: 10, analysisHeight: 10, viewBoxWidth: 10, viewBoxHeight: 10, preserveAspectRatio: "xMidYMid meet" };
  assert.throws(() => parsePlan(JSON.stringify(model)), /40 pixels|300mm and 30m/);
});

test("room analysis uses V2 polygon area, V2 issues and unavailable empty clearance", () => {
  const room = { id: "r1", polygon: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 1000 }, { x: 1000, y: 1000 }, { x: 1000, y: 4000 }, { x: 0, y: 4000 }] };
  const empty = analyseRoomPlan({ room, furniture: [] });
  assert.equal(empty.nearestClearance, null);
  const result = analyseRoomPlan({ room, furniture: [{ id: "f1", roomId: "r1", cx: 500, cy: 500, width: 1000, depth: 1000, rotation: 45, issues: ["Overlaps fixture"] }] });
  assert.equal(Math.round(result.coverage), 14);
  assert.deepEqual(result.placementWarnings, [{ itemId: "f1", issue: "Overlaps fixture" }]);
});

test("concave fixture containment is collision-safe without convex SAT assumptions", () => {
  const fixture = { type: "fixture", polygon: [{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 1000 }, { x: 1000, y: 1000 }, { x: 1000, y: 3000 }, { x: 0, y: 3000 }] };
  const result = calculateClearance({
    item: { id: "f1", cx: 500, cy: 500, width: 200, depth: 200, rotation: 0 },
    room: null, fixtures: [fixture], furniture: [], walls: [],
  });
  assert.equal(result.minimumMillimetres, 0);
  assert.equal(result.blocked, true);
});

test("planner analysis consumes the V2 analysis result and renders unavailable clearance", async () => {
  const script = await readFile(new URL("../planner.js", import.meta.url), "utf8");
  const body = script.match(/function computeAnalysis\(\) \{[\s\S]*?\n\}/)?.[0] || "";
  assert.match(body, /analyseRoomPlan/);
  assert.doesNotMatch(body, /placements|roomData|\.focus|placementIssues/);
  assert.match(script, /result\.walkway === null \? "—"/);
  assert.match(script, /result\.walkway === null \? "Not available"/);
});
