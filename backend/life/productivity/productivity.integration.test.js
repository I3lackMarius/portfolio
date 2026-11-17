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
import ProductivityProject from './models/productivityProject.js';
import ProductivityMilestone from './models/productivityMilestone.js';
import ProductivityGoal from './models/productivityGoal.js';
import ProductivityPlanningBlock from './models/productivityPlanningBlock.js';
import ProductivityTimeEntry from './models/productivityTimeEntry.js';
import ProductivitySettings from './models/productivitySettings.js';
import vercelTasksHandler from '../../../api/life/v1/productivity/tasks.js';
import vercelTaskHandler from '../../../api/life/v1/productivity/tasks/[taskId].js';
import vercelArchiveHandler from '../../../api/life/v1/productivity/tasks/[taskId]/archive.js';
import vercelOccurrencesHandler from '../../../api/life/v1/productivity/tasks/[taskId]/occurrences.js';
import vercelOccurrenceHandler from '../../../api/life/v1/productivity/tasks/[taskId]/occurrences/[date].js';
import vercelProjectsHandler from '../../../api/life/v1/productivity/projects.js';
import vercelProjectHandler from '../../../api/life/v1/productivity/projects/[projectId].js';
import vercelMilestonesHandler from '../../../api/life/v1/productivity/projects/[projectId]/milestones.js';
import vercelMilestoneHandler from '../../../api/life/v1/productivity/milestones/[milestoneId].js';
import vercelGoalsHandler from '../../../api/life/v1/productivity/goals.js';
import vercelGoalHandler from '../../../api/life/v1/productivity/goals/[goalId].js';
import vercelPlanningHandler from '../../../api/life/v1/productivity/planning.js';
import vercelBlocksHandler from '../../../api/life/v1/productivity/planning/blocks.js';
import vercelBlockHandler from '../../../api/life/v1/productivity/planning/blocks/[blockId].js';
import vercelTimesHandler from '../../../api/life/v1/productivity/time-entries.js';
import vercelTimeHandler from '../../../api/life/v1/productivity/time-entries/[entryId].js';
import vercelSummaryHandler from '../../../api/life/v1/productivity/time-summary.js';
import vercelSettingsHandler from '../../../api/life/v1/productivity/settings.js';
import vercelAnalyticsHandler from '../../../api/life/v1/productivity/analytics.js';
import vercelOverviewHandler from '../../../api/life/v1/productivity/overview.js';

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
    ProductivityProject.init(), ProductivityMilestone.init(), ProductivityGoal.init(),
    ProductivityPlanningBlock.init(), ProductivityTimeEntry.init(), ProductivitySettings.init(),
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
    ProductivityProject.deleteMany({}), ProductivityMilestone.deleteMany({}), ProductivityGoal.deleteMany({}),
    ProductivityPlanningBlock.deleteMany({}), ProductivityTimeEntry.deleteMany({}), ProductivitySettings.deleteMany({}),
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
  for (const handler of [vercelProjectsHandler, vercelProjectHandler, vercelMilestonesHandler, vercelMilestoneHandler, vercelGoalsHandler, vercelGoalHandler]) {
    assert.equal(typeof handler, 'function');
  }
  for (const handler of [vercelPlanningHandler, vercelBlocksHandler, vercelBlockHandler, vercelTimesHandler, vercelTimeHandler, vercelSummaryHandler, vercelSettingsHandler, vercelAnalyticsHandler, vercelOverviewHandler]) {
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

test('project milestones and linked tasks retain explicit state and history through archive', async () => {
  const owner = await createIdentity('p09-owner@example.test');
  const tenant = await workspace([[owner, 'owner']]);
  const projectKey = randomUUID();
  const makeProject = () => request(owner, tenant, '/projects', {
    method: 'POST', body: { name: 'Synthetic project', status: 'active' }, key: projectKey,
  });
  const project = await (await makeProject()).json();
  assert.equal((await (await makeProject()).json()).id, project.id);
  const changedKey = await request(owner, tenant, '/projects', {
    method: 'POST', body: { name: 'Different project' }, key: projectKey,
  });
  assert.equal(changedKey.status, 409);
  const milestoneResponse = await request(owner, tenant, `/projects/${project.id}/milestones`, {
    method: 'POST', body: { name: 'Synthetic milestone', targetDate: '2025-03-30', order: 2 }, key: randomUUID(),
  });
  assert.equal(milestoneResponse.status, 200);
  const milestone = await milestoneResponse.json();
  const task = await create(owner, tenant, { title: 'Synthetic task', projectId: project.id, milestoneId: milestone.id, estimatedMinutes: 45 });
  await create(owner, tenant, { title: 'Blocked task', projectId: project.id, status: 'blocked' });
  const completed = await request(owner, tenant, `/tasks/${task.id}`, {
    method: 'PATCH', body: { version: task.version, status: 'completed' },
  });
  assert.equal(completed.status, 200);
  const details = await (await request(owner, tenant, `/projects/${project.id}`)).json();
  assert.deepEqual(
    [details.metrics.total, details.metrics.completed, details.metrics.open, details.metrics.blocked, details.metrics.progressPercent],
    [2, 1, 1, 1, 50],
  );
  assert.equal(details.metrics.estimatedMinutes, 45);
  assert.equal(details.metrics.unestimatedTasks, 1);
  assert.equal(details.metrics.actualMinutes, null);
  assert.equal(details.status, 'active');
  const filtered = await (await request(owner, tenant, `/tasks?projectId=${project.id}&milestoneId=${milestone.id}`)).json();
  assert.deepEqual(filtered.items.map((item) => item.id), [task.id]);
  const ordered = await request(owner, tenant, `/milestones/${milestone.id}`, {
    method: 'PATCH', body: { version: milestone.version, status: 'completed', order: 1 },
  });
  assert.equal((await ordered.json()).status, 'completed');
  const archived = await request(owner, tenant, `/projects/${project.id}`, {
    method: 'PATCH', body: { version: project.version, status: 'archived' },
  });
  assert.equal(archived.status, 200);
  assert.equal((await request(owner, tenant, `/tasks/${task.id}`)).status, 200);
  assert.equal((await (await request(owner, tenant, '/projects')).json()).items.length, 0);
  assert.equal((await (await request(owner, tenant, '/projects?status=archived')).json()).items.length, 1);
});

test('binary, numeric and linked-milestone goals calculate only supported progress', async () => {
  const owner = await createIdentity('p09-owner@example.test');
  const tenant = await workspace([[owner, 'owner']]);
  const post = (path, body) => request(owner, tenant, path, { method: 'POST', body, key: randomUUID() });
  const project = await (await post('/projects', { name: 'Synthetic project' })).json();
  const binary = await (await post('/goals', { title: 'Binary', measurement: 'binary' })).json();
  assert.equal(binary.progress.percent, 0);
  const achievedResponse = await request(owner, tenant, `/goals/${binary.id}`, {
    method: 'PATCH', body: { version: binary.version, achieved: true },
  });
  const achieved = await achievedResponse.json();
  assert.equal(achieved.progress.percent, 100);
  assert.equal(achieved.status, 'planned');
  assert.equal(achieved.events.at(-1).type, 'progress_updated');
  const numeric = await (await post('/goals', {
    title: 'Numeric', measurement: 'numeric', initialValue: 10, targetValue: 0, currentValue: 4, unit: 'hours',
  })).json();
  assert.equal(numeric.progress.percent, 60);
  const overshot = await request(owner, tenant, `/goals/${numeric.id}`, {
    method: 'PATCH', body: { version: numeric.version, currentValue: -1 },
  });
  assert.equal((await overshot.json()).progress.remaining, 0);
  const milestonesGoal = await (await post('/goals', {
    title: 'Milestones', measurement: 'milestones', projectId: project.id,
  })).json();
  assert.equal(milestonesGoal.progress.percent, null);
  const first = await (await post(`/projects/${project.id}/milestones`, { name: 'First', goalId: milestonesGoal.id })).json();
  await post(`/projects/${project.id}/milestones`, { name: 'Second', goalId: milestonesGoal.id });
  await request(owner, tenant, `/milestones/${first.id}`, { method: 'PATCH', body: { version: first.version, status: 'completed' } });
  const progress = await (await request(owner, tenant, `/goals/${milestonesGoal.id}`)).json();
  assert.equal(progress.progress.percent, 50);
  assert.equal(progress.progress.remaining, 1);
  const incompatible = await post('/goals', { title: 'Bad', measurement: 'binary', currentValue: 5 });
  assert.equal(incompatible.status, 400);
});

test('project and goal references enforce user and tenant isolation and version conflicts', async () => {
  const owner = await createIdentity('p09-owner@example.test');
  const member = await createIdentity('p09-member@example.test');
  const tenant = await workspace([[owner, 'owner'], [member, 'member']]);
  const other = await workspace([[owner, 'owner']]);
  const projectResponse = await request(member, tenant, '/projects', {
    method: 'POST', body: { name: 'Private project' }, key: randomUUID(),
  });
  const project = await projectResponse.json();
  assert.equal((await request(owner, tenant, `/projects/${project.id}`)).status, 404);
  assert.equal((await request(member, other, `/projects/${project.id}`)).status, 403);
  assert.equal((await request(owner, tenant, '/tasks', {
    method: 'POST', body: { title: 'Invalid link', projectId: project.id }, key: randomUUID(),
  })).status, 404);
  assert.equal((await request(owner, tenant, '/goals', {
    method: 'POST', body: { title: 'Invalid link', measurement: 'binary', projectId: project.id }, key: randomUUID(),
  })).status, 404);
  const results = await Promise.all(['One', 'Two'].map((name) =>
    request(member, tenant, `/projects/${project.id}`, {
      method: 'PATCH', body: { version: project.version, name },
    })));
  assert.deepEqual(results.map((response) => response.status).sort(), [200, 409]);
});

test('goal and milestone writes enforce isolation, CSRF, optimistic concurrency and replay after archive', async () => {
  const owner = await createIdentity('p09-owner@example.test');
  const member = await createIdentity('p09-member@example.test');
  const tenant = await workspace([[owner, 'owner'], [member, 'member']]);
  const other = await workspace([[member, 'owner']]);
  const post = (path, body, key = randomUUID()) => request(member, tenant, path, { method: 'POST', body, key });
  const project = await (await post('/projects', { name: 'Private project' })).json();
  const goalKey = randomUUID();
  const goalBody = { title: 'Private goal', measurement: 'milestones', projectId: project.id };
  const goal = await (await post('/goals', goalBody, goalKey)).json();
  const milestoneKey = randomUUID();
  const milestoneBody = { name: 'Private milestone', goalId: goal.id };
  const milestone = await (await post(`/projects/${project.id}/milestones`, milestoneBody, milestoneKey)).json();
  assert.equal((await request(owner, tenant, `/goals/${goal.id}`)).status, 404);
  assert.equal((await request(member, other, `/goals/${goal.id}`)).status, 404);
  assert.equal((await request(owner, tenant, `/projects/${project.id}/milestones`)).status, 404);
  assert.equal((await request(member, tenant, `/milestones/${milestone.id}`, {
    method: 'PATCH', body: { version: milestone.version, status: 'completed' }, csrf: false,
  })).status, 403);
  const updates = await Promise.all(['completed', 'cancelled'].map((status) =>
    request(member, tenant, `/milestones/${milestone.id}`, {
      method: 'PATCH', body: { version: milestone.version, status },
    })));
  assert.deepEqual(updates.map((response) => response.status).sort(), [200, 409]);
  const goalUpdates = await Promise.all(['active', 'completed'].map((status) =>
    request(member, tenant, `/goals/${goal.id}`, {
      method: 'PATCH', body: { version: goal.version, status },
    })));
  assert.deepEqual(goalUpdates.map((response) => response.status).sort(), [200, 409]);
  assert.equal((await request(member, tenant, `/projects/${project.id}`, {
    method: 'PATCH', body: { version: project.version, status: 'archived' },
  })).status, 200);
  assert.equal((await (await post('/goals', goalBody, goalKey)).json()).id, goal.id);
  assert.equal((await (await post(`/projects/${project.id}/milestones`, milestoneBody, milestoneKey)).json()).id, milestone.id);
});

test('planner separates planned and actual time, warns on overlaps and preserves corrections', async () => {
  const owner = await createIdentity('p09-owner@example.test');
  const tenant = await workspace([[owner, 'owner']]);
  const post = (path, body, key = randomUUID()) => request(owner, tenant, path, { method: 'POST', body, key });
  const project = await (await post('/projects', { name: 'Synthetic project' })).json();
  const task = await create(owner, tenant, { title: 'Synthetic task', projectId: project.id, plannedDate: '2025-03-24', estimatedMinutes: 45 });
  const settings = await (await request(owner, tenant, '/settings', {
    method: 'PUT', body: { version: 0, weeklyCapacityMinutes: 60, timezone: 'Europe/Rome' },
  })).json();
  assert.equal(settings.weeklyCapacityMinutes, 60);
  const key = randomUUID();
  const blockBody = {
    title: 'Synthetic block', date: '2025-03-24', startTime: '09:00', endTime: '10:00',
    timezone: 'Europe/Rome', taskId: task.id,
  };
  const block = await (await post('/planning/blocks', blockBody, key)).json();
  assert.equal(block.projectId, project.id);
  assert.equal((await (await post('/planning/blocks', blockBody, key)).json()).id, block.id);
  await post('/planning/blocks', { ...blockBody, title: 'Overlap', startTime: '09:30', endTime: '10:30' });
  const entry = await (await post('/time-entries', { taskId: task.id, date: '2025-03-24', mode: 'duration', minutes: 25 })).json();
  assert.equal(entry.projectId, project.id);
  const correctedResponse = await request(owner, tenant, `/time-entries/${entry.id}`, {
    method: 'PATCH', body: { version: entry.version, minutes: 35 },
  });
  const corrected = await correctedResponse.json();
  assert.equal(corrected.events.at(-1).previousMinutes, 25);
  const plannerResponse = await request(owner, tenant, '/planning?from=2025-03-24&to=2025-03-30');
  const planner = await plannerResponse.json();
  assert.equal(plannerResponse.status, 200);
  assert.equal(planner.blocks.length, 2);
  assert.ok(planner.blocks.every((item) => item.hasConflict));
  assert.deepEqual(planner.totals, { plannedMinutes: 120, actualMinutes: 35, weeklyCapacityMinutes: 60, overCapacity: true });
  assert.equal(planner.scheduled[0].id, task.id);
  const dashboard = await (await request(owner, tenant, `/projects/${project.id}`)).json();
  assert.equal(dashboard.metrics.estimatedMinutes, 45);
  assert.equal(dashboard.metrics.actualMinutes, 35);
  const summary = await (await request(owner, tenant, `/time-summary?from=2025-03-24&to=2025-03-30&taskId=${task.id}&projectId=${project.id}`)).json();
  assert.equal(summary.totalMinutes, 35);
  assert.deepEqual(summary.items, [{ taskId: task.id, projectId: project.id, minutes: 35 }]);
  const cancelled = await request(owner, tenant, `/time-entries/${entry.id}`, {
    method: 'PATCH', body: { version: corrected.version, status: 'cancelled' },
  });
  assert.equal(cancelled.status, 200);
  assert.equal((await (await request(owner, tenant, '/planning?from=2025-03-24&to=2025-03-30')).json()).totals.actualMinutes, 0);
  const including = await (await request(owner, tenant, '/planning?from=2025-03-24&to=2025-03-30&includeCancelled=true')).json();
  assert.equal(including.entries[0].status, 'cancelled');
  assert.equal(including.totals.actualMinutes, 0);
  const restored = await request(owner, tenant, `/time-entries/${entry.id}`, {
    method: 'PATCH', body: { version: including.entries[0].version, status: 'active' },
  });
  assert.equal(restored.status, 200);
  assert.equal((await (await request(owner, tenant, '/planning?from=2025-03-24&to=2025-03-30')).json()).totals.actualMinutes, 35);
});

test('planner validates recurring occurrences, time zones, privacy and concurrent changes', async () => {
  const owner = await createIdentity('p09-owner@example.test');
  const member = await createIdentity('p09-member@example.test');
  const tenant = await workspace([[owner, 'owner'], [member, 'member']]);
  const task = await create(member, tenant, { title: 'Recurring task', recurrence: { frequency: 'daily', startDate: '2025-03-28' } });
  const body = {
    title: 'Recurring work', date: '2025-03-30', startTime: '01:30', endTime: '03:30',
    timezone: 'Europe/Rome', taskId: task.id, occurrenceDate: '2025-03-29',
  };
  const response = await request(member, tenant, '/planning/blocks', { method: 'POST', body, key: randomUUID() });
  assert.equal(response.status, 200);
  const block = await response.json();
  assert.equal(block.minutes, 60);
  assert.equal((await request(owner, tenant, `/planning/blocks/${block.id}`, {
    method: 'PATCH', body: { version: block.version, title: 'Not allowed' },
  })).status, 404);
  const invalid = await request(member, tenant, '/planning/blocks', {
    method: 'POST', body: { ...body, startTime: '02:30' }, key: randomUUID(),
  });
  assert.equal(invalid.status, 400);
  const planner = await (await request(member, tenant, '/planning?from=2025-03-29&to=2025-03-30')).json();
  assert.deepEqual(planner.occurrences.map((item) => item.date), ['2025-03-29', '2025-03-30']);
  const results = await Promise.all(['One', 'Two'].map((title) =>
    request(member, tenant, `/planning/blocks/${block.id}`, { method: 'PATCH', body: { version: block.version, title } })));
  assert.deepEqual(results.map((item) => item.status).sort(), [200, 409]);
  const crossUser = await request(owner, tenant, '/time-entries', {
    method: 'POST', body: { taskId: task.id, date: '2025-03-29', occurrenceDate: '2025-03-29', minutes: 5 }, key: randomUUID(),
  });
  assert.equal(crossUser.status, 404);
});

test('manual time intervals resolve repeated clock times and settings reject stale updates', async () => {
  const owner = await createIdentity('p09-owner@example.test');
  const tenant = await workspace([[owner, 'owner']]);
  const task = await create(owner, tenant, { title: 'Synthetic interval task' });
  const interval = {
    taskId: task.id, date: '2025-10-26', mode: 'interval', startTime: '02:30', endTime: '03:30', timezone: 'Europe/Rome',
  };
  const ambiguous = await request(owner, tenant, '/time-entries', { method: 'POST', body: interval, key: randomUUID() });
  assert.equal(ambiguous.status, 400);
  const response = await request(owner, tenant, '/time-entries', {
    method: 'POST', body: { ...interval, startChoice: 'earlier' }, key: randomUUID(),
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).minutes, 120);
  const body = { version: 0, weeklyCapacityMinutes: 0, timezone: 'Europe/Rome' };
  assert.equal((await request(owner, tenant, '/settings', { method: 'PUT', body })).status, 200);
  assert.equal((await request(owner, tenant, '/settings', { method: 'PUT', body })).status, 409);
});

test('integrated productivity metrics use complete synthetic API data and preserve privacy', async () => {
  const owner = await createIdentity('p09-owner@example.test');
  const member = await createIdentity('p09-member@example.test');
  const tenant = await workspace([[owner, 'owner'], [member, 'member']]);
  const post = (path, body) => request(owner, tenant, path, { method: 'POST', body, key: randomUUID() });
  const todayDate = globalThis.Temporal.Now.plainDateISO('Europe/Rome');
  const today = todayDate.toString();
  const from = todayDate.subtract({ days: todayDate.dayOfWeek - 1 }).toString();
  const to = globalThis.Temporal.PlainDate.from(from).add({ days: 6 }).toString();
  const project = await (await post('/projects', { name: 'Synthetic metrics project', status: 'active' })).json();
  const tasks = [];
  for (const [title, status, estimatedMinutes] of [
    ['A', 'completed', 60], ['B', 'in_progress', 120], ['C', 'completed', 30], ['D', 'blocked', null],
  ]) {
    tasks.push(await create(owner, tenant, {
      title, status, estimatedMinutes, projectId: project.id, plannedDate: today,
      ...(title === 'D' ? { dueDate: todayDate.subtract({ days: 1 }).toString() } : {}),
    }));
  }
  assert.equal((await post(`/projects/${project.id}/milestones`, { name: 'Synthetic milestone', targetDate: today })).status, 200);
  for (const [index, minutes] of [75, 90, 25].entries()) {
    assert.equal((await post('/time-entries', { taskId: tasks[index].id, date: today, minutes })).status, 200);
  }
  assert.equal((await request(owner, tenant, '/settings', {
    method: 'PUT', body: { version: 0, weeklyCapacityMinutes: 600, timezone: 'Europe/Rome' },
  })).status, 200);
  for (let hour = 8; hour < 15; hour += 1) {
    const pad = (value) => String(value).padStart(2, '0');
    assert.equal((await post('/planning/blocks', {
      title: 'Synthetic block', date: today, startTime: `${pad(hour)}:00`,
      endTime: `${pad(hour + 1)}:00`, timezone: 'Europe/Rome',
    })).status, 200);
  }
  const goal = await (await post('/goals', {
    title: 'Synthetic measurable goal', measurement: 'numeric', initialValue: 0, targetValue: 40, currentValue: 10, unit: 'hours', targetDate: today,
  })).json();
  assert.equal(goal.progress.percent, 25);
  assert.equal(goal.progress.remaining, 30);
  const path = `/analytics?from=${from}&to=${to}&today=${today}&timezone=Europe%2FRome`;
  const result = await request(owner, tenant, path);
  assert.equal(result.status, 200);
  const data = await result.json();
  assert.deepEqual(
    [data.tasks.total, data.tasks.completed, data.tasks.inProgress, data.tasks.blocked, data.tasks.completionPercent],
    [4, 2, 1, 1, 50],
  );
  assert.equal(data.tasks.estimatedMinutes, 210);
  assert.equal(data.tasks.withoutEstimate, 1);
  assert.equal(data.tasks.completedInPeriod, 2);
  assert.equal(data.projects.active, 1);
  assert.equal(data.projects.items[0].status, 'active');
  assert.equal(data.projects.items[0].metrics.progressPercent, 50);
  assert.equal(data.time.actualMinutes, 190);
  assert.equal(data.time.paired.estimatedMinutes, 210);
  assert.equal(data.time.paired.actualMinutes, 190);
  assert.equal(data.time.paired.differenceMinutes, -20);
  assert.equal(data.time.byProject[0].name, 'Synthetic metrics project');
  assert.equal(data.insights.overdue[0].title, 'D');
  assert.equal(data.insights.blocked[0].title, 'D');
  assert.equal(data.insights.upcomingMilestones[0].title, 'Synthetic milestone');
  assert.equal(data.insights.upcomingGoals[0].title, 'Synthetic measurable goal');
  assert.equal(data.insights.overCapacity, false);
  assert.equal(data.insights.significantTimeDifference, false);
  assert.deepEqual(
    [data.time.week.capacityMinutes, data.time.week.plannedMinutes, data.time.week.remainingMinutes],
    [600, 420, 180],
  );
  assert.equal(data.completedByWeek.reduce((sum, item) => sum + item.count, 0), 2);
  const privateData = await (await request(member, tenant, path)).json();
  assert.equal(privateData.tasks.total, 0);
  assert.equal(privateData.projects.active, 0);
  assert.equal(privateData.time.actualMinutes, 0);
  const overview = await (await request(owner, tenant, '/overview')).json();
  assert.deepEqual([overview.tasks.total, overview.tasks.completed, overview.tasks.open], [4, 2, 2]);
  assert.equal(overview.projects.items[0].progressPercent, 50);
  assert.equal(overview.projects.items[0].milestones[0].name, 'Synthetic milestone');
  const privateOverview = await (await request(member, tenant, '/overview')).json();
  assert.equal(privateOverview.tasks.total, 0);
  assert.equal(privateOverview.projects.items.length, 0);
  const otherTenant = await workspace([[owner, 'owner']], false);
  assert.equal((await request(owner, otherTenant, '/overview')).status, 403);
  assert.equal((await request(owner, otherTenant, path)).status, 403);
  assert.equal((await request(owner, tenant, '/analytics?from=2026-01-01&to=2028-01-01&today=2026-01-01&timezone=Europe%2FRome')).status, 400);
});

test('analytics aggregates beyond list pagination and distinguishes missing estimates and capacity', async () => {
  const owner = await createIdentity('p09-aggregate@example.test');
  const tenant = await workspace([[owner, 'owner']]);
  const date = globalThis.Temporal.Now.plainDateISO('Europe/Rome').toString();
  for (let index = 0; index < 105; index += 1) {
    await create(owner, tenant, { title: `Synthetic ${index}`, plannedDate: date, status: 'todo' });
  }
  const response = await request(owner, tenant, `/analytics?from=${date}&to=${date}&today=${date}&timezone=Europe%2FRome`);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.tasks.total, 105);
  assert.equal(data.tasks.plannedToday, 105);
  assert.equal(data.tasks.withoutEstimate, 105);
  assert.equal(data.tasks.estimatedCount, 0);
  assert.equal(data.time.paired.differenceMinutes, null);
  assert.equal(data.insights.overCapacity, null);
  const overview = await (await request(owner, tenant, '/overview')).json();
  assert.equal(overview.tasks.total, 105);
  assert.equal(overview.tasks.items.length, 5);
});

