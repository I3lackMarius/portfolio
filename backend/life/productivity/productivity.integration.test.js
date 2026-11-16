import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import test, { after, before, beforeEach } from 'node:test';
import app from '../../app.js';
import User from '../../models/User.js';
import Session from '../../models/Session.js';
import { hashSessionToken, sessionCookieName } from '../../security/session.js';
import { Entitlement, entitlementRepository } from '../core/entitlementRepository.js';
import { Membership, membershipRepository } from '../core/membershipRepository.js';
import { Tenant } from '../core/tenantRepository.js';
import { tenantService } from '../core/tenantService.js';
import ProductivityTask from './models/productivityTask.js';
import ProductivityOccurrence from './models/productivityOccurrence.js';
import vercelTasksHandler from '../../../api/life/v1/productivity/tasks.js';
import vercelTaskHandler from '../../../api/life/v1/productivity/tasks/[taskId].js';
import vercelArchiveHandler from '../../../api/life/v1/productivity/tasks/[taskId]/archive.js';
import vercelOccurrencesHandler from '../../../api/life/v1/productivity/tasks/[taskId]/occurrences.js';
import vercelOccurrenceHandler from '../../../api/life/v1/productivity/tasks/[taskId]/occurrences/[date].js';

const origin = 'http://localhost:5173';
let mongo;
let server;
let vercelServer;
let baseUrl;
let vercelBaseUrl;

const createIdentity = async (email) => {
  const user = await User.create({ name: 'Synthetic User', email, password: 'synthetic-only-password' });
  const token = randomBytes(32).toString('hex');
  await Session.create({
    userId: user._id,
    tokenHash: hashSessionToken(token),
    expiresAt: new Date(Date.now() + 60_000),
  });
  const response = await fetch(`${baseUrl}/api/auth/csrf`, { headers: { Origin: origin } });
  const { csrfToken } = await response.json();
  const csrfCookie = response.headers.getSetCookie().find((item) => item.startsWith('portfolio_csrf=')).split(';', 1)[0];
  return { user, cookie: `${sessionCookieName(false)}=${token}; ${csrfCookie}`, csrfToken };
};

const workspace = async (members, enabled = true) => {
  const tenant = await tenantService.createSharedTenant('Synthetic productivity workspace');
  for (const [identity, role] of members) {
    await membershipRepository.create({ tenantId: tenant._id, userId: identity.user._id, role });
  }
  if (enabled) await entitlementRepository.create({ tenantId: tenant._id, moduleKey: 'productivity' });
  return tenant;
};

const request = (identity, tenant, path, { method = 'GET', body, key, csrf = true } = {}) => {
  const url = new URL(`${baseUrl}/api/life/v1/productivity${path}`);
  url.searchParams.set('tenantId', String(tenant._id));
  return fetch(url, {
    method,
    headers: {
      Origin: origin,
      Cookie: identity.cookie,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(body && csrf ? { 'X-CSRF-Token': identity.csrfToken } : {}),
      ...(key ? { 'Idempotency-Key': key } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
};

const create = async (identity, tenant, body, key = randomUUID()) => {
  const response = await request(identity, tenant, '/tasks', { method: 'POST', body, key });
  assert.equal(response.status, 200);
  return response.json();
};

before(async () => {
  mongo = await MongoMemoryReplSet.create({
    binary: { version: '7.0.14' },
    instance: { dbName: 'life2_p09_productivity_test' },
    replSet: { count: 1 },
  });
  await mongoose.connect(mongo.getUri());
  await Promise.all([
    User.init(), Session.init(), Tenant.init(), Membership.init(), Entitlement.init(),
    ProductivityTask.init(), ProductivityOccurrence.init(),
  ]);
  server = createServer(app);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  vercelServer = createServer(vercelTasksHandler);
  await new Promise((resolve, reject) => {
    vercelServer.once('error', reject);
    vercelServer.listen(0, '127.0.0.1', resolve);
  });
  vercelBaseUrl = `http://127.0.0.1:${vercelServer.address().port}`;
}, { timeout: 180_000 });

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}), Session.deleteMany({}), Tenant.deleteMany({}), Membership.deleteMany({}),
    Entitlement.deleteMany({}), ProductivityTask.deleteMany({}), ProductivityOccurrence.deleteMany({}),
  ]);
});

