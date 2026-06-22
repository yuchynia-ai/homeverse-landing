export const PLAN_VERSION = 2;

const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const finitePoint = (point) => isRecord(point) && Number.isFinite(point.x) && Number.isFinite(point.y);
const finitePolygon = (points) => Array.isArray(points) && points.length >= 3 && points.every(finitePoint);
const validCandidateGeometry = (candidate) => {
  const geometry = candidate.geometry;
  if (!isRecord(geometry)) return false;
  if (candidate.type === "wall") return finitePoint(geometry.a) && finitePoint(geometry.b)
    && (geometry.thickness === undefined || Number.isFinite(geometry.thickness));
  if (["door", "window", "opening"].includes(candidate.type)) {
    return finitePoint(geometry.centre) || (finitePoint(geometry.a) && finitePoint(geometry.b));
  }
  if (candidate.type === "fixture") return finitePoint(geometry.centre)
    || finitePolygon(geometry.points || geometry.polygon);
  return false;
};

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
    editorReview: null,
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
    || ![model.calibration, model.sourceTransform, model.editorReview].every((value) => value === null || isRecord(value))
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

  if (model.editorReview) {
    const review = model.editorReview;
    if (!Array.isArray(review.candidates)
      || typeof review.reviewComplete !== "boolean"
      || !["vector", "source", "overlay"].includes(review.view)
      || !Number.isFinite(review.sourceOpacity)
      || review.sourceOpacity < 0 || review.sourceOpacity > 1
      || !review.candidates.every((candidate) => typeof candidate.id === "string"
        && typeof candidate.type === "string"
        && typeof candidate.confirmed === "boolean"
        && validCandidateGeometry(candidate))) throw new Error("Invalid editor review state");
  }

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
    const factors = { mm: 1, cm: 10, m: 1000 };
    const rawReferences = [model.calibration.primary, model.calibration.secondary || model.calibration.inferred];
    if (!model.sourceTransform) throw new Error("Valid source transform is required for restored calibration");
    const references = rawReferences.map((reference) => {
      if (!isRecord(reference) || !Object.hasOwn(factors, reference.unit)
        || !Number.isFinite(reference.pixelLength) || reference.pixelLength <= 0
        || !Number.isFinite(reference.millimetres) || reference.millimetres <= 0
        || !Number.isFinite(reference.inputValue) || reference.inputValue <= 0
        || Math.abs(reference.inputValue * factors[reference.unit] - reference.millimetres) > 1e-6) {
        throw new Error("Invalid calibration reference fields");
      }
      return { ...reference, pixelsPerMillimetre: reference.pixelLength / reference.millimetres };
    });
    const [left, right] = references.map((reference) => reference.pixelsPerMillimetre);
    const errorPercent = Math.abs(left - right) / ((left + right) / 2) * 100;
    if (errorPercent > 20 || (errorPercent > 8 && model.calibration.warningConfirmed !== true)) {
      throw new Error("Invalid restored calibration discrepancy");
    }
    const pixelsPerMillimetre = (left + right) / 2;
    const transformFields = ["sourceWidth", "sourceHeight", "analysisWidth", "analysisHeight", "viewBoxWidth", "viewBoxHeight"];
    if (!transformFields.every((field) => Number.isFinite(model.sourceTransform[field]) && model.sourceTransform[field] > 0)
      || typeof model.sourceTransform.preserveAspectRatio !== "string") {
      throw new Error("Invalid restored source transform");
    }
    model.calibration = {
      ...model.calibration, primary: references[0],
      ...(model.calibration.secondary ? { secondary: references[1] } : { inferred: references[1] }),
      pixelsPerMillimetre, errorPercent, status: "pass",
    };
    model.sourceTransform = { ...model.sourceTransform, pixelsPerMillimetre };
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
