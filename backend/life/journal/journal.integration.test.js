import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import test, { after, before, beforeEach } from 'node:test';
import { Entitlement } from '../core/entitlementRepository.js';
import { entitlementRepository } from '../core/entitlementRepository.js';
import { Membership } from '../core/membershipRepository.js';
import { membershipRepository } from '../core/membershipRepository.js';
import { Tenant } from '../core/tenantRepository.js';
import { tenantService } from '../core/tenantService.js';
import Session from '../../models/Session.js';
import User from '../../models/User.js';
import { hashSessionToken, sessionCookieName } from '../../security/session.js';
import JournalEntry from './models/journalEntrySchema.js';
import JournalProfile from './models/journalProfileSchema.js';
import { sharedMetricsService } from '../health/services/sharedMetricsService.js';

globalThis.process.env.NODE_ENV = 'test';
const { default: app } = await import('../../app.js');

const origin = 'http://localhost:5173';
let mongo;
let server;
let baseUrl;

const createIdentity = async (email) => {
  const user = await User.create({
    name: 'Synthetic Journal User',
    email,
    password: 'synthetic-password',
  });
  const token = randomBytes(32).toString('hex');
  await Session.create({
    tokenHash: hashSessionToken(token),
    userId: user._id,
    expiresAt: new Date(Date.now() + 60_000),
    revokedAt: null,
  });
  return {
    user,
    sessionCookie: `${sessionCookieName(false)}=${token}`,
  };
};

const authenticate = async (identity) => {
  const response = await fetch(`${baseUrl}/api/auth/csrf`, {
    headers: { Origin: origin },
  });
  assert.equal(response.status, 200);
  const { csrfToken } = await response.json();
  const csrfCookie = response
    .headers.getSetCookie()
    .find((value) => value.startsWith('portfolio_csrf='))
    .split(';', 1)[0];
  return {
    cookie: `${identity.sessionCookie}; ${csrfCookie}`,
    csrfToken,
  };
};

const request = (auth, tenantId, path, options = {}) => {
  const method = options.method ?? 'GET';
  const url = new URL(`${baseUrl}/api/life/v1/journal${path}`);
  url.searchParams.set('tenantId', tenantId.toString());
  return fetch(url, {
    method,
    headers: {
      Origin: origin,
      Cookie: auth.cookie,
      ...(options.body
        ? {
            'Content-Type': 'application/json',
            'X-CSRF-Token': auth.csrfToken,
          }
        : {}),
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
  });
};

const createJournalWorkspace = async (name, members) => {
  const tenant = await tenantService.createSharedTenant(name);
  await Promise.all(
    members.map(({ user, role }) =>
      membershipRepository.create({
        userId: user._id,
        tenantId: tenant._id,
        role,
      }),
    ),
  );
  await entitlementRepository.create({
    tenantId: tenant._id,
    moduleKey: 'journal',
  });
  return tenant;
};

before(
  async () => {
    mongo = await MongoMemoryServer.create({
      binary: { version: '7.0.14' },
      instance: { dbName: 'life2_p08_journal_test' },
    });
    await mongoose.connect(mongo.getUri());
    await Promise.all([
      User.init(),
      Session.init(),
      Tenant.init(),
      Membership.init(),
      Entitlement.init(),
      JournalEntry.init(),
      JournalProfile.init(),
    ]);
    server = createServer(app);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  },
  { timeout: 180_000 },
);

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Session.deleteMany({}),
    Tenant.deleteMany({}),
    Membership.deleteMany({}),
    Entitlement.deleteMany({}),
    JournalEntry.deleteMany({}),
    JournalProfile.deleteMany({}),
  ]);
});

