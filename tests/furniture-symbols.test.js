import test from "node:test";
import assert from "node:assert/strict";
import {
  renderFurnitureSymbol,
  symbolKindForCategory,
} from "../furniture-symbols.js";

test("maps product categories to recognisable top views", () => {
  assert.equal(symbolKindForCategory("Sofa"), "sofa");
  assert.equal(symbolKindForCategory("Accent Chair"), "chair");
  assert.equal(symbolKindForCategory("Bed"), "bed");
  assert.equal(symbolKindForCategory("Dining Table"), "table");
  assert.equal(symbolKindForCategory("Coffee Table"), "table");
  assert.equal(symbolKindForCategory("Desk"), "desk");
  assert.equal(symbolKindForCategory("Bookcase"), "generic");
});

test("renders dimensions and no product image", () => {
  const html = renderFurnitureSymbol({
    product: { name: "Lawrence Modular Leather Sofa", category: "Sofa" },
    item: {
      id: "f1",
      width: 2800,
      depth: 1120,
      rotation: 45,
    },
    selected: true,
  });

  assert.match(html, /2800 × 1120 mm/);
  assert.match(html, /data-symbol-kind="sofa"/);
  assert.match(html, /class="furniture-symbol selected"/);
  assert.doesNotMatch(html, /<image|<img/);
});

test("rotates the symbol around its centre but keeps its label unrotated", () => {
  const html = renderFurnitureSymbol({
    product: { name: "Oslo Dining Table", category: "Dining Table" },
    item: {
      id: "table-1",
      cx: 4200,
      cy: 2600,
      width: 1800,
      depth: 900,
      rotation: 90,
    },
  });

  assert.match(
    html,
    /data-furniture-id="table-1"[^>]*transform="translate\(4200 2600\) rotate\(90\)"/,
  );
  assert.match(
    html,
    /<svg x="-900" y="-450" width="1800" height="900" viewBox="0 0 100 100"/,
  );
  assert.match(
    html,
    /<g class="furniture-label" transform="translate\(4200 3190\)">/,
  );
  assert.doesNotMatch(html, /furniture-label[^>]*rotate/);
});

test("renders category-specific drawing primitives", () => {
  const render = (category) =>
    renderFurnitureSymbol({
      product: { name: category, category },
      item: {
        id: category,
        cx: 0,
        cy: 0,
        width: 1000,
        depth: 1000,
        rotation: 0,
      },
    });

  assert.match(render("Sofa"), /<line /);
  assert.match(render("Accent Chair"), /<path /);
  assert.match(render("Bed"), /<rect x="9" y="8"/);
  assert.match(render("Coffee Table"), /<ellipse /);
  assert.match(render("Desk"), /<line /);
  assert.match(render("Bookcase"), /<rect x="3" y="3"/);
});
