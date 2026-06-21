export const PLAN_VERSION = 2;

export function createPlanModel() {
  return {
    version: PLAN_VERSION,
    calibration: null,
    sourceTransform: null,
    walls: [],
    openings: [],
    fixtures: [],
    rooms: [],
    candidatesReviewed: false,
    furniture: [],
  };
}

export function validatePlanModel(model) {
  const reasons = [];

  if (model.calibration?.status !== "pass") {
    reasons.push("Scale is not verified");
  }
  if (!model.rooms.some((room) => room.confirmed && room.closed)) {
    reasons.push("No closed room is confirmed");
  }
  if (!model.candidatesReviewed) {
    reasons.push("Vector candidates require review");
  }

  return { valid: reasons.length === 0, reasons };
}

export function serializePlan(model) {
  return JSON.stringify(model);
}

export function parsePlan(json) {
  const model = JSON.parse(json);

  if (model.version !== PLAN_VERSION) {
    throw new Error("Unsupported plan version");
  }

  return model;
}

export function migrateLegacyPlan({ placements = [], productsById = new Map() }) {
  const retainedProductIds = [
    ...new Set(
      placements
        .map((item) => item.productId)
        .filter((id) => productsById.has(id)),
    ),
  ];

  return { model: createPlanModel(), retainedProductIds };
}
