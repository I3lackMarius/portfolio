import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import test, { after, before } from 'node:test';
import { healthAnalyticsService } from './services/healthAnalyticsService.js';
import { healthFoundationService } from './services/healthFoundationService.js';
import { sharedMetricsService } from './services/sharedMetricsService.js';
import { fitnessService } from './services/fitnessService.js';
import { nutritionService } from './services/nutritionService.js';

let mongo;
const context = { tenantId: new mongoose.Types.ObjectId(), userId: new mongoose.Types.ObjectId() };

before(async () => {
  mongo = await MongoMemoryReplSet.create({
    binary: { version: '7.0.14' }, instance: { dbName: 'life2_analytics_test' }, replSet: { count: 1 },
  });
  await mongoose.connect(mongo.getUri());
}, { timeout: 180_000 });
after(async () => { await mongoose.disconnect(); await mongo?.stop(); }, { timeout: 30_000 });

test('analytics count only observed days and do not add Journal minutes to workout sessions', async () => {
  await sharedMetricsService.update(context, '2025-03-01', {
    version: 0, wellbeing: { sleepHours: 8, workoutMinutes: 60 },
  }, 'analytics-day-first');
  await sharedMetricsService.update(context, '2025-03-03', {
    version: 0, wellbeing: { sleepHours: 6 },
  }, 'analytics-day-third');
  await fitnessService.createSession(context, {
    date: '2025-03-01', timezone: 'Europe/Rome', type: 'strength', status: 'completed', durationMinutes: 60,
  }, 'analytics-workout-first');
  await fitnessService.createSession(context, {
    date: '2025-03-03', timezone: 'Europe/Rome', type: 'cardio', status: 'completed', durationMinutes: 45,
  }, 'analytics-workout-second');
  await healthFoundationService.createMeasurement(context, {
    date: '2025-03-01', recordedAt: '2025-03-01T08:00:00Z', weightKg: 80, notes: 'private note',
  }, 'analytics-weight-first');
  await healthFoundationService.createMeasurement(context, {
    date: '2025-03-03', recordedAt: '2025-03-03T08:00:00Z', weightKg: 78,
  }, 'analytics-weight-second');
  const food = await nutritionService.createFood(context, {
    name: 'Synthetic food', referenceQuantity: 100, unit: 'g', nutrients: { calories: 200 },
  }, 'analytics-food-first');
  await nutritionService.createMeal(context, {
    date: '2025-03-01', type: 'lunch', items: [{ kind: 'food', id: food.id, quantity: 150 }],
  }, 'analytics-meal-first');
  const report = await healthAnalyticsService.summarize(context, { from: '2025-03-01', to: '2025-03-03' });
  assert.deepEqual(report.shared.sleepHours, { value: 7, samples: 2 });
  assert.deepEqual(report.shared.workoutMinutes, { value: 60, samples: 1 });
  assert.equal(report.workouts.completedSessions, 2);
  assert.equal(report.workouts.totalMinutes, 105);
  assert.equal(report.body.changeKg, -2);
  assert.equal(report.body.meanWeight.value, 79);
  assert.equal(report.nutrition.averages.calories.value, 300);
  assert.equal(report.nutrition.averages.calories.samples, 1);
  assert.equal(report.nutrition.mealCount, 1);
  assert.equal(JSON.stringify(report).includes('private note'), false);
  const overview = await healthAnalyticsService.overview(context, { asOf: '2025-03-03' });
  assert.equal(overview.workout.completedSessions, 1);
  assert.equal(overview.workout.recent.length, 2);
  assert.equal(overview.shared.wellbeing.sleepHours, 6);
  assert.equal(JSON.stringify(overview).includes('private note'), false);
  const other = await healthAnalyticsService.summarize(
    { ...context, userId: new mongoose.Types.ObjectId() }, { from: '2025-03-01', to: '2025-03-03' },
  );
  assert.equal(other.shared.sleepHours.value, null);
  assert.equal(other.body.latestWeight, null);
  assert.equal(other.workouts.completedSessions, 0);
  const otherTenant = await healthAnalyticsService.summarize(
    { ...context, tenantId: new mongoose.Types.ObjectId() }, { from: '2025-03-01', to: '2025-03-03' },
  );
  assert.equal(otherTenant.nutrition.mealCount, 0);
  assert.equal(otherTenant.shared.sleepHours.value, null);
  await assert.rejects(healthAnalyticsService.summarize(context, { from: '2025-03-03', to: '2025-03-01' }), TypeError);
  await assert.rejects(healthAnalyticsService.summarize(context, { from: '2024-01-01', to: '2025-01-01' }), TypeError);
  await healthAnalyticsService.summarize(context, { from: '2024-01-01', to: '2024-12-31' });
});
