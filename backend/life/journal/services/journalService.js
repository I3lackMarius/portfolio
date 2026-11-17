import { DEFAULT_JOURNAL_TIME_ZONE } from '../domain/journal.js';
import {
  assertJournalDate,
  assertJournalHabitId,
  assertJournalMonth,
  assertJournalTimeZone,
  assertJournalVersion,
  DEFAULT_WELLBEING_TARGETS,
  getMonthDateRange,
  getJournalDate,
  MAX_ACTIVE_JOURNAL_HABITS,
  normalizeJournalHabit,
  normalizeJournalEntry,
  normalizeJournalTargets,
} from '../domain/journal.js';
import {
  journalError,
  mapJournalError,
} from '../journalErrors.js';
import journalRepository from '../repositories/journalRepository.js';
import { SHARED_METRIC_FIELDS, sharedMetricChanges } from '../domain/sharedMetrics.js';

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
    sharedMetricProvenance: value.sharedMetricProvenance,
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

const dateOffset = (date, offset) => {
  const value = new Date(`${date}T12:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0, 10);
};

const daysBetween = (from, to) =>
  Math.round(
    (Date.parse(`${to}T00:00:00.000Z`) -
      Date.parse(`${from}T00:00:00.000Z`)) /
      86_400_000,
  ) + 1;

const roundMetric = (value) => Math.round(value * 100) / 100;

const toPlainObject = (value) =>
  typeof value?.toObject === 'function' ? value.toObject() : value;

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
    if (Object.hasOwn(body, 'confirmReplaceSharedMetrics') &&
        typeof body.confirmReplaceSharedMetrics !== 'boolean') {
      throw journalError(400, 'JOURNAL_VALIDATION_FAILED');
    }
    const version = assertJournalVersion(body.version, { allowCreate: true });
    const content = Object.fromEntries(
      Object.entries(body).filter(([field]) =>
        !['version', 'confirmReplaceSharedMetrics'].includes(field)),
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
        const content = normalizeJournalEntry({
          timezone: DEFAULT_JOURNAL_TIME_ZONE,
          ...normalized,
        });
        const metrics = sharedMetricChanges(
          null, content, SHARED_METRIC_FIELDS, 'journal', 1, new Date(),
        );
        const created = await repository.createEntry({
          ...identity,
          journalDate: date,
          status: 'draft',
          version: 1,
          ...content,
          sharedMetricProvenance: Object.fromEntries(
            Object.entries(metrics.provenance).map(([field, value]) => [
              field.slice('sharedMetricProvenance.'.length), value,
            ]),
          ),
          sharedMetricEvents: metrics.events,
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
    const metrics = sharedMetricChanges(
      existing, changes, SHARED_METRIC_FIELDS, 'journal', version + 1, new Date(),
    );
    const overwritesHealthValue = metrics.events.some(({ field }) => {
      const current = field === 'mood' ? existing.mood : existing.wellbeing?.[field];
      const hasValue = field === 'mood' ? Boolean(current?.length) : current != null;
      return ['health', 'workout'].includes(existing.sharedMetricProvenance?.[field]?.source) && hasValue;
    });
    if (overwritesHealthValue && body.confirmReplaceSharedMetrics !== true) {
      throw journalError(409, 'SHARED_METRIC_RECONCILIATION_REQUIRED');
    }
    const updated = await repository.updateEntryIfVersion({
      ...identity,
      journalDate: date,
      version,
      changes: { ...changes, ...metrics.provenance },
      metricEvents: metrics.events,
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
      targets:
        toPlainObject(profile?.wellbeingTargets) ?? {
          ...DEFAULT_WELLBEING_TARGETS,
        },
      version: profile?.version ?? 0,
    };
  },

  updateSettings: async (context, body) => {
    const identity = scopedIdentity(context);
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).some(
        (key) => !['timezone', 'targets', 'version'].includes(key),
      ) ||
      (!Object.hasOwn(body, 'timezone') && !Object.hasOwn(body, 'targets'))
    ) {
      throw journalError(400, 'JOURNAL_VALIDATION_FAILED');
    }
    const version = assertJournalVersion(body.version, { allowCreate: true });
    const profile = await repository.findProfile(identity);
    const timezone = Object.hasOwn(body, 'timezone')
      ? assertJournalTimeZone(body.timezone)
      : profile?.timezone ?? DEFAULT_JOURNAL_TIME_ZONE;
    const currentTargets =
      toPlainObject(profile?.wellbeingTargets) ?? {
        ...DEFAULT_WELLBEING_TARGETS,
      };
    const targets = Object.hasOwn(body, 'targets')
      ? {
          ...currentTargets,
          ...normalizeJournalTargets(body.targets, { partial: true }),
        }
      : currentTargets;
    if (!profile) {
      if (version !== 0) throw journalError(409, 'JOURNAL_VERSION_CONFLICT');
      try {
        const created = await repository.createProfile({
          ...identity,
          timezone,
          wellbeingTargets: targets,
          version: 1,
        });
        return {
          timezone: created.timezone,
          targets: toPlainObject(created.wellbeingTargets),
          version: created.version,
        };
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
      changes: {
        ...(Object.hasOwn(body, 'timezone') ? { timezone } : {}),
        ...(Object.hasOwn(body, 'targets')
          ? { wellbeingTargets: targets }
          : {}),
      },
    });
    if (!updated) throw journalError(409, 'JOURNAL_VERSION_CONFLICT');
    return {
      timezone: updated.timezone,
      targets: toPlainObject(updated.wellbeingTargets),
      version: updated.version,
    };
  },

  getStatistics: async (context, query) => {
    const identity = scopedIdentity(context);
    const profile = await repository.findProfile(identity);
    const timezone = profile?.timezone ?? DEFAULT_JOURNAL_TIME_ZONE;
    const today = getJournalDate(new Date(), timezone);
    const to = query.to ? assertJournalDate(query.to, 'to') : today;
    const from = query.from
      ? assertJournalDate(query.from, 'from')
      : dateOffset(to, -29);
    const periodDays = daysBetween(from, to);
    if (from > to || periodDays > 366) {
      throw journalError(400, 'JOURNAL_STATISTICS_RANGE_INVALID');
    }

    const entries = await repository.entriesForPeriod({
      ...identity,
      from,
      to,
    });
    const wellbeingFields = [
      'sleepHours',
      'waterLiters',
      'steps',
      'workoutMinutes',
      'energy',
    ];
    const wellbeing = Object.fromEntries(
      wellbeingFields.map((field) => {
        const values = entries
          .map((entry) => entry.wellbeing?.[field])
          .filter((value) => typeof value === 'number' && Number.isFinite(value));
        return [
          field,
          {
            average: values.length
              ? roundMetric(values.reduce((sum, value) => sum + value, 0) / values.length)
              : null,
            daysWithData: values.length,
          },
        ];
      }),
    );
    const targets =
      toPlainObject(profile?.wellbeingTargets) ?? {
        ...DEFAULT_WELLBEING_TARGETS,
      };
    const goals = Object.fromEntries(
      Object.entries(DEFAULT_WELLBEING_TARGETS).map(([field]) => {
        const target = targets[field] ?? null;
        const values = entries
          .map((entry) => entry.wellbeing?.[field])
          .filter((value) => typeof value === 'number' && Number.isFinite(value));
        const daysMet =
          target === null
            ? null
            : values.filter((value) => value >= target).length;
        return [
          field,
          {
            target,
            daysWithData: values.length,
            daysMet,
            completionRate:
              daysMet === null || values.length === 0
                ? null
                : roundMetric((daysMet / values.length) * 100),
          },
        ];
      }),
    );
    const moods = {};
    for (const entry of entries) {
      for (const mood of entry.mood ?? []) {
        moods[mood] = (moods[mood] ?? 0) + 1;
      }
    }

    const habits = sortedHabits(profile?.habits).map((habit) => {
      const counts = { yes: 0, no: 0, skipped: 0, unset: 0 };
      for (const entry of entries) {
        const response = entry.habitResponses?.find(
          (item) => item.habitId === String(habit._id),
        );
        if (response && Object.hasOwn(counts, response.value)) {
          counts[response.value] += 1;
        }
      }
      const observed = counts.yes + counts.no;
      return {
        ...habitResponse(habit),
        counts,
        observedDays: observed,
        completionRate: observed
          ? roundMetric((counts.yes / observed) * 100)
          : null,
      };
    });

    return {
      period: { from, to, days: periodDays },
      summary: {
        daysWithEntry: entries.length,
        completedEntries: entries.filter(
          (entry) => entry.status === 'completed',
        ).length,
        activeHabits: habits.filter((habit) => habit.status === 'active').length,
      },
      wellbeing,
      targets: goals,
      moods,
      habits,
      daily: entries.map((entry) => ({
        journalDate: entry.journalDate,
        status: entry.status,
        mood: entry.mood ?? [],
        wellbeing: entry.wellbeing,
        habitValues: {
          yes:
            entry.habitResponses?.filter((item) => item.value === 'yes')
              .length ?? 0,
          no:
            entry.habitResponses?.filter((item) => item.value === 'no')
              .length ?? 0,
          skipped:
            entry.habitResponses?.filter((item) => item.value === 'skipped')
              .length ?? 0,
        },
      })),
    };
  },

  getOverview: async (context, query) => {
    const identity = scopedIdentity(context);
    const profile = await repository.findProfile(identity);
    const timezone = profile?.timezone ?? DEFAULT_JOURNAL_TIME_ZONE;
    const journalDate = query.asOf
      ? assertJournalDate(query.asOf, 'asOf')
      : getJournalDate(new Date(), timezone);
    const entry = await repository.findEntryByDate({
      ...identity,
      journalDate,
    });
    const activeHabits = sortedHabits(profile?.habits).filter(
      (habit) => habit.status === 'active',
    );
    const responses = new Map(
      (entry?.habitResponses ?? []).map((response) => [
        String(response.habitId),
        response,
      ]),
    );
    const items = activeHabits.map((habit) => ({
      id: String(habit._id),
      name: habit.name,
      completed: responses.get(String(habit._id))?.value === 'yes',
    }));
    const targets =
      toPlainObject(profile?.wellbeingTargets) ?? {
        ...DEFAULT_WELLBEING_TARGETS,
      };
    const metricFields = [
      'sleepHours',
      'waterLiters',
      'steps',
      'workoutMinutes',
    ];
    const goals = metricFields
      .filter(
        (field) =>
          typeof entry?.wellbeing?.[field] === 'number' &&
          Number.isFinite(entry.wellbeing[field]),
      )
      .map((field) => ({
        id: `journal-${field}`,
        metric: field,
        value: entry.wellbeing[field],
        target: targets[field] ?? null,
        module: 'journal',
      }));
    return {
      journalDate,
      timezone,
      status: items.length ? 'ready' : 'empty',
      items,
      goals,
    };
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
