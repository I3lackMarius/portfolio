import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import { DEFAULT_JOURNAL_TIME_ZONE, assertJournalDate, getJournalDate } from '../../journal/domain/journal.js';
import {
  BODY_LIMITS,
  PERSONAL_GOAL_UNITS,
  assertGoalConsistency,
  assertMeasurementHasData,
  calculateBmi,
  validateGoal,
  validateMeasurement,
  validateProfile,
} from '../domain/health.js';
import { healthError } from '../healthErrors.js';
import HealthBodyMeasurement from '../models/healthBodyMeasurement.js';
import HealthGoal from '../models/healthGoal.js';
import HealthProfile from '../models/healthProfile.js';
import { HealthWorkoutSession } from '../models/fitnessModels.js';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const scope = (context) => {
  if (!context?.tenantId || !context?.userId) throw healthError(401, 'HEALTH_AUTHENTICATION_REQUIRED');
  return { tenantId: context.tenantId, userId: context.userId };
};
const version = (value) => {
  if (!Number.isSafeInteger(value) || value < 0) throw new TypeError('version is required.');
  return value;
};
const id = (value) => {
  if (typeof value !== 'string' || !mongoose.isValidObjectId(value)) throw new TypeError('Invalid id.');
  return value;
};
const publicEntity = (entity) => {
  if (!entity) return null;
  const data = entity.toObject ? entity.toObject() : { ...entity };
  if (data._id != null) data.id = String(data._id);
  for (const field of ['_id', 'tenantId', 'userId', 'creationKeyHash', 'requestHash']) delete data[field];
  return data;
};
const keyAndHash = (key, body) => {
  if (typeof key !== 'string' || !/^[A-Za-z0-9._:-]{8,128}$/.test(key)) {
    throw healthError(400, 'IDEMPOTENCY_KEY_REQUIRED');
  }
  return { creationKeyHash: hash(key), requestHash: hash(JSON.stringify(body)) };
};
const create = async (model, context, data, key, fingerprint, session = null) => {
  const hashes = keyAndHash(key, fingerprint);
  const filter = { ...scope(context), creationKeyHash: hashes.creationKeyHash };
  const find = () => model.findOne(filter).select('+requestHash +creationKeyHash').session(session);
  const replay = (existing) => {
    if (existing.requestHash !== hashes.requestHash) throw healthError(409, 'IDEMPOTENCY_KEY_REUSED');
    return publicEntity(existing);
  };
  const existing = await find();
  if (existing) return replay(existing);
  try {
    const [created] = await model.create([{ ...scope(context), ...data, ...hashes }], { session });
    return publicEntity(created);
  } catch (error) {
    if (error?.code !== 11000 || session) throw error;
    const duplicate = await find();
    if (!duplicate) throw error;
    return replay(duplicate);
  }
};
const read = async (model, context, entityId, code, extra = {}) => {
  const item = await model.findOne({ ...scope(context), _id: id(entityId), ...extra });
  if (!item) throw healthError(404, code);
  return item;
};
const update = async (model, context, current, expectedVersion, changes, session = null) => {
  const result = await model.findOneAndUpdate(
    { ...scope(context), _id: current._id, version: expectedVersion },
    { $set: changes, $inc: { version: 1 } },
    { new: true, runValidators: true, session },
  );
  if (!result) throw healthError(409, 'HEALTH_VERSION_CONFLICT');
  return result;
};
const page = (query, allowed = []) => {
  if (Object.keys(query).some((key) => !['tenantId', 'page', 'limit', ...allowed].includes(key))) {
    throw new TypeError('Invalid query.');
  }
  const index = Number(query.page ?? 1);
  const limit = Number(query.limit ?? 30);
  if (!Number.isSafeInteger(index) || index < 1 || index > 10000 ||
      !Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new TypeError('Invalid page.');
  return { index, limit, skip: (index - 1) * limit };
};
const listPage = (items, limit, index, mapper = publicEntity) => ({
  items: items.slice(0, limit).map(mapper),
  hasMore: items.length > limit,
  page: index,
});
const changesAndVersion = (body, validate) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new TypeError('Invalid body.');
  const { version: expected, ...input } = body;
  version(expected);
  const changes = validate(input, { partial: true });
  if (!Object.keys(changes).length) throw new TypeError('No changes.');
  return { expected, changes };
};
const bodyResponse = (entity) => {
  const result = publicEntity(entity);
  return { ...result, bmi: calculateBmi(result.weightKg, result.heightCm) };
};

export {
  scope as healthScope,
  version as healthVersion,
  publicEntity as publicHealthEntity,
  create as createHealthEntity,
  read as readHealthEntity,
  update as updateHealthEntity,
  page as healthPage,
  listPage as healthListPage,
  changesAndVersion as healthChangesAndVersion,
  keyAndHash as healthKeyAndHash,
};

