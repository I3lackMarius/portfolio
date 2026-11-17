import mongoose from 'mongoose';
import { assertJournalDate } from '../../journal/domain/journal.js';
import { assertTimeZone } from '../domain/planning.js';
import ProductivityTask from '../models/productivityTask.js';
import ProductivityOccurrence from '../models/productivityOccurrence.js';
import ProductivityProject from '../models/productivityProject.js';
import ProductivityMilestone from '../models/productivityMilestone.js';
import ProductivityGoal from '../models/productivityGoal.js';
import ProductivityPlanningBlock from '../models/productivityPlanningBlock.js';
import ProductivityTimeEntry from '../models/productivityTimeEntry.js';
import { productivityProjectService } from './productivityProjectService.js';
import { productivityPlanningService } from './productivityPlanningService.js';
import { scoped } from '../productivityUtils.js';

const openStatuses = ['inbox', 'todo', 'in_progress', 'blocked'];
const objectScope = (context) => ({
  tenantId: new mongoose.Types.ObjectId(String(context.tenantId)),
  userId: new mongoose.Types.ObjectId(String(context.userId)),
});
const dayShift = (date, days) => globalThis.Temporal.PlainDate.from(date).add({ days }).toString();
const dayStart = (date, timezone) => new Date(Number(globalThis.Temporal.PlainDate.from(date)
  .toZonedDateTime({ timeZone: timezone, plainTime: '00:00' }).epochMilliseconds));
const sumField = (condition) => ({ $sum: { $cond: [condition, 1, 0] } });