test('analytics flags capacity and meaningful paired time differences without inventing data', async () => {
  const owner = await createIdentity('p09-insight@example.test');
  const tenant = await workspace([[owner, 'owner']]);
  const date = globalThis.Temporal.Now.plainDateISO('Europe/Rome').toString();
  const task = await create(owner, tenant, { title: 'Estimated work', estimatedMinutes: 60 });
  const post = (path, body) => request(owner, tenant, path, { method: 'POST', body, key: randomUUID() });
  assert.equal((await post('/time-entries', { taskId: task.id, date, minutes: 120 })).status, 200);
  assert.equal((await post('/planning/blocks', { title: 'Scheduled work', date, startTime: '10:00', endTime: '11:00', timezone: 'Europe/Rome' })).status, 200);
  assert.equal((await request(owner, tenant, '/settings', {
    method: 'PUT', body: { version: 0, weeklyCapacityMinutes: 30, timezone: 'Europe/Rome' },
  })).status, 200);
  const response = await request(owner, tenant, `/analytics?from=${date}&to=${date}&today=${date}&timezone=Europe%2FRome`);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.time.paired.differenceMinutes, 60);
  assert.equal(data.insights.significantTimeDifference, true);
  assert.equal(data.insights.overCapacity, true);
  assert.equal(data.time.week.remainingMinutes, 0);
});
