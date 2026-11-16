import { DEFAULT_JOURNAL_TIME_ZONE } from '../domain/journal.js';
import {
  assertJournalDate,
  assertJournalMonth,
  assertJournalTimeZone,
  assertJournalVersion,
  getMonthDateRange,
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
    const normalized = normalizeJournalEntry(content, { partial });
    const existing = await repository.findEntryByDate({
      ...identity,
      journalDate: date,
    });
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
});

export const journalService = createJournalService();
