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

test("rejects separated arbitrary rotated furniture polygons", () => {
  const sofa = furniturePolygon({
    cx: 1000,
    cy: 1000,
    width: 1800,
    depth: 800,
    rotation: 31,
  });
  const table = furniturePolygon({
    cx: 5000,
    cy: 4000,
    width: 900,
    depth: 900,
    rotation: 17,
  });

  assert.equal(polygonsIntersect(sofa, table), false);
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

test("rejects furniture that extends partially beyond the room", () => {
  const room = [
    { x: 0, y: 0 },
    { x: 4000, y: 0 },
    { x: 4000, y: 4000 },
    { x: 0, y: 4000 },
  ];
  const chair = furniturePolygon({
    cx: 3900,
    cy: 2000,
    width: 880,
    depth: 880,
    rotation: 23,
  });

  assert.equal(polygonInside(chair, room), false);
});

test("rejects furniture edges that cross a concave room opening", () => {
  const uShapedRoom = [
    { x: 0, y: 0 },
    { x: 6000, y: 0 },
    { x: 6000, y: 6000 },
    { x: 4000, y: 6000 },
    { x: 4000, y: 2000 },
    { x: 2000, y: 2000 },
    { x: 2000, y: 6000 },
    { x: 0, y: 6000 },
  ];
  const bridgeAcrossOpening = [
    { x: 1000, y: 3000 },
    { x: 5000, y: 3000 },
    { x: 5000, y: 4000 },
    { x: 1000, y: 4000 },
  ];

  assert.equal(polygonInside(bridgeAcrossOpening, uShapedRoom), false);
});

test("treats furniture touching each room wall as inside", () => {
  const room = [
    { x: 0, y: 0 },
    { x: 4000, y: 0 },
    { x: 4000, y: 4000 },
    { x: 0, y: 4000 },
  ];
  const touchingEachWall = [
    [
      { x: 0, y: 1000 }, { x: 1000, y: 1000 },
      { x: 1000, y: 2000 }, { x: 0, y: 2000 },
    ],
    [
      { x: 1000, y: 0 }, { x: 2000, y: 0 },
      { x: 2000, y: 1000 }, { x: 1000, y: 1000 },
    ],
    [
      { x: 3000, y: 1000 }, { x: 4000, y: 1000 },
      { x: 4000, y: 2000 }, { x: 3000, y: 2000 },
    ],
    [
      { x: 1000, y: 3000 }, { x: 2000, y: 3000 },
      { x: 2000, y: 4000 }, { x: 1000, y: 4000 },
    ],
  ];

  for (const furniture of touchingEachWall) {
    assert.equal(polygonInside(furniture, room), true);
  }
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
