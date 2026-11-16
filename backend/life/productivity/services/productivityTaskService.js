import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import { assertJournalDate } from '../../journal/domain/journal.js';
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  assertTaskDates,
  occurrenceDates,
  recurrenceMatches,
  validateTaskChanges,
} from '../domain/tasks.js';
import ProductivityTask from '../models/productivityTask.js';
import ProductivityOccurrence from '../models/productivityOccurrence.js';
import { productivityError } from '../productivityErrors.js';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const scope = ({ tenantId, userId }) => ({ tenantId, userId });
const id = (value) => {
  if (typeof value !== 'string' || !mongoose.isValidObjectId(value)) {
    throw productivityError(400, 'PRODUCTIVITY_ID_INVALID');
  }
  return value;
};
const version = (value) => {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw productivityError(400, 'PRODUCTIVITY_VERSION_REQUIRED');
  }
  return value;
};
const toTask = (task) => {
  const data = task.toObject ? task.toObject() : { ...task };
  const taskId = String(data._id);
  for (const field of ['_id', 'tenantId', 'userId', 'creationKeyHash', 'requestHash', 'priorityOrder']) {
    delete data[field];
  }
  return { id: taskId, ...data, parentTaskId: data.parentTaskId ? String(data.parentTaskId) : null };
};
const toOccurrence = (taskId, date, occurrence) => ({
  id: `${taskId}:${date}`,
  date,
  completed: occurrence?.completed ?? false,
  completedAt: occurrence?.completedAt ?? null,
  version: occurrence?.version ?? 0,
});
const findTask = async (context, taskId) => {
  const task = await ProductivityTask.findOne({ ...scope(context), _id: id(taskId) });
  if (!task) throw productivityError(404, 'PRODUCTIVITY_TASK_NOT_FOUND');
  return task;
};
const idempotencyKey = (key) => {
  if (typeof key !== 'string' || !/^[A-Za-z0-9._:-]{8,128}$/.test(key)) {
    throw productivityError(400, 'IDEMPOTENCY_KEY_REQUIRED');
  }
  return hash(key);
};
const assertNotRecurringCompleted = (task) => {
  if (task.recurrence && task.status === 'completed') {
    throw productivityError(400, 'PRODUCTIVITY_COMPLETE_OCCURRENCE_INSTEAD');
  }
};

const createTask = async (context, input, key) => {
  const changes = validateTaskChanges(input, { creating: true });
  const creationKeyHash = idempotencyKey(key);
  const requestHash = hash(JSON.stringify(changes));
  const existing = await ProductivityTask.findOne({
    ...scope(context), creationKeyHash,
  }).select('+requestHash +creationKeyHash');
  if (existing) {
    if (existing.requestHash !== requestHash) {
      throw productivityError(409, 'IDEMPOTENCY_KEY_REUSED');
    }
    return toTask(existing);
  }
  if (changes.parentTaskId) {
    const parent = await findTask(context, changes.parentTaskId);
    if (parent.parentTaskId || parent.archived || changes.recurrence) {
      throw productivityError(400, 'PRODUCTIVITY_INVALID_PARENT');
    }
  }
  assertTaskDates(changes);
  assertNotRecurringCompleted(changes);
  const now = new Date();
  const task = {
    ...scope(context),
    ...changes,
    priorityOrder: TASK_PRIORITIES.indexOf(changes.priority ?? 'none'),
    creationKeyHash,
    requestHash,
    completedAt: changes.status === 'completed' ? now : null,
    events: [
      { type: 'created', at: now, to: changes.status ?? 'inbox' },
      ...(changes.status === 'completed' ? [{ type: 'completed', at: now, to: 'completed' }] : []),
    ],
  };
  try {
    return toTask(await ProductivityTask.create(task));
  } catch (error) {
    if (error?.code !== 11000) throw error;
    const duplicate = await ProductivityTask.findOne({
      ...scope(context), creationKeyHash,
    }).select('+requestHash +creationKeyHash');
    if (!duplicate) throw error;
    if (duplicate.requestHash !== requestHash) {
      throw productivityError(409, 'IDEMPOTENCY_KEY_REUSED');
    }
    return toTask(duplicate);
  }
};