const analytics = async (context, query) => {
  if (Object.keys(query).some((key) => !['tenantId', 'from', 'to', 'today', 'timezone'].includes(key))) {
    throw new TypeError('Invalid analytics query.');
  }
  const { from, to, today } = query;
  assertJournalDate(from);
  assertJournalDate(to);
  assertJournalDate(today);
  const timezone = assertTimeZone(query.timezone);
  const duration = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
  if (duration < 0 || duration > 365) throw new TypeError('Invalid analytics period.');
  const start = dayStart(from, timezone);
  const end = dayStart(dayShift(to, 1), timezone);
  const scope = scoped(context);
  const object = objectScope(context);
  const dateRange = { $gte: from, $lte: to };
  const completedRange = { $gte: start, $lt: end };
  const taskFilter = { ...object, archived: false };
  const todayWeek = dayShift(today, -(globalThis.Temporal.PlainDate.from(today).dayOfWeek - 1));
  const weekEnd = dayShift(todayWeek, 6);
  const upcoming = dayShift(today, 7);
  const inactiveBefore = dayStart(dayShift(today, -30), timezone);
  const [
    taskTotals, completions, occurrenceCount, projectCount, milestoneCount, goalCount,
    planned, actual, weeklyPlanned, settings, overdue, blocked, milestones, goals,
    inactiveProjects, projectTime, pairedTime, projectPage, goalPage,
  ] = await Promise.all([
    ProductivityTask.aggregate([
      { $match: taskFilter },
      { $group: {
        _id: null, total: { $sum: 1 },
        open: sumField({ $in: ['$status', openStatuses] }),
        inbox: sumField({ $eq: ['$status', 'inbox'] }),
        todo: sumField({ $eq: ['$status', 'todo'] }),
        completed: sumField({ $eq: ['$status', 'completed'] }),
        inProgress: sumField({ $eq: ['$status', 'in_progress'] }),
        blocked: sumField({ $eq: ['$status', 'blocked'] }),
        cancelled: sumField({ $eq: ['$status', 'cancelled'] }),
        overdue: sumField({ $and: [{ $in: ['$status', openStatuses] }, { $ne: ['$dueDate', null] }, { $lt: ['$dueDate', today] }] }),
        plannedToday: sumField({ $eq: ['$plannedDate', today] }),
        estimatedMinutes: { $sum: { $ifNull: ['$estimatedMinutes', 0] } },
        estimatedCount: sumField({ $ne: ['$estimatedMinutes', null] }),
      } },
    ]),
    ProductivityTask.aggregate([
      { $match: { ...taskFilter, status: 'completed', completedAt: completedRange } },
      { $facet: {
        total: [{ $count: 'value' }],
        weeks: [{ $group: { _id: { $dateToString: { date: '$completedAt', timezone, format: '%G-W%V' } }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }],
        months: [{ $group: { _id: { $dateToString: { date: '$completedAt', timezone, format: '%Y-%m' } }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }],
        projects: [
          { $match: { projectId: { $ne: null } } },
          { $group: { _id: '$projectId', count: { $sum: 1 } } },
          { $sort: { count: -1, _id: 1 } }, { $limit: 5 },
          { $lookup: {
            from: ProductivityProject.collection.name, let: { projectId: '$_id' },
            pipeline: [{ $match: { ...object } }, { $match: { $expr: { $eq: ['$_id', '$$projectId'] } } }, { $project: { name: 1 } }],
            as: 'project',
          } },
        ],
      } },
    ]),
    ProductivityOccurrence.countDocuments({ ...scope, completed: true, completedAt: completedRange }),
    ProductivityProject.countDocuments({ ...scope, status: 'active' }),
    ProductivityMilestone.countDocuments({ ...scope, status: 'completed' }),
    ProductivityGoal.countDocuments({ ...scope, status: 'active' }),
    ProductivityPlanningBlock.aggregate([
      { $match: { ...object, date: dateRange, status: { $ne: 'cancelled' } } },
      { $group: { _id: null, minutes: { $sum: '$minutes' } } },
    ]),
    ProductivityTimeEntry.aggregate([
      { $match: { ...object, date: dateRange, status: 'active' } },
      { $group: { _id: null, minutes: { $sum: '$minutes' }, count: { $sum: 1 } } },
    ]),
    ProductivityPlanningBlock.aggregate([
      { $match: { ...object, date: { $gte: todayWeek, $lte: weekEnd }, status: { $ne: 'cancelled' } } },
      { $group: { _id: null, minutes: { $sum: '$minutes' } } },
    ]),
    productivityPlanningService.getSettings(context),
    ProductivityTask.find({ ...scope, archived: false, status: { $in: openStatuses }, dueDate: { $lt: today, $ne: null } })
      .sort({ dueDate: 1, _id: 1 }).limit(5).select('title dueDate'),
    ProductivityTask.find({ ...scope, archived: false, status: 'blocked' })
      .sort({ updatedAt: 1, _id: 1 }).limit(5).select('title'),
    ProductivityMilestone.find({ ...scope, status: 'planned', targetDate: { $gte: today, $lte: upcoming } })
      .sort({ targetDate: 1, _id: 1 }).limit(5).select('name targetDate projectId'),
    ProductivityGoal.find({ ...scope, status: { $in: ['planned', 'active'] }, targetDate: { $gte: today, $lte: upcoming } })
      .sort({ targetDate: 1, _id: 1 }).limit(5).select('title targetDate'),
    ProductivityProject.aggregate([
      { $match: { ...object, status: 'active' } },
      { $lookup: {
        from: ProductivityTask.collection.name, let: { projectId: '$_id' },
        pipeline: [
          { $match: { ...object, archived: false } },
          { $match: { $expr: { $eq: ['$projectId', '$$projectId'] } } },
          { $sort: { updatedAt: -1 } }, { $limit: 1 }, { $project: { updatedAt: 1 } },
        ], as: 'recentTasks',
      } },
      { $set: { latestTask: { $arrayElemAt: ['$recentTasks.updatedAt', 0] } } },
      { $set: { latestActivity: { $cond: [{ $gt: ['$latestTask', '$updatedAt'] }, '$latestTask', '$updatedAt'] } } },
      { $match: { latestActivity: { $lt: inactiveBefore } } },
      { $sort: { latestActivity: 1, _id: 1 } }, { $limit: 5 },
      { $project: { name: 1, latestActivity: 1 } },
    ]),
    ProductivityTimeEntry.aggregate([
      { $match: { ...object, date: dateRange, status: 'active', projectId: { $ne: null } } },
      { $group: { _id: '$projectId', minutes: { $sum: '$minutes' } } },
      { $sort: { minutes: -1, _id: 1 } }, { $limit: 5 },
      { $lookup: {
        from: ProductivityProject.collection.name, let: { projectId: '$_id' },
        pipeline: [{ $match: { ...object } }, { $match: { $expr: { $eq: ['$_id', '$$projectId'] } } }, { $project: { name: 1 } }],
        as: 'project',
      } },
    ]),
    ProductivityTimeEntry.aggregate([
      { $match: { ...object, date: dateRange, status: 'active' } },
      { $group: { _id: '$taskId', actualMinutes: { $sum: '$minutes' } } },
      { $lookup: {
        from: ProductivityTask.collection.name, let: { taskId: '$_id' },
        pipeline: [
          { $match: { ...object } },
          { $match: { $expr: { $eq: ['$_id', '$$taskId'] } } },
          { $project: { estimatedMinutes: 1 } },
        ], as: 'task',
      } },
      { $unwind: '$task' },
      { $group: {
        _id: null,
        tasksWithTime: { $sum: 1 },
        pairedTasks: sumField({ $ne: ['$task.estimatedMinutes', null] }),
        estimatedMinutes: { $sum: { $ifNull: ['$task.estimatedMinutes', 0] } },
        actualMinutes: { $sum: { $cond: [{ $ne: ['$task.estimatedMinutes', null] }, '$actualMinutes', 0] } },
      } },
    ]),
    productivityProjectService.listProjects(context, { tenantId: String(context.tenantId), status: 'active', limit: '5' }),
    productivityProjectService.listGoals(context, { tenantId: String(context.tenantId), limit: '5' }),
  ]);
  const counts = taskTotals[0] || { total: 0, open: 0, inbox: 0, todo: 0, completed: 0, inProgress: 0, blocked: 0, cancelled: 0, overdue: 0, plannedToday: 0, estimatedMinutes: 0, estimatedCount: 0 };
  const completion = completions[0];
  const paired = pairedTime[0] || { tasksWithTime: 0, pairedTasks: 0, estimatedMinutes: 0, actualMinutes: 0 };
  const delta = paired.pairedTasks ? paired.actualMinutes - paired.estimatedMinutes : null;
  const weekly = weeklyPlanned[0]?.minutes ?? 0;
  return {
    period: { from, to, today, timezone },
    tasks: {
      ...counts, _id: undefined,
      withoutEstimate: counts.total - counts.estimatedCount,
      completionPercent: counts.total ? counts.completed / counts.total * 100 : null,
      completedInPeriod: completion.total[0]?.value ?? 0,
      completedOccurrencesInPeriod: occurrenceCount,
    },
    projects: {
      active: projectCount, hasMore: projectPage.hasMore,
      items: projectPage.items.map(({ id, name, status, metrics }) => ({
        id, name, status, metrics: { progressPercent: metrics.progressPercent },
      })),
    },
    milestones: { completed: milestoneCount },
    goals: {
      inProgress: goalCount, hasMore: goalPage.hasMore,
      items: goalPage.items.map(({ id, title, status, progress }) => ({ id, title, status, progress })),
    },
    time: {
      plannedMinutes: planned[0]?.minutes ?? 0,
      actualMinutes: actual[0]?.minutes ?? 0,
      actualEntryCount: actual[0]?.count ?? 0,
      byProject: projectTime.map((item) => ({ projectId: String(item._id), name: item.project[0]?.name ?? null, minutes: item.minutes })),
      paired: { ...paired, _id: undefined, differenceMinutes: delta },
      week: { from: todayWeek, to: weekEnd, plannedMinutes: weekly, capacityMinutes: settings.weeklyCapacityMinutes,
        remainingMinutes: settings.weeklyCapacityMinutes == null ? null : Math.max(0, settings.weeklyCapacityMinutes - weekly) },
    },
    completedByWeek: completion.weeks.map((item) => ({ period: item._id, count: item.count })),
    completedByMonth: completion.months.map((item) => ({ period: item._id, count: item.count })),
    completionsByProject: completion.projects.map((item) => ({ projectId: String(item._id), name: item.project[0]?.name ?? null, count: item.count })),
    insights: {
      overdue: overdue.map((item) => ({ id: String(item._id), title: item.title, date: item.dueDate })),
      blocked: blocked.map((item) => ({ id: String(item._id), title: item.title })),
      upcomingMilestones: milestones.map((item) => ({ id: String(item._id), title: item.name, date: item.targetDate })),
      upcomingGoals: goals.map((item) => ({ id: String(item._id), title: item.title, date: item.targetDate })),
      inactiveProjects: inactiveProjects.map((item) => ({ id: String(item._id), title: item.name, lastActivity: item.latestActivity })),
      overCapacity: settings.weeklyCapacityMinutes == null ? null : weekly > settings.weeklyCapacityMinutes,
      significantTimeDifference: delta == null ? null : Math.abs(delta) >= 30 && Math.abs(delta) >= paired.estimatedMinutes * 0.25,
    },
  };
};

const overview = async (context, query) => {
  if (Object.keys(query).some((key) => key !== 'tenantId')) throw new TypeError('Invalid overview query.');
  const settings = await productivityPlanningService.getSettings(context);
  const today = globalThis.Temporal.Now.plainDateISO(settings.timezone).toString();
  const scope = scoped(context);
  const object = objectScope(context);
  const [counts, tasks, projects] = await Promise.all([
    ProductivityTask.aggregate([
      { $match: { ...object, archived: false, plannedDate: today } },
      { $group: {
        _id: null, total: { $sum: 1 },
        completed: sumField({ $eq: ['$status', 'completed'] }),
        open: sumField({ $in: ['$status', openStatuses] }),
      } },
    ]),
    ProductivityTask.find({ ...scope, archived: false, plannedDate: today })
      .sort({ order: 1, _id: 1 }).limit(5).select('title status'),
    productivityProjectService.listProjects(context, { tenantId: String(context.tenantId), status: 'active', limit: '5' }),
  ]);
  const projectIds = projects.items.map((item) => new mongoose.Types.ObjectId(item.id));
  const milestones = projectIds.length ? await ProductivityProject.aggregate([
    { $match: { ...object, _id: { $in: projectIds } } },
    { $lookup: {
      from: ProductivityMilestone.collection.name, let: { projectId: '$_id' },
      pipeline: [
        { $match: { ...object, status: { $ne: 'cancelled' } } },
        { $match: { $expr: { $eq: ['$projectId', '$$projectId'] } } },
        { $sort: { order: 1, targetDate: 1, _id: 1 } }, { $limit: 3 },
        { $project: { name: 1, status: 1 } },
      ], as: 'items',
    } },
    { $project: { items: 1 } },
  ]) : [];
  const milestonesByProject = new Map(milestones.map((item) => [String(item._id), item.items]));
  return {
    today, timezone: settings.timezone,
    tasks: {
      total: counts[0]?.total ?? 0, completed: counts[0]?.completed ?? 0, open: counts[0]?.open ?? 0,
      items: tasks.map((item) => ({ id: String(item._id), title: item.title, status: item.status })),
    },
    projects: {
      hasMore: projects.hasMore,
      items: projects.items.map((item) => ({
        id: item.id, name: item.name, status: item.status, progressPercent: item.metrics.progressPercent,
        milestones: (milestonesByProject.get(item.id) || []).map((milestone) => ({
          id: String(milestone._id), name: milestone.name, status: milestone.status,
        })),
      })),
    },
  };
};

export const productivityAnalyticsService = { analytics, overview };