after(
  async () => {
    if (server?.listening) {
      await new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
    await mongoose.disconnect();
    await mongo?.stop();
  },
  { timeout: 30_000 },
);

test('reading an empty journal does not create an entry or profile', async () => {
  const identity = await createIdentity('journal-read@example.test');
  const tenant = await createJournalWorkspace('Journal Read', [
    { user: identity.user, role: 'owner' },
  ]);
  const auth = await authenticate(identity);

  const settings = await request(auth, tenant._id, '/settings');
  assert.equal(settings.status, 200);
  assert.equal(settings.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await settings.json(), {
    timezone: 'Europe/Rome',
    targets: {
      sleepHours: 8,
      waterLiters: 2,
      steps: 8000,
      workoutMinutes: 30,
    },
    version: 0,
  });
  const missing = await request(auth, tenant._id, '/entries/2025-02-28');
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).code, 'JOURNAL_ENTRY_NOT_FOUND');
  assert.equal(await JournalEntry.countDocuments(), 0);
  assert.equal(await JournalProfile.countDocuments(), 0);
});

test('shared metrics preserve Journal reflections, provenance and optimistic concurrency', async () => {
  const member = await createIdentity('shared-metrics-member@example.test');
  const owner = await createIdentity('shared-metrics-owner@example.test');
  const tenant = await createJournalWorkspace('Shared metrics', [
    { user: owner.user, role: 'owner' },
    { user: member.user, role: 'member' },
  ]);
  const auth = await authenticate(member);
  const context = { tenantId: tenant._id, userId: member.user._id };
  const date = '2025-03-08';
  const created = await request(auth, tenant._id, `/entries/${date}`, {
    method: 'PUT',
    body: {
      version: 0,
      wellbeing: { waterLiters: 2, sleepHours: 8, steps: 9000, workoutMinutes: 60 },
      reflections: { gratitude: 'Synthetic private reflection' },
      notes: 'Synthetic private note',
    },
  });
  assert.equal(created.status, 200);

  const initial = await sharedMetricsService.get(context, date);
  assert.equal(initial.wellbeing.waterLiters, 2);
  assert.equal(initial.wellbeing.workoutMinutes, 60);
  assert.equal(initial.provenance.waterLiters.source, 'journal');
  assert.equal(initial.reflections, undefined);
  assert.equal(initial.notes, undefined);

  await assert.rejects(
    sharedMetricsService.update(context, date, { version: 1, wellbeing: { waterLiters: 2.5 } }, 'shared-unconfirmed-key'),
    { statusCode: 409, code: 'SHARED_METRIC_RECONCILIATION_REQUIRED' },
  );
  const patch = { version: 1, wellbeing: { waterLiters: 2.5 }, confirmReplace: true };
  const changed = await sharedMetricsService.update(context, date, patch, 'shared-test-key-1');
  assert.equal(changed.version, 2);
  assert.equal(changed.provenance.waterLiters.source, 'health');
  assert.equal(changed.wellbeing.workoutMinutes, 60);
  const replayed = await sharedMetricsService.update(context, date, patch, 'shared-test-key-1');
  assert.equal(replayed.version, 2);
  assert.equal(replayed.replayed, true);
  await assert.rejects(
    sharedMetricsService.update(context, date, { version: 1, wellbeing: { waterLiters: 3 } }, 'shared-test-key-1'),
    { statusCode: 409, code: 'IDEMPOTENCY_KEY_REUSED' },
  );
  await assert.rejects(
    sharedMetricsService.update(context, date, patch, 'shared-test-key-2'),
    { statusCode: 409, code: 'JOURNAL_VERSION_CONFLICT' },
  );

  const entry = await (await request(auth, tenant._id, `/entries/${date}`)).json();
  assert.equal(entry.wellbeing.waterLiters, 2.5);
  assert.equal(entry.sharedMetricProvenance.waterLiters.source, 'health');
  assert.equal(entry.reflections.gratitude, 'Synthetic private reflection');
  assert.equal(entry.notes, 'Synthetic private note');
  const unconfirmed = await request(auth, tenant._id, `/entries/${date}`, {
    method: 'PATCH',
    body: { version: 2, wellbeing: { waterLiters: 3 } },
  });
  assert.equal(unconfirmed.status, 409);
  assert.equal((await unconfirmed.json()).code, 'SHARED_METRIC_RECONCILIATION_REQUIRED');
  const unconfirmedReplacement = await request(auth, tenant._id, `/entries/${date}`, {
    method: 'PUT',
    body: { version: 2, notes: 'Would otherwise erase Health values' },
  });
  assert.equal(unconfirmedReplacement.status, 409);
  const journalUpdate = await request(auth, tenant._id, `/entries/${date}`, {
    method: 'PATCH',
    body: { version: 2, wellbeing: { waterLiters: 3 }, confirmReplaceSharedMetrics: true },
  });
  assert.equal(journalUpdate.status, 200);
  const updated = await sharedMetricsService.get(context, date);
  assert.equal(updated.wellbeing.waterLiters, 3);
  assert.equal(updated.provenance.waterLiters.source, 'journal');
  assert.equal(updated.version, 3);

  const stored = await JournalEntry.findOne({ ...context, journalDate: date })
    .select('+sharedMetricEvents +sharedMetricOperations');
  const waterEvents = stored.sharedMetricEvents.filter((event) => event.field === 'waterLiters');
  assert.deepEqual(waterEvents.map((event) => [event.source, event.value]), [
    ['journal', 2], ['health', 2.5], ['journal', 3],
  ]);
  assert.equal(stored.sharedMetricOperations.length, 1);
  const ownerMetrics = await sharedMetricsService.get(
    { tenantId: tenant._id, userId: owner.user._id }, date,
  );
  assert.equal(ownerMetrics.version, 0);
  assert.equal(ownerMetrics.wellbeing.waterLiters, null);
  const exported = await sharedMetricsService.listForExport(context, { section: 'metrics' });
  assert.equal(exported.items.length, 1);
  assert.deepEqual(exported.items[0].history.filter((event) => event.field === 'waterLiters')
    .map((event) => event.value), [2, 2.5, 3]);
  assert.equal(JSON.stringify(exported).includes('Synthetic private reflection'), false);
  assert.equal((await sharedMetricsService.listForExport(
    { tenantId: tenant._id, userId: owner.user._id }, { section: 'metrics' },
  )).items.length, 0);

  const [healthRace, journalRace] = await Promise.all([
    sharedMetricsService.update(context, date, {
      version: 3, wellbeing: { waterLiters: 4 }, confirmReplace: true,
    }, 'shared-race-key').then(() => true, (error) => {
      assert.equal(error.code, 'JOURNAL_VERSION_CONFLICT');
      return false;
    }),
    request(auth, tenant._id, `/entries/${date}`, {
      method: 'PATCH', body: { version: 3, notes: 'Synthetic concurrent note' },
    }),
  ]);
  assert.ok([200, 409].includes(journalRace.status));
  assert.equal(Number(healthRace) + Number(journalRace.status === 200), 1);
  const afterRace = await (await request(auth, tenant._id, `/entries/${date}`)).json();
  assert.equal(afterRace.version, 4);
  assert.equal(afterRace.reflections.gratitude, 'Synthetic private reflection');
});