const updateTask = async (context, taskId, body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw productivityError(400, 'PRODUCTIVITY_VALIDATION_FAILED');
  }
  const { version: expectedVersion, ...input } = body;
  version(expectedVersion);
  const changes = validateTaskChanges(input);
  if (!Object.keys(changes).length || 'parentTaskId' in changes) {
    throw productivityError(400, 'PRODUCTIVITY_VALIDATION_FAILED');
  }
  const current = await findTask(context, taskId);
  if (current.archived) throw productivityError(409, 'PRODUCTIVITY_TASK_ARCHIVED');
  if (current.version !== expectedVersion) throw productivityError(409, 'PRODUCTIVITY_VERSION_CONFLICT');
  if ('recurrence' in changes && current.recurrence) {
    const previous = current.recurrence.toObject();
    const next = changes.recurrence;
    if (!next || ['frequency', 'startDate', 'endDate', 'dayOfWeek', 'dayOfMonth']
      .some((key) => previous[key] !== next[key])) {
      throw productivityError(409, 'PRODUCTIVITY_RECURRENCE_IMMUTABLE');
    }
  }
  if (changes.recurrence && current.parentTaskId) {
    throw productivityError(400, 'PRODUCTIVITY_INVALID_PARENT');
  }
  const merged = { ...current.toObject(), ...changes };
  if ('priority' in changes) changes.priorityOrder = TASK_PRIORITIES.indexOf(changes.priority);
  assertTaskDates(merged);
  assertNotRecurringCompleted(merged);
  const now = new Date();
  const update = { $set: changes, $inc: { version: 1 } };
  if (changes.status && changes.status !== current.status) {
    update.$set.completedAt = changes.status === 'completed' ? now : null;
    update.$push = {
      events: {
        type: changes.status === 'completed' ? 'completed' :
          current.status === 'completed' ? 'reopened' : 'status_changed',
        at: now,
        from: current.status,
        to: changes.status,
      },
    };
  }
  const updated = await ProductivityTask.findOneAndUpdate(
    { ...scope(context), _id: current._id, version: expectedVersion },
    update,
    { new: true, runValidators: true },
  );
  if (!updated) throw productivityError(409, 'PRODUCTIVITY_VERSION_CONFLICT');
  return toTask(updated);
};

const archiveTask = async (context, taskId, body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some((key) => !['version', 'archived'].includes(key)) ||
      typeof body.archived !== 'boolean') {
    throw productivityError(400, 'PRODUCTIVITY_VALIDATION_FAILED');
  }
  version(body.version);
  const current = await findTask(context, taskId);
  const updated = await ProductivityTask.findOneAndUpdate(
    { ...scope(context), _id: current._id, version: body.version },
    {
      $set: { archived: body.archived },
      $inc: { version: 1 },
      $push: { events: { type: body.archived ? 'archived' : 'restored', at: new Date() } },
    },
    { new: true, runValidators: true },
  );
  if (!updated) throw productivityError(409, 'PRODUCTIVITY_VERSION_CONFLICT');
  return toTask(updated);
};

const listTasks = async (context, query) => {
  const allowed = new Set([
    'tenantId', 'status', 'priority', 'tag', 'q', 'from', 'to',
    'dateField', 'datePresence', 'archived', 'sort', 'page', 'limit', 'parentTaskId',
    'view', 'today', 'until',
  ]);
  if (Object.keys(query).some((key) => !allowed.has(key))) {
    throw productivityError(400, 'PRODUCTIVITY_VALIDATION_FAILED');
  }
  const filter = { ...scope(context), archived: false };
  if (query.parentTaskId) filter.parentTaskId = id(query.parentTaskId);
  if (query.view) {
    if (!['today', 'upcoming'].includes(query.view)) throw new TypeError('Invalid view.');
    const today = assertJournalDate(query.today);
    if (query.view === 'today') {
      filter.$and = [{ $or: [
        { plannedDate: today },
        { dueDate: { $lt: today }, status: { $nin: ['completed', 'cancelled'] } },
      ] }];
    } else {
      const until = assertJournalDate(query.until);
      if (until <= today) throw new TypeError('Invalid upcoming range.');
      filter.$and = [{ $or: [
        { plannedDate: { $gt: today, $lte: until } },
        { dueDate: { $gt: today, $lte: until } },
      ] }];
    }
  }
  if (query.archived !== undefined) {
    if (!['true', 'false'].includes(query.archived)) throw new TypeError('Invalid archived filter.');
    filter.archived = query.archived === 'true';
  }
  if (query.status) {
    if (!TASK_STATUSES.includes(query.status)) throw new TypeError('Invalid status.');
    filter.status = query.status;
  }
  if (query.priority) {
    if (!TASK_PRIORITIES.includes(query.priority)) throw new TypeError('Invalid priority.');
    filter.priority = query.priority;
  }
  if (query.tag) {
    if (typeof query.tag !== 'string' || query.tag.length > 50) throw new TypeError('Invalid tag.');
    filter.tags = query.tag;
  }
  if (query.q) {
    if (typeof query.q !== 'string' || query.q.length > 200) throw new TypeError('Invalid search.');
    const escaped = query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$and = [...(filter.$and || []), { $or: ['title', 'description']
      .map((field) => ({ [field]: { $regex: escaped, $options: 'i' } })) }];
  }
  const field = query.dateField || 'plannedDate';
  if (!['plannedDate', 'dueDate'].includes(field)) throw new TypeError('Invalid date field.');
  if (query.from || query.to) {
    filter[field] = {};
    if (query.from) filter[field].$gte = assertJournalDate(query.from);
    if (query.to) filter[field].$lte = assertJournalDate(query.to);
    if (query.from && query.to && query.from > query.to) throw new TypeError('Invalid date range.');
  } else if (query.datePresence) {
    if (!['with', 'without'].includes(query.datePresence)) throw new TypeError('Invalid date filter.');
    filter[field] = query.datePresence === 'with' ? { $ne: null } : null;
  }
  const sortOptions = {
    manual: { order: 1, _id: 1 },
    priority: { priorityOrder: -1, order: 1, _id: 1 },
    planned: { plannedDate: 1, _id: 1 },
    due: { dueDate: 1, _id: 1 },
    created: { createdAt: -1, _id: -1 },
  };
  const sort = sortOptions[query.sort || 'manual'];
  if (!sort) throw new TypeError('Invalid sort.');
  const page = Number(query.page ?? 1);
  const limit = Number(query.limit ?? 30);
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000 ||
      !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new TypeError('Invalid pagination.');
  }
  const tasks = await ProductivityTask.find(filter).sort(sort).skip((page - 1) * limit).limit(limit + 1).lean();
  const visible = tasks.slice(0, limit);
  const progress = await ProductivityTask.aggregate([
    { $match: { ...scope(context), parentTaskId: { $in: visible.map((task) => task._id) }, archived: false } },
    { $group: {
      _id: '$parentTaskId',
      total: { $sum: 1 },
      completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
    } },
  ]);
  const byParent = new Map(progress.map((entry) => [String(entry._id), entry]));
  return {
    items: visible.map((task) => {
      const sub = byParent.get(String(task._id));
      return { ...toTask(task), subtasks: { total: sub?.total ?? 0, completed: sub?.completed ?? 0 } };
    }),
    page,
    hasMore: tasks.length > limit,
  };
};

