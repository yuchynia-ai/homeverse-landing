import { furniturePolygon } from "./plan-geometry.js";
import { polygonsIntersectGeneral } from "./plan-polygon.js";

const FIXTURE_SIZE_MM = Object.freeze({
  bath: { width: 900, depth: 1800 },
  bathtub: { width: 900, depth: 1800 },
  island: { width: 1200, depth: 2400 },
  robe: { width: 600, depth: 1200 },
  shower: { width: 1000, depth: 1000 },
  toilet: { width: 700, depth: 1000 },
  vanity: { width: 600, depth: 1000 },
  fixture: { width: 600, depth: 600 },
});

export function rotateItemKeepingCentre(item, angle) {
  const numericAngle = Number(angle);
  if (!item || !Number.isFinite(numericAngle)) return item;
  return { ...item, rotation: ((numericAngle % 360) + 360) % 360 };
}

export function mirrorLegacyFromV2(item, legacy, canvas) {
  const w = item.width * canvas.scale / canvas.width * 100;
  const h = item.depth * canvas.scale / canvas.height * 100;
  return {
    ...legacy,
    uid: item.id,
    productId: item.productId,
    room: item.roomId,
    x: item.cx * canvas.scale / canvas.width * 100 - w / 2,
    y: item.cy * canvas.scale / canvas.height * 100 - h / 2,
    w,
    h,
    rotation: item.rotation || 0,
  };
}

export function fixtureFootprint(fixture) {
  const points = fixture?.geometry?.points || fixture?.polygon || fixture?.points;
  if (Array.isArray(points) && points.length >= 3) return points;

  const bounds = fixture?.geometry?.bounds || fixture?.bounds;
  if (bounds) {
    const x = Number(bounds.x ?? bounds.left);
    const y = Number(bounds.y ?? bounds.top);
    const width = Number(bounds.width);
    const height = Number(bounds.height ?? bounds.depth);
    if ([x, y, width, height].every(Number.isFinite) && width > 0 && height > 0) return [
      { x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height },
    ];
  }

  const centre = fixture?.centre || fixture?.geometry?.centre;
  if (!centre || !Number.isFinite(centre.x) || !Number.isFinite(centre.y)) return [];
  const kind = String(fixture.type || fixture.label || "fixture").toLowerCase();
  const defaults = Object.entries(FIXTURE_SIZE_MM).find(([name]) => kind.includes(name))?.[1]
    || FIXTURE_SIZE_MM.fixture;
  const width = Number(fixture.width || fixture.geometry?.width) || defaults.width;
  const depth = Number(fixture.depth || fixture.geometry?.depth) || defaults.depth;
  return [
    { x: centre.x - width / 2, y: centre.y - depth / 2 },
    { x: centre.x + width / 2, y: centre.y - depth / 2 },
    { x: centre.x + width / 2, y: centre.y + depth / 2 },
    { x: centre.x - width / 2, y: centre.y + depth / 2 },
  ];
}

export function selectFurnitureSymbol(id, { select, scroll }) {
  if (!id) return;
  select?.(id);
  scroll?.(id);
}

export function fixtureCollisionIssues(item, fixtures) {
  const polygon = furniturePolygon(item);
  return fixtures.flatMap((fixture) => {
    const footprint = fixtureFootprint(fixture);
    if (footprint.length < 3 || !polygonsIntersectGeneral(polygon, footprint)) return [];
    return [`Overlaps ${fixture.label || fixture.type || "fixture"}`];
  });
}
