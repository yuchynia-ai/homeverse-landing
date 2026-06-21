import test from "node:test";
import assert from "node:assert/strict";
import { calibrationFromReference, toMillimetres, validateCalibration } from "../plan-calibration.js";

test("normalises explicit units", () => {
  assert.equal(toMillimetres(4200, "mm"), 4200);
  assert.equal(toMillimetres(420, "cm"), 4200);
  assert.equal(toMillimetres(4.2, "m"), 4200);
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

test("requires a second reference without independent inferred evidence", () => {
  const primary = calibrationFromReference({ pixelLength: 420, value: 4.2, unit: "m" });
  assert.equal(validateCalibration({ primary }).status, "blocked");
});
