export const DEFAULT_JOURNAL_TIME_ZONE = 'Europe/Rome';
export const DEFAULT_WELLBEING_TARGETS = Object.freeze({
  sleepHours: 8,
  waterLiters: 2,
  steps: 8000,
  workoutMinutes: 30,
});
export const JOURNAL_MOOD_OPTIONS = Object.freeze([
  'neutral',
  'stressed',
  'worried',
  'angry',
  'demotivated',
  'focused',
  'motivated',
  'excited',
  'sick',
  'tired',
  'relaxed',
]);
export const JOURNAL_HABIT_STATES = Object.freeze([
  'yes',
  'no',
  'skipped',
  'unset',
]);
export const JOURNAL_REFLECTION_FIELDS = Object.freeze([
  'success',
  'difficulty',
  'lesson',
  'gratitude',
  'tomorrowFocus',
]);
export const JOURNAL_STORY_FIELDS = Object.freeze([
  'whatHappened',
  'howIFelt',
  'thoughtToKeep',
]);

const ENTRY_FIELDS = new Set([
  'timezone',
  'habitResponses',
  'wellbeing',
  'mood',
  'reflections',
  'story',
  'healthNotes',
  'notes',
]);
const WELLBEING_FIELDS = new Set([
  'sleepHours',
  'waterLiters',
  'steps',
  'workoutMinutes',
  'energy',
]);
const WELLBEING_TARGET_FIELDS = new Set(Object.keys(DEFAULT_WELLBEING_TARGETS));
const MAX_FIELD_LENGTH = 5000;
const MAX_HABITS_PER_ENTRY = 100;
export const MAX_ACTIVE_JOURNAL_HABITS = 20;
const MAX_SAFE_NUMBER = Number.MAX_SAFE_INTEGER;

export const assertJournalDate = (value, field = 'journalDate') => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new TypeError(`${field} must be a YYYY-MM-DD date.`);
  }
  const year = Number(value.slice(0, 4));
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (
    year < 1 ||
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  ) {
    throw new TypeError(`${field} must be a valid calendar date.`);
  }
  return value;
};

export const assertJournalMonth = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}$/.test(value)) {
    throw new TypeError('month must be a YYYY-MM value.');
  }
  const [year, month] = value.split('-').map(Number);
  if (year < 1 || month < 1 || month > 12) {
    throw new TypeError('month must be a valid calendar month.');
  }
  return value;
};

export const assertJournalTimeZone = (value) => {
  if (typeof value !== 'string' || value.length > 64) {
    throw new TypeError('timezone must be a valid IANA timezone.');
  }
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
  } catch {
    throw new TypeError('timezone must be a valid IANA timezone.');
  }
  return value;
};

export const getJournalDate = (
  instant = new Date(),
  timeZone = DEFAULT_JOURNAL_TIME_ZONE,
) => {
  assertJournalTimeZone(timeZone);
  if (!(instant instanceof Date) || Number.isNaN(instant.getTime())) {
    throw new TypeError('instant must be a valid date.');
  }
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );
  return assertJournalDate(
    `${values.year.padStart(4, '0')}-${values.month}-${values.day}`,
  );
};

