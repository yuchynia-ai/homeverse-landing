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
