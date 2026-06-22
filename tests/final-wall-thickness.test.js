import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { wallStrokeWidth } from "../plan-transform.js";

test("90mm and 200mm walls retain different source-space stroke widths", () => {
  assert.equal(wallStrokeWidth({ thicknessMillimetres: 90, pixelsPerMillimetre: 0.1 }), 9);
  assert.equal(wallStrokeWidth({ thicknessMillimetres: 200, pixelsPerMillimetre: 0.1 }), 20);
});

test("wall CSS preserves geometric width while selection uses a non-width effect", async () => {
  const [css, script] = await Promise.all([
    readFile(new URL("../planner.css", import.meta.url), "utf8"),
    readFile(new URL("../planner.js", import.meta.url), "utf8"),
  ]);
  assert.match(script, /class="vector-wall/);
  assert.match(script, /--wall-stroke:\$\{strokeWidth\}/);
  assert.match(css, /\.vector-wall\s*\{[^}]*stroke-width:\s*var\(--wall-stroke\)/s);
  assert.doesNotMatch(css, /\.vector-wall\s*\{[^}]*non-scaling-stroke/s);
  assert.match(css, /\.vector-wall\.selected\s*\{[^}]*filter:/s);
  assert.doesNotMatch(css, /\.vector-wall\.selected\s*\{[^}]*stroke-width:/s);
  assert.match(css, /\.vector-candidate\s*\{[^}]*non-scaling-stroke/s);
});