const listOccurrences = async (context, taskId, query) => {
  const task = await findTask(context, taskId);
  if (!task.recurrence) throw productivityError(400, 'PRODUCTIVITY_NOT_RECURRING');
  const dates = occurrenceDates(task.recurrence, query.from, query.to);
  const records = await ProductivityOccurrence.find({
    ...scope(context), taskId: task._id, date: { $in: dates },
  }).lean();
  const byDate = new Map(records.map((record) => [record.date, record]));
  return { items: dates.map((date) => toOccurrence(task._id, date, byDate.get(date))) };
};

const updateOccurrence = async (context, taskId, date, body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some((key) => !['version', 'completed'].includes(key)) ||
      typeof body.completed !== 'boolean') {
    throw productivityError(400, 'PRODUCTIVITY_VALIDATION_FAILED');
  }
  version(body.version);
  const task = await findTask(context, taskId);
  if (task.archived) throw productivityError(409, 'PRODUCTIVITY_TASK_ARCHIVED');
  if (!task.recurrence || !recurrenceMatches(task.recurrence, date)) {
    throw productivityError(400, 'PRODUCTIVITY_OCCURRENCE_INVALID');
  }
  const filter = { ...scope(context), taskId: task._id, date };
  const now = new Date();
  const changes = { completed: body.completed, completedAt: body.completed ? now : null };
  const replayOrConflict = async () => {
    const current = await ProductivityOccurrence.findOne(filter);
    if (current && current.version === body.version + 1 && current.completed === body.completed) {
      return toOccurrence(task._id, date, current);
    }
    throw productivityError(409, 'PRODUCTIVITY_VERSION_CONFLICT');
  };
  let updated;
  if (body.version === 0) {
    try {
      updated = await ProductivityOccurrence.create({
        ...filter, ...changes, events: [{ completed: body.completed, at: now }],
      });
    } catch (error) {
      if (error?.code !== 11000) throw error;
      return replayOrConflict();
    }
  } else {
    updated = await ProductivityOccurrence.findOneAndUpdate(
      { ...filter, version: body.version },
      { $set: changes, $inc: { version: 1 }, $push: { events: { completed: body.completed, at: now } } },
      { new: true, runValidators: true },
    );
    if (!updated) return replayOrConflict();
  }
  return toOccurrence(task._id, date, updated);
};

export const productivityTaskService = {
  createTask,
  getTask: async (context, taskId) => toTask(await findTask(context, taskId)),
  listTasks,
  updateTask,
  archiveTask,
  listOccurrences,
  updateOccurrence,
};
