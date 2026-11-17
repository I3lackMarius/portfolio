const centimeters = new Set(["heightCm", "waistCm", "hipsCm", "chestCm", "armCm", "thighCm"]);
const round = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

const factor = (field, units) => {
  if (units !== "imperial") return 1;
  if (field === "weightKg") return 0.45359237;
  if (centimeters.has(field)) return 2.54;
  return 1;
};

export const displayMeasurement = (value, field, units) =>
  value == null || value === "" ? "" : round(Number(value) / factor(field, units));

export const canonicalMeasurement = (value, field, units, original = null) => {
  if (value == null || value === "") return null;
  const numeric = Number(value);
  if (original != null && numeric === displayMeasurement(original, field, units)) return original;
  const conversion = factor(field, units);
  return conversion === 1 ? numeric : round(numeric * conversion);
};

export const measurementLabel = (label, units) => units === "imperial"
  ? label.replace("(kg)", "(lb)").replace("(cm)", "(in)")
  : label;

export const measurementUnit = (unit, units) => units === "imperial"
  ? ({ kg: "lb", cm: "in" }[unit] ?? unit)
  : unit;
