import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import test, { after, before, beforeEach } from 'node:test';
import HealthBodyMeasurement from './models/healthBodyMeasurement.js';
import HealthGoal from './models/healthGoal.js';
import HealthProfile from './models/healthProfile.js';
import { HealthExercise, HealthWorkoutSession, HealthWorkoutTemplate } from './models/fitnessModels.js';
import { HealthFood, HealthMeal, HealthNutritionTargets, HealthRecipe } from './models/nutritionModels.js';
import { healthFoundationService as service } from './services/healthFoundationService.js';
import { summarizeSets } from './domain/fitness.js';
import app from '../../app.js';
import User from '../../models/User.js';
import Session from '../../models/Session.js';
import { hashSessionToken, sessionCookieName } from '../../security/session.js';
import { Entitlement, entitlementRepository } from '../core/entitlementRepository.js';
import { Membership, membershipRepository } from '../core/membershipRepository.js';
import { Tenant } from '../core/tenantRepository.js';
import { tenantService } from '../core/tenantService.js';
import JournalEntry from '../journal/models/journalEntrySchema.js';
import JournalProfile from '../journal/models/journalProfileSchema.js';
import vercelProfile from '../../../api/life/v1/health/profile.js';
import vercelMeasurements from '../../../api/life/v1/health/measurements.js';
import vercelMeasurement from '../../../api/life/v1/health/measurements/[id].js';
import vercelSummary from '../../../api/life/v1/health/body-summary.js';
import vercelGoals from '../../../api/life/v1/health/goals.js';
import vercelGoal from '../../../api/life/v1/health/goals/[id].js';
import vercelMetrics from '../../../api/life/v1/health/metrics/[date].js';
import vercelTargets from '../../../api/life/v1/health/targets.js';
import vercelExport from '../../../api/life/v1/health/export.js';
import vercelFitnessSessions from '../../../api/life/v1/health/fitness/sessions.js';
import vercelFitnessSession from '../../../api/life/v1/health/fitness/sessions/[id].js';
import vercelFitnessReconcile from '../../../api/life/v1/health/fitness/reconcile/[date].js';
import vercelNutritionDaily from '../../../api/life/v1/health/nutrition/daily/[date].js';
import vercelHealthOverview from '../../../api/life/v1/health/overview.js';
import vercelHealthAnalytics from '../../../api/life/v1/health/analytics.js';

let mongo;
let server;
let vercelServer;
let baseUrl;
let vercelBaseUrl;
const tenantId = new mongoose.Types.ObjectId();
const otherTenantId = new mongoose.Types.ObjectId();
const userId = new mongoose.Types.ObjectId();
const otherUserId = new mongoose.Types.ObjectId();
const owner = { tenantId, userId };
const member = { tenantId, userId: otherUserId };
const otherTenant = { tenantId: otherTenantId, userId };

before(async () => {
  mongo = await MongoMemoryReplSet.create({
    binary: { version: '7.0.14' },
    instance: { dbName: 'life2_p10_foundation_test' },
    replSet: { count: 1 },
  });
  await mongoose.connect(mongo.getUri());
  await Promise.all([
    HealthProfile.init(), HealthBodyMeasurement.init(), HealthGoal.init(), User.init(),
    Session.init(), Entitlement.init(), Membership.init(), Tenant.init(), JournalEntry.init(), JournalProfile.init(),
    HealthExercise.init(), HealthWorkoutTemplate.init(), HealthWorkoutSession.init(),
    HealthFood.init(), HealthMeal.init(), HealthNutritionTargets.init(), HealthRecipe.init(),
  ]);
  server = createServer(app);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  vercelServer = createServer(vercelProfile);
  await new Promise((resolve, reject) => {
    vercelServer.once('error', reject);
    vercelServer.listen(0, '127.0.0.1', resolve);
  });
  vercelBaseUrl = `http://127.0.0.1:${vercelServer.address().port}`;
}, { timeout: 180_000 });

