import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertGoalConsistency,
  assertMeasurementHasData,
  calculateBmi,
  validateGoal,
  validateMeasurement,
  validateProfile,
} from './health.js';

test('body measurements validate partial values, dates and explicit precision', () => {
  const measurement = validateMeasurement({
    date: '2025-03-08',
    recordedAt: '2025-03-08T12:00:00Z',
    weightKg: 80,
    heightCm: 180,
  });
  assertMeasurementHasData(measurement);
  assert.equal(calculateBmi(measurement.weightKg, measurement.heightCm), 24.69);
  assert.equal(calculateBmi(79, 180), 24.38);
  assert.equal(calculateBmi(79, null), null);
  assert.throws(() => assertMeasurementHasData({ notes: 'No measurements' }), TypeError);
  assert.throws(() => validateMeasurement({ date: '2025-02-30', recordedAt: '2025-03-01T00:00:00Z', weightKg: 80 }), TypeError);
  assert.throws(() => validateMeasurement({ date: '2025-03-01', recordedAt: '2025-02-30T00:00:00Z', weightKg: 80 }), TypeError);
  assert.throws(() => validateMeasurement({ date: '2025-03-01', recordedAt: '2025-03-01T00:00:00Z', weightKg: 80.123 }), TypeError);
  assert.throws(() => validateMeasurement({ weightKg: -1 }, { partial: true }), TypeError);
  assert.throws(() => validateMeasurement({ restingHeartRate: 60.5 }, { partial: true }), TypeError);
  assert.throws(() => validateProfile({ timezone: 'not/a-timezone' }), TypeError);
});

test('personal goals reject shared Journal targets and invalid ranges', () => {
  const goal = validateGoal({ metric: 'weightKg', target: 75, startDate: '2025-03-01' });
  assertGoalConsistency(goal);
  assert.throws(() => validateGoal({ metric: 'waterLiters', target: 2, startDate: '2025-03-01' }), TypeError);
  assert.throws(() => assertGoalConsistency({ ...goal, targetDate: '2025-02-28' }), TypeError);
  assert.throws(() => assertGoalConsistency({ ...goal, metric: 'workoutFrequency', target: 2.5 }), TypeError);
});
