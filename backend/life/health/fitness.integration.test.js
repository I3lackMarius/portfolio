import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import test, { after, before, beforeEach } from 'node:test';
import { HealthExercise, HealthWorkoutDay, HealthWorkoutSession, HealthWorkoutTemplate } from './models/fitnessModels.js';
import JournalEntry from '../journal/models/journalEntrySchema.js';
import { sharedMetricsService } from './services/sharedMetricsService.js';
import { healthFoundationService } from './services/healthFoundationService.js';
import { fitnessService as fitness } from './services/fitnessService.js';
import { reconcileWorkoutDay } from './services/workoutReconciliation.js';
import HealthGoal from './models/healthGoal.js';
import HealthProfile from './models/healthProfile.js';
import { getJournalDate } from '../journal/domain/journal.js';
import { journalService } from '../journal/services/journalService.js';

let mongo;
const context = { tenantId: new mongoose.Types.ObjectId(), userId: new mongoose.Types.ObjectId() };
const otherUser = { ...context, userId: new mongoose.Types.ObjectId() };
const otherTenant = { ...context, tenantId: new mongoose.Types.ObjectId() };

before(async () => {
  mongo = await MongoMemoryReplSet.create({
    binary: { version: '7.0.14' },
    instance: { dbName: 'life2_p10_fitness_test' },
    replSet: { count: 1 },
  });
  await mongoose.connect(mongo.getUri());
  await Promise.all([HealthExercise.init(), HealthWorkoutTemplate.init(), HealthWorkoutSession.init(),
    HealthWorkoutDay.init(), HealthGoal.init(), HealthProfile.init(), JournalEntry.init()]);
}, { timeout: 180_000 });

beforeEach(async () => {
  await Promise.all([HealthExercise.deleteMany(), HealthWorkoutTemplate.deleteMany(),
    HealthWorkoutSession.deleteMany(), HealthWorkoutDay.deleteMany(), HealthGoal.deleteMany(),
    HealthProfile.deleteMany(), JournalEntry.deleteMany()]);
});

test('weekly workout goals count only completed personal sessions in the current week', async () => {
  const today = getJournalDate();
  await healthFoundationService.createGoal(context, {
    metric: 'workoutFrequency', target: 3, startDate: today,
  }, 'fitness-weekly-goal');
  const body = { date: today, timezone: 'Europe/Rome', type: 'strength' };
  const completed = await fitness.createSession(context, body, 'fitness-weekly-session');
  await fitness.createSession(context, body, 'fitness-weekly-planned');
  await fitness.createSession(otherUser, { ...body, status: 'completed' }, 'fitness-other-session');
  assert.equal((await healthFoundationService.listGoals(context, {})).items[0].progress.current, 0);
  await fitness.updateSession(context, completed.id, { version: 1, status: 'completed' });
  assert.equal((await healthFoundationService.listGoals(context, {})).items[0].progress.current, 1);
  await fitness.deleteSession(context, completed.id, { version: 2, confirm: 'delete-workout' });
  assert.equal((await healthFoundationService.listGoals(context, {})).items[0].progress.current, 0);
});

after(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
}, { timeout: 30_000 });

test('derived workout minutes follow date moves and incomplete data without replacing manual Journal values', async () => {
  const first = await fitness.createSession(context, {
    date: '2025-03-08', timezone: 'Europe/Rome', type: 'strength', status: 'completed', durationMinutes: 60,
  }, 'fitness-move-first');
  await fitness.createSession(context, {
    date: '2025-03-09', timezone: 'Europe/Rome', type: 'cardio', status: 'completed', durationMinutes: 30,
  }, 'fitness-move-second');
  await reconcileWorkoutDay(context, '2025-03-08', { version: 0, expectedMinutes: 60, confirmReplace: true }, 'fitness-move-reconcile-a');
  await reconcileWorkoutDay(context, '2025-03-09', { version: 0, expectedMinutes: 30, confirmReplace: true }, 'fitness-move-reconcile-b');
  await fitness.updateSession(context, first.id, { version: 1, date: '2025-03-09' });
  assert.equal((await sharedMetricsService.get(context, '2025-03-08')).wellbeing.workoutMinutes, null);
  assert.equal((await sharedMetricsService.get(context, '2025-03-09')).wellbeing.workoutMinutes, 90);
  const partial = await fitness.createSession(context, {
    date: '2025-03-09', timezone: 'Europe/Rome', type: 'other', status: 'completed',
  }, 'fitness-move-partial');
  assert.equal((await sharedMetricsService.get(context, '2025-03-09')).wellbeing.workoutMinutes, null);
  await fitness.updateSession(context, partial.id, { version: 1, durationMinutes: 10 });
  const derived = await sharedMetricsService.get(context, '2025-03-09');
  assert.equal(derived.wellbeing.workoutMinutes, 100);
  await assert.rejects(journalService.saveEntry(context, '2025-03-09', {
    version: derived.version, wellbeing: { workoutMinutes: 80 },
  }, { partial: true }), { statusCode: 409, code: 'SHARED_METRIC_RECONCILIATION_REQUIRED' });
  await journalService.saveEntry(context, '2025-03-09', {
    version: derived.version, wellbeing: { workoutMinutes: 80 }, confirmReplaceSharedMetrics: true,
  }, { partial: true });
  await fitness.updateSession(context, partial.id, { version: 2, durationMinutes: 20 });
  assert.equal((await sharedMetricsService.get(context, '2025-03-09')).wellbeing.workoutMinutes, 80);
});

