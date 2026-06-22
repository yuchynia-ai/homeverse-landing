import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../planner.html", import.meta.url), "utf8");
const script = await readFile(new URL("../planner.js", import.meta.url), "utf8");
const css = await readFile(new URL("../planner.css", import.meta.url), "utf8");

test("planner exposes calibration and vector review controls", () => {
  assert.match(html, /id="calibration-panel"/);
  assert.match(html, /<select[^>]+id="calibration-unit"[^>]+required/);
  assert.match(html, /id="vector-toolbar"/);
  assert.match(html, /id="complete-vector-review"/);
  for (const view of ["vector", "source", "overlay"]) {
    assert.match(html, new RegExp(`data-plan-view="${view}"`));
  }
  assert.match(html, /id="source-plan-layer"/);
  assert.match(html, /id="vector-plan-layer"/);
  assert.match(html, /<script[^>]+type="module"[^>]+src="planner\.js"/);
});

test("empty vector review is completed explicitly and reevaluates the workflow gate", () => {
  assert.match(script, /complete-vector-review/);
  assert.match(script, /type:\s*"complete-review"/);
  assert.match(script, /evaluateWorkflowGate\(\)/);
  assert.doesNotMatch(script, /candidatesReviewed\s*=\s*readiness\.ready\s*;/);
});

test("focus placeholder rectangles never become confirmed V2 room polygons", () => {
  assert.doesNotMatch(script, /rectToPolygon\(detected\.focus\)/);
});

test("planner vectorizes OCR geometry and exposes a reachable closed-room transition", () => {
  assert.doesNotMatch(script, /buildVectorCandidates\(\{\s*segments:\s*\[\],\s*labels:\s*\[\]/);
  assert.match(script, /buildVectorCandidates\(\{[^}]*segments[^}]*labels/s);
  assert.match(script, /closed:\s*true/);
  assert.match(script, /confirmed:\s*true/);
});

test("source-only view hides every derived drawing layer", () => {
  assert.match(script, /const sourceOnly = state\.view === "source"/);
  assert.match(script, /vectorLayer\.style\.display = sourceOnly/);
  for (const id of ["fixture-layer", "furniture-layer", "measurement-layer"]) {
    assert.match(script, new RegExp(`${id.replaceAll("-", "\\-")}[^\n]*sourceOnly`));
  }
});

test("each plan view button is wired directly instead of relying on toolbar delegation", () => {
  assert.match(script, /document\.querySelectorAll\("\[data-plan-view\]"\)\.forEach\(\(button\) => \{\s*button\.addEventListener\("click"/);
  assert.doesNotMatch(script, /querySelector\("#vector-toolbar"\)\.addEventListener\("click"/);
});

test("vector toolbar belongs to the workspace chrome, not the horizontally centred plan board", () => {
  const toolbarIndex = html.indexOf('id="vector-toolbar"');
  const viewportIndex = html.indexOf('id="plan-viewport"');
  const boardIndex = html.indexOf('id="plan-board"');

  assert.ok(toolbarIndex > 0 && toolbarIndex < viewportIndex && toolbarIndex < boardIndex);
  assert.match(css, /\.workspace-panel\s*\{[^}]*grid-template-rows:\s*66px auto 1fr 40px/s);
  assert.match(css, /\.vector-toolbar\s*\{[^}]*position:\s*(?:relative|sticky)/s);
  assert.doesNotMatch(css, /\.vector-toolbar\s*\{[^}]*position:\s*absolute/s);
});

test("planner wires every furniture mutation into the V2 millimetre model", () => {
  assert.match(script, /function removeSelected\(\)[\s\S]*?mutateFurniture\(model, \{ type: "remove", id: selectedUid \}\)/);
  const rotationBody = script.match(/function rotatePlacement\([\s\S]*?\n\}/)?.[0] || "";
  assert.doesNotMatch(rotationBody, /syncFurniturePlacement/);
  assert.match(script, /function rotateFurniture\([\s\S]*?mutateFurniture\(model, \{ type: "rotate", id, angle \}\)/);
  assert.match(script, /function moveFurniture\([\s\S]*?mutateFurniture\(model, \{ type: "move", id, centre: centreMm \}\)/);
  assert.match(script, /function endDrag\(\)[\s\S]*?syncFurniturePlacement\(/);
  assert.match(script, /savePlanState\(localStorage, model\)/);
});

test("furniture is rendered inside the shared SVG canvas", () => {
  assert.match(html, /<svg[^>]+id="plan-canvas"[\s\S]*?<g[^>]+id="furniture-layer"[^>]*>/);
  assert.doesNotMatch(html, /<div[^>]+id="furniture-layer"/);
});
