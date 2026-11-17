import mongoose from 'mongoose';
import { assertJournalDate } from '../../journal/domain/journal.js';
import { occurrenceDates, recurrenceMatches } from '../domain/tasks.js';
import { assertTimeZone, prepareBlock, prepareTime, validateBlockChanges, validateTimeChanges } from '../domain/planning.js';
import ProductivityTask from '../models/productivityTask.js';
import ProductivityOccurrence from '../models/productivityOccurrence.js';
import ProductivityProject from '../models/productivityProject.js';
import ProductivityPlanningBlock from '../models/productivityPlanningBlock.js';
import ProductivityTimeEntry from '../models/productivityTimeEntry.js';
import ProductivitySettings from '../models/productivitySettings.js';
import { productivityError } from '../productivityErrors.js';
import {
  assertProductivityId as id, assertProductivityVersion as version,
  createEntity, findReplay, updateEntity, scoped as scope,
} from '../productivityUtils.js';

const publicEntity = (entity) => {
  const data = entity.toObject ? entity.toObject() : { ...entity };
  const result = { ...data, id: String(data._id) };
  for (const field of ['_id', 'tenantId', 'userId', 'creationKeyHash', 'requestHash']) delete result[field];
  for (const field of ['taskId', 'projectId']) {
    if (field in result) result[field] = result[field] ? String(result[field]) : null;
  }
  return result;
};

const find = async (model, context, entityId, code) => {
  const record = await model.findOne({ ...scope(context), _id: id(entityId) });
  if (!record) throw productivityError(404, code);
  return record;
};

const links = async (context, input, { requireTask = false } = {}) => {
  let task;
  if (input.taskId) {
    task = await find(ProductivityTask, context, String(input.taskId), 'PRODUCTIVITY_TASK_NOT_FOUND');
    if (task.archived) throw productivityError(409, 'PRODUCTIVITY_TASK_ARCHIVED');
    if (task.recurrence) {
      if (!input.occurrenceDate || !recurrenceMatches(task.recurrence, input.occurrenceDate)) {
        throw productivityError(400, 'PRODUCTIVITY_OCCURRENCE_INVALID');
      }
    } else if (input.occurrenceDate) {
      throw productivityError(400, 'PRODUCTIVITY_OCCURRENCE_INVALID');
    }
  } else if (requireTask || input.occurrenceDate) {
    throw productivityError(400, 'PRODUCTIVITY_TASK_REQUIRED');
  }
  const projectId = input.projectId || task?.projectId || null;
  if (task?.projectId && input.projectId && String(task.projectId) !== String(input.projectId)) {
    throw productivityError(400, 'PRODUCTIVITY_INVALID_PROJECT_LINK');
  }
  if (projectId) {
    const project = await find(ProductivityProject, context, String(projectId), 'PRODUCTIVITY_PROJECT_NOT_FOUND');
    if (project.status === 'archived') throw productivityError(409, 'PRODUCTIVITY_PROJECT_ARCHIVED');
  }
  return { projectId };
};

const splitUpdate = (body, validate) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new TypeError('Invalid body.');
  const { version: expectedVersion, ...input } = body;
  version(expectedVersion);
  const changes = validate(input);
  if (!Object.keys(changes).length) throw new TypeError('No changes.');
  return { expectedVersion, changes };
};

const createBlock = async (context, input, key) => {
  const changes = validateBlockChanges(input, true);
  const { existing } = await findReplay(ProductivityPlanningBlock, context, key, changes);
  if (existing) return publicEntity(existing);
  const derived = prepareBlock(changes);
  const linked = await links(context, changes);
  return publicEntity(await createEntity(ProductivityPlanningBlock, context, { ...changes, ...derived, ...linked }, key, changes));
};

const updateBlock = async (context, blockId, body) => {
  const { changes, expectedVersion } = splitUpdate(body, validateBlockChanges);
  const current = await find(ProductivityPlanningBlock, context, blockId, 'PRODUCTIVITY_BLOCK_NOT_FOUND');
  const merged = { ...current.toObject(), ...changes };
  const derived = prepareBlock(merged);
  const linked = ['taskId', 'projectId', 'occurrenceDate'].some((field) => field in changes)
    ? await links(context, merged) : {};
  const updated = await updateEntity(ProductivityPlanningBlock, context, current, expectedVersion,
    { ...changes, ...derived, ...linked },
    { type: changes.status && changes.status !== current.status ? 'status_changed' : 'updated',
      at: new Date(), from: current.status, to: changes.status ?? current.status });
  return publicEntity(updated);
};

const createTimeEntry = async (context, input, key) => {
  const changes = validateTimeChanges(input);
  const { existing } = await findReplay(ProductivityTimeEntry, context, key, changes);
  if (existing) return publicEntity(existing);
  const derived = prepareTime(changes);
  const linked = await links(context, changes, { requireTask: true });
  return publicEntity(await createEntity(ProductivityTimeEntry, context, { ...changes, ...derived, ...linked }, key, changes));
};

