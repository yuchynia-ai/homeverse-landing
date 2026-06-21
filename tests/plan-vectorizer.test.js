import test from "node:test";
import assert from "node:assert/strict";
import { buildVectorCandidates, mergeCollinearSegments } from "../plan-vectorizer.js";

test("merges near-collinear wall runs without flattening real angled walls", () => {
  const merged = mergeCollinearSegments([
    { a: { x: 0, y: 10 }, b: { x: 100, y: 11 } },
    { a: { x: 106, y: 10 }, b: { x: 200, y: 10 } },
    { a: { x: 0, y: 50 }, b: { x: 100, y: 81 } },
  ], 8);

  assert.equal(merged.length, 2);
  assert.notEqual(merged[1].a.y, merged[1].b.y);
});

test("builds millimetre wall, opening, and unresolved fixture candidates", () => {
  const candidates = buildVectorCandidates({
    segments: [
      { a: { x: 10, y: 20 }, b: { x: 110, y: 20 } },
      { a: { x: 10, y: 29 }, b: { x: 110, y: 29 } },
    ],
    labels: [
      { text: "Door", centre: { x: 50, y: 23 } },
      { text: "Window", centre: { x: 90, y: 26 } },
      { text: "?", centre: { x: 45, y: 60 }, bounds: { x: 30, y: 50, width: 30, height: 20 } },
    ],
    sourceTransform: { originX: 10, originY: 20, pixelsPerMillimetre: 0.1 },
  });

  assert.deepEqual(candidates.map(({ type }) => type), ["wall", "door", "window", "fixture"]);
  assert.deepEqual(candidates[0].geometry.a, { x: 0, y: 45 });
  assert.deepEqual(candidates[0].geometry.b, { x: 1000, y: 45 });
  assert.equal(candidates[0].geometry.thickness, 90);
  assert.equal(candidates[1].geometry.wallId, candidates[0].id);
  assert.equal(candidates[2].geometry.wallId, candidates[0].id);
  assert.deepEqual(candidates[3].geometry.bounds, { x: 200, y: 300, width: 300, height: 200 });
  assert.ok(candidates.every(({ confirmed }) => confirmed === false));
});

test("keeps a seventeen degree wall candidate angled after conversion", () => {
  const [wall] = buildVectorCandidates({
    segments: [{ a: { x: 0, y: 0 }, b: { x: 100, y: 31 } }],
    sourceTransform: { originX: 0, originY: 0, pixelsPerMillimetre: 0.1 },
  });

  assert.notEqual(wall.geometry.a.y, wall.geometry.b.y);
});

test("attaches an opening to the nearest finite wall segment, not its infinite extension", () => {
  const candidates = buildVectorCandidates({
    segments: [
      { a: { x: 0, y: 0 }, b: { x: 10, y: 0 } },
      { a: { x: 100, y: 0 }, b: { x: 110, y: 0 } },
    ],
    labels: [{ text: "Door", centre: { x: 90, y: 0 } }],
    sourceTransform: { originX: 0, originY: 0, pixelsPerMillimetre: 1 },
  });

  assert.equal(candidates.at(-1).geometry.wallId, "wall-2");
});

test("merges shuffled bridging fragments into one deterministic segment", () => {
  const fragments = [
    { a: { x: 0, y: 0 }, b: { x: 10, y: 0 } },
    { a: { x: 20, y: 0 }, b: { x: 30, y: 0 } },
    { a: { x: 10, y: 0 }, b: { x: 20, y: 0 } },
  ];

  assert.deepEqual(mergeCollinearSegments(fragments, 0), [
    { a: { x: 0, y: 0 }, b: { x: 30, y: 0 } },
  ]);
  assert.deepEqual(mergeCollinearSegments([...fragments].reverse(), 0), [
    { a: { x: 0, y: 0 }, b: { x: 30, y: 0 } },
  ]);

  const sourceTransform = { originX: 0, originY: 0, pixelsPerMillimetre: 1 };
  assert.deepEqual(
    buildVectorCandidates({ segments: fragments, sourceTransform }),
    buildVectorCandidates({ segments: [...fragments].reverse(), sourceTransform }),
  );
});

test("derives an unresolved fixture centre from bounds when no centre is supplied", () => {
  const candidates = buildVectorCandidates({
    labels: [{ text: "", bounds: { x: 20, y: 30, width: 40, height: 20 } }],
    sourceTransform: { originX: 10, originY: 20, pixelsPerMillimetre: 0.5 },
  });

  assert.deepEqual(candidates, [{
    id: "fixture-1",
    type: "fixture",
    geometry: {
      centre: { x: 60, y: 40 },
      label: "",
      bounds: { x: 20, y: 20, width: 80, height: 40 },
    },
    confidence: "low",
    confirmed: false,
  }]);
});
