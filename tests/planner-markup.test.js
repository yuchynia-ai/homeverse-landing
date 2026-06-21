import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../planner.html", import.meta.url), "utf8");

test("planner exposes calibration and vector review controls", () => {
  assert.match(html, /id="calibration-panel"/);
  assert.match(html, /<select[^>]+id="calibration-unit"[^>]+required/);
  assert.match(html, /id="vector-toolbar"/);
  for (const view of ["vector", "source", "overlay"]) {
    assert.match(html, new RegExp(`data-plan-view="${view}"`));
  }
  assert.match(html, /id="source-plan-layer"/);
  assert.match(html, /id="vector-plan-layer"/);
  assert.match(html, /<script[^>]+type="module"[^>]+src="planner\.js"/);
});

test("furniture is rendered inside the shared SVG canvas", () => {
  assert.match(html, /<svg[^>]+id="plan-canvas"[\s\S]*?<g[^>]+id="furniture-layer"[^>]*>/);
  assert.doesNotMatch(html, /<div[^>]+id="furniture-layer"/);
});
