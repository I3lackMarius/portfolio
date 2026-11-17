import { assertJournalDate } from '../../journal/domain/journal.js';
import { TASK_PRIORITIES } from './tasks.js';

export const PROJECT_STATUSES = ['planned', 'active', 'paused', 'completed', 'cancelled', 'archived'];
export const MILESTONE_STATUSES = ['planned', 'completed', 'cancelled'];
export const GOAL_STATUSES = ['planned', 'active', 'completed', 'cancelled', 'archived'];
export const GOAL_MEASUREMENTS = ['binary', 'numeric', 'milestones'];

const assertKeys = (input, fields) => {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some((key) => !fields.includes(key))) {
    throw new TypeError('Invalid fields.');
  }
};
const text = (value, max, required = false) => {
  if (typeof value !== 'string' || value.length > max) throw new TypeError('Invalid text.');
  const result = value.trim();
  if (required && !result) throw new TypeError('Text is required.');
  return result;
};
const date = (value) => value === null || value === '' ? null : assertJournalDate(value);
const choice = (value, allowed) => {
  if (!allowed.includes(value)) throw new TypeError('Invalid choice.');
  return value;
};
const ref = (value) => {
  if (value === null || value === '') return null;
  if (typeof value !== 'string') throw new TypeError('Invalid reference.');
  return value;
};
const number = (value) => {
  if (value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 1e12) {
    throw new TypeError('Invalid number.');
  }
  return value;
};

export const validateProject = (input, creating = false) => {
  assertKeys(input, ['name', 'description', 'status', 'priority', 'startDate', 'dueDate', 'tags', 'area']);
  const result = {};
  if (creating || 'name' in input) result.name = text(input.name, 200, true);
  for (const field of ['description', 'area']) {
    if (field in input) result[field] = text(input[field], field === 'area' ? 100 : 5000);
  }
  if ('status' in input) result.status = choice(input.status, PROJECT_STATUSES);
  if ('priority' in input) result.priority = choice(input.priority, TASK_PRIORITIES);
  for (const field of ['startDate', 'dueDate']) if (field in input) result[field] = date(input[field]);
  if ('tags' in input) {
    if (!Array.isArray(input.tags) || input.tags.length > 20) throw new TypeError('Invalid tags.');
    result.tags = [...new Set(input.tags.map((tag) => text(tag, 50, true)))];
  }
  return result;
};

export const validateMilestone = (input, creating = false) => {
  assertKeys(input, ['name', 'description', 'targetDate', 'status', 'order', 'goalId']);
  const result = {};
  if (creating || 'name' in input) result.name = text(input.name, 200, true);
  if ('description' in input) result.description = text(input.description, 5000);
  if ('targetDate' in input) result.targetDate = date(input.targetDate);
  if ('status' in input) result.status = choice(input.status, MILESTONE_STATUSES);
  if ('goalId' in input) result.goalId = ref(input.goalId);
  if ('order' in input) {
    if (!Number.isSafeInteger(input.order) || Math.abs(input.order) > 1e9) throw new TypeError('Invalid order.');
    result.order = input.order;
  }
  return result;
};

export const validateGoal = (input, creating = false) => {
  assertKeys(input, [
    'title', 'description', 'category', 'startDate', 'targetDate', 'status',
    'measurement', 'initialValue', 'targetValue', 'currentValue', 'unit', 'achieved', 'projectId',
  ]);
  const result = {};
  if (creating || 'title' in input) result.title = text(input.title, 200, true);
  for (const field of ['description', 'category', 'unit']) {
    if (field in input) result[field] = text(input[field], field === 'description' ? 5000 : 100);
  }
  for (const field of ['startDate', 'targetDate']) if (field in input) result[field] = date(input[field]);
  if ('status' in input) result.status = choice(input.status, GOAL_STATUSES);
  if (creating || 'measurement' in input) result.measurement = choice(input.measurement, GOAL_MEASUREMENTS);
  for (const field of ['initialValue', 'targetValue', 'currentValue']) {
    if (field in input) result[field] = number(input[field]);
  }
  if ('achieved' in input) {
    if (typeof input.achieved !== 'boolean') throw new TypeError('Invalid achievement.');
    result.achieved = input.achieved;
  }
  if ('projectId' in input) result.projectId = ref(input.projectId);
  return result;
};

export const assertGoalMeasurement = (goal) => {
  if (goal.measurement !== 'numeric' &&
      [goal.initialValue, goal.targetValue, goal.currentValue].some((value) => value != null)) {
    throw new TypeError('Numeric values require a numeric goal.');
  }
  if (goal.measurement !== 'binary' && goal.achieved) {
    throw new TypeError('Achievement requires a binary goal.');
  }
  if (goal.measurement !== 'numeric' && goal.unit) throw new TypeError('Unit requires a numeric goal.');
};

export const assertDateOrder = (start, end) => {
  if (start && end && end < start) throw new TypeError('End date precedes start date.');
};

export const goalProgress = (goal, milestoneCounts = { total: 0, completed: 0 }) => {
  if (goal.measurement === 'binary') {
    return { percent: goal.achieved ? 100 : 0, remaining: goal.achieved ? 0 : 1 };
  }
  if (goal.measurement === 'milestones') {
    return milestoneCounts.total
      ? { percent: milestoneCounts.completed / milestoneCounts.total * 100, remaining: milestoneCounts.total - milestoneCounts.completed }
      : { percent: null, remaining: null };
  }
  const { initialValue, targetValue, currentValue } = goal;
  if ([initialValue, targetValue, currentValue].some((value) => value == null)) {
    return { percent: null, remaining: null };
  }
  const difference = targetValue - initialValue;
  if (difference === 0 && currentValue !== targetValue) {
    return { percent: null, remaining: null };
  }
  const percent = difference === 0 ? 100
    : Math.max(0, Math.min(100, (currentValue - initialValue) / difference * 100));
  const remaining = difference < 0
    ? Math.max(0, currentValue - targetValue)
    : Math.max(0, targetValue - currentValue);
  return { percent, remaining };
};