beforeEach(async () => {
  await Promise.all([
    HealthProfile.deleteMany({}),
    HealthBodyMeasurement.deleteMany({}),
    HealthGoal.deleteMany({}),
    User.deleteMany({}), Session.deleteMany({}), Entitlement.deleteMany({}),
    Membership.deleteMany({}), Tenant.deleteMany({}), JournalEntry.deleteMany({}), JournalProfile.deleteMany({}),
    HealthExercise.deleteMany({}), HealthWorkoutTemplate.deleteMany({}), HealthWorkoutSession.deleteMany({}),
    HealthFood.deleteMany({}), HealthMeal.deleteMany({}), HealthNutritionTargets.deleteMany({}), HealthRecipe.deleteMany({}),
  ]);
});

after(async () => {
  if (server?.listening) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  if (vercelServer?.listening) await new Promise((resolve, reject) => vercelServer.close((error) => error ? reject(error) : resolve()));
  await mongoose.disconnect();
  await mongo?.stop();
}, { timeout: 30_000 });

const createIdentity = async (email, expiresAt = new Date(Date.now() + 60_000)) => {
  const user = await User.create({ name: 'Synthetic Health User', email, password: 'synthetic-only-password' });
  const token = randomBytes(32).toString('hex');
  await Session.create({ userId: user._id, tokenHash: hashSessionToken(token), expiresAt });
  const csrfResponse = await fetch(`${baseUrl}/api/auth/csrf`, {
    headers: { Origin: 'http://localhost:5173' },
  });
  const csrf = await csrfResponse.json();
  const cookie = csrfResponse.headers.getSetCookie().find((item) => item.startsWith('portfolio_csrf=')).split(';', 1)[0];
  return { user, cookie: `${sessionCookieName(false)}=${token}; ${cookie}`, csrf: csrf.csrfToken };
};

