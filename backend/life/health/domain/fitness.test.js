import assert from 'node:assert/strict';
import test from 'node:test';
import { cardioMetrics, summarizeSets, validateCardio, validateSet } from './fitness.js';

test('workout volume includes only completed known sets and preserves unknown data', () => {
  const set = (overrides) => validateSet({ kind: 'work', completed: true, reps: 10, weight: 20, unit: 'kg', ...overrides });
  assert.deepEqual(summarizeSets([set({}), set({ weight: 0, reps: 8 }), set({ completed: false })]), {
    sets: 2, reps: 18, repsComplete: true, volumeKg: 200, volumeComplete: true, maxWeightKg: 20,
  });
  const partial = summarizeSets([set({ weight: null }), set({ unit: 'lb', weight: 10, reps: 2 })]);
  assert.equal(partial.volumeKg, 9.0718);
  assert.equal(partial.volumeComplete, false);
  assert.equal(partial.maxWeightKg, 4.5359);
  assert.equal(summarizeSets([]).volumeKg, null);
  assert.equal(summarizeSets([set({ reps: null })]).reps, null);
  assert.equal(summarizeSets([set({ reps: null })]).repsComplete, false);
});

test('cardio metrics need duration and distance and calories need declared provenance', () => {
  const cardio = validateCardio({ activity: 'Run', durationSeconds: 1800, distanceMeters: 5000, calories: 300, calorieSource: 'declared' });
  assert.deepEqual(cardioMetrics(cardio), { speedKph: 10, paceSecondsPerKm: 360 });
  assert.deepEqual(cardioMetrics({ ...cardio, distanceMeters: null }), { speedKph: null, paceSecondsPerKm: null });
  assert.throws(() => validateCardio({ activity: 'Run', calories: 200 }), /source/);
});
