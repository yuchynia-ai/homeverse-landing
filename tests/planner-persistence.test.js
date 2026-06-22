import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createPlanModel } from "../plan-model.js";
import { loadPlanState, savePlanState } from "../plan-persistence.js";

function memoryStorage(entries = {}) {
  const values = new Map(Object.entries(entries));
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
}

test("V2 plan round-trips through storage", () => {
  const storage = memoryStorage();
  const model = createPlanModel();
  model.walls = [{ id: "wall-1", a: { x: 0, y: 0 }, b: { x: 4200, y: 0 }, confirmed: true }];

  savePlanState(storage, model);

  assert.deepEqual(loadPlanState(storage, new Map()), {
    model,
    retainedProductIds: [],
    migrated: false,
  });
});

test("V2 recovery keeps available furniture and drops retired products", () => {
  const model = createPlanModel();
  model.furniture = [
    { id: "chair-1", productId: "34913", roomId: "living", cx: 1000, cy: 1200, width: 900, depth: 800, rotation: 0 },
    { id: "chair-retired", productId: "retired", roomId: "living", cx: 2200, cy: 1200, width: 900, depth: 800, rotation: 0 },
  ];
  const storage = memoryStorage({ homeversePlanV2: JSON.stringify(model) });

  const result = loadPlanState(storage, new Map([["34913", { id: "34913" }]]));

  assert.deepEqual(result.model.furniture, [model.furniture[0]]);
  assert.equal(result.migrated, false);
});

test("corrupt V2 is removed and recovers to a fresh plan", () => {
  const storage = memoryStorage({ homeversePlanV2: "{broken" });

  const result = loadPlanState(storage, new Map());

  assert.deepEqual(result.model, createPlanModel());
  assert.equal(result.migrated, false);
  assert.equal(storage.getItem("homeversePlanV2"), null);
  assert.match(result.recoveryNotice, /invalid and has been reset safely/);
});

test("version 2 without the required model structure is treated as corrupt", () => {
  const storage = memoryStorage({ homeversePlanV2: JSON.stringify({ version: 2 }) });

  const result = loadPlanState(storage, new Map());

  assert.deepEqual(result.model, createPlanModel());
  assert.equal(storage.getItem("homeversePlanV2"), null);
});

test("partially missing fields and unsafe furniture entries are treated as corrupt", () => {
  const missingRooms = createPlanModel();
  delete missingRooms.rooms;
  const unsafeFurniture = createPlanModel();
  unsafeFurniture.furniture = [{ id: "chair-1", productId: "34913" }];

  for (const damaged of [missingRooms, unsafeFurniture]) {
    const storage = memoryStorage({ homeversePlanV2: JSON.stringify(damaged) });
    assert.deepEqual(loadPlanState(storage, new Map()).model, createPlanModel());
    assert.equal(storage.getItem("homeversePlanV2"), null);
  }
});

test("legacy migration keeps known product IDs but discards percentage positions", () => {
  const legacy = JSON.stringify([
    { productId: "34913", x: 11, y: 24, w: 24, h: 12 },
    { productId: "missing", x: 50, y: 50, w: 10, h: 10 },
  ]);
  const storage = memoryStorage({ homeversePlan: legacy });

  const result = loadPlanState(storage, new Map([["34913", {}]]));

  assert.deepEqual(result.retainedProductIds, ["34913"]);
  assert.deepEqual(result.model.furniture, []);
  assert.equal(result.migrated, true);
  assert.equal(storage.getItem("homeversePlan"), legacy);
});

test("non-empty legacy data with no current products does not claim a retained shortlist", () => {
  const storage = memoryStorage({
    homeversePlan: JSON.stringify([{ productId: "retired", x: 10, y: 20 }]),
  });

  const result = loadPlanState(storage, new Map());

  assert.equal(result.migrated, true);
  assert.deepEqual(result.retainedProductIds, []);
});

test("legacy key is removed only after V2 saves successfully", () => {
  const legacy = "[]";
  const storage = memoryStorage({ homeversePlan: legacy });
  const failingStorage = {
    ...storage,
    setItem() { throw new Error("quota exceeded"); },
  };

  assert.throws(() => savePlanState(failingStorage, createPlanModel()), /quota exceeded/);
  assert.equal(storage.getItem("homeversePlan"), legacy);

  savePlanState(storage, createPlanModel());
  assert.equal(storage.getItem("homeversePlan"), null);
});

test("planner restores and saves through the V2 persistence adapter", async () => {
  const script = await readFile(new URL("../planner.js", import.meta.url), "utf8");

  assert.match(script, /loadPlanState\(localStorage, productsById\)/);
  assert.match(script, /savePlanState\(localStorage, model\)/);
  assert.doesNotMatch(script, /localStorage\.setItem\("homeversePlan"/);
});

test("planner explains legacy migration without claiming old positions were retained", async () => {
  const html = await readFile(new URL("../planner.html", import.meta.url), "utf8");
  const script = await readFile(new URL("../planner.js", import.meta.url), "utf8");

  assert.match(html, /id="migration-notice"/);
  assert.match(html, /The planner now uses verified real-world scale\. Your furniture shortlist was kept, but old positions must be placed again\./);
  assert.match(script, /retainedProductIds\.length/);
  assert.match(script, /Your old layout could not be migrated, and no current products were available to keep\./);
});

test("restored confirmed walls are rendered even without transient editor candidates", async () => {
  const script = await readFile(new URL("../planner.js", import.meta.url), "utf8");

  assert.match(script, /const wallMarkup = plan\.walls\.filter/);
  assert.match(script, /vectorLayer\.innerHTML = `<g transform="\$\{sourceLayerTransform\}">\$\{wallMarkup \+ roomMarkup/);
});

test("furniture board skips unknown products if runtime state drifts", async () => {
  const script = await readFile(new URL("../planner.js", import.meta.url), "utf8");

  assert.match(script, /const placedCards = placed[\s\S]*?filter\(\(entry\) => entry\.product\)[\s\S]*?furnitureCardMarkup/);
});