test('shared Health writes create a draft once and reject invalid or conflicting updates', async () => {
  const member = await createIdentity('shared-metrics-health@example.test');
  const tenant = await createJournalWorkspace('Health draft', [
    { user: member.user, role: 'owner' },
  ]);
  const context = { tenantId: tenant._id, userId: member.user._id };
  const date = '2025-03-09';
  const body = { version: 0, wellbeing: { waterLiters: 1.5 }, mood: ['focused'] };
  const outcomes = await Promise.all([
    sharedMetricsService.update(context, date, body, 'shared-create-key'),
    sharedMetricsService.update(context, date, body, 'shared-create-key'),
  ]);
  assert.deepEqual(outcomes.map((item) => item.version), [1, 1]);
  assert.equal(outcomes.filter((item) => item.replayed).length, 1);
  const entry = await JournalEntry.findOne({ ...context, journalDate: date })
    .select('+sharedMetricEvents +sharedMetricOperations');
  assert.equal(entry.status, 'draft');
  assert.equal(entry.sharedMetricOperations.length, 1);
  assert.equal(entry.sharedMetricEvents.length, 2);
  assert.equal(await JournalEntry.countDocuments(context), 1);
  await assert.rejects(
    sharedMetricsService.update(context, date, { version: 1, wellbeing: { steps: -1 } }, 'shared-invalid-key'),
    TypeError,
  );
  await assert.rejects(
    sharedMetricsService.update(context, date, { version: 1, reflections: { success: 'not allowed' } }, 'shared-invalid-key'),
    { statusCode: 400 },
  );
});

