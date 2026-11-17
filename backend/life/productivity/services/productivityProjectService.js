import mongoose from 'mongoose';
import {
  assertDateOrder, assertGoalMeasurement, goalProgress,
  validateGoal, validateMilestone, validateProject,
} from '../domain/projects.js';
import ProductivityGoal from '../models/productivityGoal.js';
import ProductivityMilestone from '../models/productivityMilestone.js';
import ProductivityProject from '../models/productivityProject.js';
import ProductivityTask from '../models/productivityTask.js';
import { productivityError } from '../productivityErrors.js';
import {
  assertProductivityId as id, assertProductivityVersion as version,
  idempotencyKey, requestHash, scoped as scope,
} from '../productivityUtils.js';

const publicEntity = (entity) => {
  const data = entity.toObject ? entity.toObject() : { ...entity };
  const result = { ...data, id: String(data._id) };
  for (const field of ['_id', 'tenantId', 'userId', 'creationKeyHash', 'requestHash']) delete result[field];
  for (const field of ['projectId', 'goalId']) {
    if (field in result) result[field] = result[field] ? String(result[field]) : null;
  }
  return result;
};

const find = async (model, context, entityId, code) => {
  const entity = await model.findOne({ ...scope(context), _id: id(entityId) });
  if (!entity) throw productivityError(404, code);
  return entity;
};

const findProject = (context, projectId) =>
  find(ProductivityProject, context, projectId, 'PRODUCTIVITY_PROJECT_NOT_FOUND');
const findGoal = (context, goalId) =>
  find(ProductivityGoal, context, goalId, 'PRODUCTIVITY_GOAL_NOT_FOUND');
const findMilestone = (context, milestoneId) =>
  find(ProductivityMilestone, context, milestoneId, 'PRODUCTIVITY_MILESTONE_NOT_FOUND');

const findReplay = async (model, context, key, fingerprintInput) => {
  const creationKeyHash = idempotencyKey(key);
  const fingerprint = requestHash(fingerprintInput);
  const filter = { ...scope(context), creationKeyHash };
  const existing = await model.findOne(filter).select('+requestHash +creationKeyHash');
  if (existing && existing.requestHash !== fingerprint) throw productivityError(409, 'IDEMPOTENCY_KEY_REUSED');
  return { existing, creationKeyHash, fingerprint, filter };
};

const create = async (model, context, data, key, fingerprintInput = data) => {
  const { existing, creationKeyHash, fingerprint, filter } = await findReplay(model, context, key, fingerprintInput);
  if (existing) return existing;
  try {
    return await model.create({
      ...scope(context), ...data, creationKeyHash, requestHash: fingerprint,
      events: [{ type: 'created', at: new Date() }],
    });
  } catch (error) {
    if (error?.code !== 11000) throw error;
    const duplicate = await model.findOne(filter).select('+requestHash +creationKeyHash');
    if (!duplicate) throw error;
    if (duplicate.requestHash !== fingerprint) throw productivityError(409, 'IDEMPOTENCY_KEY_REUSED');
    return duplicate;
  }
};

const update = async (model, context, current, expectedVersion, changes, event) => {
  const updated = await model.findOneAndUpdate(
    { ...scope(context), _id: current._id, version: expectedVersion },
    { $set: changes, $inc: { version: 1 }, $push: { events: event } },
    { new: true, runValidators: true },
  );
  if (!updated) throw productivityError(409, 'PRODUCTIVITY_VERSION_CONFLICT');
  return updated;
};

const changesAndVersion = (body, validate) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new TypeError('Invalid body.');
  const { version: expectedVersion, ...input } = body;
  version(expectedVersion);
  const changes = validate(input);
  if (!Object.keys(changes).length) throw new TypeError('No changes.');
  return { changes, expectedVersion };
};

const pagination = (query, extra = []) => {
  if (Object.keys(query).some((key) => !['tenantId', 'page', 'limit', ...extra].includes(key))) {
    throw new TypeError('Invalid query.');
  }
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? 30 : Number(query.limit);
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000 ||
      !Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new TypeError('Invalid pagination.');
  return { page, limit, skip: (page - 1) * limit };
};

const aggregateScope = (context) => ({
  tenantId: new mongoose.Types.ObjectId(String(context.tenantId)),
  userId: new mongoose.Types.ObjectId(String(context.userId)),
});

