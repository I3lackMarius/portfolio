export const DEFAULT_TIME_ZONE = "Europe/Rome";
const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;

const assertDate = (date) => {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new TypeError("Overview date must be a valid Date");
  }
};

const dateParts = (date, timeZone) => {
  assertDate(date);
  if (typeof timeZone !== "string" || !timeZone) {
    throw new TypeError("Overview time zone must be a non-empty string");
  }

  const parts = new Intl.DateTimeFormat("en-CA", {
    day: "2-digit",
    month: "2-digit",
    timeZone,
    year: "numeric",
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
};

export const getDateKey = (date = new Date(), timeZone = DEFAULT_TIME_ZONE) => {
  const { day, month, year } = dateParts(date, timeZone);
  return `${year}-${month}-${day}`;
};

const dateKeyToUtcDate = (dateKey) => {
  if (typeof dateKey !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    throw new TypeError("Overview date key must use YYYY-MM-DD format");
  }
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new RangeError("Overview date key is not a valid calendar date");
  }
  return date;
};

const getLocalMidnight = (dateKey, timeZone) => {
  const target = dateKeyToUtcDate(dateKey);
  const targetMilliseconds = Date.UTC(
    target.getUTCFullYear(),
    target.getUTCMonth(),
    target.getUTCDate(),
  );
  const formatter = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
    minute: "2-digit",
    month: "2-digit",
    second: "2-digit",
    timeZone,
    year: "numeric",
  });
  let candidate = targetMilliseconds;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = Object.fromEntries(
      formatter
        .formatToParts(new Date(candidate))
        .map(({ type, value }) => [type, value]),
    );
    const localAsUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    );
    const correction = targetMilliseconds - localAsUtc;
    candidate += correction;
    if (correction === 0) return candidate;
  }

  throw new RangeError(`Unable to resolve midnight for ${dateKey} in ${timeZone}`);
};

export const getWeekDays = (
  date = new Date(),
  timeZone = DEFAULT_TIME_ZONE,
  weekOffset = 0,
) => {
  assertDate(date);
  if (!Number.isInteger(weekOffset)) {
    throw new TypeError("Overview week offset must be an integer");
  }

  const todayKey = getDateKey(date, timeZone);
  const today = dateKeyToUtcDate(todayKey);
  const mondayOffset = (today.getUTCDay() + 6) % 7;
  const monday = new Date(
    today.getTime() +
      (weekOffset * 7 - mondayOffset) * DAY_IN_MILLISECONDS,
  );

  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(monday.getTime() + index * DAY_IN_MILLISECONDS);
    const dateKey = [
      day.getUTCFullYear(),
      String(day.getUTCMonth() + 1).padStart(2, "0"),
      String(day.getUTCDate()).padStart(2, "0"),
    ].join("-");
    const formatted = new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      weekday: "short",
      day: "numeric",
    }).formatToParts(day);
    const parts = Object.fromEntries(
      formatted.map(({ type, value }) => [type, value]),
    );

    return {
      dateKey,
      dayNumber: parts.day,
      weekday: parts.weekday,
      isToday: dateKey === todayKey,
    };
  });
};

export const getDayProgress = (
  date = new Date(),
  timeZone = DEFAULT_TIME_ZONE,
) => {
  assertDate(date);
  const todayKey = getDateKey(date, timeZone);
  const dayStart = getLocalMidnight(todayKey, timeZone);
  const nextDayStart = getLocalMidnight(shiftDateKey(todayKey, 1), timeZone);
  return Math.min(
    100,
    Math.max(
      0,
      ((date.getTime() - dayStart) / (nextDayStart - dayStart)) * 100,
    ),
  );
};

export const formatDateKey = (
  dateKey,
  locale = "it-IT",
  options = { day: "numeric", month: "short" },
) => {
  const date = dateKeyToUtcDate(dateKey);
  return new Intl.DateTimeFormat(locale, {
    ...options,
    timeZone: "UTC",
  }).format(date);
};

export const shiftDateKey = (dateKey, days) => {
  if (!Number.isInteger(days)) {
    throw new TypeError("Date offset must be an integer");
  }
  const date = dateKeyToUtcDate(dateKey);
  date.setUTCDate(date.getUTCDate() + days);
  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("-");
};
