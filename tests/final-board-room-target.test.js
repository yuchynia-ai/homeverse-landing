import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { createPlanModel } from "../plan-model.js";
import { mutateFurniture, roomTargetForKey } from "../plan-operations.js";

function wholeHomeModel() {
  const model = createPlanModel();
  model.calibration = { status: "pass", pixelsPerMillimetre: 0.1 };
  model.sourceTransform = { originX: 0, originY: 0, pixelsPerMillimetre: 0.1, sourceWidth: 900, sourceHeight: 680, analysisWidth: 900, analysisHeight: 680, viewBoxWidth: 900, viewBoxHeight: 680, preserveAspectRatio: "xMidYMid meet" };
  model.rooms = [
    { id: "room-living", key: "living", closed: true, confirmed: true, polygon: [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 0, y: 5000 }] },
    { id: "room-bedroom2", key: "bedroom2", closed: true, confirmed: true, polygon: [{ x: 6000, y: 0 }, { x: 10000, y: 0 }, { x: 6000, y: 4000 }] },
  ];
  model.candidatesReviewed = true;
  model.editorReview = { candidates: [], reviewComplete: true, view: "overlay", sourceOpacity: 0.42 };
  model.furniture = [{ id: "sofa", productId: "sofa", roomId: "room-living", cx: 1000, cy: 1000, width: 1000, depth: 500, rotation: 0 }];
  return model;
}

test("bedroom candidate clicked from living targets its V2 room without growing living furniture", () => {
  const model = wholeHomeModel();
  const target = roomTargetForKey(model, "bedroom2");
  assert.deepEqual(target, { key: "bedroom2", roomId: "room-bedroom2" });
  const beforeLiving = model.furniture.filter((item) => item.roomId === "room-living").length;
  const result = mutateFurniture(model, { type: "add", item: { id: "bed", productId: "bed", roomId: target.roomId, cx: 7000, cy: 1000, width: 2000, depth: 1800, rotation: 0 } });
  assert.equal(result.model.furniture.at(-1).roomId, "room-bedroom2");
  assert.equal(result.model.furniture.filter((item) => item.roomId === "room-living").length, beforeLiving);
});

test("whole-home candidate cards carry section room identity and click switches before add", async () => {
  const script = await readFile(new URL("../planner.js", import.meta.url), "utf8");
  assert.match(script, /data-board-room-key="\$\{escapeMarkup\(candidateRoom\.key\)\}"/);
  assert.match(script, /data-board-room-id="\$\{escapeMarkup\(candidateRoom\.roomId\)\}"/);
  assert.match(script, /furnitureCardMarkup\(\{ product, quantity: 0, candidateRoom \}\)/);
  const clickBody = script.match(/furnitureBoard\.addEventListener\("click",[\s\S]*?\n\}\);/)?.[0] || "";
  const switchIndex = clickBody.indexOf("activeRoom = target.key");
  const addIndex = clickBody.indexOf("addFurniture(card.dataset.boardProductId)");
  assert.ok(switchIndex >= 0 && addIndex > switchIndex, "whole-home click must switch room before add");
});