const projectMetrics = async (context, projects) => {
  if (!projects.length) return new Map();
  const rows = await ProductivityTask.aggregate([
    { $match: { ...aggregateScope(context), projectId: { $in: projects.map((project) => project._id) }, archived: false } },
    { $group: {
      _id: '$projectId',
      total: { $sum: 1 },
      completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
      open: { $sum: { $cond: [{ $in: ['$status', ['inbox', 'todo', 'in_progress', 'blocked']] }, 1, 0] } },
      blocked: { $sum: { $cond: [{ $eq: ['$status', 'blocked'] }, 1, 0] } },
      estimatedMinutes: { $sum: { $ifNull: ['$estimatedMinutes', 0] } },
      estimatedCount: { $sum: { $cond: [{ $ne: ['$estimatedMinutes', null] }, 1, 0] } },
      lastActivity: { $max: '$updatedAt' },
    } },
  ]);
  return new Map(rows.map((row) => [String(row._id), row]));
};

const withProjectMetrics = (project, metrics) => {
  const row = metrics.get(String(project._id));
  const total = row?.total ?? 0;
  const completed = row?.completed ?? 0;
  return {
    ...publicEntity(project),
    metrics: {
      total, completed, open: row?.open ?? 0, blocked: row?.blocked ?? 0,
      progressPercent: total ? completed / total * 100 : null,
      estimatedMinutes: row?.estimatedCount ? row.estimatedMinutes : null,
      unestimatedTasks: total - (row?.estimatedCount ?? 0),
      actualMinutes: null,
      lastActivity: row?.lastActivity && row.lastActivity > project.updatedAt ? row.lastActivity : project.updatedAt,
    },
  };
};

const milestoneCounts = async (context, goals) => {
  if (!goals.length) return new Map();
  const rows = await ProductivityMilestone.aggregate([
    { $match: {
      ...aggregateScope(context), goalId: { $in: goals.map((goal) => goal._id) }, status: { $ne: 'cancelled' },
    } },
    { $group: {
      _id: '$goalId', total: { $sum: 1 },
      completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
    } },
  ]);
  return new Map(rows.map((row) => [String(row._id), row]));
};

