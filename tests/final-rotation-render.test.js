import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { createPlanModel } from "../plan-model.js";
import { mutateFurniture } from "../plan-operations.js";
import { renderFurnitureSymbol } from "../furniture-symbols.js";

function validModel() {
  const model = createPlanModel();
  model.calibration = { status: "pass", pixelsPerMillimetre: 0.1 };
  model.sourceTransform = { originX: 0, originY: 0, pixelsPerMillimetre: 0.1, sourceWidth: 900, sourceHeight: 680, analysisWidth: 900, analysisHeight: 680, viewBoxWidth: 900, viewBoxHeight: 680, preserveAspectRatio: "xMidYMid meet" };
  model.rooms = [{ id: "r1", closed: true, confirmed: true, polygon: [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 0, y: 5000 }] }];
  model.candidatesReviewed = true;
  model.editorReview = { candidates: [], reviewComplete: true, view: "overlay", sourceOpacity: 0.42 };
  model.furniture = [{ id: "f1", productId: "p1", roomId: "r1", cx: 1000, cy: 1000, width: 1000, depth: 500, rotation: 0 }];
  return model;
}

test("0 to 45 rotation is observable in the symbol produced by the same mutation", () => {
  const result = mutateFurniture(validModel(), { type: "rotate", id: "f1", angle: 45 });
  assert.equal(result.ok, true);
  assert.equal(result.model.furniture[0].rotation, 45);
  const markup = renderFurnitureSymbol({ product: { name: "Sofa", category: "Sofa" }, item: result.model.furniture[0] });
  assert.match(markup, /rotate\(45\)/);
});

test("angle change path redraws before legacy sync and save can interrupt it", async () => {
  const script = await readFile(new URL("../planner.js", import.meta.url), "utf8");
  const body = script.match(/function rotateFurniture\(id, angle\) \{[\s\S]*?\n\}/)?.[0] || "";
  const mutateIndex = body.indexOf("mutateFurniture");
  const renderIndex = body.indexOf("renderFurnitureLayer()");
  const syncIndex = body.indexOf("syncFurniturePlacement(item)");
  const saveIndex = body.indexOf("savePlan()");
  assert.ok(mutateIndex >= 0 && renderIndex > mutateIndex, "rotation must redraw after mutation");
  assert.ok(syncIndex === -1 || renderIndex < syncIndex, "redraw must not wait for legacy mirroring");
  assert.ok(renderIndex < saveIndex, "redraw must not wait for persistence");
  const renderBody = script.match(/function renderFurnitureLayer\(\) \{[\s\S]*?\n\}/)?.[0] || "";
  assert.match(renderBody, /updateSelection\(\)/);
  assert.match(renderBody, /updateAnalysis\(\)/);
  assert.match(script, /#rotation-angle"\)\.addEventListener\("change",[\s\S]*?rotateFurniture\(selectedUid, event\.target\.value\)/);
});
