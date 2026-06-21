import test from "node:test";
import assert from "node:assert/strict";
import { createEditorState, editorReadiness, reduceEditor } from "../plan-editor-state.js";

const candidates = [
  { id: "wall-1", type: "wall", confirmed: false },
  { id: "door-1", type: "door", confirmed: false },
];

test("confirmation resolves one candidate and undo restores it", () => {
  const initial = createEditorState(candidates);
  const confirmed = reduceEditor(initial, { type: "confirm", id: "wall-1" });

  assert.equal(confirmed.candidates[0].confirmed, true);
  assert.equal(editorReadiness(confirmed).ready, false);
  assert.deepEqual(reduceEditor(confirmed, { type: "undo" }), initial);
});

test("delete, view, and clamped opacity changes are undoable", () => {
  let state = createEditorState(candidates);
  state = reduceEditor(state, { type: "delete", id: "door-1" });
  state = reduceEditor(state, { type: "set-view", view: "source" });
  state = reduceEditor(state, { type: "set-opacity", value: 2 });

  assert.deepEqual(state.candidates.map(({ id }) => id), ["wall-1"]);
  assert.equal(state.view, "source");
  assert.equal(state.sourceOpacity, 1);
  assert.equal(reduceEditor(state, { type: "undo" }).sourceOpacity, 0.42);
});

test("readiness remains blocked until every retained candidate is confirmed", () => {
  let state = createEditorState(candidates);
  state = reduceEditor(state, { type: "confirm", id: "wall-1" });
  assert.deepEqual(editorReadiness(state).unresolved.map(({ id }) => id), ["door-1"]);

  state = reduceEditor(state, { type: "confirm", id: "door-1" });
  assert.deepEqual(editorReadiness(state), { ready: true, unresolved: [] });
});

test("editor state is isolated from later external candidate mutations", () => {
  const input = [{
    id: "fixture-1",
    type: "fixture",
    confirmed: false,
    geometry: { centre: { x: 10, y: 20 } },
  }];
  const state = createEditorState(input);

  input.push({ id: "wall-2", type: "wall", confirmed: false });
  input[0].confirmed = true;
  input[0].geometry.centre.x = 999;

  assert.equal(state.candidates.length, 1);
  assert.equal(state.candidates[0].confirmed, false);
  assert.equal(state.candidates[0].geometry.centre.x, 10);
  assert.equal(editorReadiness(state).ready, false);
});

test("adding a manual candidate preserves view, opacity, and undo history", () => {
  const viewed = reduceEditor(createEditorState(candidates), { type: "set-view", view: "vector" });
  const dimmed = reduceEditor(viewed, { type: "set-opacity", value: 0.25 });
  const candidate = { id: "wall-manual-1", type: "wall", confirmed: false };
  const added = reduceEditor(dimmed, { type: "add", candidate });

  assert.equal(added.view, "vector");
  assert.equal(added.sourceOpacity, 0.25);
  assert.deepEqual(added.candidates.at(-1), candidate);
  assert.deepEqual(reduceEditor(added, { type: "undo" }), dimmed);
});

test("vector review requires an explicit completion action even when candidates are empty", () => {
  const empty = createEditorState([]);
  assert.equal(editorReadiness(empty).ready, true);
  assert.equal(empty.reviewComplete, false);

  const completed = reduceEditor(empty, { type: "complete-review" });
  assert.equal(completed.reviewComplete, true);
  assert.equal(reduceEditor(createEditorState(candidates), { type: "complete-review" }).reviewComplete, false);
});