const withGoalProgress = (goal, counts) => {
  const data = publicEntity(goal);
  const today = new Date().toISOString().slice(0, 10);
  const remainingDays = data.targetDate
    ? (Date.parse(`${data.targetDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000
    : null;
  return {
    ...data,
    progress: {
      ...goalProgress(data, counts.get(data.id)),
      remainingDays,
    },
  };
};

const assertProjectLink = async (context, projectId) => {
  if (!projectId) return null;
  const project = await findProject(context, projectId);
  if (project.status === 'archived') throw productivityError(409, 'PRODUCTIVITY_PROJECT_ARCHIVED');
  return project;
};

const assertMilestoneGoal = async (context, goalId) => {
  if (!goalId) return;
  const goal = await findGoal(context, goalId);
  if (goal.status === 'archived' || goal.measurement !== 'milestones') {
    throw productivityError(400, 'PRODUCTIVITY_INVALID_GOAL_LINK');
  }
};

const createProject = async (context, input, key) => {
  const changes = validateProject(input, true);
  assertDateOrder(changes.startDate, changes.dueDate);
  const project = await create(ProductivityProject, context, changes, key);
  return withProjectMetrics(project, await projectMetrics(context, [project]));
};

const updateProject = async (context, projectId, body) => {
  const { changes, expectedVersion } = changesAndVersion(body, validateProject);
  const current = await findProject(context, projectId);
  const merged = { ...current.toObject(), ...changes };
  assertDateOrder(merged.startDate, merged.dueDate);
  const project = await update(ProductivityProject, context, current, expectedVersion, changes, {
    type: changes.status && changes.status !== current.status ? 'status_changed' : 'updated',
    at: new Date(), from: current.status, to: changes.status ?? current.status,
  });
  return withProjectMetrics(project, await projectMetrics(context, [project]));
};

const listProjects = async (context, query) => {
  const { page, limit, skip } = pagination(query, ['status']);
  const filter = { ...scope(context), status: query.status || { $ne: 'archived' } };
  if (query.status && !['planned', 'active', 'paused', 'completed', 'cancelled', 'archived'].includes(query.status)) {
    throw new TypeError('Invalid status.');
  }
  const records = await ProductivityProject.find(filter).sort({ updatedAt: -1, _id: 1 }).skip(skip).limit(limit + 1);
  const hasMore = records.length > limit;
  const projects = records.slice(0, limit);
  const metrics = await projectMetrics(context, projects);
  return { items: projects.map((project) => withProjectMetrics(project, metrics)), page, hasMore };
};

const getProject = async (context, projectId) => {
  const project = await findProject(context, projectId);
  return withProjectMetrics(project, await projectMetrics(context, [project]));
};

const createMilestone = async (context, projectId, input, key) => {
  id(projectId);
  const changes = validateMilestone(input, true);
  const fingerprint = { ...changes, projectId };
  const { existing } = await findReplay(ProductivityMilestone, context, key, fingerprint);
  if (existing) return publicEntity(existing);
  const project = await assertProjectLink(context, projectId);
  await assertMilestoneGoal(context, changes.goalId);
  return publicEntity(await create(
    ProductivityMilestone, context, { ...changes, projectId: project._id }, key,
    fingerprint,
  ));
};

const updateMilestone = async (context, milestoneId, body) => {
  const { changes, expectedVersion } = changesAndVersion(body, validateMilestone);
  const current = await findMilestone(context, milestoneId);
  await assertProjectLink(context, String(current.projectId));
  if ('goalId' in changes) await assertMilestoneGoal(context, changes.goalId);
  const updated = await update(ProductivityMilestone, context, current, expectedVersion, changes, {
    type: changes.status && changes.status !== current.status ? 'status_changed' : 'updated',
    at: new Date(), from: current.status, to: changes.status ?? current.status,
  });
  return publicEntity(updated);
};

const listMilestones = async (context, projectId, query) => {
  await findProject(context, projectId);
  const { page, limit, skip } = pagination(query);
  const records = await ProductivityMilestone.find({ ...scope(context), projectId })
    .sort({ order: 1, targetDate: 1, _id: 1 }).skip(skip).limit(limit + 1);
  return { items: records.slice(0, limit).map(publicEntity), page, hasMore: records.length > limit };
};

const createGoal = async (context, input, key) => {
  const changes = validateGoal(input, true);
  assertDateOrder(changes.startDate, changes.targetDate);
  assertGoalMeasurement(changes);
  const { existing } = await findReplay(ProductivityGoal, context, key, changes);
  if (existing) return withGoalProgress(existing, await milestoneCounts(context, [existing]));
  await assertProjectLink(context, changes.projectId);
  const goal = await create(ProductivityGoal, context, changes, key);
  return withGoalProgress(goal, await milestoneCounts(context, [goal]));
};

const updateGoal = async (context, goalId, body) => {
  const { changes, expectedVersion } = changesAndVersion(body, validateGoal);
  const current = await findGoal(context, goalId);
  if ('measurement' in changes && changes.measurement !== current.measurement) {
    throw productivityError(409, 'PRODUCTIVITY_MEASUREMENT_IMMUTABLE');
  }
  const merged = { ...current.toObject(), ...changes };
  assertDateOrder(merged.startDate, merged.targetDate);
  assertGoalMeasurement(merged);
  if ('projectId' in changes) {
    await assertProjectLink(context, changes.projectId);
  }
  const progressChanged = ('currentValue' in changes && changes.currentValue !== current.currentValue) ||
    ('achieved' in changes && changes.achieved !== current.achieved);
  const event = {
    type: progressChanged ? 'progress_updated'
      : changes.status && changes.status !== current.status ? 'status_changed' : 'updated',
    at: new Date(),
    ...(changes.status && changes.status !== current.status ? { from: current.status, to: changes.status } : {}),
    ...('currentValue' in changes ? { previousValue: current.currentValue, currentValue: changes.currentValue } : {}),
    ...('achieved' in changes ? { achieved: changes.achieved } : {}),
  };
  const goal = await update(ProductivityGoal, context, current, expectedVersion, changes, event);
  return withGoalProgress(goal, await milestoneCounts(context, [goal]));
};

const listGoals = async (context, query) => {
  const { page, limit, skip } = pagination(query, ['status', 'projectId']);
  const filter = { ...scope(context), status: query.status || { $ne: 'archived' } };
  if (query.status && !['planned', 'active', 'completed', 'cancelled', 'archived'].includes(query.status)) {
    throw new TypeError('Invalid status.');
  }
  if (query.projectId) filter.projectId = id(query.projectId);
  const records = await ProductivityGoal.find(filter).sort({ updatedAt: -1, _id: 1 }).skip(skip).limit(limit + 1);
  const goals = records.slice(0, limit);
  const counts = await milestoneCounts(context, goals);
  return { items: goals.map((goal) => withGoalProgress(goal, counts)), page, hasMore: records.length > limit };
};

const getGoal = async (context, goalId) => {
  const goal = await findGoal(context, goalId);
  return withGoalProgress(goal, await milestoneCounts(context, [goal]));
};

export const productivityProjectService = {
  createProject, updateProject, listProjects, getProject,
  createMilestone, updateMilestone, listMilestones,
  createGoal, updateGoal, listGoals, getGoal,
};
