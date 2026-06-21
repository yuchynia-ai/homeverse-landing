import test from "node:test";
import assert from "node:assert/strict";
import { furniturePolygon, polygonsIntersect } from "../plan-geometry.js";

const workflow = await import("../furniture-workflow.js").catch(() => ({}));

test("first rotation changes only angle and preserves the V2 millimetre centre", () => {
  assert.equal(typeof workflow.rotateItemKeepingCentre, "function");
  const item = { id: "sofa", cx: 3210, cy: 1840, width: 2800, depth: 1120, rotation: 0 };
  const rotated = workflow.rotateItemKeepingCentre(item, 90);

  assert.deepEqual(
    { cx: rotated.cx, cy: rotated.cy, width: rotated.width, depth: rotated.depth },
    { cx: 3210, cy: 1840, width: 2800, depth: 1120 },
  );
  assert.equal(rotated.rotation, 90);
});

test("legacy percentage placement is mirrored from V2 without mutating V2 geometry", () => {
  assert.equal(typeof workflow.mirrorLegacyFromV2, "function");
  const item = { id: "sofa", productId: "34913", roomId: "living", cx: 3000, cy: 2000, width: 2800, depth: 1120, rotation: 45 };
  const snapshot = structuredClone(item);
  const legacy = workflow.mirrorLegacyFromV2(item, { uid: "sofa" }, { scale: 0.2, width: 900, height: 680 });

  assert.deepEqual(item, snapshot);
  assert.equal(legacy.rotation, 45);
  assert.equal(legacy.x + legacy.w / 2, item.cx * 0.2 / 900 * 100);
  assert.equal(legacy.y + legacy.h / 2, item.cy * 0.2 / 680 * 100);
});

test("2800 by 1120 sofa keeps exact rotated polygon bounds at 45 and 90 degrees", () => {
  const item = { cx: 0, cy: 0, width: 2800, depth: 1120 };
  const at45 = furniturePolygon({ ...item, rotation: 45 });
  const at90 = furniturePolygon({ ...item, rotation: 90 });
  const bounds = (polygon) => ({
    width: Math.max(...polygon.map((point) => point.x)) - Math.min(...polygon.map((point) => point.x)),
    depth: Math.max(...polygon.map((point) => point.y)) - Math.min(...polygon.map((point) => point.y)),
  });

  assert.ok(Math.abs(bounds(at45).width - 3920 / Math.sqrt(2)) < 1e-8);
  assert.ok(Math.abs(bounds(at45).depth - 3920 / Math.sqrt(2)) < 1e-8);
  assert.ok(Math.abs(bounds(at90).width - 1120) < 1e-8);
  assert.ok(Math.abs(bounds(at90).depth - 2800) < 1e-8);
});

test("centre-only fixture receives a conservative footprint that collides with covering furniture", () => {
  assert.equal(typeof workflow.fixtureFootprint, "function");
  assert.equal(typeof workflow.fixtureCollisionIssues, "function");
  const fixture = { id: "fixture-1", type: "fixture", geometry: { centre: { x: 2000, y: 1500 } } };
  const furniture = furniturePolygon({ cx: 2000, cy: 1500, width: 800, depth: 800, rotation: 45 });
  const footprint = workflow.fixtureFootprint(fixture);

  assert.equal(footprint.length, 4);
  assert.equal(polygonsIntersect(furniture, footprint), true);
  assert.deepEqual(
    workflow.fixtureCollisionIssues({ cx: 2000, cy: 1500, width: 800, depth: 800, rotation: 45 }, [fixture]),
    ["Overlaps fixture"],
  );
});

test("symbol selection updates selection and reliably requests board-card scrolling", () => {
  assert.equal(typeof workflow.selectFurnitureSymbol, "function");
  const calls = [];
  workflow.selectFurnitureSymbol("f-42", {
    select: (id) => calls.push(["select", id]),
    scroll: (id) => calls.push(["scroll", id]),
  });

  assert.deepEqual(calls, [["select", "f-42"], ["scroll", "f-42"]]);
});
