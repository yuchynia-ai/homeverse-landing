import test from "node:test";
import assert from "node:assert/strict";
import {
  furniturePolygon,
  nearestSegmentDistance,
  polygonInside,
  polygonsIntersect,
} from "../plan-geometry.js";

const rounded = (points) => points.map(({ x, y }) => [Math.round(x), Math.round(y)]);

test("rotates a 2800 by 1120 sofa around its centre", () => {
  assert.deepEqual(
    rounded(furniturePolygon({
      cx: 2000,
      cy: 2000,
      width: 2800,
      depth: 1120,
      rotation: 90,
    })),
    [[2560, 600], [2560, 3400], [1440, 3400], [1440, 600]],
  );
});

test("detects overlap for arbitrary rotated furniture polygons", () => {
  const sofa = furniturePolygon({
    cx: 2000,
    cy: 2000,
    width: 2800,
    depth: 1120,
    rotation: 45,
  });
  const table = furniturePolygon({
    cx: 3200,
    cy: 2000,
    width: 880,
    depth: 880,
    rotation: 0,
  });

  assert.equal(polygonsIntersect(sofa, table), true);
});

test("detects when a rotated furniture polygon is inside a room", () => {
  const room = [
    { x: 0, y: 0 },
    { x: 4000, y: 0 },
    { x: 4000, y: 4000 },
    { x: 0, y: 4000 },
  ];
  const chair = furniturePolygon({
    cx: 2000,
    cy: 2000,
    width: 880,
    depth: 880,
    rotation: 37,
  });

  assert.equal(polygonInside(chair, room), true);
});

test("measures the nearest furniture corner to a wall segment", () => {
  const sofa = [
    { x: 560, y: 600 },
    { x: 3360, y: 600 },
    { x: 3360, y: 1720 },
    { x: 560, y: 1720 },
  ];

  assert.equal(nearestSegmentDistance(sofa, {
    a: { x: 0, y: 0 },
    b: { x: 0, y: 3000 },
  }), 560);
});