after(async () => {
  if (server?.listening) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  if (vercelServer?.listening) await new Promise((resolve, reject) => vercelServer.close((error) => error ? reject(error) : resolve()));
  await mongoose.disconnect();
  await mongo?.stop();
}, { timeout: 30_000 });

test('explicit Vercel adapters load and dispatch authorized task requests', async () => {
  for (const handler of [vercelTasksHandler, vercelTaskHandler, vercelArchiveHandler, vercelOccurrencesHandler, vercelOccurrenceHandler]) {
    assert.equal(typeof handler, 'function');
  }
  const owner = await createIdentity('p09-owner@example.test');
  const tenant = await workspace([[owner, 'owner']]);
  const task = await create(owner, tenant, { title: 'Vercel synthetic task' });
  const response = await fetch(`${vercelBaseUrl}/api/life/v1/productivity/tasks?tenantId=${tenant._id}`, {
    headers: { Origin: origin, Cookie: owner.cookie },
  });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).items.map((item) => item.id), [task.id]);
});

test('quick capture, idempotency, state history, optimistic concurrency and archive', async () => {
  const owner = await createIdentity('p09-owner@example.test');
  const tenant = await workspace([[owner, 'owner']]);
  const key = randomUUID();
  const task = await create(owner, tenant, { title: 'Synthetic inbox task' }, key);
  assert.equal(task.status, 'inbox');
  assert.equal(task.estimatedMinutes, null);
  assert.equal(task.tenantId, undefined);
  assert.equal(task.userId, undefined);
  const replay = await create(owner, tenant, { title: 'Synthetic inbox task' }, key);
  assert.equal(replay.id, task.id);
  const conflict = await request(owner, tenant, '/tasks', {
    method: 'POST', body: { title: 'Different task' }, key,
  });
  assert.equal(conflict.status, 409);

  const completedResponse = await request(owner, tenant, `/tasks/${task.id}`, {
    method: 'PATCH', body: { version: task.version, status: 'completed', plannedDate: '2025-03-30', dueDate: '2025-04-03' },
  });
  const completed = await completedResponse.json();
  assert.equal(completedResponse.status, 200);
  assert.ok(completed.completedAt);
  assert.equal(completed.plannedDate, '2025-03-30');
  assert.equal(completed.dueDate, '2025-04-03');
  const stale = await request(owner, tenant, `/tasks/${task.id}`, {
    method: 'PATCH', body: { version: task.version, title: 'Stale' },
  });
  assert.equal(stale.status, 409);
  const reopenedResponse = await request(owner, tenant, `/tasks/${task.id}`, {
    method: 'PATCH', body: { version: completed.version, status: 'todo' },
  });
  const reopened = await reopenedResponse.json();
  assert.equal(reopened.completedAt, null);
  assert.deepEqual(reopened.events.map((event) => event.type), ['created', 'completed', 'reopened']);
  const archived = await request(owner, tenant, `/tasks/${task.id}/archive`, {
    method: 'POST', body: { version: reopened.version, archived: true },
  });
  assert.equal(archived.status, 200);
  const list = await request(owner, tenant, '/tasks');
  assert.equal(list.headers.get('cache-control'), 'no-store');
  assert.equal((await list.json()).items.length, 0);
  assert.equal((await request(owner, tenant, `/tasks/${task.id}`)).status, 200);
});

test('same-tenant owner, other tenant, missing entitlement and CSRF cannot access private tasks', async () => {
  const owner = await createIdentity('p09-owner@example.test');
  const member = await createIdentity('p09-member@example.test');
  const stranger = await createIdentity('p09-stranger@example.test');
  const tenant = await workspace([[owner, 'owner'], [member, 'member']]);
  const other = await workspace([[stranger, 'owner']]);
  const disabled = await workspace([[owner, 'owner']], false);
  const task = await create(member, tenant, { title: 'Private synthetic task' });

  assert.equal((await request(owner, tenant, `/tasks/${task.id}`)).status, 404);
  assert.equal((await request(stranger, tenant, `/tasks/${task.id}`)).status, 403);
  assert.equal((await request(stranger, other, `/tasks/${task.id}`)).status, 404);
  assert.equal((await request(owner, disabled, '/tasks')).status, 403);
  assert.equal((await request(member, tenant, '/tasks', {
    method: 'POST', body: { title: 'CSRF attempt' }, key: randomUUID(), csrf: false,
  })).status, 403);
  assert.equal((await request(owner, tenant, '/tasks', {
    method: 'POST', body: { title: 'Cross user child', parentTaskId: task.id }, key: randomUUID(),
  })).status, 404);
  assert.equal((await request(owner, tenant, '/tasks', {
    method: 'POST', body: { title: 'Identity spoof', userId: String(member.user._id) }, key: randomUUID(),
  })).status, 400);
});