const request = (identity, tenant, module, path, { method = 'GET', body, key, csrf = true } = {}) => {
  const url = new URL(`${baseUrl}/api/life/v1/${module}${path}`);
  url.searchParams.set('tenantId', String(tenant._id));
  return fetch(url, {
    method,
    headers: {
      Origin: 'http://localhost:5173',
      Cookie: identity.cookie,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(body && csrf ? { 'X-CSRF-Token': identity.csrf } : {}),
      ...(key ? { 'Idempotency-Key': key } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
};

test('Health HTTP access enforces entitlement, privacy, CSRF and shared Journal metrics', async () => {
  for (const handler of [
    vercelProfile, vercelMeasurements, vercelMeasurement, vercelSummary,
    vercelGoals, vercelGoal, vercelMetrics, vercelTargets, vercelExport, vercelFitnessSessions, vercelFitnessSession, vercelFitnessReconcile, vercelNutritionDaily, vercelHealthOverview, vercelHealthAnalytics,
  ]) assert.equal(typeof handler, 'function');
  const member = await createIdentity('p10-member@example.test');
  const ownerIdentity = await createIdentity('p10-owner@example.test');
  const expired = await createIdentity('p10-expired@example.test', new Date(Date.now() - 60_000));
  const tenant = await tenantService.createSharedTenant('Synthetic Health workspace');
  const ownerMembership = await membershipRepository.create({ tenantId: tenant._id, userId: ownerIdentity.user._id, role: 'owner' });
  await membershipRepository.create({ tenantId: tenant._id, userId: member.user._id, role: 'member' });
  await membershipRepository.create({ tenantId: tenant._id, userId: expired.user._id, role: 'member' });
  await entitlementRepository.create({ tenantId: tenant._id, moduleKey: 'health' });
  await entitlementRepository.create({ tenantId: tenant._id, moduleKey: 'journal' });
  const withoutHealth = await tenantService.createSharedTenant('Synthetic Journal-only workspace');
  await membershipRepository.create({ tenantId: withoutHealth._id, userId: member.user._id, role: 'member' });
  await entitlementRepository.create({ tenantId: withoutHealth._id, moduleKey: 'journal' });
  const healthOnly = await tenantService.createSharedTenant('Synthetic Health-only workspace');
  await membershipRepository.create({ tenantId: healthOnly._id, userId: member.user._id, role: 'owner' });
  await entitlementRepository.create({ tenantId: healthOnly._id, moduleKey: 'health' });

  const journal = await request(member, tenant, 'journal', '/entries/2025-03-08', {
    method: 'PUT', body: { version: 0, wellbeing: { waterLiters: 2, sleepHours: 8, steps: 9000, workoutMinutes: 60 }, reflections: { gratitude: 'Synthetic private reflection' } },
  });
  assert.equal(journal.status, 200);
  const read = await request(member, tenant, 'health', '/metrics/2025-03-08');
  assert.equal(read.status, 200);
  assert.equal(read.headers.get('cache-control'), 'no-store');
  const readBody = await read.json();
  assert.equal(readBody.wellbeing.waterLiters, 2);
  assert.equal(readBody.wellbeing.workoutMinutes, 60);
  assert.equal(readBody.reflections, undefined);
  const noCsrf = await request(member, tenant, 'health', '/metrics/2025-03-08', {
    method: 'PATCH', body: { version: 1, wellbeing: { waterLiters: 3 } }, key: 'http-metrics-key', csrf: false,
  });
  assert.equal(noCsrf.status, 403);
  const changed = await request(member, tenant, 'health', '/metrics/2025-03-08', {
    method: 'PATCH', body: { version: 1, wellbeing: { waterLiters: 3 }, confirmReplace: true }, key: 'http-metrics-key',
  });
  assert.equal(changed.status, 200);
  assert.equal((await changed.json()).wellbeing.workoutMinutes, 60);
  const after = await (await request(member, tenant, 'journal', '/entries/2025-03-08')).json();
  assert.equal(after.wellbeing.waterLiters, 3);
  assert.equal(after.reflections.gratitude, 'Synthetic private reflection');
  const foodBody = { name: 'Synthetic food', referenceQuantity: 100, unit: 'g', nutrients: { calories: 200, protein: 10, carbohydrates: 20, fat: 8 } };
  assert.equal((await request(member, tenant, 'health', '/nutrition/foods', {
    method: 'POST', body: foodBody, key: 'http-nutrition-food', csrf: false,
  })).status, 403);
  const foodResponse = await request(member, tenant, 'health', '/nutrition/foods', {
    method: 'POST', body: foodBody, key: 'http-nutrition-food',
  });
  assert.equal(foodResponse.status, 200);
  const foodId = (await foodResponse.json()).id;
  assert.equal((await request(member, tenant, 'health', '/nutrition/meals', {
    method: 'POST', body: { date: '2025-03-08', type: 'lunch', items: [{ kind: 'food', id: foodId, quantity: 150 }] },
    key: 'http-nutrition-meal',
  })).status, 200);
  assert.equal((await request(member, withoutHealth, 'health', '/nutrition/foods')).status, 403);
  assert.equal((await (await request(ownerIdentity, tenant, 'health', '/nutrition/daily/2025-03-08')).json()).meals.length, 0);
  const vercelNutrition = await fetch(`${vercelBaseUrl}/api/life/v1/health/nutrition/daily/2025-03-08?tenantId=${tenant._id}`, {
    headers: { Origin: 'http://localhost:5173', Cookie: member.cookie },
  });
  assert.equal(vercelNutrition.status, 200);
  const nutritionBody = await vercelNutrition.json();
  assert.equal(nutritionBody.totals.calories.value, 300);
  assert.equal(nutritionBody.totals.protein.value, 15);
  assert.equal(nutritionBody.totals.carbohydrates.value, 30);
  assert.equal(nutritionBody.totals.fat.value, 12);
  assert.equal((await (await request(member, tenant, 'health', '/metrics/2025-03-08')).json()).wellbeing.waterLiters, 3);
  const overviewResponse = await fetch(`${vercelBaseUrl}/api/life/v1/health/overview?tenantId=${tenant._id}&asOf=2025-03-08`, {
    headers: { Origin: 'http://localhost:5173', Cookie: member.cookie },
  });
  assert.equal(overviewResponse.status, 200);
  const overviewBody = await overviewResponse.json();
  assert.equal(overviewBody.nutrition.calories.value, 300);
  assert.equal(overviewBody.shared.wellbeing.waterLiters, 3);
  assert.equal(JSON.stringify(overviewBody).includes('Synthetic private reflection'), false);
  assert.equal((await request(member, withoutHealth, 'health', '/overview')).status, 403);
  const sets = [[10, 40], [8, 50], [6, 60]].map(([reps, weight]) =>
    ({ kind: 'work', completed: true, reps, weight, unit: 'kg' }));
  const strength = await request(member, tenant, 'health', '/fitness/sessions', {
    method: 'POST', key: 'http-strength-numeric',
    body: { date: '2025-03-08', timezone: 'Europe/Rome', type: 'strength', status: 'completed',
      durationMinutes: 60, exercises: [{ exerciseId: 'system:squat', sets }] },
  });
  assert.equal(strength.status, 200);
  const strengthBody = await strength.json();
  assert.deepEqual(sets.map((set) => summarizeSets([set]).volumeKg), [400, 400, 360]);
  assert.equal(strengthBody.exercises[0].summary.volumeKg, 1160);
  assert.equal(strengthBody.exercises[0].summary.reps, 24);
  const analyticsPath = '/analytics?from=2025-03-08&to=2025-03-08';
  const analyticsResponse = await request(member, tenant, 'health', analyticsPath);
  assert.equal(analyticsResponse.status, 200);
  assert.equal(analyticsResponse.headers.get('cache-control'), 'no-store');
  const analyticsBody = await analyticsResponse.json();
  assert.equal(analyticsBody.nutrition.averages.calories.value, 300);
  assert.equal(analyticsBody.workouts.exercises[0].volumeKg, 1160);
  assert.equal(analyticsBody.workouts.totalMinutes, 60);
  assert.equal(analyticsBody.shared.workoutMinutes.value, 60);
  assert.equal(analyticsBody.shared.sleepHours.value, 8);
  assert.equal(analyticsBody.shared.steps.value, 9000);
  assert.equal(JSON.stringify(analyticsBody).includes('Synthetic private reflection'), false);
  const ownerAnalytics = await (await request(ownerIdentity, tenant, 'health', analyticsPath)).json();
  assert.equal(ownerAnalytics.nutrition.mealCount, 0);
  assert.equal(ownerAnalytics.shared.waterLiters.value, null);
  assert.equal((await request(member, withoutHealth, 'health', analyticsPath)).status, 403);
  assert.equal((await request(member, healthOnly, 'health', analyticsPath)).status, 200);
  const vercelAnalytics = await fetch(`${vercelBaseUrl}/api/life/v1/health/analytics?tenantId=${tenant._id}&from=2025-03-08&to=2025-03-08`, {
    headers: { Origin: 'http://localhost:5173', Cookie: member.cookie },
  });
  assert.equal(vercelAnalytics.status, 200);
  assert.equal((await vercelAnalytics.json()).nutrition.averages.calories.value, 300);
  assert.equal((await request(member, tenant, 'health', '/analytics?from=2025-03-09&to=2025-03-08')).status, 400);
  const targets = await request(member, tenant, 'health', '/targets', {
    method: 'PATCH', body: { version: 0, targets: { waterLiters: 2.5 } },
  });
  assert.equal(targets.status, 200);
  const journalSettings = await (await request(member, tenant, 'journal', '/settings')).json();
  assert.equal(journalSettings.targets.waterLiters, 2.5);
  const forbiddenSettings = await request(member, tenant, 'health', '/targets', {
    method: 'PATCH', body: { version: 1, timezone: 'Europe/London' },
  });
  assert.equal(forbiddenSettings.status, 400);
  const exported = await request(member, tenant, 'health', '/export?section=metrics');
  assert.equal(exported.status, 200);
  assert.equal(JSON.stringify(await exported.json()).includes('Synthetic private reflection'), false);

  const measurement = await request(member, tenant, 'health', '/measurements', {
    method: 'POST', key: 'http-measurement-key',
    body: { date: '2025-03-08', recordedAt: '2025-03-08T08:00:00Z', weightKg: 80 },
  });
  assert.equal(measurement.status, 200);
  const item = await measurement.json();
  assert.equal((await request(ownerIdentity, tenant, 'health', `/measurements/${item.id}`)).status, 404);
  assert.equal((await (await request(ownerIdentity, tenant, 'health', '/export?section=measurements')).json()).items.length, 0);
  assert.equal((await request(member, withoutHealth, 'health', '/profile')).status, 403);
  assert.equal((await request(member, healthOnly, 'journal', '/settings')).status, 403);
  assert.equal((await request(member, healthOnly, 'health', '/profile')).status, 200);
  const sessionBody = { date: '2025-03-08', timezone: 'Europe/Rome', type: 'strength' };
  assert.equal((await request(member, healthOnly, 'health', '/fitness/sessions', {
    method: 'POST', body: sessionBody, key: 'http-fitness-no-csrf', csrf: false,
  })).status, 403);
  const workout = await request(member, healthOnly, 'health', '/fitness/sessions', {
    method: 'POST', body: sessionBody, key: 'http-fitness-session',
  });
  assert.equal(workout.status, 200);
  const workoutId = (await workout.json()).id;
  assert.equal((await request(member, healthOnly, 'health', `/fitness/sessions/${workoutId}`, {
    method: 'PATCH', body: { version: 1, status: 'completed', durationMinutes: 60 },
  })).status, 200);
  const reconcileBody = { version: 0, expectedMinutes: 60, confirmReplace: true };
  assert.equal((await request(member, healthOnly, 'health', '/fitness/reconcile/2025-03-08', {
    method: 'POST', body: reconcileBody, key: 'http-reconcile-csrf', csrf: false,
  })).status, 403);
  assert.equal((await request(member, healthOnly, 'health', '/fitness/reconcile/2025-03-08', {
    method: 'POST', body: reconcileBody, key: 'http-reconcile-valid',
  })).status, 200);
  const vercelReconcile = await fetch(`${vercelBaseUrl}/api/life/v1/health/fitness/reconcile/2025-03-08?tenantId=${healthOnly._id}`, {
    method: 'POST',
    headers: {
      Origin: 'http://localhost:5173', Cookie: member.cookie, 'Content-Type': 'application/json',
      'X-CSRF-Token': member.csrf, 'Idempotency-Key': 'http-reconcile-valid',
    },
    body: JSON.stringify(reconcileBody),
  });
  assert.equal(vercelReconcile.status, 200);
  assert.equal((await (await request(member, healthOnly, 'health', '/metrics/2025-03-08')).json()).provenance.workoutMinutes.source, 'workout');
  assert.equal((await request(member, withoutHealth, 'health', '/fitness/sessions')).status, 403);
  assert.equal((await request(ownerIdentity, tenant, 'health', `/fitness/sessions/${workoutId}`)).status, 404);
  assert.equal((await request(expired, tenant, 'health', '/fitness/sessions')).status, 401);
  const healthOnlyMetric = await request(member, healthOnly, 'health', '/metrics/2025-03-08', {
    method: 'PATCH', body: { version: 1, wellbeing: { sleepHours: 7 } }, key: 'health-only-key',
  });
  assert.equal(healthOnlyMetric.status, 200);
  const vercelResponse = await fetch(`${vercelBaseUrl}/api/life/v1/health/profile?tenantId=${healthOnly._id}`, {
    headers: { Origin: 'http://localhost:5173', Cookie: member.cookie },
  });
  assert.equal(vercelResponse.status, 200);
  assert.equal((await request(expired, tenant, 'health', '/profile')).status, 401);
  await membershipRepository.updateStatus(ownerMembership._id, 'suspended');
  assert.equal((await request(ownerIdentity, tenant, 'health', '/profile')).status, 403);
});

test('all four modules coexist in one workspace without leaking personal projections or crossing entitlements', async () => {
  const ownerIdentity = await createIdentity('p11-integrated-owner@example.test');
  const memberIdentity = await createIdentity('p11-integrated-member@example.test');
  const tenant = await tenantService.createSharedTenant('Synthetic integrated workspace');
  const journalOnly = await tenantService.createSharedTenant('Synthetic restricted workspace');
  await membershipRepository.create({ tenantId: tenant._id, userId: ownerIdentity.user._id, role: 'owner' });
  await membershipRepository.create({ tenantId: tenant._id, userId: memberIdentity.user._id, role: 'member' });
  await membershipRepository.create({ tenantId: journalOnly._id, userId: ownerIdentity.user._id, role: 'owner' });
  for (const moduleKey of ['finance', 'journal', 'productivity', 'health']) {
    await entitlementRepository.create({ tenantId: tenant._id, moduleKey });
  }
  await entitlementRepository.create({ tenantId: journalOnly._id, moduleKey: 'journal' });
  const today = globalThis.Temporal.Now.plainDateISO('Europe/Rome').toString();

  const accountResponse = await request(ownerIdentity, tenant, 'finance', '/accounts', {
    method: 'POST', key: 'p11-integrated-account',
    body: { name: 'Synthetic account', type: 'checking', currency: 'EUR', openingBalance: '1000.00', openingDate: today },
  });
  assert.equal(accountResponse.status, 201);
  const account = await accountResponse.json();
  const expense = await request(ownerIdentity, tenant, 'finance', '/transactions', {
    method: 'POST', key: 'p11-integrated-expense',
    body: { accountId: account.id, kind: 'expense', amount: '125.00', bookingDate: today, description: 'Synthetic expense', categoryId: 'system:food' },
  });
  assert.equal(expense.status, 201);
  const task = await request(ownerIdentity, tenant, 'productivity', '/tasks', {
    method: 'POST', key: 'p11-integrated-task', body: { title: 'Synthetic personal task', plannedDate: today },
  });
  assert.equal(task.status, 200);
  const journal = await request(ownerIdentity, tenant, 'journal', `/entries/${today}`, {
    method: 'PUT', body: { version: 0, wellbeing: { waterLiters: 2.2 }, reflections: { gratitude: 'Synthetic personal reflection' } },
  });
  assert.equal(journal.status, 200);

  const finance = await request(ownerIdentity, tenant, 'finance', `/summary?asOf=${today}`);
  assert.equal(finance.status, 200);
  assert.equal((await finance.json()).balancesByCurrency.find(({ currency }) => currency === 'EUR').amountMinor, 87500);
  const memberFinance = await request(memberIdentity, tenant, 'finance', `/summary?asOf=${today}`);
  assert.equal((await memberFinance.json()).balancesByCurrency.find(({ currency }) => currency === 'EUR').amountMinor, 87500);
  const ownerTasks = await (await request(ownerIdentity, tenant, 'productivity', '/overview')).json();
  const memberTasks = await (await request(memberIdentity, tenant, 'productivity', '/overview')).json();
  assert.equal(ownerTasks.tasks.total, 1);
  assert.equal(memberTasks.tasks.total, 0);
  const health = await request(ownerIdentity, tenant, 'health', `/overview?asOf=${today}`);
  assert.equal(health.status, 200);
  const healthBody = await health.json();
  assert.equal(healthBody.shared.wellbeing.waterLiters, 2.2);
  assert.equal(JSON.stringify(healthBody).includes('Synthetic personal reflection'), false);
  const otherHealth = await (await request(memberIdentity, tenant, 'health', `/overview?asOf=${today}`)).json();
  assert.equal(otherHealth.shared.wellbeing.waterLiters, null);
  const otherJournal = await request(memberIdentity, tenant, 'journal', `/entries/${today}`);
  assert.equal(otherJournal.status, 404);
  assert.equal(JSON.stringify(await otherJournal.json()).includes('Synthetic personal reflection'), false);

  for (const [moduleKey, route] of [
    ['finance', '/summary'], ['productivity', '/overview'], ['health', '/overview'],
  ]) {
    assert.equal((await request(ownerIdentity, journalOnly, moduleKey, route)).status, 403);
  }
  assert.equal((await request(ownerIdentity, journalOnly, 'journal', '/settings')).status, 200);
});

test('profile height history and version conflicts remain user- and tenant-scoped', async () => {
  assert.equal((await service.getProfile(owner)).version, 0);
  const first = await service.saveProfile(owner, { version: 0, heightCm: 180, notes: 'Synthetic note' });
  assert.equal(first.version, 1);
  assert.equal(first.heightHistory[0].value, 180);
  const second = await service.saveProfile(owner, { version: 1, heightCm: 181 });
  assert.equal(second.version, 2);
  assert.deepEqual(second.heightHistory.map(({ value }) => value), [180, 181]);
  await assert.rejects(service.saveProfile(owner, { version: 1, heightCm: 182 }), { statusCode: 409 });
  assert.equal((await service.getProfile(member)).version, 0);
  assert.equal((await service.getProfile(otherTenant)).version, 0);
  await assert.rejects(service.deleteProfile(owner, { version: 2, confirm: 'wrong' }), TypeError);
  await assert.rejects(service.deleteProfile(owner, { version: 1, confirm: 'delete-profile' }), { statusCode: 409 });
  assert.deepEqual(await service.deleteProfile(owner, { version: 2, confirm: 'delete-profile' }), { deleted: true });
});

test('measurements support multiple readings, idempotency, privacy and controlled deletion', async () => {
  const body = { date: '2025-03-08', recordedAt: '2025-03-08T08:00:00Z', weightKg: 80, heightCm: 180 };
  const first = await service.createMeasurement(owner, body, 'measurement-first');
  const replay = await service.createMeasurement(owner, body, 'measurement-first');
  assert.equal(first.id, replay.id);
  assert.equal(first.bmi, 24.69);
  await assert.rejects(
    service.createMeasurement(owner, { ...body, weightKg: 81 }, 'measurement-first'),
    { statusCode: 409, code: 'IDEMPOTENCY_KEY_REUSED' },
  );
  const second = await service.createMeasurement(owner, {
    ...body, recordedAt: '2025-03-08T09:00:00Z', weightKg: 79,
  }, 'measurement-second');
  assert.notEqual(first.id, second.id);
  assert.equal(second.bmi, 24.38);
  assert.deepEqual(
    (await service.listMeasurements(owner, { from: '2025-03-08', to: '2025-03-08' })).items.map((item) => item.weightKg),
    [79, 80],
  );
  const summary = await service.bodySummary(owner, { from: '2025-03-08', to: '2025-03-08' });
  assert.equal(summary.metrics.weightKg.latest, 79);
  assert.equal(summary.metrics.weightKg.changeFromPrevious, -1);
  assert.equal(summary.metrics.weightKg.changeInPeriod, -1);
  assert.equal(summary.metrics.waistCm.latest, null);
  assert.equal((await service.listMeasurements(member, {})).items.length, 0);
  assert.equal((await service.listMeasurements(otherTenant, {})).items.length, 0);
  await assert.rejects(service.getMeasurement(member, first.id), { statusCode: 404 });
  await assert.rejects(service.updateMeasurement(member, first.id, { version: 1, weightKg: 70 }), { statusCode: 404 });
  const updated = await service.updateMeasurement(owner, first.id, { version: 1, weightKg: 79.5 });
  assert.equal(updated.version, 2);
  await assert.rejects(service.deleteMeasurement(owner, first.id, { version: 1 }), { statusCode: 409 });
  await assert.rejects(service.deleteMeasurement(member, first.id, { version: 2 }), { statusCode: 404 });
  await service.deleteMeasurement(owner, first.id, { version: 2 });
  assert.equal((await service.listMeasurements(owner, {})).items.length, 1);
  assert.equal((await HealthBodyMeasurement.findById(first.id)).version, 3);
  assert.equal((await service.exportMeasurements(owner, {})).items.length, 2);
  assert.equal((await service.exportMeasurements(member, {})).items.length, 0);
});

test('goals use personal readings and reject shared or cross-user writes', async () => {
  await service.createMeasurement(owner, {
    date: '2025-03-08', recordedAt: '2025-03-08T08:00:00Z', weightKg: 79,
  }, 'goal-measurement');
  const goal = await service.createGoal(owner, {
    metric: 'weightKg', target: 75, startDate: '2025-03-01',
  }, 'goal-create-key');
  const result = await service.listGoals(owner, { status: 'active' });
  assert.equal(result.items[0].unit, 'kg');
  assert.deepEqual(result.items[0].progress, { current: 79, difference: 4 });
  assert.equal((await service.listGoals(member, {})).items.length, 0);
  await assert.rejects(service.updateGoal(member, goal.id, { version: 1, target: 70 }), { statusCode: 404 });
  await assert.rejects(service.updateGoal(owner, goal.id, { version: 0, target: 70 }), { statusCode: 409 });
  const updated = await service.updateGoal(owner, goal.id, { version: 1, target: 78 });
  assert.equal(updated.target, 78);
});

test('BMI uses a profile height only when it was recorded before the weight', async () => {
  await service.saveProfile(owner, { version: 0, heightCm: 180 });
  await HealthProfile.updateOne(
    owner,
    { $set: { 'heightHistory.0.at': new Date('2025-03-08T07:00:00Z') } },
  );
  await service.createMeasurement(owner, {
    date: '2025-03-08', recordedAt: '2025-03-08T08:00:00Z', weightKg: 80,
  }, 'history-height-key');
  await service.saveProfile(owner, { version: 1, heightCm: 200 });
  const summary = await service.bodySummary(owner, {});
  assert.equal(summary.latestBmi, 24.69);
  assert.equal(summary.bmiHeightSource, 'profile');
});
