export function furniturePolygon({ cx, cy, width, depth, rotation = 0 }) {
  const radians = rotation * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);

  return [
    [-width / 2, -depth / 2],
    [width / 2, -depth / 2],
    [width / 2, depth / 2],
    [-width / 2, depth / 2],
  ].map(([x, y]) => ({
    x: cx + x * cos - y * sin,
    y: cy + x * sin + y * cos,
  }));
}

function axes(polygon) {
  return polygon.map((point, index) => {
    const next = polygon[(index + 1) % polygon.length];
    const dx = next.x - point.x;
    const dy = next.y - point.y;
    const length = Math.hypot(dx, dy) || 1;
    return { x: -dy / length, y: dx / length };
  });
}

function projection(polygon, axis) {
  const values = polygon.map((point) => point.x * axis.x + point.y * axis.y);
  return { min: Math.min(...values), max: Math.max(...values) };
}

export function polygonsIntersect(a, b) {
  return [...axes(a), ...axes(b)].every((axis) => {
    const pa = projection(a, axis);
    const pb = projection(b, axis);
    return pa.max >= pb.min && pb.max >= pa.min;
  });
}

const EPSILON = 1e-7;

function cross(a, b) {
  return a.x * b.y - a.y * b.x;
}

function pointOnSegment(point, a, b) {
  const segment = { x: b.x - a.x, y: b.y - a.y };
  const offset = { x: point.x - a.x, y: point.y - a.y };
  const length = Math.hypot(segment.x, segment.y);

  return Math.abs(cross(segment, offset)) <= EPSILON * Math.max(1, length)
    && point.x >= Math.min(a.x, b.x) - EPSILON
    && point.x <= Math.max(a.x, b.x) + EPSILON
    && point.y >= Math.min(a.y, b.y) - EPSILON
    && point.y <= Math.max(a.y, b.y) + EPSILON;
}

function pointInsideOrOnBoundary(point, polygon) {
  let inside = false;

  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (pointOnSegment(point, a, b)) return true;
    if (
      (a.y > point.y) !== (b.y > point.y)
      && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }

  return inside;
}

function segmentBoundaryParameters(a, b, c, d) {
  const segment = { x: b.x - a.x, y: b.y - a.y };
  const boundary = { x: d.x - c.x, y: d.y - c.y };
  const offset = { x: c.x - a.x, y: c.y - a.y };
  const denominator = cross(segment, boundary);
  const tolerance = EPSILON * Math.max(
    1,
    Math.hypot(segment.x, segment.y) * Math.hypot(boundary.x, boundary.y),
  );

  if (Math.abs(denominator) <= tolerance) {
    if (Math.abs(cross(offset, segment)) > tolerance) return [];
    const lengthSquared = segment.x * segment.x + segment.y * segment.y;
    if (lengthSquared <= EPSILON) return [];
    const start = (offset.x * segment.x + offset.y * segment.y) / lengthSquared;
    const end = start
      + (boundary.x * segment.x + boundary.y * segment.y) / lengthSquared;
    const overlapStart = Math.max(0, Math.min(start, end));
    const overlapEnd = Math.min(1, Math.max(start, end));
    return overlapStart <= overlapEnd + EPSILON
      ? [overlapStart, overlapEnd]
      : [];
  }

  const t = cross(offset, boundary) / denominator;
  const u = cross(offset, segment) / denominator;
  return t >= -EPSILON && t <= 1 + EPSILON && u >= -EPSILON && u <= 1 + EPSILON
    ? [Math.max(0, Math.min(1, t))]
    : [];
}

function segmentInsidePolygon(a, b, polygon) {
  const parameters = [0, 1];
  for (let i = 0; i < polygon.length; i++) {
    parameters.push(...segmentBoundaryParameters(
      a,
      b,
      polygon[i],
      polygon[(i + 1) % polygon.length],
    ));
  }

  const sorted = [...new Set(parameters.map((value) => value.toFixed(12)))]
    .map(Number)
    .sort((left, right) => left - right);
  return sorted.slice(1).every((end, index) => {
    const start = sorted[index];
    if (end - start <= EPSILON) return true;
    const t = (start + end) / 2;
    return pointInsideOrOnBoundary({
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
    }, polygon);
  });
}

export function polygonInside(inner, outer) {
  return inner.every((point) => pointInsideOrOnBoundary(point, outer))
    && inner.every((point, index) => segmentInsidePolygon(
      point,
      inner[(index + 1) % inner.length],
      outer,
    ));
}

function pointSegmentDistance(point, { a, b }) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1,
    ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1),
  ));

  return Math.hypot(
    point.x - (a.x + t * dx),
    point.y - (a.y + t * dy),
  );
}

export function nearestSegmentDistance(polygon, wall) {
  return Math.min(...polygon.map((point) => pointSegmentDistance(point, wall)));
}

export function polygonInteriorPoint(polygon) {
  if (!Array.isArray(polygon) || polygon.length < 3) throw new Error("Room polygon requires at least three points");
  const xs = polygon.map((point) => point.x);
  const ys = polygon.map((point) => point.y);
  const bounds = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  let best = null;
  for (let row = 1; row < 25; row++) {
    for (let column = 1; column < 25; column++) {
      const point = {
        x: bounds.minX + (bounds.maxX - bounds.minX) * column / 25,
        y: bounds.minY + (bounds.maxY - bounds.minY) * row / 25,
      };
      if (!pointInsideOrOnBoundary(point, polygon)) continue;
      const clearance = Math.min(...polygon.map((start, index) => pointSegmentDistance(point, {
        a: start, b: polygon[(index + 1) % polygon.length],
      })));
      if (!best || clearance > best.clearance) best = { ...point, clearance };
    }
  }
  if (!best) throw new Error("Room polygon has no usable interior");
  return { x: best.x, y: best.y };
}
