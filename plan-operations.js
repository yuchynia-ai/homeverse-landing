import { removeFurniture, upsertFurniture, validatePlanModel } from "./plan-model.js";

export function mutateFurniture(model, action) {
  const validation = validatePlanModel(model);
  if (!validation.valid) return { ok: false, model, reasons: validation.reasons };
  if (action.type === "add") return { ok: true, model: upsertFurniture(model, action.item), reasons: [] };
  const current = model.furniture.find((item) => item.id === action.id);
  if (!current) return { ok: false, model, reasons: ["Furniture was not found"] };
  if (action.type === "move" && Number.isFinite(action.centre?.x) && Number.isFinite(action.centre?.y)) {
    return { ok: true, model: upsertFurniture(model, { ...current, cx: action.centre.x, cy: action.centre.y }), reasons: [] };
  }
  if (action.type === "rotate" && Number.isFinite(Number(action.angle))) {
    return { ok: true, model: upsertFurniture(model, { ...current, rotation: ((Number(action.angle) % 360) + 360) % 360 }), reasons: [] };
  }
  if (action.type === "remove") return { ok: true, model: removeFurniture(model, action.id), reasons: [] };
  return { ok: false, model, reasons: ["Invalid furniture mutation"] };
}

export function roomKeyForFurniture(model, furnitureId) {
  const item = model.furniture.find((candidate) => candidate.id === furnitureId);
  if (!item) return null;
  const room = model.rooms.find((candidate) => candidate.id === item.roomId);
  return room?.key || room?.id || null;
}

export function roomTargetForKey(model, roomKey) {
  const room = model.rooms.find((candidate) => candidate.key === roomKey || candidate.id === roomKey);
  return room ? { key: room.key || room.id, roomId: room.id } : null;
}