export const healthFoundationService = {
  async getProfile(context) {
    const profile = await HealthProfile.findOne(scope(context));
    return profile ? publicEntity(profile) : {
      timezone: DEFAULT_JOURNAL_TIME_ZONE, units: 'metric', heightCm: null,
      heightHistory: [], notes: '', version: 0,
    };
  },

  async saveProfile(context, body) {
    const { expected, changes } = changesAndVersion(body, validateProfile);
    const filter = scope(context);
    const existing = await HealthProfile.findOne(filter);
    if ((existing?.version ?? 0) !== expected) throw healthError(409, 'HEALTH_VERSION_CONFLICT');
    const heightChanged = Object.hasOwn(changes, 'heightCm') &&
      changes.heightCm !== (existing?.heightCm ?? null);
    const heightEvent = heightChanged
      ? { value: changes.heightCm, at: new Date(), version: expected + 1 }
      : null;
    if (!existing) {
      try {
        return publicEntity(await HealthProfile.create({
          ...filter, ...changes, ...(heightEvent ? { heightHistory: [heightEvent] } : {}),
        }));
      } catch (error) {
        if (error?.code === 11000) throw healthError(409, 'HEALTH_VERSION_CONFLICT');
        throw error;
      }
    }
    const updated = await HealthProfile.findOneAndUpdate(
      { ...filter, version: expected },
      {
        $set: changes, $inc: { version: 1 },
        ...(heightEvent ? { $push: { heightHistory: heightEvent } } : {}),
      },
      { new: true, runValidators: true },
    );
    if (!updated) throw healthError(409, 'HEALTH_VERSION_CONFLICT');
    return publicEntity(updated);
  },

  async deleteProfile(context, body) {
    if (!body || Object.keys(body).some((key) => !['version', 'confirm'].includes(key)) ||
        body.confirm !== 'delete-profile') throw new TypeError('Confirmation required.');
    const expected = version(body.version);
    const filter = scope(context);
    const deleted = await HealthProfile.findOneAndDelete({ ...filter, version: expected });
    if (deleted) return { deleted: true };
    if (!await HealthProfile.exists(filter)) throw healthError(404, 'HEALTH_PROFILE_NOT_FOUND');
    throw healthError(409, 'HEALTH_VERSION_CONFLICT');
  },

  async createMeasurement(context, body, key) {
    const data = validateMeasurement(body);
    assertMeasurementHasData(data);
    return bodyResponse(await create(HealthBodyMeasurement, context, data, key, data));
  },

  async listMeasurements(context, query) {
    const pagination = page(query, ['from', 'to']);
    const from = query.from ? assertJournalDate(query.from, 'from') : undefined;
    const to = query.to ? assertJournalDate(query.to, 'to') : undefined;
    if (from && to && from > to) throw new TypeError('Invalid period.');
    const filter = { ...scope(context), deletedAt: null };
    if (from || to) filter.date = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
    const items = await HealthBodyMeasurement.find(filter)
      .sort({ date: -1, recordedAt: -1, _id: -1 }).skip(pagination.skip).limit(pagination.limit + 1);
    return listPage(items, pagination.limit, pagination.index, bodyResponse);
  },

  async getMeasurement(context, entityId) {
    return bodyResponse(await read(
      HealthBodyMeasurement, context, entityId, 'HEALTH_MEASUREMENT_NOT_FOUND', { deletedAt: null },
    ));
  },

  async updateMeasurement(context, entityId, body) {
    const { expected, changes } = changesAndVersion(body, validateMeasurement);
    const current = await read(
      HealthBodyMeasurement, context, entityId, 'HEALTH_MEASUREMENT_NOT_FOUND', { deletedAt: null },
    );
    assertMeasurementHasData({ ...current.toObject(), ...changes });
    return bodyResponse(await update(HealthBodyMeasurement, context, current, expected, changes));
  },

  async deleteMeasurement(context, entityId, body) {
    if (!body || Object.keys(body).some((key) => key !== 'version')) throw new TypeError('Invalid body.');
    const expected = version(body.version);
    const current = await read(
      HealthBodyMeasurement, context, entityId, 'HEALTH_MEASUREMENT_NOT_FOUND', { deletedAt: null },
    );
    return bodyResponse(await update(HealthBodyMeasurement, context, current, expected, { deletedAt: new Date() }));
  },

  async createGoal(context, body, key) {
    const data = validateGoal(body);
    assertGoalConsistency(data);
    const saved = await create(HealthGoal, context, data, key, data);
    return { ...saved, unit: PERSONAL_GOAL_UNITS[saved.metric] };
  },

  async listGoals(context, query) {
    const pagination = page(query, ['status']);
    const filter = scope(context);
    if (query.status) {
      if (!['active', 'completed', 'archived'].includes(query.status)) throw new TypeError('Invalid status.');
      filter.status = query.status;
    }
    const goals = await HealthGoal.find(filter).sort({ createdAt: -1, _id: -1 })
      .skip(pagination.skip).limit(pagination.limit + 1);
    const result = listPage(goals, pagination.limit, pagination.index);
    const hasWorkoutGoal = result.items.some((goal) => goal.metric === 'workoutFrequency');
    let today;
    let weekStart;
    if (hasWorkoutGoal) {
      const profile = await HealthProfile.findOne(scope(context)).select('timezone');
      today = getJournalDate(new Date(), profile?.timezone ?? DEFAULT_JOURNAL_TIME_ZONE);
      const day = new Date(`${today}T12:00:00.000Z`);
      day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
      weekStart = day.toISOString().slice(0, 10);
    }
    const items = await Promise.all(result.items.map(async (goal) => {
      const current = Object.hasOwn(BODY_LIMITS, goal.metric)
        ? await HealthBodyMeasurement.findOne({
          ...scope(context), deletedAt: null, date: { $gte: goal.startDate }, [goal.metric]: { $ne: null },
        }).sort({ date: -1, recordedAt: -1, _id: -1 }).select(goal.metric)
        : null;
      const value = goal.metric === 'workoutFrequency' && goal.startDate <= today
        ? await HealthWorkoutSession.countDocuments({
          ...scope(context), deletedAt: null, status: 'completed',
          date: { $gte: goal.startDate > weekStart ? goal.startDate : weekStart, $lte: today },
        })
        : current?.[goal.metric] ?? null;
      return {
        ...goal, unit: PERSONAL_GOAL_UNITS[goal.metric],
        progress: { current: value, difference: value === null ? null : Math.round((value - goal.target) * 100) / 100 },
      };
    }));
    return { ...result, items };
  },

  async updateGoal(context, entityId, body) {
    const { expected, changes } = changesAndVersion(body, validateGoal);
    const current = await read(HealthGoal, context, entityId, 'HEALTH_GOAL_NOT_FOUND');
    assertGoalConsistency({ ...current.toObject(), ...changes });
    const saved = await update(HealthGoal, context, current, expected, changes);
    return { ...publicEntity(saved), unit: PERSONAL_GOAL_UNITS[saved.metric] };
  },

  async bodySummary(context, query) {
    if (Object.keys(query).some((key) => !['tenantId', 'from', 'to'].includes(key))) {
      throw new TypeError('Invalid query.');
    }
    const from = query.from ? assertJournalDate(query.from, 'from') : undefined;
    const to = query.to ? assertJournalDate(query.to, 'to') : undefined;
    if (from && to && from > to) throw new TypeError('Invalid period.');
    const filter = { ...scope(context), deletedAt: null };
    if (from || to) filter.date = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
    const [metrics, latestWeight, profile] = await Promise.all([Promise.all(Object.keys(BODY_LIMITS).map(async (field) => {
      const fieldFilter = { ...filter, [field]: { $ne: null } };
      const [recent, earliest] = await Promise.all([
        HealthBodyMeasurement.find(fieldFilter).sort({ date: -1, recordedAt: -1, _id: -1 })
          .select(`${field} date recordedAt`).limit(2).lean(),
        HealthBodyMeasurement.findOne(fieldFilter).sort({ date: 1, recordedAt: 1, _id: 1 })
          .select(`${field} date recordedAt`).lean(),
      ]);
      const latest = recent[0]?.[field] ?? null;
      const previous = recent[1]?.[field] ?? null;
      const first = earliest?.[field] ?? null;
      const difference = (value) => latest === null || value === null
        ? null : Math.round((latest - value) * 100) / 100;
      return [field, {
        latest, date: recent[0]?.date ?? null,
        previous, changeFromPrevious: difference(previous),
        changeInPeriod: recent.length > 1 ? difference(first) : null,
      }];
    })), HealthBodyMeasurement.findOne({ ...filter, weightKg: { $ne: null } })
      .sort({ date: -1, recordedAt: -1, _id: -1 }).select('weightKg heightCm recordedAt').lean(),
    HealthProfile.findOne(scope(context)).select('heightHistory').lean()]);
    const applicableHeight = profile?.heightHistory
      ?.filter((event) => event.at <= latestWeight?.recordedAt)
      .sort((left, right) => right.at - left.at || right.version - left.version)[0]?.value ?? null;
    const height = latestWeight?.heightCm ?? applicableHeight;
    return {
      from: from ?? null,
      to: to ?? null,
      metrics: Object.fromEntries(metrics),
      latestBmi: latestWeight ? calculateBmi(latestWeight.weightKg, height) : null,
      bmiHeightSource: height === null ? null : latestWeight?.heightCm != null ? 'measurement' : 'profile',
    };
  },

  async exportMeasurements(context, query) {
    const pagination = page(query);
    const items = await HealthBodyMeasurement.find(scope(context))
      .sort({ date: -1, recordedAt: -1, _id: -1 })
      .skip(pagination.skip).limit(pagination.limit + 1);
    return listPage(items, pagination.limit, pagination.index, bodyResponse);
  },
};
