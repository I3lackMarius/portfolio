import { createHash } from 'node:crypto';
import {
  assertJournalDate,
  assertJournalTimeZone,
  DEFAULT_JOURNAL_TIME_ZONE,
  normalizeJournalEntry,
} from '../../journal/domain/journal.js';
import {
  SHARED_METRIC_FIELDS,
  sharedMetricChanges,
} from '../../journal/domain/sharedMetrics.js';
import { journalError } from '../../journal/journalErrors.js';
import JournalEntry from '../../journal/models/journalEntrySchema.js';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const selection =
  'journalDate timezone version wellbeing mood sharedMetricProvenance +sharedMetricOperations';

const identity = (context) => {
  if (!context?.tenantId || !context?.userId) {
    throw journalError(401, 'JOURNAL_AUTHENTICATION_REQUIRED');
  }
  return { tenantId: context.tenantId, userId: context.userId };
};

const response = (entry, date, replayed = false) => {
  const wellbeing = Object.fromEntries(
    SHARED_METRIC_FIELDS.filter((field) => field !== 'mood').map((field) => [
      field, entry?.wellbeing?.[field] ?? null,
    ]),
  );
  const provenance = Object.fromEntries(
    SHARED_METRIC_FIELDS.map((field) => {
      const current = entry?.sharedMetricProvenance?.[field];
      const hasValue = field === 'mood'
        ? Boolean(entry?.mood?.length)
        : wellbeing[field] !== null;
      return [
        field,
        current
          ? { source: current.source, version: current.version, at: current.at }
          : hasValue ? { source: 'legacy', version: null, at: null } : null,
      ];
    }),
  );
  return {
    date,
    timezone: entry?.timezone ?? DEFAULT_JOURNAL_TIME_ZONE,
    version: entry?.version ?? 0,
    wellbeing,
    mood: entry?.mood ? [...entry.mood] : [],
    provenance,
    replayed,
  };
};

const normalizeRequest = (body) => {
  if (
    !body || typeof body !== 'object' || Array.isArray(body) ||
    Object.keys(body).some((field) => !['version', 'timezone', 'wellbeing', 'mood', 'confirmReplace'].includes(field)) ||
    !Number.isSafeInteger(body.version) || body.version < 0 ||
    (Object.hasOwn(body, 'confirmReplace') && typeof body.confirmReplace !== 'boolean') ||
    (!Object.hasOwn(body, 'wellbeing') && !Object.hasOwn(body, 'mood'))
  ) {
    throw journalError(400, 'JOURNAL_VALIDATION_FAILED');
  }
  const input = {};
  if (Object.hasOwn(body, 'wellbeing')) {
    if (!body.wellbeing || Object.keys(body.wellbeing).length === 0) {
      throw journalError(400, 'JOURNAL_VALIDATION_FAILED');
    }
    input.wellbeing = body.wellbeing;
  }
  if (Object.hasOwn(body, 'mood')) input.mood = body.mood;
  const normalized = normalizeJournalEntry(input, { partial: true });
  return {
    version: body.version,
    confirmReplace: body.confirmReplace === true,
    ...(Object.hasOwn(body, 'timezone')
      ? { timezone: assertJournalTimeZone(body.timezone) }
      : {}),
    ...normalized,
  };
};

const operation = (key, request) => {
  if (typeof key !== 'string' || !/^[A-Za-z0-9._:-]{8,128}$/.test(key)) {
    throw journalError(400, 'IDEMPOTENCY_KEY_REQUIRED');
  }
  return { keyHash: hash(key), requestHash: hash(JSON.stringify(request)) };
};

const replay = (entry, requested) => {
  const existing = entry?.sharedMetricOperations?.find(
    ({ keyHash }) => keyHash === requested.keyHash,
  );
  if (!existing) return false;
  if (existing.requestHash !== requested.requestHash) {
    throw journalError(409, 'IDEMPOTENCY_KEY_REUSED');
  }
  return true;
};

const findEntry = (filter) => JournalEntry.findOne(filter).select(selection);

