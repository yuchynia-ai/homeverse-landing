import { furniturePolygon } from "./plan-geometry.js";
import { fixtureFootprint } from "./furniture-workflow.js";

const pointSegmentDistance = (point, a, b) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy);
};
const segments = (polygon) => polygon.map((point, index) => [point, polygon[(index + 1) % polygon.length]]);
const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const onSegment = (point, a, b) => Math.abs(cross(a, b, point)) < 1e-9
  && point.x >= Math.min(a.x, b.x) - 1e-9 && point.x <= Math.max(a.x, b.x) + 1e-9
  && point.y >= Math.min(a.y, b.y) - 1e-9 && point.y <= Math.max(a.y, b.y) + 1e-9;
const segmentsIntersect = (a, b, c, d) => {
  const abC = cross(a, b, c), abD = cross(a, b, d), cdA = cross(c, d, a), cdB = cross(c, d, b);
  return (abC * abD < 0 && cdA * cdB < 0)
    || onSegment(c, a, b) || onSegment(d, a, b) || onSegment(a, c, d) || onSegment(b, c, d);
};
export const segmentDistance = (a, b, c, d) => segmentsIntersect(a, b, c, d) ? 0 : Math.min(
  pointSegmentDistance(a, c, d), pointSegmentDistance(b, c, d),
  pointSegmentDistance(c, a, b), pointSegmentDistance(d, a, b),
);
const polygonDistance = (left, right) => {
  const edgeDistance = Math.min(...segments(left).flatMap(([a, b]) => segments(right).map(([c, d]) => segmentDistance(a, b, c, d))));
  if (edgeDistance === 0 || pointInPolygon(left[0], right) || pointInPolygon(right[0], left)) return 0;
  return edgeDistance;
};

const pointInPolygon = (point, polygon) => {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
    const a = polygon[index], b = polygon[previous];
    if ((a.y > point.y) !== (b.y > point.y)
      && point.x < (b.x - a.x) * (point.y - a.y) / ((b.y - a.y) || 1e-9) + a.x) inside = !inside;
  }
  return inside;
};

export function calculateClearance({ item, room, walls = [], fixtures = [], furniture = [] }) {
  const polygon = furniturePolygon(item);
  const roomPolygon = room?.polygon || room?.geometry?.points || [];
  const barriers = [
    ...segments(roomPolygon).map(([a, b]) => ({ a, b, offset: 0 })),
    ...walls.map((wall) => ({
      a: wall.a || wall.geometry?.a,
      b: wall.b || wall.geometry?.b,
      offset: Math.max(0, Number(wall.thickness ?? wall.geometry?.thickness) || 0) / 2,
    })).filter(({ a, b }) => a && b),
  ];
  const distances = barriers.flatMap(({ a, b, offset }) => segments(polygon)
    .map(([c, d]) => Math.max(0, segmentDistance(a, b, c, d) - offset)));
  fixtures.map(fixtureFootprint).filter((points) => points.length >= 3).forEach((points) => distances.push(polygonDistance(polygon, points)));
  furniture.filter((other) => other.id !== item.id).forEach((other) => distances.push(polygonDistance(polygon, furniturePolygon(other))));
  const minimumMillimetres = distances.length ? Math.min(...distances) : Infinity;
  return { minimumMillimetres, blocked: minimumMillimetres <= 0, polygon };
}
