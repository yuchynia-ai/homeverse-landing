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

export function polygonInside(inner, outer) {
  return inner.every((point) => {
    let inside = false;

    for (let i = 0, j = outer.length - 1; i < outer.length; j = i++) {
      const a = outer[i];
      const b = outer[j];
      if (
        (a.y > point.y) !== (b.y > point.y)
        && point.x < (b.x - a.x) * (point.y - a.y) / ((b.y - a.y) || 1e-9) + a.x
      ) {
        inside = !inside;
      }
    }

    return inside;
  });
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
