import { furniturePolygon } from "./plan-geometry.js";
import { fixtureFootprint } from "./furniture-workflow.js";
import { polygonDistance, polygonSegments, segmentDistance } from "./plan-polygon.js";

export function calculateClearance({ item, room, walls = [], fixtures = [], furniture = [] }) {
  const polygon = furniturePolygon(item);
  const roomPolygon = room?.polygon || room?.geometry?.points || [];
  const barriers = [
    ...polygonSegments(roomPolygon).map(([a, b]) => ({ a, b, offset: 0 })),
    ...walls.map((wall) => ({
      a: wall.a || wall.geometry?.a,
      b: wall.b || wall.geometry?.b,
      offset: Math.max(0, Number(wall.thickness ?? wall.geometry?.thickness) || 0) / 2,
    })).filter(({ a, b }) => a && b),
  ];
  const distances = barriers.flatMap(({ a, b, offset }) => polygonSegments(polygon)
    .map(([c, d]) => Math.max(0, segmentDistance(a, b, c, d) - offset)));
  fixtures.map(fixtureFootprint).filter((points) => points.length >= 3).forEach((points) => distances.push(polygonDistance(polygon, points)));
  furniture.filter((other) => other.id !== item.id).forEach((other) => distances.push(polygonDistance(polygon, furniturePolygon(other))));
  const minimumMillimetres = distances.length ? Math.min(...distances) : Infinity;
  return { minimumMillimetres, blocked: minimumMillimetres <= 0, polygon };
}
