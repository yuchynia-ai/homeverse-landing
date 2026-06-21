import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../planner.html", import.meta.url), "utf8");
const script = await readFile(new URL("../planner.js", import.meta.url), "utf8");
const css = await readFile(new URL("../planner.css", import.meta.url), "utf8");

test("planner exposes the room and whole-home photography board plus arbitrary rotation", () => {
  assert.match(html, /id="furniture-board"/);
  assert.match(html, /data-board-scope="room"/);
  assert.match(html, /data-board-scope="home"/);
  assert.match(html, /id="rotation-angle"/);
});

test("the SVG plan contains no HTML product photographs", () => {
  const plan = html.match(/<svg[^>]+id="plan-canvas"[\s\S]*?<\/svg>/)?.[0] || "";
  assert.ok(plan);
  assert.doesNotMatch(plan, /<img\b/i);
  assert.doesNotMatch(script, /<foreignObject[\s\S]*?<img\b/);
});

test("furniture uses shared SVG symbols and polygon geometry", () => {
  assert.match(script, /import\s*\{[^}]*renderFurnitureSymbol[^}]*\}\s*from\s*"\.\/furniture-symbols\.js"/s);
  assert.match(script, /import\s*\{[^}]*furniturePolygon[^}]*polygonInside[^}]*polygonsIntersect[^}]*\}\s*from\s*"\.\/plan-geometry\.js"/s);
  for (const name of ["addFurniture", "moveFurniture", "rotateFurniture", "renderFurnitureLayer", "renderFurnitureBoard"]) {
    assert.match(script, new RegExp(`function ${name}\\(`));
  }
  assert.match(script, /getScreenCTM\(\)\.inverse\(\)/);
});

test("pointerdown selection scrolls its board card before symbol re-rendering", () => {
  assert.match(script, /function scrollBoardCardIntoView\(id\)/);
  assert.match(script, /layer\.addEventListener\("pointerdown"[\s\S]*?selectFurnitureSymbol\([\s\S]*?scroll:\s*scrollBoardCardIntoView[\s\S]*?startDrag\(event, element\)/s);
});

test("furniture drawing primitives remain visible and photo cards stay outside the plan", () => {
  assert.match(css, /\.furniture-symbol[^{]*\{[^}]*stroke\s*:/s);
  assert.match(css, /\.furniture-symbol[\s\S]*?(?:line|path)[^{]*\{[^}]*stroke\s*:/s);
  assert.match(css, /\.furniture-photo-card/);
});
