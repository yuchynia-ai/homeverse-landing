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

  const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
  if (!isRecord(model)
    || ![model.calibration, model.sourceTransform].every((value) => value === null || isRecord(value))
    || ![model.walls, model.openings, model.fixtures, model.rooms, model.furniture]
      .every((items) => Array.isArray(items) && items.every(isRecord))
    || typeof model.candidatesReviewed !== "boolean") {
    throw new Error("Invalid plan structure");
  }

  const validFurniture = model.furniture.every((item) =>
    [item.id, item.productId, item.roomId].every((value) => typeof value === "string" && value.length > 0)
    && [item.cx, item.cy, item.width, item.depth, item.rotation].every(Number.isFinite)
    && item.width > 0
    && item.depth > 0);
  if (!validFurniture) throw new Error("Invalid furniture structure");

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

export function upsertFurniture(model, item) {
  if (!item?.id) throw new Error("Furniture requires an id");
  return {
    ...model,
    furniture: [...model.furniture.filter((existing) => existing.id !== item.id), structuredClone(item)],
  };
}

export function removeFurniture(model, id) {
  return { ...model, furniture: model.furniture.filter((item) => item.id !== id) };
}

export function closedRoomFromWalls(walls, tolerance = 30) {
  if (walls.length < 3) return null;
  const key = (point) => `${Math.round(point.x / tolerance)},${Math.round(point.y / tolerance)}`;
  const points = new Map();
  const links = new Map();
  walls.forEach((wall) => {
    const aKey = key(wall.a);
    const bKey = key(wall.b);
    points.set(aKey, wall.a);
    points.set(bKey, wall.b);
    links.set(aKey, [...(links.get(aKey) || []), bKey]);
    links.set(bKey, [...(links.get(bKey) || []), aKey]);
  });
  if ([...links.values()].some((neighbours) => neighbours.length !== 2)) return null;
  const start = links.keys().next().value;
  const polygon = [];
  let previous = null;
  let current = start;
  do {
    polygon.push(structuredClone(points.get(current)));
    const next = links.get(current).find((candidate) => candidate !== previous);
    previous = current;
    current = next;
  } while (current && current !== start && polygon.length <= walls.length);
  if (current !== start || polygon.length !== walls.length) return null;
  return { id: "room-manual-1", closed: true, confirmed: true, polygon };
}

export function roomPolygonFromDetection({ detected, pixelsPerMillimetre, canvas }) {
  if (!Number.isFinite(pixelsPerMillimetre) || pixelsPerMillimetre <= 0) return [];
  if (detected?.pixelBox) {
    const { left, right, top, bottom } = detected.pixelBox;
    if (![left, right, top, bottom].every(Number.isFinite) || right <= left || bottom <= top) return [];
    return [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }]
      .map(({ x, y }) => ({ x: x / pixelsPerMillimetre, y: y / pixelsPerMillimetre }));
  }
  const raw = detected?.polygon;
  const percentPoints = Array.isArray(raw)
    ? raw.map(({ x, y }) => [x, y])
    : String(raw || "").trim().split(/\s+/).map((point) => point.split(",").map(Number));
  if (!canvas || percentPoints.length < 3 || percentPoints.some((point) => point.length !== 2 || !point.every(Number.isFinite))) return [];
  return percentPoints.map(([x, y]) => ({
    x: x / 100 * canvas.width / pixelsPerMillimetre,
    y: y / 100 * canvas.height / pixelsPerMillimetre,
  }));
}