const updateTimeEntry = async (context, entryId, body) => {
  const { changes, expectedVersion } = splitUpdate(body, validateTimeChanges);
  const current = await find(ProductivityTimeEntry, context, entryId, 'PRODUCTIVITY_TIME_ENTRY_NOT_FOUND');
  const merged = { ...current.toObject(), ...changes };
  const derived = prepareTime(merged);
  const linked = ['taskId', 'projectId', 'occurrenceDate'].some((field) => field in changes)
    ? await links(context, merged, { requireTask: true }) : {};
  const updated = await updateEntity(ProductivityTimeEntry, context, current, expectedVersion,
    { ...changes, ...derived, ...linked },
    { type: changes.status && changes.status !== current.status ? 'status_changed' : 'corrected',
      at: new Date(), previousMinutes: current.minutes, minutes: derived.minutes,
      from: current.status, to: changes.status ?? current.status });
  return publicEntity(updated);
};

const period = (query) => {
  if (Object.keys(query).some((key) => !['tenantId', 'from', 'to', 'page', 'limit'].includes(key))) {
    throw new TypeError('Invalid query.');
  }
  const from = assertJournalDate(query.from);
  const to = assertJournalDate(query.to);
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
  if (days < 0 || days > 30) throw new TypeError('Invalid period.');
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? 100 : Number(query.limit);
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000 ||
      !Number.isSafeInteger(limit) || limit < 1 || limit > 200) throw new TypeError('Invalid pagination.');
  return { from, to, page, limit, skip: (page - 1) * limit };
};

const getSettings = async (context) => {
  const settings = await ProductivitySettings.findOne(scope(context));
  return settings ? publicEntity(settings) : { weeklyCapacityMinutes: null, timezone: 'Europe/Rome', version: 0 };
};

const updateSettings = async (context, body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some((key) => !['version', 'weeklyCapacityMinutes', 'timezone'].includes(key))) {
    throw new TypeError('Invalid settings.');
  }
  version(body.version);
  if (body.weeklyCapacityMinutes !== null && (!Number.isSafeInteger(body.weeklyCapacityMinutes) ||
      body.weeklyCapacityMinutes < 0 || body.weeklyCapacityMinutes > 10080)) throw new TypeError('Invalid capacity.');
  assertTimeZone(body.timezone);
  if (body.version === 0) {
    try {
      return publicEntity(await ProductivitySettings.create({
        ...scope(context), weeklyCapacityMinutes: body.weeklyCapacityMinutes, timezone: body.timezone,
      }));
    } catch (error) {
      if (error?.code === 11000) throw productivityError(409, 'PRODUCTIVITY_VERSION_CONFLICT');
      throw error;
    }
  }
  const settings = await ProductivitySettings.findOneAndUpdate(
    { ...scope(context), version: body.version },
    { $set: { weeklyCapacityMinutes: body.weeklyCapacityMinutes, timezone: body.timezone }, $inc: { version: 1 } },
    { new: true, runValidators: true },
  );
  if (!settings) throw productivityError(409, 'PRODUCTIVITY_VERSION_CONFLICT');
  return publicEntity(settings);
};

const aggregateScope = (context) => ({
  tenantId: new mongoose.Types.ObjectId(String(context.tenantId)),
  userId: new mongoose.Types.ObjectId(String(context.userId)),
});