export const sharedMetricsService = {
  async get(context, date) {
    const filter = { ...identity(context), journalDate: assertJournalDate(date) };
    return response(await findEntry(filter), date);
  },

  async listForExport(context, query) {
    if (Object.keys(query).some((field) => !['tenantId', 'section', 'page', 'limit'].includes(field))) {
      throw journalError(400, 'JOURNAL_VALIDATION_FAILED');
    }
    const page = Number(query.page ?? 1);
    const limit = Number(query.limit ?? 30);
    if (!Number.isSafeInteger(page) || page < 1 || page > 10000 ||
        !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      throw journalError(400, 'JOURNAL_VALIDATION_FAILED');
    }
    const entries = await JournalEntry.find({
      ...identity(context),
      $or: [
        ...SHARED_METRIC_FIELDS.filter((field) => field !== 'mood').map((field) => ({
          [`wellbeing.${field}`]: { $ne: null },
        })),
        { 'mood.0': { $exists: true } },
        { 'sharedMetricEvents.0': { $exists: true } },
      ],
    })
      .select(`${selection} +sharedMetricEvents`)
      .sort({ journalDate: -1 })
      .skip((page - 1) * limit)
      .limit(limit + 1);
    return {
      page,
      hasMore: entries.length > limit,
      items: entries.slice(0, limit).map((entry) => ({
        ...response(entry, entry.journalDate),
        history: entry.sharedMetricEvents.map(({ field, value, source, version, at }) => ({
          field, value, source, version, at,
        })),
      })),
    };
  },

  async update(context, date, body, key) {
    const filter = { ...identity(context), journalDate: assertJournalDate(date) };
    const request = normalizeRequest(body);
    const requested = operation(key, request);
    const existing = await findEntry(filter);
    if (replay(existing, requested)) return response(existing, date, true);
    if ((existing?.version ?? 0) !== request.version) {
      throw journalError(409, 'JOURNAL_VERSION_CONFLICT');
    }

    const fields = [
      ...Object.keys(request.wellbeing ?? {}),
      ...(Object.hasOwn(request, 'mood') ? ['mood'] : []),
    ];
    const next = {
      wellbeing: { ...existing?.wellbeing?.toObject(), ...request.wellbeing },
      mood: request.mood ?? existing?.mood ?? [],
    };
    const metrics = sharedMetricChanges(
      existing, next, fields, 'health', request.version + 1, new Date(),
    );
    const overwritesJournalValue = metrics.events.some(({ field }) => {
      const source = existing?.sharedMetricProvenance?.[field]?.source;
      const hasLegacyValue = field === 'mood'
        ? Boolean(existing?.mood?.length)
        : existing?.wellbeing?.[field] != null;
      return source === 'journal' || source === 'workout' || (!source && hasLegacyValue);
    });
    if (overwritesJournalValue && !request.confirmReplace) {
      throw journalError(409, 'SHARED_METRIC_RECONCILIATION_REQUIRED');
    }
    const changes = {
      ...Object.fromEntries(
        Object.entries(request.wellbeing ?? {}).map(([field, value]) => [
          `wellbeing.${field}`, value,
        ]),
      ),
      ...(Object.hasOwn(request, 'mood') ? { mood: request.mood } : {}),
      ...(request.timezone ? { timezone: request.timezone } : {}),
      ...metrics.provenance,
    };

    try {
      if (!existing) {
        const created = new JournalEntry({
          ...filter,
          timezone: request.timezone ?? DEFAULT_JOURNAL_TIME_ZONE,
          wellbeing: request.wellbeing,
          mood: request.mood,
          status: 'draft',
          version: 1,
          sharedMetricProvenance: Object.fromEntries(
            Object.entries(metrics.provenance).map(([field, value]) => [
              field.slice('sharedMetricProvenance.'.length), value,
            ]),
          ),
          sharedMetricEvents: metrics.events,
          sharedMetricOperations: [requested],
        });
        await created.save();
        return response(created, date);
      }

      const updated = await JournalEntry.findOneAndUpdate(
        { ...filter, version: request.version },
        {
          $set: changes,
          $inc: { version: 1 },
          $push: {
            sharedMetricEvents: { $each: metrics.events },
            sharedMetricOperations: requested,
          },
        },
        { new: true, runValidators: true },
      ).select(selection);
      if (updated) return response(updated, date);
    } catch (error) {
      if (error?.code !== 11000) throw error;
    }

    const current = await findEntry(filter);
    if (replay(current, requested)) return response(current, date, true);
    throw journalError(409, 'JOURNAL_VERSION_CONFLICT');
  },
};
