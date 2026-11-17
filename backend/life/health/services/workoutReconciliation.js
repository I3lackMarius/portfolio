import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import { assertJournalDate, assertJournalTimeZone, DEFAULT_JOURNAL_TIME_ZONE } from '../../journal/domain/journal.js';
import JournalEntry from '../../journal/models/journalEntrySchema.js';
import { healthError } from '../healthErrors.js';
import { HealthWorkoutDay, HealthWorkoutSession } from '../models/fitnessModels.js';
import { healthScope } from './healthFoundationService.js';
import { sharedMetricsService } from './sharedMetricsService.js';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const journalFilter = (context, date) => ({ ...healthScope(context), journalDate: date });

const ensureDays = async (context, dates) => {
  await HealthWorkoutDay.init();
  for (const date of dates) {
    const filter = { ...healthScope(context), date };
    try {
      await HealthWorkoutDay.updateOne(filter, { $setOnInsert: filter }, { upsert: true });
    } catch (error) {
      if (error?.code !== 11000 || !await HealthWorkoutDay.exists(filter)) throw error;
    }
  }
};

const totalForDate = async (context, date, session) => {
  const workouts = await HealthWorkoutSession.find({
    ...healthScope(context), date, status: 'completed', deletedAt: null,
  }).select('durationMinutes').limit(5001).session(session);
  if (workouts.length > 5000) throw healthError(409, 'HEALTH_WORKOUT_DAY_LIMIT');
  if (!workouts.length || workouts.some((workout) => workout.durationMinutes == null)) return null;
  const total = workouts.reduce((sum, workout) => sum + workout.durationMinutes, 0);
  return Number.isSafeInteger(total) && total <= 1440 ? total : null;
};

const updateDerived = async (context, date, session) => {
  const filter = journalFilter(context, date);
  const entry = await JournalEntry.findOne(filter).session(session);
  if (entry?.sharedMetricProvenance?.workoutMinutes?.source !== 'workout') return;
  const total = await totalForDate(context, date, session);
  if ((entry.wellbeing?.workoutMinutes ?? null) === total) return;
  const at = new Date();
  const version = entry.version + 1;
  const updated = await JournalEntry.updateOne(
    { ...filter, version: entry.version },
    {
      $set: {
        'wellbeing.workoutMinutes': total,
        'sharedMetricProvenance.workoutMinutes': { source: 'workout', version, at },
      },
      $inc: { version: 1 },
      $push: { sharedMetricEvents: { field: 'workoutMinutes', value: total, source: 'workout', version, at } },
    },
    { session, runValidators: true },
  );
  if (updated.matchedCount !== 1) throw healthError(409, 'JOURNAL_VERSION_CONFLICT');
};

export const withWorkoutDays = async (context, dates, action) => {
  const uniqueDates = [...new Set(dates.map((date) => assertJournalDate(date)))].sort();
  await ensureDays(context, uniqueDates);
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      for (const date of uniqueDates) {
        await HealthWorkoutDay.updateOne(
          { ...healthScope(context), date }, { $inc: { revision: 1 } }, { session },
        );
      }
      result = await action(session);
      for (const date of uniqueDates) await updateDerived(context, date, session);
    });
    return result;
  } finally {
    await session.endSession();
  }
};

export const reconcileWorkoutDay = async (context, date, body, key) => {
  assertJournalDate(date);
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some((field) => !['version', 'expectedMinutes', 'confirmReplace', 'timezone'].includes(field)) ||
      !Number.isSafeInteger(body.version) || body.version < 0 ||
      !Number.isSafeInteger(body.expectedMinutes) || body.expectedMinutes < 0 || body.expectedMinutes > 1440 ||
      typeof body.confirmReplace !== 'boolean' ||
      (body.timezone != null && typeof body.timezone !== 'string')) {
    throw new TypeError('Invalid workout reconciliation.');
  }
  const timezone = body.timezone == null ? DEFAULT_JOURNAL_TIME_ZONE : assertJournalTimeZone(body.timezone);
  if (typeof key !== 'string' || !/^[A-Za-z0-9._:-]{8,128}$/.test(key)) {
    throw healthError(400, 'IDEMPOTENCY_KEY_REQUIRED');
  }
  const requested = { keyHash: hash(`workout:${key}`), requestHash: hash(JSON.stringify({ date, ...body })) };
  await withWorkoutDays(context, [date], async (session) => {
    const filter = journalFilter(context, date);
    const existing = await JournalEntry.findOne(filter).select('+sharedMetricOperations').session(session);
    const operation = existing?.sharedMetricOperations?.find((item) => item.keyHash === requested.keyHash);
    if (operation) {
      if (operation.requestHash !== requested.requestHash) throw healthError(409, 'IDEMPOTENCY_KEY_REUSED');
      return;
    }
    if ((existing?.version ?? 0) !== body.version) throw healthError(409, 'JOURNAL_VERSION_CONFLICT');
    const total = await totalForDate(context, date, session);
    if (total === null) throw healthError(409, 'HEALTH_WORKOUT_TOTAL_UNAVAILABLE');
    if (total !== body.expectedMinutes) throw healthError(409, 'HEALTH_WORKOUT_TOTAL_CHANGED');
    const previous = existing?.wellbeing?.workoutMinutes ?? null;
    if (previous !== null && existing?.sharedMetricProvenance?.workoutMinutes?.source !== 'workout' &&
        !body.confirmReplace) {
      throw healthError(409, 'SHARED_METRIC_RECONCILIATION_REQUIRED');
    }
    const at = new Date();
    const version = body.version + 1;
    const provenance = { source: 'workout', version, at };
    const event = { field: 'workoutMinutes', value: total, source: 'workout', version, at };
    if (!existing) {
      await new JournalEntry({
        ...filter, timezone, status: 'draft', version,
        wellbeing: { workoutMinutes: total },
        sharedMetricProvenance: { workoutMinutes: provenance },
        sharedMetricEvents: [event], sharedMetricOperations: [requested],
      }).save({ session });
    } else {
      const updated = await JournalEntry.updateOne(
        { ...filter, version: body.version },
        {
          $set: { 'wellbeing.workoutMinutes': total, 'sharedMetricProvenance.workoutMinutes': provenance },
          $inc: { version: 1 },
          $push: { sharedMetricEvents: event, sharedMetricOperations: requested },
        },
        { session, runValidators: true },
      );
      if (updated.matchedCount !== 1) throw healthError(409, 'JOURNAL_VERSION_CONFLICT');
    }
  });
  return sharedMetricsService.get(context, date);
};