test('concurrent workout creation and reconciliation cannot publish a stale total', async () => {
  const date = '2025-04-04';
  await sharedMetricsService.update(context, date, { version: 0, wellbeing: { workoutMinutes: 45 } }, 'race-manual-metric');
  await fitness.createSession(context, {
    date, timezone: 'Europe/Rome', type: 'strength', status: 'completed', durationMinutes: 60,
  }, 'race-existing-workout');
  const outcomes = await Promise.allSettled([
    reconcileWorkoutDay(context, date, { version: 1, expectedMinutes: 60, confirmReplace: true }, 'race-reconcile-key'),
    fitness.createSession(context, {
      date, timezone: 'Europe/Rome', type: 'cardio', status: 'completed', durationMinutes: 15,
    }, 'race-new-workout'),
  ]);
  assert.equal(outcomes[1].status, 'fulfilled');
  const current = await sharedMetricsService.get(context, date);
  if (outcomes[0].status === 'fulfilled') {
    assert.equal(current.wellbeing.workoutMinutes, 75);
    assert.equal(current.provenance.workoutMinutes.source, 'workout');
  } else {
    assert.equal(outcomes[0].reason.code, 'HEALTH_WORKOUT_TOTAL_CHANGED');
    assert.equal(current.wellbeing.workoutMinutes, 45);
    assert.equal(current.provenance.workoutMinutes.source, 'health');
  }
});