test('journal entries are user-private and writes use optimistic versions', async () => {
  const member = await createIdentity('journal-member@example.test');
  const owner = await createIdentity('journal-owner@example.test');
  const tenant = await createJournalWorkspace('Shared Journal', [
    { user: owner.user, role: 'owner' },
    { user: member.user, role: 'member' },
  ]);
  const memberAuth = await authenticate(member);
  const ownerAuth = await authenticate(owner);

  const createdResponse = await request(
    memberAuth,
    tenant._id,
    '/entries/2025-03-08',
    {
      method: 'PUT',
      body: {
        version: 0,
        timezone: 'Europe/Rome',
        mood: ['focused'],
        reflections: { success: 'Finished a synthetic task' },
        notes: 'Private note for this member',
      },
    },
  );
  assert.equal(createdResponse.status, 200);
  const created = await createdResponse.json();
  assert.equal(created.version, 1);
  assert.equal(created.status, 'draft');
  assert.equal(created.tenantId, undefined);
  assert.equal(created.userId, undefined);

  const ownerRead = await request(
    ownerAuth,
    tenant._id,
    '/entries/2025-03-08',
  );
  assert.equal(ownerRead.status, 404);

  const staleUpdate = await request(
    memberAuth,
    tenant._id,
    '/entries/2025-03-08',
    {
      method: 'PATCH',
      body: {
        version: 0,
        reflections: { gratitude: 'Stale content' },
      },
    },
  );
  assert.equal(staleUpdate.status, 409);
  assert.equal((await staleUpdate.json()).code, 'JOURNAL_VERSION_CONFLICT');

  const patchedResponse = await request(
    memberAuth,
    tenant._id,
    '/entries/2025-03-08',
    {
      method: 'PATCH',
      body: {
        version: 1,
        reflections: { gratitude: 'A good day' },
      },
    },
  );
  assert.equal(patchedResponse.status, 200);
  const patched = await patchedResponse.json();
  assert.equal(patched.version, 2);
  assert.equal(patched.reflections.success, 'Finished a synthetic task');
  assert.equal(patched.reflections.gratitude, 'A good day');

  const completedResponse = await request(
    memberAuth,
    tenant._id,
    '/entries/2025-03-08/complete',
    { method: 'POST', body: { version: 2 } },
  );
  assert.equal(completedResponse.status, 200);
  const completed = await completedResponse.json();
  assert.equal(completed.status, 'completed');
  assert.equal(completed.version, 3);

  const duplicateCreate = await request(
    memberAuth,
    tenant._id,
    '/entries/2025-03-08',
    {
      method: 'PUT',
      body: { version: 0, notes: 'Would overwrite data' },
    },
  );
  assert.equal(duplicateCreate.status, 409);

  const search = await request(
    memberAuth,
    tenant._id,
    '/search?q=synthetic',
  );
  assert.equal(search.status, 200);
  assert.deepEqual((await search.json()).entries, [
    { journalDate: '2025-03-08', status: 'completed' },
  ]);

  const calendar = await request(
    memberAuth,
    tenant._id,
    '/calendar?month=2025-03',
  );
  assert.equal(calendar.status, 200);
  assert.deepEqual((await calendar.json()).entries, [
    {
      journalDate: '2025-03-08',
      status: 'completed',
      version: 3,
    },
  ]);
});

