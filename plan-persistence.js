import { createPlanModel, migrateLegacyPlan, parsePlan, serializePlan } from "./plan-model.js";

const V2_KEY = "homeversePlanV2";
const LEGACY_KEY = "homeversePlan";

export function savePlanState(storage, model) {
  storage.setItem(V2_KEY, serializePlan(model));
  storage.removeItem(LEGACY_KEY);
}

export function loadPlanState(storage, productsById) {
  const current = storage.getItem(V2_KEY);
  if (current) {
    try {
      const model = parsePlan(current);
      model.furniture = model.furniture.filter((item) => productsById.has(item.productId));
      return { model, retainedProductIds: [], migrated: false };
    } catch {
      storage.removeItem(V2_KEY);
    }
  }

  let legacy = [];
  try {
    const parsed = JSON.parse(storage.getItem(LEGACY_KEY) || "[]");
    legacy = Array.isArray(parsed) ? parsed : [];
  } catch {
    return { model: createPlanModel(), retainedProductIds: [], migrated: false };
  }

  const migrated = migrateLegacyPlan({ placements: legacy, productsById });
  return { ...migrated, migrated: legacy.length > 0 };
}
