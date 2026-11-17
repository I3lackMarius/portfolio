import { assertJournalDate } from '../../journal/domain/journal.js';

export const TASK_STATUSES = Object.freeze([
  'inbox', 'todo', 'in_progress', 'blocked', 'completed', 'cancelled',
]);
export const TASK_PRIORITIES = Object.freeze([
  'none', 'low', 'medium', 'high', 'urgent',
]);
export const RECURRENCE_FREQUENCIES = Object.freeze([
  'daily', 'weekly', 'monthly', 'quarterly', 'yearly',
]);

const allowedTaskFields = new Set([
  'title', 'description', 'status', 'priority', 'plannedDate', 'dueDate',
  'dueTime', 'timezone', 'estimatedMinutes', 'parentTaskId', 'projectId', 'milestoneId', 'tags', 'notes',
  'order', 'recurrence',
]);

const assertObject = (value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('An object is required.');
  }
};

const assertKeys = (value, allowed) => {
  assertObject(value);
  if (Object.keys(value).some((key) => !allowed.has(key))) {
    throw new TypeError('Unsupported field.');
  }
};

const text = (value, max, required = false) => {
  if (typeof value !== 'string' || value.length > max) {
    throw new TypeError('Invalid text.');
  }
  const result = value.trim();
  if (required && !result) throw new TypeError('Text is required.');
  return result;
};

const optionalDate = (value) => {
  if (value === null || value === '') return null;
  return assertJournalDate(value);
};

export const validateRecurrence = (value) => {
  if (value === null) return null;
  assertKeys(value, new Set(['frequency', 'startDate', 'endDate', 'dayOfWeek', 'dayOfMonth', 'active']));
  if (!RECURRENCE_FREQUENCIES.includes(value.frequency)) {
    throw new TypeError('Invalid frequency.');
  }
  const startDate = assertJournalDate(value.startDate);
  const endDate = value.endDate ? assertJournalDate(value.endDate) : null;
  if (endDate && endDate < startDate) throw new TypeError('Invalid end date.');
  const start = new Date(`${startDate}T00:00:00.000Z`);
  const dayOfWeek = value.dayOfWeek ?? start.getUTCDay();
  const dayOfMonth = value.dayOfMonth ?? start.getUTCDate();
  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6 ||
      !Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 31 ||
      (value.active !== undefined && typeof value.active !== 'boolean')) {
    throw new TypeError('Invalid recurrence.');
  }
  return {
    frequency: value.frequency,
    startDate,
    endDate,
    dayOfWeek,
    dayOfMonth,
    active: value.active ?? true,
  };
};

export const validateTaskChanges = (input, { creating = false } = {}) => {
  assertKeys(input, allowedTaskFields);
  const result = {};
  if (creating || 'title' in input) result.title = text(input.title, 200, true);
  for (const field of ['description', 'notes']) {
    if (field in input) result[field] = text(input[field], 5000);
  }
  if ('status' in input) {
    if (!TASK_STATUSES.includes(input.status)) throw new TypeError('Invalid status.');
    result.status = input.status;
  }
  if ('priority' in input) {
    if (!TASK_PRIORITIES.includes(input.priority)) throw new TypeError('Invalid priority.');
    result.priority = input.priority;
  }
  for (const field of ['plannedDate', 'dueDate']) {
    if (field in input) result[field] = optionalDate(input[field]);
  }
  if ('dueTime' in input) {
    if (input.dueTime !== null && input.dueTime !== '' &&
        (typeof input.dueTime !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.dueTime))) {
      throw new TypeError('Invalid due time.');
    }
    result.dueTime = input.dueTime || null;
  }
  if ('timezone' in input) {
    if (input.timezone === null || input.timezone === '') {
      result.timezone = null;
    } else {
      if (typeof input.timezone !== 'string' || input.timezone.length > 64) {
        throw new TypeError('Invalid timezone.');
      }
      new Intl.DateTimeFormat('en', { timeZone: input.timezone });
      result.timezone = input.timezone;
    }
  }
  if ('estimatedMinutes' in input) {
    if (input.estimatedMinutes !== null &&
        (!Number.isSafeInteger(input.estimatedMinutes) || input.estimatedMinutes < 0 || input.estimatedMinutes > 1_000_000)) {
      throw new TypeError('Invalid estimate.');
    }
    result.estimatedMinutes = input.estimatedMinutes;
  }
  if ('tags' in input) {
    if (!Array.isArray(input.tags) || input.tags.length > 20) throw new TypeError('Invalid tags.');
    result.tags = [...new Set(input.tags.map((tag) => text(tag, 50, true)))];
  }
  if ('order' in input) {
    if (!Number.isSafeInteger(input.order) || Math.abs(input.order) > 1_000_000_000) {
      throw new TypeError('Invalid order.');
    }
    result.order = input.order;
  }
  if ('parentTaskId' in input) result.parentTaskId = input.parentTaskId || null;
  for (const field of ['projectId', 'milestoneId']) {
    if (field in input) {
      if (input[field] !== null && input[field] !== '' && typeof input[field] !== 'string') {
        throw new TypeError('Invalid reference.');
      }
      result[field] = input[field] || null;
    }
  }
  if ('recurrence' in input) result.recurrence = validateRecurrence(input.recurrence);
  return result;
};

export const assertTaskDates = (task) => {
  if (task.dueTime && (!task.dueDate || !task.timezone)) {
    throw new TypeError('A timed due date requires a date and timezone.');
  }
};

export const recurrenceMatches = (recurrence, date) => {
  assertJournalDate(date);
  if (!recurrence || date < recurrence.startDate ||
      (recurrence.endDate && date > recurrence.endDate)) return false;
  const current = new Date(`${date}T00:00:00.000Z`);
  const start = new Date(`${recurrence.startDate}T00:00:00.000Z`);
  if (recurrence.frequency === 'daily') return true;
  if (recurrence.frequency === 'weekly') {
    return current.getUTCDay() === recurrence.dayOfWeek;
  }
  const months = (current.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    current.getUTCMonth() - start.getUTCMonth();
  const interval = { monthly: 1, quarterly: 3, yearly: 12 }[recurrence.frequency];
  if (!interval || months < 0 || months % interval !== 0) return false;
  const year = current.getUTCFullYear();
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][current.getUTCMonth()];
  return current.getUTCDate() === Math.min(recurrence.dayOfMonth, daysInMonth);
};

export const occurrenceDates = (recurrence, from, to) => {
  assertJournalDate(from);
  assertJournalDate(to);
  const start = new Date(`${from}T00:00:00.000Z`);
  const end = new Date(`${to}T00:00:00.000Z`);
  const days = (end - start) / 86_400_000;
  if (days < 0 || days > 366) throw new TypeError('Invalid occurrence period.');
  if (!recurrence?.active) return [];
  const result = [];
  for (let day = 0; day <= days; day += 1) {
    const date = new Date(start.getTime() + day * 86_400_000).toISOString().slice(0, 10);
    if (recurrenceMatches(recurrence, date)) result.push(date);
  }
  return result;
};
