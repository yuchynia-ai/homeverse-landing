export const polygonSegments = (polygon) => polygon.map((point, index) => [point, polygon[(index + 1) % polygon.length]]);

export function pointSegmentDistance(point, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy);
}

const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const onSegment = (point, a, b) => Math.abs(cross(a, b, point)) < 1e-9
  && point.x >= Math.min(a.x, b.x) - 1e-9 && point.x <= Math.max(a.x, b.x) + 1e-9
  && point.y >= Math.min(a.y, b.y) - 1e-9 && point.y <= Math.max(a.y, b.y) + 1e-9;

export function segmentsIntersect(a, b, c, d) {
  const abC = cross(a, b, c), abD = cross(a, b, d), cdA = cross(c, d, a), cdB = cross(c, d, b);
  return (abC * abD < 0 && cdA * cdB < 0)
    || onSegment(c, a, b) || onSegment(d, a, b) || onSegment(a, c, d) || onSegment(b, c, d);
}

export const segmentDistance = (a, b, c, d) => segmentsIntersect(a, b, c, d) ? 0 : Math.min(
  pointSegmentDistance(a, c, d), pointSegmentDistance(b, c, d),
  pointSegmentDistance(c, a, b), pointSegmentDistance(d, a, b),
);

export function pointInPolygon(point, polygon) {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
    const a = polygon[index], b = polygon[previous];
    if ((a.y > point.y) !== (b.y > point.y)
      && point.x < (b.x - a.x) * (point.y - a.y) / ((b.y - a.y) || 1e-9) + a.x) inside = !inside;
  }
  return inside;
}

export function polygonDistance(left, right) {
  if (left.length < 3 || right.length < 3) return Infinity;
  const edgeDistance = Math.min(...polygonSegments(left).flatMap(([a, b]) =>
    polygonSegments(right).map(([c, d]) => segmentDistance(a, b, c, d))));
  if (edgeDistance === 0 || pointInPolygon(left[0], right) || pointInPolygon(right[0], left)) return 0;
  return edgeDistance;
}

export const polygonsIntersectGeneral = (left, right) => polygonDistance(left, right) === 0;