test('workspace entitlement, membership, and CSRF protect journal endpoints', async () => {
  const owner = await createIdentity('journal-protected@example.test');
  const outsider = await createIdentity('journal-outsider@example.test');
  const tenant = await createJournalWorkspace('Protected Journal', [
    { user: owner.user, role: 'owner' },
  ]);
  const ownerAuth = await authenticate(owner);
  const outsiderAuth = await authenticate(outsider);

  const forbidden = await request(
    outsiderAuth,
    tenant._id,
    '/entries/2025-03-08',
  );
  assert.equal(forbidden.status, 403);
  assert.equal((await forbidden.json()).code, 'TENANT_ACCESS_DENIED');

  const invalidDate = await request(
    ownerAuth,
    tenant._id,
    '/entries/2025-02-30',
  );
  assert.equal(invalidDate.status, 400);

  const csrfRejected = await fetch(
    `${baseUrl}/api/life/v1/journal/entries/2025-03-08?tenantId=${tenant._id}`,
    {
      method: 'PUT',
      headers: {
        Origin: origin,
        Cookie: ownerAuth.cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ version: 0, notes: 'No token' }),
    },
  );
  assert.equal(csrfRejected.status, 403);
  assert.equal((await csrfRejected.json()).code, 'CSRF_TOKEN_INVALID');
});

test('profile timezone updates are versioned and retain a default without writes', async () => {
  const identity = await createIdentity('journal-timezone@example.test');
  const tenant = await createJournalWorkspace('Timezone Journal', [
    { user: identity.user, role: 'owner' },
  ]);
  const auth = await authenticate(identity);

  const updated = await request(auth, tenant._id, '/settings', {
    method: 'PATCH',
    body: { timezone: 'America/Los_Angeles', version: 0 },
  });
  assert.equal(updated.status, 200);
  assert.deepEqual(await updated.json(), {
    timezone: 'America/Los_Angeles',
    targets: {
      sleepHours: 8,
      waterLiters: 2,
      steps: 8000,
      workoutMinutes: 30,
    },
    version: 1,
  });

  const stale = await request(auth, tenant._id, '/settings', {
    method: 'PATCH',
    body: { timezone: 'Europe/London', version: 0 },
  });
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).code, 'JOURNAL_VERSION_CONFLICT');

  const invalidTarget = await request(auth, tenant._id, '/settings', {
    method: 'PATCH',
    body: { targets: { steps: 4.5 }, version: 1 },
  });
  assert.equal(invalidTarget.status, 400);
});