test('fitness snapshots templates, keeps sessions personal, and never double-counts Journal minutes', async () => {
  const system = await fitness.listExercises(context, {});
  assert.ok(system.system.some((item) => item.id === 'system:squat'));
  await assert.rejects(fitness.updateExercise(context, 'system:squat', { version: 1, name: 'Changed' }),
    { statusCode: 403 });
  const exerciseBody = { name: 'Synthetic lift', type: 'strength', primaryMuscle: 'Legs' };
  const exercise = await fitness.createExercise(context, exerciseBody, 'fitness-exercise-key');
  assert.equal((await fitness.createExercise(context, exerciseBody, 'fitness-exercise-key')).id, exercise.id);
  await assert.rejects(fitness.createExercise(context, { ...exerciseBody, name: 'Different' }, 'fitness-exercise-key'),
    { statusCode: 409 });
  await assert.rejects(fitness.updateExercise(otherUser, exercise.id, { version: 1, name: 'Not mine' }),
    { statusCode: 404 });

  const planBody = { name: 'Synthetic plan', durationMinutes: 45, exercises: [
    { exerciseId: exercise.id, sets: 3, reps: 10, weightKg: 20, restSeconds: 60 },
  ] };
  const plan = await fitness.createTemplate(context, planBody, 'fitness-template-key');
  const copy = await fitness.duplicateTemplate(context, plan.id, { name: 'Copied plan' }, 'fitness-copy-key');
  assert.notEqual(copy.id, plan.id);
  assert.equal(copy.exercises[0].exerciseSnapshot.name, 'Synthetic lift');

  await sharedMetricsService.update(context, '2025-03-08',
    { version: 0, wellbeing: { workoutMinutes: 60 } }, 'fitness-journal-key');
  const body = { date: '2025-03-08', timezone: 'Europe/Rome', type: 'strength', templateId: plan.id };
  const planned = await fitness.createSession(context, body, 'fitness-session-key');
  assert.equal(planned.status, 'planned');
  assert.equal(planned.durationMinutes, null);
  assert.equal(planned.exercises[0].planned.weightKg, 20);
  assert.equal((await fitness.createSession(context, body, 'fitness-session-key')).id, planned.id);

  await fitness.updateExercise(context, exercise.id, { version: 1, name: 'Renamed lift' });
  await fitness.updateTemplate(context, plan.id, { version: 1, name: 'Changed plan', exercises: [
    { exerciseId: exercise.id, sets: 5, reps: 5 },
  ] });
  const inProgress = await fitness.updateSession(context, planned.id, { version: 1, status: 'in_progress' });
  assert.equal(inProgress.templateSnapshot.name, 'Synthetic plan');
  assert.equal(inProgress.exercises[0].exerciseSnapshot.name, 'Synthetic lift');
  assert.equal(inProgress.exercises[0].planned.sets, 3);
  const completed = await fitness.updateSession(context, planned.id, { version: 2, status: 'completed',
    durationMinutes: 60, exercises: [{
      entryId: inProgress.exercises[0].entryId, exerciseId: exercise.id, cardio: null,
      sets: [
        { kind: 'work', completed: true, reps: 10, weight: 20, unit: 'kg' },
        { kind: 'work', completed: false, reps: null, weight: null, unit: 'kg' },
      ],
    }] });
  assert.equal(completed.exercises[0].summary.volumeKg, 200);
  assert.equal((await sharedMetricsService.get(context, '2025-03-08')).wellbeing.workoutMinutes, 60);
  await assert.rejects(fitness.updateSession(context, planned.id, { version: 2, notes: 'stale' }),
    { statusCode: 409 });
  await assert.rejects(fitness.getSession(otherUser, planned.id), { statusCode: 404 });
  await assert.rejects(fitness.getSession(otherTenant, planned.id), { statusCode: 404 });
  const progression = await fitness.progression(context, { from: '2025-03-01', to: '2025-03-31' });
  assert.equal(progression.completedSessions, 1);
  assert.equal(progression.totalMinutes, 60);
  assert.equal(progression.exercises[0].volumeKg, 200);
  const second = await fitness.createSession(context, {
    date: '2025-03-08', timezone: 'Europe/Rome', type: 'cardio',
    status: 'completed', durationMinutes: 60, exercises: [{
      exerciseId: 'system:walk', sets: [], cardio: {
        activity: 'Synthetic walk', durationSeconds: 1800, distanceMeters: 5000,
        calories: 300, calorieSource: 'declared',
      },
    }],
  }, 'fitness-second-session');
  assert.equal(second.exercises[0].cardioMetrics.speedKph, 10);
  assert.equal(second.exercises[0].cardioMetrics.paceSecondsPerKm, 360);
  assert.equal(second.exercises[0].cardio.calorieSource, 'declared');
  assert.equal((await fitness.progression(context, { from: '2025-03-01', to: '2025-03-31' })).totalMinutes, 120);
  assert.equal((await sharedMetricsService.get(context, '2025-03-08')).wellbeing.workoutMinutes, 60);
  await JournalEntry.updateOne({ ...context, journalDate: '2025-03-08' },
    { $set: { 'reflections.gratitude': 'Synthetic preserved reflection' } });
  const choice = { version: 1, expectedMinutes: 120, confirmReplace: false, timezone: 'Europe/Rome' };
  await assert.rejects(reconcileWorkoutDay(context, '2025-03-08', choice, 'fitness-reconcile-first'),
    { statusCode: 409, code: 'SHARED_METRIC_RECONCILIATION_REQUIRED' });
  const confirmed = { ...choice, confirmReplace: true };
  const reconciled = await reconcileWorkoutDay(context, '2025-03-08', confirmed, 'fitness-reconcile-first');
  assert.equal(reconciled.wellbeing.workoutMinutes, 120);
  assert.equal(reconciled.provenance.workoutMinutes.source, 'workout');
  assert.equal((await reconcileWorkoutDay(context, '2025-03-08', confirmed, 'fitness-reconcile-first')).version, 2);
  assert.equal((await JournalEntry.findOne({ ...context, journalDate: '2025-03-08' })).reflections.gratitude,
    'Synthetic preserved reflection');
  const concurrent = await Promise.allSettled([
    fitness.updateSession(context, second.id, { version: 1, durationMinutes: 45 }),
    fitness.updateSession(context, second.id, { version: 1, durationMinutes: 45 }),
  ]);
  assert.equal(concurrent.filter((item) => item.status === 'fulfilled').length, 1);
  assert.equal(concurrent.filter((item) => item.status === 'rejected' && item.reason.statusCode === 409).length, 1);
  assert.equal((await fitness.progression(context, { from: '2025-03-01', to: '2025-03-31' })).totalMinutes, 105);
  assert.equal((await sharedMetricsService.get(context, '2025-03-08')).wellbeing.workoutMinutes, 105);
  await fitness.deleteSession(context, planned.id, { version: 3, confirm: 'delete-workout' });
  assert.equal((await fitness.progression(context, { from: '2025-03-01', to: '2025-03-31' })).totalMinutes, 45);
  assert.equal((await fitness.exportSessions(context, {})).items.some((item) => item.deletedAt instanceof Date), true);
  assert.equal((await fitness.exportSessions(otherUser, {})).items.length, 0);
  const derived = await sharedMetricsService.get(context, '2025-03-08');
  assert.equal(derived.wellbeing.workoutMinutes, 45);
  await assert.rejects(sharedMetricsService.update(context, '2025-03-08', {
    version: derived.version, wellbeing: { workoutMinutes: 30 },
  }, 'fitness-manual-replace'), { statusCode: 409, code: 'SHARED_METRIC_RECONCILIATION_REQUIRED' });
  await sharedMetricsService.update(context, '2025-03-08', {
    version: derived.version, wellbeing: { workoutMinutes: 30 }, confirmReplace: true,
  }, 'fitness-manual-replace');
  await fitness.updateSession(context, second.id, { version: 2, durationMinutes: 50 });
  assert.equal((await sharedMetricsService.get(context, '2025-03-08')).wellbeing.workoutMinutes, 30);
});