const planner = async (context, query) => {
  const { includeCancelled, ...periodQuery } = query;
  if (includeCancelled !== undefined && !['true', 'false'].includes(includeCancelled)) throw new TypeError('Invalid filter.');
  const { from, to, page, limit, skip } = period(periodQuery);
  const bounds = { $gte: from, $lte: to };
  const scoped = scope(context);
  const blockStatus = includeCancelled === 'true' ? {} : { status: { $ne: 'cancelled' } };
  const entryStatus = includeCancelled === 'true' ? {} : { status: 'active' };
  const [blocks, entries, scheduled, due, recurring, settings, blockTotals, timeTotals] = await Promise.all([
    ProductivityPlanningBlock.find({ ...scoped, date: bounds, ...blockStatus })
      .sort({ startAt: 1, _id: 1 }).skip(skip).limit(limit + 1),
    ProductivityTimeEntry.find({ ...scoped, date: bounds, ...entryStatus })
      .sort({ date: 1, _id: 1 }).skip(skip).limit(limit + 1),
    ProductivityTask.find({ ...scoped, archived: false, plannedDate: bounds, recurrence: null })
      .sort({ plannedDate: 1, _id: 1 }).skip(skip).limit(limit + 1),
    ProductivityTask.find({ ...scoped, archived: false, dueDate: bounds })
      .sort({ dueDate: 1, _id: 1 }).skip(skip).limit(limit + 1),
    ProductivityTask.find({
      ...scoped, archived: false, 'recurrence.active': true, 'recurrence.startDate': { $lte: to },
      $or: [{ 'recurrence.endDate': null }, { 'recurrence.endDate': { $gte: from } }],
    }).sort({ _id: 1 }).skip(skip).limit(limit + 1),
    getSettings(context),
    ProductivityPlanningBlock.aggregate([
      { $match: { ...aggregateScope(context), date: bounds, status: { $ne: 'cancelled' } } },
      { $group: { _id: null, minutes: { $sum: '$minutes' } } },
    ]),
    ProductivityTimeEntry.aggregate([
      { $match: { ...aggregateScope(context), date: bounds, status: 'active' } },
      { $group: { _id: null, minutes: { $sum: '$minutes' } } },
    ]),
  ]);
  const recurringPage = recurring.slice(0, limit);
  const occurrenceRecords = await ProductivityOccurrence.find({
    ...scoped, taskId: { $in: recurringPage.map((task) => task._id) }, date: bounds,
  });
  const occurrenceMap = new Map(occurrenceRecords.map((item) => [`${item.taskId}:${item.date}`, item]));
  const occurrences = recurringPage.flatMap((task) =>
    occurrenceDates(task.recurrence.toObject(), from, to).map((date) => {
      const state = occurrenceMap.get(`${task._id}:${date}`);
      return { id: `${task._id}:${date}`, taskId: String(task._id), title: task.title, priority: task.priority,
        date, completed: state?.completed ?? false, version: state?.version ?? 0 };
    }));
  const visibleBlocks = blocks.slice(0, limit);
  const conflictRows = visibleBlocks.length ? await ProductivityPlanningBlock.aggregate([
    { $match: { ...aggregateScope(context), _id: { $in: visibleBlocks.map((block) => block._id) }, status: { $ne: 'cancelled' } } },
    { $lookup: {
      from: ProductivityPlanningBlock.collection.name,
      let: { start: '$startAt', end: '$endAt', currentId: '$_id' },
      pipeline: [
        { $match: { ...aggregateScope(context), status: { $ne: 'cancelled' } } },
        { $match: { $expr: { $and: [
          { $ne: ['$_id', '$$currentId'] }, { $lt: ['$startAt', '$$end'] }, { $gt: ['$endAt', '$$start'] },
        ] } } },
        { $limit: 1 },
        { $project: { _id: 1 } },
      ],
      as: 'overlaps',
    } },
    { $project: { hasConflict: { $gt: [{ $size: '$overlaps' }, 0] } } },
  ]) : [];
  const conflictIds = new Set(conflictRows.filter((item) => item.hasConflict).map((item) => String(item._id)));
  const outputBlocks = visibleBlocks.map((block) => ({
    ...publicEntity(block),
    hasConflict: conflictIds.has(String(block._id)),
  }));
  const toTask = (task) => ({
    id: String(task._id), title: task.title, status: task.status, priority: task.priority,
    plannedDate: task.plannedDate, dueDate: task.dueDate, version: task.version,
    projectId: task.projectId ? String(task.projectId) : null,
  });
  const plannedMinutes = blockTotals[0]?.minutes ?? 0;
  const actualMinutes = timeTotals[0]?.minutes ?? 0;
  const isIsoWeek = new Date(`${from}T00:00:00Z`).getUTCDay() === 1 &&
    Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`) === 6 * 86_400_000;
  return {
    from, to, page,
    blocks: outputBlocks, entries: entries.slice(0, limit).map(publicEntity),
    scheduled: scheduled.slice(0, limit).map(toTask), due: due.slice(0, limit).map(toTask), occurrences,
    hasMore: {
      blocks: blocks.length > limit, entries: entries.length > limit,
      scheduled: scheduled.length > limit, due: due.length > limit, recurring: recurring.length > limit,
    },
    totals: {
      plannedMinutes, actualMinutes, weeklyCapacityMinutes: settings.weeklyCapacityMinutes,
      overCapacity: !isIsoWeek || settings.weeklyCapacityMinutes == null
        ? null : plannedMinutes > settings.weeklyCapacityMinutes,
    },
    settings,
  };
};

const timeSummary = async (context, query) => {
  const { taskId, projectId, ...periodQuery } = query;
  const { from, to, page, limit, skip } = period(periodQuery);
  const filter = { ...aggregateScope(context), date: { $gte: from, $lte: to }, status: 'active' };
  if (taskId) filter.taskId = new mongoose.Types.ObjectId(id(taskId));
  if (projectId) filter.projectId = new mongoose.Types.ObjectId(id(projectId));
  const result = await ProductivityTimeEntry.aggregate([
    { $match: filter },
    { $facet: {
      totals: [{ $group: { _id: null, minutes: { $sum: '$minutes' } } }],
      items: [
        { $group: { _id: { taskId: '$taskId', projectId: '$projectId' }, minutes: { $sum: '$minutes' } } },
        { $sort: { '_id.taskId': 1, '_id.projectId': 1 } },
        { $skip: skip }, { $limit: limit + 1 },
      ],
    } },
  ]);
  const rows = result[0];
  return {
    from, to, page, totalMinutes: rows.totals[0]?.minutes ?? 0,
    items: rows.items.slice(0, limit).map((item) => ({
      taskId: String(item._id.taskId),
      projectId: item._id.projectId ? String(item._id.projectId) : null,
      minutes: item.minutes,
    })),
    hasMore: rows.items.length > limit,
  };
};

export const productivityPlanningService = {
  createBlock, updateBlock, createTimeEntry, updateTimeEntry, getSettings, updateSettings, planner, timeSummary,
};
