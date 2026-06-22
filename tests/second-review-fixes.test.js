import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { createEditorState, reduceEditor, restoreEditorState } from "../plan-editor-state.js";
import { createPlanModel, parsePlan, serializePlan } from "../plan-model.js";
import { calculateClearance } from "../plan-clearance.js";
import { roomKeyForFurniture } from "../plan-operations.js";

const reference = (pixelLength, millimetres, unit = "mm") => ({
  pixelLength, millimetres, unit, inputValue: unit === "mm" ? millimetres : millimetres / 10,
  pixelsPerMillimetre: 999,
});

test("refresh during review restores unresolved and confirmed candidates plus editor UI state", () => {
  const model = createPlanModel();
  let editor = createEditorState([
    { id: "w1", type: "wall", geometry: { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, thickness: 90 }, confirmed: false },
    { id: "w2", type: "wall", geometry: { a: { x: 100, y: 0 }, b: { x: 100, y: 100 }, thickness: 90 }, confirmed: false },
  ]);
  editor = reduceEditor(editor, { type: "confirm", id: "w1" });
  editor = reduceEditor(editor, { type: "set-view", view: "vector" });
  editor = reduceEditor(editor, { type: "set-opacity", value: 0.65 });
  model.editorReview = { candidates: editor.candidates, reviewComplete: editor.reviewComplete, view: editor.view, sourceOpacity: editor.sourceOpacity };

  const restored = restoreEditorState(parsePlan(serializePlan(model)));
  assert.deepEqual(restored.candidates.map(({ id, confirmed }) => ({ id, confirmed })), [
    { id: "w1", confirmed: true }, { id: "w2", confirmed: false },
  ]);
  assert.equal(restored.reviewComplete, false);
  assert.equal(restored.view, "vector");
  assert.equal(restored.sourceOpacity, 0.65);
});

test("persisted unresolved candidate geometry must remain numeric", () => {
  const model = createPlanModel();
  model.editorReview = {
    candidates: [{ id: "bad", type: "wall", confirmed: false, geometry: { a: { x: "bad", y: 0 }, b: { x: 1, y: 1 } } }],
    reviewComplete: false, view: "overlay", sourceOpacity: 0.42,
  };
  assert.throws(() => parsePlan(JSON.stringify(model)), /editor review state/);
});

test("restored pass calibration is recomputed from raw reference fields and requires a complete transform", () => {
  const model = createPlanModel();
  model.calibration = {
    status: "pass", pixelsPerMillimetre: 999,
    primary: reference(420, 4200), secondary: reference(840, 8400),
  };
  model.sourceTransform = {
    originX: 0, originY: 0, pixelsPerMillimetre: 999,
    sourceWidth: 1800, sourceHeight: 1360, analysisWidth: 900, analysisHeight: 680,
    viewBoxWidth: 1200, viewBoxHeight: 680, preserveAspectRatio: "xMidYMid meet",
  };
  const restored = parsePlan(JSON.stringify(model));
  assert.equal(restored.calibration.pixelsPerMillimetre, 0.1);
  assert.equal(restored.sourceTransform.pixelsPerMillimetre, 0.1);

  const missingTransform = structuredClone(model);
  missingTransform.sourceTransform = null;
  assert.throws(() => parsePlan(JSON.stringify(missingTransform)), /source transform/i);
  const forgedRaw = structuredClone(model);
  forgedRaw.calibration.primary.unit = "cm";
  assert.throws(() => parsePlan(JSON.stringify(forgedRaw)), /reference/i);
});

test("wall clearance uses symmetric segment distance when closest point lies inside furniture edge", () => {
  const result = calculateClearance({
    item: { id: "f1", cx: 1000, cy: 1000, width: 1000, depth: 1000, rotation: 0 },
    room: null,
    walls: [{ a: { x: 900, y: 100 }, b: { x: 1100, y: 100 } }],
  });
  assert.equal(result.minimumMillimetres, 400);
});

test("short wall crossing a furniture edge has zero clearance", () => {
  const result = calculateClearance({
    item: { id: "f1", cx: 1000, cy: 1000, width: 1000, depth: 1000, rotation: 0 },
    room: null,
    walls: [{ a: { x: 900, y: 400 }, b: { x: 900, y: 600 } }],
  });
  assert.equal(result.minimumMillimetres, 0);
});

test("whole-home furniture selection resolves V2 room id to UI room key", () => {
  const model = createPlanModel();
  model.rooms = [{ id: "room-2", key: "bedroom2", name: "Bedroom 2", closed: true, confirmed: true, polygon: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }] }];
  model.furniture = [{ id: "f1", roomId: "room-2" }];
  assert.equal(roomKeyForFurniture(model, "f1"), "bedroom2");
});

test("whole-home board click applies the resolved V2 room key", async () => {
  const script = await readFile(new URL("../planner.js", import.meta.url), "utf8");
  assert.match(script, /const targetRoomKey = roomKeyForFurniture\(model, selectedUid\)/);
  assert.match(script, /activeRoom = targetRoomKey/);
  assert.doesNotMatch(script, /activeRoom = item\.roomId/);
  assert.doesNotMatch(script, /function ensureFurnitureModel/);
  assert.doesNotMatch(script, /defaultPlacements/);
});
