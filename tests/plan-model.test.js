import test from "node:test";
import assert from "node:assert/strict";
import {
  createPlanModel,
  migrateLegacyPlan,
  parsePlan,
  serializePlan,
  validatePlanModel,
} from "../plan-model.js";

test("round-trips millimetre geometry without drift", () => {
  const model = createPlanModel();
  model.walls.push({
    id: "w1",
    a: { x: 0, y: 0 },
    b: { x: 4200, y: 0 },
    thickness: 90,
    confirmed: true,
  });

  assert.deepEqual(parsePlan(serializePlan(model)).walls[0], model.walls[0]);
});

test("legacy migration retains products but discards percentage positions", () => {
  const result = migrateLegacyPlan({
    placements: [{ productId: "34913", x: 11, y: 24, w: 24, h: 12 }],
    productsById: new Map([["34913", {}]]),
  });

  assert.deepEqual(result.retainedProductIds, ["34913"]);
  assert.deepEqual(result.model.furniture, []);
});

test("placement stays blocked until scale, closure, and candidates pass", () => {
  const result = validatePlanModel(createPlanModel());

  assert.equal(result.valid, false);
  assert.deepEqual(result.reasons, [
    "Scale is not verified",
    "No closed room is confirmed",
    "Vector candidates require review",
  ]);
});