test('one-level subtasks and paginated filters remain tenant and user scoped', async () => {
  const owner = await createIdentity('p09-owner@example.test');
  const tenant = await workspace([[owner, 'owner']]);
  const parent = await create(owner, tenant, { title: 'Parent', priority: 'high', tags: ['synthetic'] });
  const child = await create(owner, tenant, { title: 'Child', parentTaskId: parent.id, plannedDate: '2025-04-01' });
  assert.equal(child.parentTaskId, parent.id);
  const grandchild = await request(owner, tenant, '/tasks', {
    method: 'POST', body: { title: 'Grandchild', parentTaskId: child.id }, key: randomUUID(),
  });
  assert.equal(grandchild.status, 400);
  const cycle = await request(owner, tenant, `/tasks/${parent.id}`, {
    method: 'PATCH', body: { version: parent.version, parentTaskId: child.id },
  });
  assert.equal(cycle.status, 400);
  const filtered = await request(owner, tenant, '/tasks?priority=high&tag=synthetic&limit=1');
  assert.deepEqual((await filtered.json()).items.map((item) => item.id), [parent.id]);
  const page = await request(owner, tenant, '/tasks?limit=1');
  assert.equal((await page.json()).hasMore, true);
  const date = await request(owner, tenant, '/tasks?from=2025-04-01&to=2025-04-01');
  assert.deepEqual((await date.json()).items.map((item) => item.id), [child.id]);
});

test('simultaneous task updates do not overwrite the winning version', async () => {
  const owner = await createIdentity('p09-owner@example.test');
  const tenant = await workspace([[owner, 'owner']]);
  const task = await create(owner, tenant, { title: 'Concurrent task' });
  const responses = await Promise.all(['One', 'Two'].map((title) =>
    request(owner, tenant, `/tasks/${task.id}`, {
      method: 'PATCH', body: { version: task.version, title },
    })));
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
  const latest = await request(owner, tenant, `/tasks/${task.id}`);
  const saved = await latest.json();
  assert.equal(saved.version, task.version + 1);
  assert.ok(['One', 'Two'].includes(saved.title));
});

test('recurring occurrences are date-specific, stable and protect retries', async () => {
  const owner = await createIdentity('p09-owner@example.test');
  const tenant = await workspace([[owner, 'owner']]);
  const task = await create(owner, tenant, {
    title: 'Monthly synthetic task',
    recurrence: { frequency: 'monthly', startDate: '2024-01-31' },
  });
  const list = await request(owner, tenant, `/tasks/${task.id}/occurrences?from=2024-02-01&to=2024-04-30`);
  assert.deepEqual((await list.json()).items.map((item) => item.date), ['2024-02-29', '2024-03-31', '2024-04-30']);
  const complete = await request(owner, tenant, `/tasks/${task.id}/occurrences/2024-02-29`, {
    method: 'PUT', body: { version: 0, completed: true },
  });
  const completed = await complete.json();
  assert.equal(completed.completed, true);
  const replay = await request(owner, tenant, `/tasks/${task.id}/occurrences/2024-02-29`, {
    method: 'PUT', body: { version: 0, completed: true },
  });
  assert.equal(replay.status, 200);
  assert.deepEqual(await replay.json(), completed);
  assert.equal(completed.id, `${task.id}:2024-02-29`);
  const conflict = await request(owner, tenant, `/tasks/${task.id}/occurrences/2024-02-29`, {
    method: 'PUT', body: { version: 0, completed: false },
  });
  assert.equal(conflict.status, 409);
  const after = await request(owner, tenant, `/tasks/${task.id}/occurrences?from=2024-02-01&to=2024-03-31`);
  assert.deepEqual((await after.json()).items.map((item) => item.completed), [true, false]);
  assert.equal(await ProductivityOccurrence.countDocuments(), 1);
});
