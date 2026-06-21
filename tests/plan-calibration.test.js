import test from "node:test";
import assert from "node:assert/strict";
import { calibrationFromReference, toMillimetres, validateCalibration } from "../plan-calibration.js";

test("normalises explicit units", () => {
  assert.equal(toMillimetres(4200, "mm"), 4200);
  assert.equal(toMillimetres(420, "cm"), 4200);
  assert.equal(toMillimetres(4.2, "m"), 4200);
});

test("rejects inherited object property names as units", () => {
  for (const unit of ["toString", "constructor", "__proto__"]) {
    assert.throws(() => toMillimetres(1, unit), /explicit unit/);
  }
});

test("blocks short and implausible references", () => {
  assert.throws(() => calibrationFromReference({ pixelLength: 39, value: 4.2, unit: "m" }), /40 pixels/);
  assert.throws(() => calibrationFromReference({ pixelLength: 200, value: 4200, unit: "m" }), /300mm and 30m/);
});

test("uses one scale and enforces the 8 and 20 percent thresholds", () => {
  const primary = calibrationFromReference({ pixelLength: 420, value: 4.2, unit: "m" });
  assert.equal(validateCalibration({ primary, secondary: { ...primary, pixelsPerMillimetre: 0.108 } }).status, "pass");
  assert.equal(validateCalibration({ primary, secondary: { ...primary, pixelsPerMillimetre: 0.115 } }).status, "warning");
  assert.equal(validateCalibration({ primary, secondary: { ...primary, pixelsPerMillimetre: 0.125 } }).status, "blocked");
});

test("includes the exact 8 and 20 percent boundaries", () => {
  const primary = { pixelsPerMillimetre: 0.1 };
  const atEightPercent = { pixelsPerMillimetre: 0.1 * 208 / 192 };
  const atTwentyPercent = { pixelsPerMillimetre: 0.1 * 220 / 180 };

  assert.equal(validateCalibration({ primary, secondary: atEightPercent }).status, "pass");
  assert.equal(validateCalibration({ primary, secondary: atTwentyPercent }).status, "warning");
});

test("blocks non-positive and non-finite scales", () => {
  const valid = { pixelsPerMillimetre: 0.1 };
  for (const pixelsPerMillimetre of [-1, 0, Number.NaN, Number.POSITIVE_INFINITY]) {
    const invalid = { pixelsPerMillimetre };
    assert.equal(validateCalibration({ primary: invalid, secondary: valid }).status, "blocked");
    assert.equal(validateCalibration({ primary: valid, secondary: invalid }).status, "blocked");
  }
});

test("requires a second reference without independent inferred evidence", () => {
  const primary = calibrationFromReference({ pixelLength: 420, value: 4.2, unit: "m" });
  assert.equal(validateCalibration({ primary }).status, "blocked");
});
