const TWO_DEGREES = 2 * Math.PI / 180;

function angle({ a, b }) {
  return Math.atan2(b.y - a.y, b.x - a.x);
}

function angleDifference(left, right) {
  const raw = Math.abs(angle(left) - angle(right)) % Math.PI;
  return Math.min(raw, Math.PI - raw);
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function closestEndpointPair(left, right) {
  const pairs = [
    ["a", "a"], ["a", "b"], ["b", "a"], ["b", "b"],
  ];
  return pairs.reduce((closest, keys) => {
    const gap = distance(left[keys[0]], right[keys[1]]);
    return gap < closest.gap ? { keys, gap } : closest;
  }, { keys: null, gap: Number.POSITIVE_INFINITY });
}

function mergeEndpoints(left, right, joinedKeys) {
  const endpoints = [left.a, left.b, right.a, right.b];
  const remaining = endpoints.filter((_, index) => !(
    (index === 0 && joinedKeys[0] === "a")
    || (index === 1 && joinedKeys[0] === "b")
    || (index === 2 && joinedKeys[1] === "a")
    || (index === 3 && joinedKeys[1] === "b")
  ));
  return { a: { ...remaining[0] }, b: { ...remaining[1] } };
}

function comparePoints(left, right) {
  return left.x - right.x || left.y - right.y;
}

function normaliseSegment(segment) {
  const copy = structuredClone(segment);
  return comparePoints(copy.a, copy.b) <= 0 ? copy : { ...copy, a: copy.b, b: copy.a };
}

function compareSegments(left, right) {
  return comparePoints(left.a, right.a) || comparePoints(left.b, right.b);
}

export function mergeCollinearSegments(segments, tolerance = 8) {
  const merged = segments.map(normaliseSegment).sort(compareSegments);
  let changed = true;
  while (changed) {
    changed = false;
    for (let leftIndex = 0; leftIndex < merged.length && !changed; leftIndex += 1) {
      for (let rightIndex = leftIndex + 1; rightIndex < merged.length; rightIndex += 1) {
        const left = merged[leftIndex];
        const right = merged[rightIndex];
        const closest = closestEndpointPair(left, right);
        if (angleDifference(left, right) > TWO_DEGREES || closest.gap > tolerance) continue;
        merged[leftIndex] = normaliseSegment(mergeEndpoints(left, right, closest.keys));
        merged.splice(rightIndex, 1);
        merged.sort(compareSegments);
        changed = true;
        break;
      }
    }
  }
  return merged;
}

function midpoint(segment) {
  return { x: (segment.a.x + segment.b.x) / 2, y: (segment.a.y + segment.b.y) / 2 };
}

function segmentLength(segment) {
  return distance(segment.a, segment.b);
}

function pointToLineDistance(point, segment) {
  const length = segmentLength(segment);
  if (length === 0) return distance(point, segment.a);
  return Math.abs(
    (segment.b.y - segment.a.y) * point.x
    - (segment.b.x - segment.a.x) * point.y
    + segment.b.x * segment.a.y
    - segment.b.y * segment.a.x
  ) / length;
}

function pointToSegmentDistance(point, segment) {
  const dx = segment.b.x - segment.a.x;
  const dy = segment.b.y - segment.a.y;
  const squaredLength = dx * dx + dy * dy;
  if (squaredLength === 0) return distance(point, segment.a);
  const projection = Math.max(0, Math.min(1,
    ((point.x - segment.a.x) * dx + (point.y - segment.a.y) * dy) / squaredLength,
  ));
  return distance(point, { x: segment.a.x + projection * dx, y: segment.a.y + projection * dy });
}

function projectedOverlap(left, right) {
  const length = segmentLength(left);
  if (length === 0) return 0;
  const ux = (left.b.x - left.a.x) / length;
  const uy = (left.b.y - left.a.y) / length;
  const projections = [right.a, right.b].map((point) => (point.x - left.a.x) * ux + (point.y - left.a.y) * uy).sort((a, b) => a - b);
  return Math.max(0, Math.min(length, projections[1]) - Math.max(0, projections[0]));
}

function orientLike(segment, reference) {
  const same = distance(reference.a, segment.a) + distance(reference.b, segment.b);
  const reversed = distance(reference.a, segment.b) + distance(reference.b, segment.a);
  return same <= reversed ? segment : { ...segment, a: segment.b, b: segment.a };
}

function pairWallLines(segments, maximumSeparation = 30) {
  const used = new Set();
  const walls = [];
  segments.forEach((line, index) => {
    if (used.has(index)) return;
    let pairIndex = -1;
    let pairDistance = Number.POSITIVE_INFINITY;
    segments.forEach((candidate, candidateIndex) => {
      if (candidateIndex === index || used.has(candidateIndex)) return;
      const separation = pointToLineDistance(midpoint(candidate), line);
      const overlap = projectedOverlap(line, candidate);
      if (angleDifference(line, candidate) <= TWO_DEGREES
        && separation > 0
        && separation <= maximumSeparation
        && overlap >= Math.min(segmentLength(line), segmentLength(candidate)) * 0.5
        && separation < pairDistance) {
        pairIndex = candidateIndex;
        pairDistance = separation;
      }
    });
    used.add(index);
    if (pairIndex === -1) {
      walls.push({ line, thicknessPixels: null, paired: false });
      return;
    }
    used.add(pairIndex);
    const pair = orientLike(segments[pairIndex], line);
    walls.push({
      line: {
        a: { x: (line.a.x + pair.a.x) / 2, y: (line.a.y + pair.a.y) / 2 },
        b: { x: (line.b.x + pair.b.x) / 2, y: (line.b.y + pair.b.y) / 2 },
      },
      thicknessPixels: pairDistance,
      paired: true,
    });
  });
  return walls;
}

function normaliseBounds(bounds) {
  if (!bounds) return null;
  if ([bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite)) return bounds;
  if ([bounds.left, bounds.top, bounds.right, bounds.bottom].every(Number.isFinite)) {
    return { x: bounds.left, y: bounds.top, width: bounds.right - bounds.left, height: bounds.bottom - bounds.top };
  }
  return null;
}

export function buildVectorCandidates({ segments = [], labels = [], sourceTransform }) {
  const { originX = 0, originY = 0, pixelsPerMillimetre } = sourceTransform || {};
  if (!Number.isFinite(pixelsPerMillimetre) || pixelsPerMillimetre <= 0) throw new Error("sourceTransform requires a positive pixelsPerMillimetre");
  const toMm = ({ x, y }) => ({
    x: (x - originX) / pixelsPerMillimetre,
    y: (y - originY) / pixelsPerMillimetre,
  });
  const walls = pairWallLines(mergeCollinearSegments(segments)).map(({ line, thicknessPixels, paired }, index) => ({
    id: `wall-${index + 1}`,
    type: "wall",
    geometry: {
      a: toMm(line.a),
      b: toMm(line.b),
      thickness: thicknessPixels === null ? 90 : thicknessPixels / pixelsPerMillimetre,
    },
    confidence: paired ? "high" : "medium",
    confirmed: false,
  }));

  const counts = { door: 0, window: 0, fixture: 0 };
  const labelled = labels.flatMap((item) => {
    const text = String(item.text || "");
    const bounds = normaliseBounds(item.bounds || item.rectangle);
    const type = /door/i.test(text) ? "door" : /window/i.test(text) ? "window" : /robe|island|air\s*con/i.test(text) || bounds ? "fixture" : null;
    const pixelCentre = item.centre || (bounds ? {
      x: bounds.x + bounds.width / 2,
      y: bounds.y + bounds.height / 2,
    } : null);
    if (!type || !pixelCentre) return [];
    counts[type] += 1;
    const centre = toMm(pixelCentre);
    const geometry = { centre, label: text };
    if (type === "door" || type === "window") {
      const nearest = walls.reduce((best, wall) => {
        const separation = pointToSegmentDistance(centre, wall.geometry);
        return separation < best.separation ? { id: wall.id, separation } : best;
      }, { id: null, separation: Number.POSITIVE_INFINITY });
      geometry.wallId = nearest.id;
    } else {
      if (bounds) geometry.bounds = {
        x: (bounds.x - originX) / pixelsPerMillimetre,
        y: (bounds.y - originY) / pixelsPerMillimetre,
        width: bounds.width / pixelsPerMillimetre,
        height: bounds.height / pixelsPerMillimetre,
      };
    }
    return [{ id: `${type}-${counts[type]}`, type, geometry, confidence: "low", confirmed: false }];
  });
  return [...walls, ...labelled];
}
