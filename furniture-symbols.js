const CATEGORY_KIND = Object.freeze({
  Sofa: "sofa",
  "Accent Chair": "chair",
  Bed: "bed",
  "Dining Table": "table",
  "Coffee Table": "table",
  Desk: "desk",
});

const SYMBOL_BODY = Object.freeze({
  sofa:
    '<rect x="2" y="8" width="96" height="84" rx="8"/><line x1="33" y1="10" x2="33" y2="90"/><line x1="66" y1="10" x2="66" y2="90"/><rect x="5" y="12" width="90" height="12" rx="5"/>',
  chair:
    '<rect x="12" y="12" width="76" height="76" rx="12"/><path d="M18 28 Q50 12 82 28"/><line x1="18" y1="72" x2="82" y2="72"/>',
  bed:
    '<rect x="2" y="2" width="96" height="96" rx="4"/><rect x="9" y="8" width="36" height="22" rx="5"/><rect x="55" y="8" width="36" height="22" rx="5"/><line x1="5" y1="36" x2="95" y2="36"/>',
  table:
    '<ellipse cx="50" cy="50" rx="46" ry="46"/><ellipse cx="50" cy="50" rx="5" ry="5"/>',
  desk:
    '<rect x="3" y="12" width="94" height="76" rx="5"/><line x1="12" y1="72" x2="88" y2="72"/><rect x="68" y="20" width="20" height="34" rx="2"/>',
  generic: '<rect x="3" y="3" width="94" height="94" rx="6"/>',
});

const escapeXml = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

export const symbolKindForCategory = (category) =>
  CATEGORY_KIND[category] || "generic";

export function renderFurnitureSymbol({ product, item, selected = false }) {
  const kind = symbolKindForCategory(product.category);
  const cx = item.cx ?? 0;
  const cy = item.cy ?? 0;
  const rotation = item.rotation ?? 0;
  const label = String(product.name || "Furniture")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .join(" ");

  return `<g data-furniture-id="${escapeXml(item.id)}" data-symbol-kind="${kind}" class="furniture-symbol${selected ? " selected" : ""}" transform="translate(${cx} ${cy}) rotate(${rotation})"><svg x="${-item.width / 2}" y="${-item.depth / 2}" width="${item.width}" height="${item.depth}" viewBox="0 0 100 100" preserveAspectRatio="none">${SYMBOL_BODY[kind]}</svg></g><g class="furniture-label" transform="translate(${cx} ${cy + item.depth / 2 + 140})"><text text-anchor="middle">${escapeXml(label)} · ${item.width} × ${item.depth} mm</text></g>`;
}
