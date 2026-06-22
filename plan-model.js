export const PLAN_VERSION = 2;

const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const finitePoint = (point) => isRecord(point) && Number.isFinite(point.x) && Number.isFinite(point.y);
const finitePolygon = (points) => Array.isArray(points) && points.length >= 3 && points.every(finitePoint);

function calibrationIsVerified(model) {
  const calibration = model.calibration;
  if (!calibration || calibration.status !== "pass") return false;
  const references = [calibration.primary, calibration.secondary || calibration.inferred];
  if (references.every(isRecord)) {
    const [left, right] = references.map((reference) => reference.pixelsPerMillimetre);
    if (![left, right].every((value) => Number.isFinite(value) && value > 0)) return false;
    const errorPercent = Math.abs(left - right) / ((left + right) / 2) * 100;
    if (errorPercent > 8 && !(errorPercent <= 20 && calibration.warningConfirmed === true)) return false;
    const recomputed = (left + right) / 2;
    if (Number.isFinite(calibration.pixelsPerMillimetre) && Math.abs(calibration.pixelsPerMillimetre - recomputed) > 1e-9) return false;
    if (model.sourceTransform) {
      const transformScale = model.sourceTransform.pixelsPerMillimetre;
      if (!Number.isFinite(transformScale) || transformScale <= 0 || Math.abs(transformScale - recomputed) > 1e-9) return false;
    }
  } else if (calibration.pixelsPerMillimetre !== undefined
    && (!Number.isFinite(calibration.pixelsPerMillimetre) || calibration.pixelsPerMillimetre <= 0)) return false;
  return true;
}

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

  if (!calibrationIsVerified(model)) {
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

  const validWalls = model.walls.every((wall) => typeof wall.id === "string"
    && finitePoint(wall.a || wall.geometry?.a)
    && finitePoint(wall.b || wall.geometry?.b)
    && (wall.thickness === undefined || Number.isFinite(wall.thickness)));
  if (!validWalls) throw new Error("Invalid wall geometry");
  const validRooms = model.rooms.every((room) => typeof room.id === "string"
    && finitePolygon(room.polygon || room.points || room.geometry?.points));
  if (!validRooms) throw new Error("Invalid room geometry");
  const validOpenings = model.openings.every((opening) => typeof opening.id === "string"
    && ((finitePoint(opening.a || opening.geometry?.a) && finitePoint(opening.b || opening.geometry?.b))
      || finitePoint(opening.centre || opening.geometry?.centre)));
  if (!validOpenings) throw new Error("Invalid opening geometry");
  const validFixtures = model.fixtures.every((fixture) => typeof fixture.id === "string"
    && (finitePoint(fixture.centre || fixture.geometry?.centre)
      || finitePolygon(fixture.polygon || fixture.points || fixture.geometry?.points)));
  if (!validFixtures) throw new Error("Invalid fixture geometry");

  if (model.calibration) {
    const references = [model.calibration.primary, model.calibration.secondary || model.calibration.inferred].filter(Boolean);
    if (references.some((reference) => !isRecord(reference)
      || !Number.isFinite(reference.pixelsPerMillimetre)
      || reference.pixelsPerMillimetre <= 0)) throw new Error("Invalid calibration geometry");
  }
  if (model.sourceTransform && (!Number.isFinite(model.sourceTransform.pixelsPerMillimetre)
    || model.sourceTransform.pixelsPerMillimetre <= 0
    || ![model.sourceTransform.originX ?? 0, model.sourceTransform.originY ?? 0].every(Number.isFinite))) {
    throw new Error("Invalid source transform");
  }
  if (model.calibration?.status === "pass") {
    if (!model.calibration.primary || !(model.calibration.secondary || model.calibration.inferred)
      || !calibrationIsVerified(model)) throw new Error("Invalid restored calibration");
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
