import { DEFAULT_JOURNAL_TIME_ZONE } from '../domain/journal.js';
import {
  assertJournalDate,
  assertJournalHabitId,
  assertJournalMonth,
  assertJournalTimeZone,
  assertJournalVersion,
  getMonthDateRange,
  MAX_ACTIVE_JOURNAL_HABITS,
  normalizeJournalHabit,
  normalizeJournalEntry,
} from '../domain/journal.js';
import {
  journalError,
  mapJournalError,
} from '../journalErrors.js';
import journalRepository from '../repositories/journalRepository.js';

const entryFields = [
  'timezone',
  'habitResponses',
  'wellbeing',
  'mood',
  'reflections',
  'story',
  'healthNotes',
  'notes',
];

const toEntryResponse = (entry) => {
  if (!entry) return null;
  const value = typeof entry.toObject === 'function' ? entry.toObject() : entry;
  return {
    id: String(value._id),
    journalDate: value.journalDate,
    timezone: value.timezone,
    status: value.status,
    version: value.version,
    habitResponses: value.habitResponses,
    wellbeing: value.wellbeing,
    mood: value.mood,
    reflections: value.reflections,
    story: value.story,
    healthNotes: value.healthNotes,
    notes: value.notes,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
};

const entrySummary = (entry) => ({
  journalDate: entry.journalDate,
  timezone: entry.timezone,
  status: entry.status,
  version: entry.version,
  createdAt: entry.createdAt,
  updatedAt: entry.updatedAt,
});

const habitResponse = (habit) => ({
  id: String(habit._id),
  name: habit.name,
  frequencyPerWeek: habit.frequencyPerWeek,
  status: habit.status,
  sortOrder: habit.sortOrder,
  createdAt: habit.createdAt,
  updatedAt: habit.updatedAt,
});

const sortedHabits = (habits = []) =>
  [...habits].sort(
    (left, right) =>
      (left.status === 'active' ? 0 : 1) -
        (right.status === 'active' ? 0 : 1) ||
      left.sortOrder - right.sortOrder ||
      String(left._id).localeCompare(String(right._id)),
  );

const toProfileHabits = (profile) => ({
  habits: sortedHabits(profile?.habits).map(habitResponse),
  version: profile?.version ?? 0,
});

const assertUniqueHabitName = (habits, name, exceptId) => {
  const normalizedName = name.toLocaleLowerCase('en');
  if (
    habits.some(
      (habit) =>
        habit.status === 'active' &&
        String(habit._id) !== exceptId &&
        habit.name.toLocaleLowerCase('en') === normalizedName,
    )
  ) {
    throw journalError(409, 'JOURNAL_HABIT_NAME_CONFLICT');
  }
};

const scopedIdentity = (context) => {
  if (!context?.tenantId || !context?.userId) {
    throw journalError(401, 'JOURNAL_AUTHENTICATION_REQUIRED');
  }
  return { tenantId: context.tenantId, userId: context.userId };
};

const requireEntry = (entry) => {
  if (!entry) throw journalError(404, 'JOURNAL_ENTRY_NOT_FOUND');
  return entry;
};

const mergePartial = (entry, patch) => {
  const current =
    typeof entry.toObject === 'function' ? entry.toObject() : entry;
  const merged = Object.fromEntries(
    entryFields.map((field) => [field, current[field]]),
  );
  for (const [field, value] of Object.entries(patch)) {
    if (['wellbeing', 'reflections', 'story'].includes(field)) {
      merged[field] = { ...current[field]?.toObject?.(), ...current[field], ...value };
    } else {
      merged[field] = value;
    }
  }
  return merged;
};

const isDuplicateKey = (error) => error?.code === 11000;

const normalizeHabitSnapshots = async ({
  repository,
  identity,
  entry,
  habitResponses,
}) => {
  if (!habitResponses?.length) return habitResponses ?? [];
  const profile = await repository.findProfile(identity);
  const previousResponses = new Map(
    (entry?.habitResponses ?? []).map((response) => [
      response.habitId,
      response,
    ]),
  );
  return habitResponses.map((response) => {
    const habit = profile?.habits.find(
      (item) => String(item._id) === response.habitId,
    );
    if (!habit) throw journalError(400, 'JOURNAL_HABIT_REFERENCE_INVALID');
    const previous = previousResponses.get(response.habitId);
    if (!previous && habit.status !== 'active') {
      throw journalError(400, 'JOURNAL_HABIT_REFERENCE_INVALID');
    }
    return {
      ...response,
      labelSnapshot: previous?.labelSnapshot ?? habit.name,
    };
  });
};

export const createJournalService = ({
  repository = journalRepository,
} = {}) => ({
  getEntry: async (context, date) => {
    const identity = scopedIdentity(context);
    assertJournalDate(date);
    const entry = await repository.findEntryByDate({
      ...identity,
      journalDate: date,
    });
    return toEntryResponse(requireEntry(entry));
  },

  saveEntry: async (context, date, body, { partial = false } = {}) => {
    const identity = scopedIdentity(context);
    assertJournalDate(date);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw journalError(400, 'JOURNAL_VALIDATION_FAILED');
    }
    const version = assertJournalVersion(body.version, { allowCreate: true });
    const content = Object.fromEntries(
      Object.entries(body).filter(([field]) => field !== 'version'),
    );
    let normalized = normalizeJournalEntry(content, { partial });
    const existing = await repository.findEntryByDate({
      ...identity,
      journalDate: date,
    });
    if (Object.hasOwn(normalized, 'habitResponses')) {
      normalized = {
        ...normalized,
        habitResponses: await normalizeHabitSnapshots({
          repository,
          identity,
          entry: existing,
          habitResponses: normalized.habitResponses,
        }),
      };
    }
    if (!existing) {
      if (partial) throw journalError(404, 'JOURNAL_ENTRY_NOT_FOUND');
      if (version !== 0) throw journalError(409, 'JOURNAL_VERSION_CONFLICT');
      try {
        const created = await repository.createEntry({
          ...identity,
          journalDate: date,
          status: 'draft',
          version: 1,
          ...normalizeJournalEntry({
            timezone: DEFAULT_JOURNAL_TIME_ZONE,
            ...normalized,
          }),
        });
        return toEntryResponse(created);
      } catch (error) {
        if (isDuplicateKey(error)) {
          throw journalError(409, 'JOURNAL_VERSION_CONFLICT');
        }
        throw mapJournalError(error);
      }
    }
    if (version === 0 || existing.version !== version) {
      throw journalError(409, 'JOURNAL_VERSION_CONFLICT');
    }
    const changes = partial
      ? normalizeJournalEntry(
          mergePartial(existing, normalized),
        )
      : normalized;
    const updated = await repository.updateEntryIfVersion({
      ...identity,
      journalDate: date,
      version,
      changes,
    });
    if (!updated) throw journalError(409, 'JOURNAL_VERSION_CONFLICT');
    return toEntryResponse(updated);
  },

  setEntryStatus: async (context, date, body, status) => {
    const identity = scopedIdentity(context);
    assertJournalDate(date);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw journalError(400, 'JOURNAL_VALIDATION_FAILED');
    }
    const version = assertJournalVersion(body.version);
    const updated = await repository.updateEntryStatusIfVersion({
      ...identity,
      journalDate: date,
      version,
      status,
    });
    if (updated) return toEntryResponse(updated);
    const entry = await repository.findEntryByDate({
      ...identity,
      journalDate: date,
    });
    if (!entry) throw journalError(404, 'JOURNAL_ENTRY_NOT_FOUND');
    throw journalError(409, 'JOURNAL_VERSION_CONFLICT');
  },

  listEntries: async (context, query) => {
    const identity = scopedIdentity(context);
    const from = query.from ? assertJournalDate(query.from, 'from') : undefined;
    const to = query.to ? assertJournalDate(query.to, 'to') : undefined;
    const before = query.before
      ? assertJournalDate(query.before, 'before')
      : undefined;
    if (from && to && from > to) {
      throw journalError(400, 'JOURNAL_VALIDATION_FAILED');
    }
    const limit = Number(query.limit ?? 30);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      throw journalError(400, 'JOURNAL_VALIDATION_FAILED');
    }
    const entries = await repository.listEntries({
      ...identity,
      from,
      to,
      before,
      limit,
    });
    return {
      entries: entries.slice(0, limit).map(entrySummary),
      hasMore: entries.length > limit,
      nextBefore: entries.length > limit ? entries[limit - 1].journalDate : null,
    };
  },

  getCalendar: async (context, month) => {
    const identity = scopedIdentity(context);
    assertJournalMonth(month);
    const range = getMonthDateRange(month);
    const entries = await repository.calendarEntries({ ...identity, ...range });
    return {
      month,
      entries: entries.map(({ journalDate, status, version }) => ({
        journalDate,
        status,
        version,
      })),
    };
  },

  searchEntries: async (context, query) => {
    const identity = scopedIdentity(context);
    if (
      typeof query.q !== 'string' ||
      query.q.trim().length < 2 ||
      query.q.trim().length > 100
    ) {
      throw journalError(400, 'JOURNAL_SEARCH_QUERY_INVALID');
    }
    const from = query.from ? assertJournalDate(query.from, 'from') : undefined;
    const to = query.to ? assertJournalDate(query.to, 'to') : undefined;
    if (from && to && from > to) {
      throw journalError(400, 'JOURNAL_VALIDATION_FAILED');
    }
    const limit = Number(query.limit ?? 30);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
      throw journalError(400, 'JOURNAL_VALIDATION_FAILED');
    }
    const entries = await repository.searchEntries({
      ...identity,
      query: query.q.trim(),
      from,
      to,
      limit,
    });
    return {
      entries: entries.slice(0, limit).map(({ journalDate, status }) => ({
        journalDate,
        status,
      })),
      hasMore: entries.length > limit,
    };
  },

  getSettings: async (context) => {
    const identity = scopedIdentity(context);
    const profile = await repository.findProfile(identity);
    return {
      timezone: profile?.timezone ?? DEFAULT_JOURNAL_TIME_ZONE,
      version: profile?.version ?? 0,
    };
  },

  updateSettings: async (context, body) => {
    const identity = scopedIdentity(context);
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).some((key) => !['timezone', 'version'].includes(key))
    ) {
      throw journalError(400, 'JOURNAL_VALIDATION_FAILED');
    }
    const timezone = assertJournalTimeZone(body.timezone);
    const version = assertJournalVersion(body.version, { allowCreate: true });
    const profile = await repository.findProfile(identity);
    if (!profile) {
      if (version !== 0) throw journalError(409, 'JOURNAL_VERSION_CONFLICT');
      try {
        const created = await repository.createProfile({
          ...identity,
          timezone,
          version: 1,
        });
        return { timezone: created.timezone, version: created.version };
      } catch (error) {
        if (isDuplicateKey(error)) {
          throw journalError(409, 'JOURNAL_VERSION_CONFLICT');
        }
        throw mapJournalError(error);
      }
    }
    if (version === 0 || version !== profile.version) {
      throw journalError(409, 'JOURNAL_VERSION_CONFLICT');
    }
    const updated = await repository.updateProfileIfVersion({
      ...identity,
      version,
      changes: { timezone },
    });
    if (!updated) throw journalError(409, 'JOURNAL_VERSION_CONFLICT');
    return { timezone: updated.timezone, version: updated.version };
  },

  getHabits: async (context) => {
    const identity = scopedIdentity(context);
    return toProfileHabits(await repository.findProfile(identity));
  },

  createHabit: async (context, body) => {
    const identity = scopedIdentity(context);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw journalError(400, 'JOURNAL_VALIDATION_FAILED');
    }
    const version = assertJournalVersion(body.version, { allowCreate: true });
    const habit = normalizeJournalHabit(body);
    if (habit.status !== 'active') {
      throw journalError(400, 'JOURNAL_VALIDATION_FAILED');
    }
    let profile = await repository.findProfile(identity);
    if (!profile && version === 0) {
      try {
        profile = await repository.createProfile({
          ...identity,
          timezone: DEFAULT_JOURNAL_TIME_ZONE,
          version: 1,
          habits: [{ ...habit, sortOrder: 0 }],
        });
        return toProfileHabits(profile);
      } catch (error) {
        if (isDuplicateKey(error)) {
          throw journalError(409, 'JOURNAL_VERSION_CONFLICT');
        }
        throw mapJournalError(error);
      }
    }
    if (!profile || version !== profile.version) {
      throw journalError(409, 'JOURNAL_VERSION_CONFLICT');
    }
    const activeHabits = profile.habits.filter(
      (existing) => existing.status === 'active',
    );
    if (activeHabits.length >= MAX_ACTIVE_JOURNAL_HABITS) {
      throw journalError(409, 'JOURNAL_HABIT_LIMIT_REACHED');
    }
    assertUniqueHabitName(profile.habits, habit.name);
    const updated = await repository.updateProfileIfVersion({
      ...identity,
      version,
      changes: {
        habits: [
          ...profile.habits.map((existing) => existing.toObject()),
          {
            ...habit,
            sortOrder:
              Math.max(-1, ...activeHabits.map((existing) => existing.sortOrder)) +
              1,
          },
        ],
      },
    });
    if (!updated) throw journalError(409, 'JOURNAL_VERSION_CONFLICT');
    return toProfileHabits(updated);
  },

  updateHabit: async (context, habitId, body) => {
    const identity = scopedIdentity(context);
    assertJournalHabitId(habitId);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw journalError(400, 'JOURNAL_VALIDATION_FAILED');
    }
    const version = assertJournalVersion(body.version);
    const changes = normalizeJournalHabit(body, { partial: true });
    const profile = await repository.findProfile(identity);
    if (!profile || version !== profile.version) {
      throw journalError(409, 'JOURNAL_VERSION_CONFLICT');
    }
    const index = profile.habits.findIndex(
      (habit) => String(habit._id) === habitId,
    );
    if (index < 0) throw journalError(404, 'JOURNAL_HABIT_NOT_FOUND');
    const existing = profile.habits[index];
    const nextHabit = { ...existing.toObject(), ...changes };
    const activeCount = profile.habits.filter(
      (habit) => habit.status === 'active',
    ).length;
    if (
      existing.status !== 'active' &&
      nextHabit.status === 'active' &&
      activeCount >= MAX_ACTIVE_JOURNAL_HABITS
    ) {
      throw journalError(409, 'JOURNAL_HABIT_LIMIT_REACHED');
    }
    if (existing.status !== 'active' && nextHabit.status === 'active') {
      nextHabit.sortOrder =
        Math.max(
          -1,
          ...profile.habits
            .filter((habit) => habit.status === 'active')
            .map((habit) => habit.sortOrder),
        ) + 1;
    }
    if (nextHabit.status === 'active') {
      assertUniqueHabitName(profile.habits, nextHabit.name, habitId);
    }
    const habits = profile.habits.map((habit, currentIndex) =>
      currentIndex === index
        ? { ...nextHabit, _id: habit._id }
        : habit.toObject(),
    );
    const updated = await repository.updateProfileIfVersion({
      ...identity,
      version,
      changes: { habits },
    });
    if (!updated) throw journalError(409, 'JOURNAL_VERSION_CONFLICT');
    return toProfileHabits(updated);
  },

  reorderHabits: async (context, body) => {
    const identity = scopedIdentity(context);
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).some((key) => !['habitIds', 'version'].includes(key)) ||
      !Array.isArray(body.habitIds) ||
      body.habitIds.length > MAX_ACTIVE_JOURNAL_HABITS
    ) {
      throw journalError(400, 'JOURNAL_VALIDATION_FAILED');
    }
    const version = assertJournalVersion(body.version);
    const ids = body.habitIds.map(assertJournalHabitId);
    if (new Set(ids).size !== ids.length) {
      throw journalError(400, 'JOURNAL_VALIDATION_FAILED');
    }
    const profile = await repository.findProfile(identity);
    if (!profile || version !== profile.version) {
      throw journalError(409, 'JOURNAL_VERSION_CONFLICT');
    }
    const activeHabits = profile.habits.filter(
      (habit) => habit.status === 'active',
    );
    const currentIds = new Set(activeHabits.map((habit) => String(habit._id)));
    if (
      ids.length !== currentIds.size ||
      ids.some((id) => !currentIds.has(id))
    ) {
      throw journalError(400, 'JOURNAL_HABIT_ORDER_INVALID');
    }
    const order = new Map(ids.map((id, index) => [id, index]));
    const habits = profile.habits.map((habit) => ({
      ...habit.toObject(),
      sortOrder:
        habit.status === 'active'
          ? order.get(String(habit._id))
          : habit.sortOrder,
    }));
    const updated = await repository.updateProfileIfVersion({
      ...identity,
      version,
      changes: { habits },
    });
    if (!updated) throw journalError(409, 'JOURNAL_VERSION_CONFLICT');
    return toProfileHabits(updated);
  },
});

export const journalService = createJournalService();