const assertAllowedKeys = (value, allowed, field) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${field} must be an object.`);
  }
  if (Object.keys(value).some((key) => !allowed.has(key))) {
    throw new TypeError(`${field} contains unsupported fields.`);
  }
};

const normalizeText = (value, field, maxLength = MAX_FIELD_LENGTH) => {
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.length > maxLength) {
    throw new TypeError(`${field} is invalid.`);
  }
  return value;
};

const normalizeNullableNumber = (value, field, min, max, integer = false) => {
  if (value === undefined || value === null) return null;
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < min ||
    value > max ||
    (integer && !Number.isSafeInteger(value))
  ) {
    throw new TypeError(`${field} is invalid.`);
  }
  return value;
};

export const normalizeJournalEntry = (input, { partial = false } = {}) => {
  assertAllowedKeys(input, ENTRY_FIELDS, 'entry');
  const result = {};
  if (Object.hasOwn(input, 'timezone')) {
    result.timezone = assertJournalTimeZone(input.timezone);
  } else if (!partial) {
    result.timezone = DEFAULT_JOURNAL_TIME_ZONE;
  }

  if (Object.hasOwn(input, 'habitResponses')) {
    if (
      !Array.isArray(input.habitResponses) ||
      input.habitResponses.length > MAX_HABITS_PER_ENTRY
    ) {
      throw new TypeError('habitResponses is invalid.');
    }
    const identifiers = new Set();
    result.habitResponses = input.habitResponses.map((habit) => {
      assertAllowedKeys(
        habit,
        new Set(['habitId', 'labelSnapshot', 'value']),
        'habit',
      );
      if (
        typeof habit.habitId !== 'string' ||
        !/^[A-Za-z0-9_-]{1,64}$/.test(habit.habitId) ||
        identifiers.has(habit.habitId) ||
        typeof habit.value !== 'string' ||
        !JOURNAL_HABIT_STATES.includes(habit.value)
      ) {
        throw new TypeError('habitResponses is invalid.');
      }
      identifiers.add(habit.habitId);
      return {
        habitId: habit.habitId,
        labelSnapshot: normalizeText(habit.labelSnapshot, 'labelSnapshot', 100),
        value: habit.value,
      };
    });
  } else if (!partial) {
    result.habitResponses = [];
  }

  if (Object.hasOwn(input, 'wellbeing')) {
    assertAllowedKeys(input.wellbeing, WELLBEING_FIELDS, 'wellbeing');
    const limits = {
      sleepHours: [0, 24, false],
      waterLiters: [0, 30, false],
      steps: [0, 300_000, true],
      workoutMinutes: [0, 1440, true],
      energy: [1, 10, true],
    };
    result.wellbeing = Object.fromEntries(
      Object.entries(limits)
        .filter(([field]) => !partial || Object.hasOwn(input.wellbeing, field))
        .map(([field, [min, max, integer]]) => [
          field,
          normalizeNullableNumber(input.wellbeing[field], field, min, max, integer),
        ]),
    );
  } else if (!partial) {
    result.wellbeing = {
      sleepHours: null,
      waterLiters: null,
      steps: null,
      workoutMinutes: null,
      energy: null,
    };
  }

  if (Object.hasOwn(input, 'mood')) {
    if (
      !Array.isArray(input.mood) ||
      input.mood.length > JOURNAL_MOOD_OPTIONS.length ||
      input.mood.some(
        (mood) =>
          typeof mood !== 'string' || !JOURNAL_MOOD_OPTIONS.includes(mood),
      ) ||
      new Set(input.mood).size !== input.mood.length
    ) {
      throw new TypeError('mood is invalid.');
    }
    result.mood = [...input.mood];
  } else if (!partial) {
    result.mood = [];
  }

  for (const [field, fields] of [
    ['reflections', JOURNAL_REFLECTION_FIELDS],
    ['story', JOURNAL_STORY_FIELDS],
  ]) {
    if (Object.hasOwn(input, field)) {
      assertAllowedKeys(input[field], new Set(fields), field);
      result[field] = Object.fromEntries(
        fields
          .filter((name) => !partial || Object.hasOwn(input[field], name))
          .map((name) => [
            name,
            normalizeText(input[field][name], `${field}.${name}`),
          ]),
      );
    } else if (!partial) {
      result[field] = Object.fromEntries(fields.map((name) => [name, '']));
    }
  }

  for (const field of ['healthNotes', 'notes']) {
    if (Object.hasOwn(input, field)) {
      result[field] = normalizeText(input[field], field);
    } else if (!partial) {
      result[field] = '';
    }
  }
  return result;
};

export const assertJournalVersion = (value, { allowCreate = false } = {}) => {
  if (allowCreate && (value === undefined || value === null || value === 0)) {
    return 0;
  }
  if (
    !Number.isSafeInteger(value) ||
    value < 1 ||
    value > MAX_SAFE_NUMBER
  ) {
    throw new TypeError('version is required.');
  }
  return value;
};

export const normalizeJournalTargets = (input, { partial = false } = {}) => {
  assertAllowedKeys(input, WELLBEING_TARGET_FIELDS, 'targets');
  const limits = {
    sleepHours: [0, 24, false],
    waterLiters: [0, 30, false],
    steps: [0, 300_000, true],
    workoutMinutes: [0, 1440, true],
  };
  return Object.fromEntries(
    Object.entries(limits)
      .filter(
        ([field]) => !partial || Object.hasOwn(input, field),
      )
      .map(([field, [min, max, integer]]) => [
        field,
        normalizeNullableNumber(
          Object.hasOwn(input, field)
            ? input[field]
            : partial
              ? undefined
              : DEFAULT_WELLBEING_TARGETS[field],
          field,
          min,
          max,
          integer,
        ),
      ]),
  );
};

export const normalizeJournalHabit = (
  input,
  { partial = false } = {},
) => {
  const allowedFields = new Set([
    'name',
    'frequencyPerWeek',
    'status',
    'version',
  ]);
  assertAllowedKeys(input, allowedFields, 'habit');
  const result = {};
  if (Object.hasOwn(input, 'name')) {
    if (
      typeof input.name !== 'string' ||
      input.name.trim().length === 0 ||
      input.name.trim().length > 80 ||
      [...input.name].some((character) => {
        const code = character.charCodeAt(0);
        return code < 32 || code === 127;
      })
    ) {
      throw new TypeError('habit name is invalid.');
    }
    result.name = input.name.trim();
  } else if (!partial) {
    throw new TypeError('habit name is required.');
  }
  if (Object.hasOwn(input, 'frequencyPerWeek')) {
    if (
      !Number.isSafeInteger(input.frequencyPerWeek) ||
      input.frequencyPerWeek < 1 ||
      input.frequencyPerWeek > 7
    ) {
      throw new TypeError('frequencyPerWeek is invalid.');
    }
    result.frequencyPerWeek = input.frequencyPerWeek;
  } else if (!partial) {
    result.frequencyPerWeek = 7;
  }
  if (Object.hasOwn(input, 'status')) {
    if (!['active', 'archived'].includes(input.status)) {
      throw new TypeError('habit status is invalid.');
    }
    result.status = input.status;
  } else if (!partial) {
    result.status = 'active';
  }
  return result;
};

export const assertJournalHabitId = (value) => {
  if (typeof value !== 'string' || !/^[a-f\d]{24}$/i.test(value)) {
    throw new TypeError('habitId is invalid.');
  }
  return value;
};

export const getMonthDateRange = (month) => {
  assertJournalMonth(month);
  const [year, monthNumber] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return {
    from: `${month}-01`,
    to: `${month}-${String(lastDay).padStart(2, '0')}`,
  };
};
