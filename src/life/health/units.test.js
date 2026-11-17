import assert from "node:assert/strict";
import test from "node:test";
import { canonicalMeasurement, displayMeasurement, measurementUnit } from "./units.js";

test("imperial body conversions use explicit factors and preserve unchanged canonical values", () => {
  assert.equal(displayMeasurement(80, "weightKg", "imperial"), 176.37);
  assert.equal(displayMeasurement(180, "heightCm", "imperial"), 70.87);
  assert.equal(canonicalMeasurement("176.37", "weightKg", "imperial", 80), 80);
  assert.equal(canonicalMeasurement("70.87", "heightCm", "imperial", 180), 180);
  assert.equal(canonicalMeasurement("100", "weightKg", "imperial"), 45.36);
  assert.equal(canonicalMeasurement("70", "heightCm", "imperial"), 177.8);
  assert.equal(canonicalMeasurement("80.123", "weightKg", "metric"), 80.123);
  assert.equal(canonicalMeasurement("", "weightKg", "imperial"), null);
  assert.equal(measurementUnit("cm", "imperial"), "in");
});
