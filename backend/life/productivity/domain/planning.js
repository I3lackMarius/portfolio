import { assertJournalDate } from '../../journal/domain/journal.js';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export const assertTimeZone = (timezone) => {
  if (typeof timezone !== 'string' || timezone.length > 64 ||
      (timezone !== 'UTC' && !/^[A-Za-z_]+(?:\/[A-Za-z0-9._+-]+)+$/.test(timezone))) {
    throw new TypeError('An IANA timezone is required.');
  }
  new Intl.DateTimeFormat('en', { timeZone: timezone });
  return timezone;
};

export const resolveLocalTime = (date, time, timezone, choice = 'reject') => {
  assertJournalDate(date);
  if (typeof time !== 'string' || !TIME_PATTERN.test(time) ||
      !['reject', 'earlier', 'later'].includes(choice)) {
    throw new TypeError('Invalid local time.');
  }
  assertTimeZone(timezone);
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const input = { timeZone: timezone, year, month, day, hour, minute };
  const earlier = globalThis.Temporal.ZonedDateTime.from(input, { disambiguation: 'earlier' });
  const later = globalThis.Temporal.ZonedDateTime.from(input, { disambiguation: 'later' });
  const matches = (value) => value.year === year && value.month === month && value.day === day &&
    value.hour === hour && value.minute === minute;
  if (!matches(earlier) || !matches(later)) throw new RangeError('Local time does not exist.');
  const ambiguous = earlier.epochMilliseconds !== later.epochMilliseconds;
  if (ambiguous && choice === 'reject') throw new RangeError('Local time is ambiguous.');
  const result = choice === 'later' ? later : earlier;
  return { instant: new Date(Number(result.epochMilliseconds)), ambiguous };
};

export const resolveInterval = ({ date, endDate = date, startTime, endTime, timezone, startChoice, endChoice }) => {
  assertJournalDate(date);
  assertJournalDate(endDate);
  const dayDifference = (Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000;
  if (dayDifference < 0 || dayDifference > 1) throw new RangeError('Invalid interval dates.');
  const start = resolveLocalTime(date, startTime, timezone, startChoice);
  const end = resolveLocalTime(endDate, endTime, timezone, endChoice);
  const minutes = (end.instant.getTime() - start.instant.getTime()) / 60_000;
  if (!Number.isSafeInteger(minutes) || minutes <= 0 || minutes > 1500) throw new RangeError('Invalid interval.');
  return { startAt: start.instant, endAt: end.instant, minutes };
};

const keys = (value, allowed) => {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some((key) => !allowed.includes(key))) throw new TypeError('Invalid fields.');
};
const text = (value, max, required = false) => {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) {
    throw new TypeError('Invalid text.');
  }
  return value.trim();
};
const reference = (value) => {
  if (value == null || value === '') return null;
  if (typeof value !== 'string') throw new TypeError('Invalid reference.');
  return value;
};
const date = (value) => value == null || value === '' ? null : assertJournalDate(value);
const choice = (value, values) => {
  if (!values.includes(value)) throw new TypeError('Invalid option.');
  return value;
};

const COMMON = ['date', 'endDate', 'startTime', 'endTime', 'timezone', 'startChoice', 'endChoice', 'taskId', 'projectId', 'occurrenceDate', 'status', 'notes'];
const fields = (input, allowedStatuses) => {
  const result = {};
  for (const field of ['date', 'endDate', 'occurrenceDate']) if (field in input) result[field] = date(input[field]);
  for (const field of ['startTime', 'endTime', 'timezone']) {
    if (field in input) result[field] = input[field] == null || input[field] === '' ? null : text(input[field], field === 'timezone' ? 64 : 5, true);
  }
  for (const field of ['startChoice', 'endChoice']) {
    if (field in input) result[field] = choice(input[field], ['reject', 'earlier', 'later']);
  }
  for (const field of ['taskId', 'projectId']) if (field in input) result[field] = reference(input[field]);
  if ('status' in input) result.status = choice(input.status, allowedStatuses);
  if ('notes' in input) result.notes = text(input.notes, 5000);
  return result;
};

export const validateBlockChanges = (input, creating = false) => {
  keys(input, [...COMMON, 'title']);
  const result = fields(input, ['planned', 'completed', 'cancelled']);
  if (creating || 'title' in input) result.title = text(input.title, 200, true);
  return result;
};

export const prepareBlock = (record) => {
  if (!record.date || !record.startTime || !record.endTime || !record.timezone) {
    throw new TypeError('A block requires a local interval and timezone.');
  }
  return { ...resolveInterval({ ...record, endDate: record.endDate || record.date }), endDate: record.endDate || record.date };
};

export const validateTimeChanges = (input) => {
  keys(input, [...COMMON, 'mode', 'minutes']);
  const result = fields(input, ['active', 'cancelled']);
  if ('mode' in input) result.mode = choice(input.mode, ['duration', 'interval']);
  if ('minutes' in input) {
    if (!Number.isSafeInteger(input.minutes) || input.minutes < 1 || input.minutes > 10080) {
      throw new TypeError('Invalid duration.');
    }
    result.minutes = input.minutes;
  }
  return result;
};

export const prepareTime = (record) => {
  if (!record.taskId || !record.date) throw new TypeError('Task and date are required.');
  if ((record.mode || 'duration') === 'duration') {
    if (!Number.isSafeInteger(record.minutes) || record.minutes < 1 || record.minutes > 10080) {
      throw new TypeError('Invalid duration.');
    }
    return {
      mode: 'duration', minutes: record.minutes, endDate: null, startTime: null,
      endTime: null, timezone: null, startAt: null, endAt: null,
      startChoice: 'reject', endChoice: 'reject',
    };
  }
  if (!record.startTime || !record.endTime || !record.timezone) throw new TypeError('Interval is required.');
  return { ...resolveInterval({ ...record, endDate: record.endDate || record.date }), endDate: record.endDate || record.date, mode: 'interval' };
};