test('habits are personal, versioned, reorderable, and preserved in saved entries', async () => {
  const member = await createIdentity('journal-habits-member@example.test');
  const owner = await createIdentity('journal-habits-owner@example.test');
  const tenant = await createJournalWorkspace('Personal Habits', [
    { user: owner.user, role: 'owner' },
    { user: member.user, role: 'member' },
  ]);
  const memberAuth = await authenticate(member);
  const ownerAuth = await authenticate(owner);

  const empty = await request(memberAuth, tenant._id, '/habits');
  assert.equal(empty.status, 200);
  assert.deepEqual(await empty.json(), { habits: [], version: 0 });
  assert.equal(await JournalProfile.countDocuments(), 0);

  const created = await request(memberAuth, tenant._id, '/habits', {
    method: 'POST',
    body: { name: 'Daily movement', frequencyPerWeek: 5, version: 0 },
  });
  assert.equal(created.status, 200);
  const firstVersion = await created.json();
  assert.equal(firstVersion.version, 1);
  const firstHabit = firstVersion.habits[0];
  assert.match(firstHabit.id, /^[a-f\d]{24}$/i);

  const duplicate = await request(memberAuth, tenant._id, '/habits', {
    method: 'POST',
    body: { name: 'daily movement', version: 1 },
  });
  assert.equal(duplicate.status, 409);
  assert.equal((await duplicate.json()).code, 'JOURNAL_HABIT_NAME_CONFLICT');

  const second = await request(memberAuth, tenant._id, '/habits', {
    method: 'POST',
    body: { name: 'Read', version: 1 },
  });
  assert.equal(second.status, 200);
  const secondVersion = await second.json();
  assert.equal(secondVersion.version, 2);
  const secondHabit = secondVersion.habits.find(
    (habit) => habit.name === 'Read',
  );

  const ownerHabits = await request(ownerAuth, tenant._id, '/habits');
  assert.equal(ownerHabits.status, 200);
  assert.deepEqual((await ownerHabits.json()).habits, []);

  const forgedReference = await request(
    memberAuth,
    tenant._id,
    '/entries/2025-03-10',
    {
      method: 'PUT',
      body: {
        version: 0,
        habitResponses: [
          {
            habitId: '000000000000000000000000',
            labelSnapshot: 'Unowned habit',
            value: 'yes',
          },
        ],
      },
    },
  );
  assert.equal(forgedReference.status, 400);
  assert.equal(
    (await forgedReference.json()).code,
    'JOURNAL_HABIT_REFERENCE_INVALID',
  );

  const reordered = await request(
    memberAuth,
    tenant._id,
    '/habits/order',
    {
      method: 'PUT',
      body: {
        version: 2,
        habitIds: [secondHabit.id, firstHabit.id],
      },
    },
  );
  assert.equal(reordered.status, 200);
  const reorderedData = await reordered.json();
  assert.equal(reorderedData.version, 3);
  assert.deepEqual(
    reorderedData.habits
      .filter((habit) => habit.status === 'active')
      .map((habit) => habit.id),
    [secondHabit.id, firstHabit.id],
  );

  const entry = await request(
    memberAuth,
    tenant._id,
    '/entries/2025-03-09',
    {
      method: 'PUT',
      body: {
        version: 0,
        habitResponses: [
          {
            habitId: firstHabit.id,
            labelSnapshot: 'Client supplied label must not persist',
            value: 'yes',
          },
        ],
        wellbeing: {
          sleepHours: 7,
          waterLiters: 2.5,
          steps: 9000,
          workoutMinutes: 30,
          energy: 6,
        },
        mood: ['focused', 'motivated'],
      },
    },
  );
  assert.equal(entry.status, 200);
  const savedEntry = await entry.json();
  assert.equal(savedEntry.habitResponses[0].labelSnapshot, 'Daily movement');

  const renamed = await request(
    memberAuth,
    tenant._id,
    `/habits/${firstHabit.id}`,
    {
      method: 'PATCH',
      body: { name: 'Stretch', version: 3 },
    },
  );
  assert.equal(renamed.status, 200);
  const renamedData = await renamed.json();
  assert.equal(renamedData.version, 4);
  assert.equal(
    renamedData.habits.find((habit) => habit.id === firstHabit.id).name,
    'Stretch',
  );

  const archived = await request(
    memberAuth,
    tenant._id,
    `/habits/${firstHabit.id}`,
    {
      method: 'PATCH',
      body: { status: 'archived', version: 4 },
    },
  );
  assert.equal(archived.status, 200);
  const archivedData = await archived.json();
  assert.equal(archivedData.version, 5);
  assert.equal(
    archivedData.habits.find((habit) => habit.id === firstHabit.id).status,
    'archived',
  );

  const history = await request(
    memberAuth,
    tenant._id,
    '/entries/2025-03-09',
  );
  assert.equal(history.status, 200);
  const historicalEntry = await history.json();
  assert.deepEqual(historicalEntry.habitResponses, [
    {
      habitId: firstHabit.id,
      labelSnapshot: 'Daily movement',
      value: 'yes',
    },
  ]);

  const updatedTargets = await request(memberAuth, tenant._id, '/settings', {
    method: 'PATCH',
    body: {
      version: 5,
      targets: {
        sleepHours: 8,
        waterLiters: 2,
        steps: 10000,
        workoutMinutes: 30,
      },
    },
  });
  assert.equal(updatedTargets.status, 200);
  const settings = await updatedTargets.json();
  assert.equal(settings.version, 6);
  assert.equal(settings.targets.steps, 10000);

  const statistics = await request(
    memberAuth,
    tenant._id,
    '/statistics?from=2025-03-01&to=2025-03-31',
  );
  assert.equal(statistics.status, 200);
  const report = await statistics.json();
  assert.deepEqual(report.period, {
    from: '2025-03-01',
    to: '2025-03-31',
    days: 31,
  });
  assert.equal(report.summary.daysWithEntry, 1);
  assert.equal(report.wellbeing.sleepHours.average, 7);
  assert.equal(report.targets.waterLiters.daysMet, 1);
  assert.equal(report.targets.steps.daysMet, 0);
  assert.equal(report.moods.focused, 1);
  assert.equal(
    report.habits.find((habit) => habit.id === firstHabit.id).completionRate,
    100,
  );
  assert.equal(report.daily[0].notes, undefined);

  const ownerStatistics = await request(
    ownerAuth,
    tenant._id,
    '/statistics?from=2025-03-01&to=2025-03-31',
  );
  assert.equal(ownerStatistics.status, 200);
  assert.equal(
    (await ownerStatistics.json()).summary.daysWithEntry,
    0,
  );

  const longRange = await request(
    memberAuth,
    tenant._id,
    '/statistics?from=2024-01-01&to=2025-03-31',
  );
  assert.equal(longRange.status, 400);
});

