import { assertJournalDate, assertJournalTimeZone } from '../../journal/domain/journal.js';

export const BODY_LIMITS = Object.freeze({
  weightKg: [1, 500],
  heightCm: [30, 260],
  waistCm: [1, 300],
  hipsCm: [1, 300],
  chestCm: [1, 300],
  armCm: [1, 150],
  thighCm: [1, 200],
  bodyFatPercent: [0, 100],
  restingHeartRate: [20, 250],
});

export const PERSONAL_GOAL_UNITS = Object.freeze({
  weightKg: 'kg',
  waistCm: 'cm',
  hipsCm: 'cm',
  chestCm: 'cm',
  armCm: 'cm',
  thighCm: 'cm',
  bodyFatPercent: '%',
  workoutFrequency: 'sessions/week',
});

const assertKeys = (input, keys) => {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some((key) => !keys.includes(key))) {
    throw new TypeError('Invalid Health fields.');
  }
};

const number = (value, min, max, field, integer = false) => {
  if (value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) ||
      value < min || value > max ||
      (integer && !Number.isSafeInteger(value)) ||
      (!integer && Math.abs(value * 100 - Math.round(value * 100)) > 1e-8)) {
    throw new TypeError(`${field} is invalid.`);
  }
  return value;
};

const text = (value, field, max = 5000) => {
  if (typeof value !== 'string' || value.length > max) {
    throw new TypeError(`${field} is invalid.`);
  }
  return value;
};

export const validateProfile = (input) => {
  assertKeys(input, ['timezone', 'units', 'heightCm', 'notes']);
  const result = {};
  if (Object.hasOwn(input, 'timezone')) result.timezone = assertJournalTimeZone(input.timezone);
  if (Object.hasOwn(input, 'units')) {
    if (!['metric', 'imperial'].includes(input.units)) throw new TypeError('Invalid units.');
    result.units = input.units;
  }
  if (Object.hasOwn(input, 'heightCm')) {
    result.heightCm = number(input.heightCm, ...BODY_LIMITS.heightCm, 'heightCm');
  }
  if (Object.hasOwn(input, 'notes')) result.notes = text(input.notes, 'notes');
  return result;
};

export const validateMeasurement = (input, { partial = false } = {}) => {
  assertKeys(input, ['date', 'recordedAt', 'notes', ...Object.keys(BODY_LIMITS)]);
  const result = {};
  if (Object.hasOwn(input, 'date')) result.date = assertJournalDate(input.date, 'date');
  else if (!partial) throw new TypeError('date is required.');
  if (Object.hasOwn(input, 'recordedAt')) {
    if (typeof input.recordedAt !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(input.recordedAt) ||
        Number.isNaN(Date.parse(input.recordedAt))) {
      throw new TypeError('recordedAt must be an ISO timestamp with an offset.');
    }
    assertJournalDate(input.recordedAt.slice(0, 10), 'recordedAt');
    result.recordedAt = new Date(input.recordedAt);
  } else if (!partial) {
    throw new TypeError('recordedAt is required.');
  }
  for (const [field, [min, max]] of Object.entries(BODY_LIMITS)) {
    if (Object.hasOwn(input, field)) {
      result[field] = number(input[field], min, max, field, field === 'restingHeartRate');
    }
  }
  if (Object.hasOwn(input, 'notes')) result.notes = text(input.notes, 'notes');
  return result;
};

export const assertMeasurementHasData = (measurement) => {
  if (!Object.keys(BODY_LIMITS).some((field) => measurement[field] != null)) {
    throw new TypeError('At least one measurement is required.');
  }
};

export const validateGoal = (input, { partial = false } = {}) => {
  assertKeys(input, ['metric', 'target', 'startDate', 'targetDate', 'status']);
  const result = {};
  if (Object.hasOwn(input, 'metric')) {
    if (!Object.hasOwn(PERSONAL_GOAL_UNITS, input.metric)) throw new TypeError('Invalid goal metric.');
    result.metric = input.metric;
  } else if (!partial) {
    throw new TypeError('metric is required.');
  }
  if (Object.hasOwn(input, 'target')) {
    result.target = number(input.target, 0, 500, 'target');
    if (result.target === null) throw new TypeError('target is required.');
  } else if (!partial) {
    throw new TypeError('target is required.');
  }
  if (Object.hasOwn(input, 'startDate')) result.startDate = assertJournalDate(input.startDate, 'startDate');
  else if (!partial) throw new TypeError('startDate is required.');
  if (Object.hasOwn(input, 'targetDate')) {
    result.targetDate = input.targetDate === null ? null : assertJournalDate(input.targetDate, 'targetDate');
  }
  if (Object.hasOwn(input, 'status')) {
    if (!['active', 'completed', 'archived'].includes(input.status)) throw new TypeError('Invalid goal status.');
    result.status = input.status;
  }
  return result;
};

export const assertGoalConsistency = (goal) => {
  if (goal.targetDate && goal.targetDate < goal.startDate) throw new TypeError('Invalid goal dates.');
  if (goal.metric === 'workoutFrequency') {
    number(goal.target, 0, 21, 'target', true);
  } else {
    const [min, max] = BODY_LIMITS[goal.metric];
    number(goal.target, min, max, 'target');
  }
};

export const calculateBmi = (weightKg, heightCm) => {
  if (typeof weightKg !== 'number' || !Number.isFinite(weightKg) || weightKg <= 0 ||
      typeof heightCm !== 'number' || !Number.isFinite(heightCm) || heightCm <= 0) return null;
  return Math.round((weightKg / (heightCm / 100) ** 2) * 100) / 100;
};
