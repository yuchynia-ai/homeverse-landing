import { furniturePolygon, polygonsIntersect } from "./plan-geometry.js";
import { fixtureFootprint } from "./furniture-workflow.js";

const pointSegmentDistance = (point, a, b) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy);
};
const segments = (polygon) => polygon.map((point, index) => [point, polygon[(index + 1) % polygon.length]]);
const polygonDistance = (left, right) => {
  if (polygonsIntersect(left, right)) return 0;
  return Math.min(...segments(left).flatMap(([a, b]) => segments(right).flatMap(([c, d]) => [
    pointSegmentDistance(a, c, d), pointSegmentDistance(b, c, d),
    pointSegmentDistance(c, a, b), pointSegmentDistance(d, a, b),
  ])));
};

export function calculateClearance({ item, room, walls = [], fixtures = [], furniture = [] }) {
  const polygon = furniturePolygon(item);
  const roomPolygon = room?.polygon || room?.geometry?.points || [];
  const barriers = [
    ...segments(roomPolygon).map(([a, b]) => [a, b]),
    ...walls.map((wall) => [wall.a || wall.geometry?.a, wall.b || wall.geometry?.b]).filter(([a, b]) => a && b),
  ];
  const distances = barriers.flatMap(([a, b]) => polygon.map((point) => pointSegmentDistance(point, a, b)));
  fixtures.map(fixtureFootprint).filter((points) => points.length >= 3).forEach((points) => distances.push(polygonDistance(polygon, points)));
  furniture.filter((other) => other.id !== item.id).forEach((other) => distances.push(polygonDistance(polygon, furniturePolygon(other))));
  const minimumMillimetres = distances.length ? Math.min(...distances) : Infinity;
  return { minimumMillimetres, blocked: minimumMillimetres <= 0, polygon };
}