test('Overview returns only the authenticated user journal projection', async () => {
  const member = await createIdentity('journal-overview-member@example.test');
  const owner = await createIdentity('journal-overview-owner@example.test');
  const tenant = await createJournalWorkspace('Overview Journal', [
    { user: owner.user, role: 'owner' },
    { user: member.user, role: 'member' },
  ]);
  const memberAuth = await authenticate(member);
  const ownerAuth = await authenticate(owner);

  const createdHabit = await request(memberAuth, tenant._id, '/habits', {
    method: 'POST',
    body: { name: 'Read', version: 0 },
  });
  assert.equal(createdHabit.status, 200);
  const habitId = (await createdHabit.json()).habits[0].id;
  const entry = await request(
    memberAuth,
    tenant._id,
    '/entries/2025-03-09',
    {
      method: 'PUT',
      body: {
        version: 0,
        notes: 'Private synthetic reflection',
        habitResponses: [{ habitId, value: 'yes' }],
        wellbeing: { sleepHours: 7.5, waterLiters: 2.25 },
      },
    },
  );
  assert.equal(entry.status, 200);

  const response = await request(
    memberAuth,
    tenant._id,
    '/overview?asOf=2025-03-09',
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const overview = await response.json();
  assert.deepEqual(overview, {
    journalDate: '2025-03-09',
    timezone: 'Europe/Rome',
    status: 'ready',
    items: [{ id: habitId, name: 'Read', completed: true }],
    goals: [
      {
        id: 'journal-sleepHours',
        metric: 'sleepHours',
        value: 7.5,
        target: 8,
        module: 'journal',
      },
      {
        id: 'journal-waterLiters',
        metric: 'waterLiters',
        value: 2.25,
        target: 2,
        module: 'journal',
      },
    ],
  });
  assert.equal(
    JSON.stringify(overview).includes('Private synthetic reflection'),
    false,
  );

  const ownerResponse = await request(
    ownerAuth,
    tenant._id,
    '/overview?asOf=2025-03-09',
  );
  assert.equal(ownerResponse.status, 200);
  assert.deepEqual(await ownerResponse.json(), {
    journalDate: '2025-03-09',
    timezone: 'Europe/Rome',
    status: 'empty',
    items: [],
    goals: [],
  });
  assert.equal(await JournalProfile.countDocuments(), 1);
});
