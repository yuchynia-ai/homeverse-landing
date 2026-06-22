const UNIT_FACTORS = Object.freeze({ mm: 1, cm: 10, m: 1000 });

export function toMillimetres(value, unit) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0 || !Object.hasOwn(UNIT_FACTORS, unit)) throw new Error("Enter a positive length and explicit unit");
  return number * UNIT_FACTORS[unit];
}

export function calibrationFromReference({ pixelLength, value, unit }) {
  if (!Number.isFinite(pixelLength) || pixelLength < 40) throw new Error("Calibration line must be at least 40 pixels");
  const millimetres = toMillimetres(value, unit);
  if (millimetres < 300 || millimetres > 30000) throw new Error("Residential reference must be between 300mm and 30m");
  return { pixelLength, millimetres, unit, inputValue: Number(value), pixelsPerMillimetre: pixelLength / millimetres };
}

function differencePercent(a, b) {
  return Math.abs(a - b) / ((a + b) / 2) * 100;
}

export function validateCalibration({ primary, secondary = null, inferred = null }) {
  const comparison = secondary || inferred;
  if (!primary || !comparison) return { status: "blocked", pixelsPerMillimetre: primary?.pixelsPerMillimetre || null, errorPercent: null, reasons: ["Add a second known length"], evidence: "single-reference" };
  if (![primary, comparison].every(({ pixelsPerMillimetre }) => Number.isFinite(pixelsPerMillimetre) && pixelsPerMillimetre > 0)) {
    return { status: "blocked", pixelsPerMillimetre: null, errorPercent: null, reasons: ["Scale references must be finite positive values"], evidence: secondary ? "double-reference" : "inferred-reference" };
  }
  const errorPercent = differencePercent(primary.pixelsPerMillimetre, comparison.pixelsPerMillimetre);
  const status = errorPercent <= 8 ? "pass" : errorPercent <= 20 ? "warning" : "blocked";
  return {
    status,
    pixelsPerMillimetre: (primary.pixelsPerMillimetre + comparison.pixelsPerMillimetre) / 2,
    errorPercent,
    reasons: status === "pass" ? [] : [status === "warning" ? "Scale references differ; confirm the preview" : "Scale references conflict; re-enter the unit or endpoints"],
    evidence: secondary ? "double-reference" : "inferred-reference",
  };
}

export function resolveCalibration({ primary, secondary = null, inferred = null, warningConfirmed = false }) {
  const result = validateCalibration({ primary, secondary, inferred });
  return result.status === "warning" && warningConfirmed
    ? { ...result, status: "pass", warningConfirmed: true, reasons: [] }
    : { ...result, warningConfirmed: false };
}
