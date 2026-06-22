import { calculateClearance } from "./plan-clearance.js";

export function polygonArea(polygon) {
  if (!Array.isArray(polygon) || polygon.length < 3) return 0;
  return Math.abs(polygon.reduce((sum, point, index) => {
    const next = polygon[(index + 1) % polygon.length];
    return sum + point.x * next.y - next.x * point.y;
  }, 0)) / 2;
}

export function analyseRoomPlan({ room, furniture = [], walls = [], fixtures = [] }) {
  const roomPolygon = room?.polygon || room?.geometry?.points || [];
  const roomFurniture = furniture.filter((item) => !room?.id || item.roomId === room.id);
  const occupiedArea = roomFurniture.reduce((sum, item) => sum + item.width * item.depth, 0);
  const area = polygonArea(roomPolygon);
  const coverage = area > 0 ? occupiedArea / area * 100 : 0;
  const placementWarnings = roomFurniture.flatMap((item) => (item.issues || []).map((issue) => ({ itemId: item.id, issue })));
  const clearances = roomFurniture.map((item) => calculateClearance({
    item, room, walls, fixtures, furniture: roomFurniture,
  }).minimumMillimetres).filter(Number.isFinite);
  return {
    items: roomFurniture,
    coverage,
    placementWarnings,
    nearestClearance: clearances.length ? Math.max(0, Math.min(...clearances)) : null,
  };
}
