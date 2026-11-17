import { randomUUID } from 'node:crypto';
import { assertJournalDate } from '../../journal/domain/journal.js';
import {
  assertSessionConsistency,
  cardioMetrics,
  summarizeSets,
  validateExercise,
  validateSession,
  validateTemplate,
} from '../domain/fitness.js';
import { healthError } from '../healthErrors.js';
import { HealthExercise, HealthWorkoutSession, HealthWorkoutTemplate } from '../models/fitnessModels.js';
import {
  createHealthEntity,
  healthChangesAndVersion,
  healthKeyAndHash,
  healthListPage,
  healthPage,
  healthScope,
  healthVersion,
  publicHealthEntity,
  readHealthEntity,
  updateHealthEntity,
} from './healthFoundationService.js';
import { withWorkoutDays } from './workoutReconciliation.js';

const systemExercises = Object.freeze([
  { id: 'system:squat', name: 'Squat', type: 'bodyweight', primaryMuscle: 'Legs', equipment: 'Bodyweight' },
  { id: 'system:pushup', name: 'Push-up', type: 'bodyweight', primaryMuscle: 'Chest', equipment: 'Bodyweight' },
  { id: 'system:walk', name: 'Walking', type: 'cardio', primaryMuscle: 'Legs', equipment: '' },
  { id: 'system:mobility', name: 'Mobility', type: 'mobility', primaryMuscle: '', equipment: '' },
].map((item) => Object.freeze({ ...item, source: 'system', status: 'active' })));

const modelError = (kind) => `HEALTH_${kind}_NOT_FOUND`;
const systemById = (id) => systemExercises.find((item) => item.id === id);
const plain = (item) => item?.toObject ? item.toObject() : item;

const exerciseSnapshot = async (context, exerciseId) => {
  const system = systemById(exerciseId);
  const item = system ?? publicHealthEntity(await readHealthEntity(
    HealthExercise, context, exerciseId, modelError('EXERCISE'),
  ));
  return {
    id: item.id, name: item.name, type: item.type, primaryMuscle: item.primaryMuscle,
    equipment: item.equipment, source: item.source,
  };
};

const resolvePlans = async (context, plans) => Promise.all(plans.map(async (plan) => ({
  ...plan, exerciseSnapshot: await exerciseSnapshot(context, plan.exerciseId),
})));

const resolveSessionExercises = async (context, incoming, current = []) => {
  const existing = new Map(current.map((item) => [item.entryId, plain(item)]));
  const seen = new Set();
  return Promise.all(incoming.map(async (item) => {
    const entryId = item.entryId ?? randomUUID();
    if (seen.has(entryId)) throw new TypeError('Duplicate session exercise.');
    seen.add(entryId);
    const previous = existing.get(entryId);
    if (item.entryId && (!previous || previous.exerciseId !== item.exerciseId)) {
      throw new TypeError('Invalid session exercise reference.');
    }
    return {
      ...item,
      entryId,
      exerciseSnapshot: previous?.exerciseSnapshot ?? await exerciseSnapshot(context, item.exerciseId),
      planned: previous?.planned ?? null,
    };
  }));
};

const sessionResponse = (entity) => {
  const result = publicHealthEntity(entity);
  return {
    ...result,
    exercises: result.exercises.map((exercise) => ({
      ...exercise,
      summary: summarizeSets(exercise.sets),
      cardioMetrics: cardioMetrics(exercise.cardio),
    })),
  };
};

const list = async (model, context, query, extra, sort, mapper = publicHealthEntity) => {
  const { index, limit, skip } = healthPage(query);
  const items = await model.find({ ...healthScope(context), ...extra }).sort(sort).skip(skip).limit(limit + 1);
  return healthListPage(items, limit, index, mapper);
};

export const fitnessService = {
  async listExercises(context, query) {
    const page = await list(HealthExercise, context, query, {}, { name: 1, _id: 1 });
    return { ...page, system: systemExercises };
  },

  async createExercise(context, body, key) {
    return createHealthEntity(HealthExercise, context, validateExercise(body), key, body);
  },

  async updateExercise(context, id, body) {
    if (systemById(id)) throw healthError(403, 'HEALTH_SYSTEM_EXERCISE_IMMUTABLE');
    const { expected, changes } = healthChangesAndVersion(body, validateExercise);
    const current = await readHealthEntity(HealthExercise, context, id, modelError('EXERCISE'));
    return publicHealthEntity(await updateHealthEntity(HealthExercise, context, current, expected, changes));
  },

  async listTemplates(context, query) {
    return list(HealthWorkoutTemplate, context, query, {}, { updatedAt: -1, _id: -1 });
  },

  async createTemplate(context, body, key) {
    const data = validateTemplate(body);
    data.exercises = await resolvePlans(context, data.exercises ?? []);
    return createHealthEntity(HealthWorkoutTemplate, context, data, key, body);
  },

  async updateTemplate(context, id, body) {
    const { expected, changes } = healthChangesAndVersion(body, validateTemplate);
    if (changes.exercises) changes.exercises = await resolvePlans(context, changes.exercises);
    const current = await readHealthEntity(HealthWorkoutTemplate, context, id, modelError('TEMPLATE'));
    return publicHealthEntity(await updateHealthEntity(HealthWorkoutTemplate, context, current, expected, changes));
  },

  async duplicateTemplate(context, id, body, key) {
    if (!body || Object.keys(body).some((field) => field !== 'name')) throw new TypeError('Invalid duplicate request.');
    const current = await readHealthEntity(HealthWorkoutTemplate, context, id, modelError('TEMPLATE'));
    const name = validateTemplate({ name: body.name }, { partial: true }).name;
    if (!name) throw new TypeError('Duplicate name is required.');
    const value = publicHealthEntity(current);
    const data = {
      name, description: value.description, objective: value.objective, exercises: value.exercises,
      durationMinutes: value.durationMinutes, plannedDay: value.plannedDay, status: 'active',
    };
    return createHealthEntity(HealthWorkoutTemplate, context, data, key, { id, ...body });
  },

  async listSessions(context, query) {
    const { from, to, ...pagination } = query;
    const date = {};
    if (from) date.$gte = assertJournalDate(from);
    if (to) date.$lte = assertJournalDate(to);
    if (from && to && from > to) throw new TypeError('Invalid date range.');
    return list(HealthWorkoutSession, context, pagination, {
      deletedAt: null, ...(Object.keys(date).length ? { date } : {}),
    }, { date: -1, createdAt: -1, _id: -1 }, sessionResponse);
  },

  async exportSessions(context, query) {
    return list(HealthWorkoutSession, context, query, {}, { date: -1, createdAt: -1, _id: -1 }, sessionResponse);
  },

  async getSession(context, id) {
    return sessionResponse(await readHealthEntity(HealthWorkoutSession, context, id, modelError('SESSION'), { deletedAt: null }));
  },

  async createSession(context, body, key) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new TypeError('Invalid session.');
    const { templateId, ...input } = body;
    const data = validateSession(input);
    assertSessionConsistency(data);
    let templateSnapshot = null;
    if (templateId != null) {
      if (data.exercises?.length) throw new TypeError('Use either a template or custom exercises.');
      const template = await readHealthEntity(HealthWorkoutTemplate, context, templateId, modelError('TEMPLATE'));
      const source = publicHealthEntity(template);
      templateSnapshot = {
        name: source.name, description: source.description, objective: source.objective,
        durationMinutes: source.durationMinutes, plannedDay: source.plannedDay, exercises: source.exercises,
      };
      data.exercises = source.exercises.map((plan) => ({
        entryId: randomUUID(), exerciseId: plan.exerciseId, exerciseSnapshot: plan.exerciseSnapshot,
        planned: plan, sets: [], cardio: null,
      }));
    } else {
      data.exercises = await resolveSessionExercises(context, data.exercises ?? []);
    }
    try {
      const result = await withWorkoutDays(context, [data.date], (session) =>
        createHealthEntity(HealthWorkoutSession, context,
          { ...data, templateId: templateId ?? null, templateSnapshot }, key, body, session));
      return sessionResponse(result);
    } catch (error) {
      if (error?.code !== 11000) throw error;
      const hashes = healthKeyAndHash(key, body);
      const existing = await HealthWorkoutSession.findOne({
        ...healthScope(context), creationKeyHash: hashes.creationKeyHash,
      }).select('+requestHash +creationKeyHash');
      if (!existing) throw error;
      if (existing.requestHash !== hashes.requestHash) throw healthError(409, 'IDEMPOTENCY_KEY_REUSED');
      return sessionResponse(existing);
    }
  },

  async updateSession(context, id, body) {
    const { expected, changes } = healthChangesAndVersion(body, validateSession);
    const current = await readHealthEntity(HealthWorkoutSession, context, id, modelError('SESSION'), { deletedAt: null });
    assertSessionConsistency({ ...plain(current), ...changes });
    if (changes.exercises) changes.exercises = await resolveSessionExercises(context, changes.exercises, current.exercises);
    const updated = await withWorkoutDays(context, [current.date, changes.date ?? current.date], (session) =>
      updateHealthEntity(HealthWorkoutSession, context, current, expected, changes, session));
    return sessionResponse(updated);
  },

  async deleteSession(context, id, body) {
    if (!body || Object.keys(body).some((field) => !['version', 'confirm'].includes(field)) ||
        body.confirm !== 'delete-workout') throw new TypeError('Confirmation required.');
    const expected = healthVersion(body.version);
    const current = await readHealthEntity(HealthWorkoutSession, context, id, modelError('SESSION'), { deletedAt: null });
    const updated = await withWorkoutDays(context, [current.date], (session) =>
      updateHealthEntity(HealthWorkoutSession, context, current, expected, { deletedAt: new Date() }, session));
    return sessionResponse(updated);
  },

  async progression(context, query) {
    if (Object.keys(query).some((field) => !['tenantId', 'from', 'to', 'exerciseId'].includes(field))) {
      throw new TypeError('Invalid progression query.');
    }
    const from = assertJournalDate(query.from);
    const to = assertJournalDate(query.to);
    if (from > to || Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`) > 366 * 86400000) {
      throw new TypeError('Progression range must not exceed 366 days.');
    }
    const sessions = await HealthWorkoutSession.find({
      ...healthScope(context), date: { $gte: from, $lte: to }, deletedAt: null, status: 'completed',
    }).sort({ date: 1, createdAt: 1 }).limit(5001);
    if (sessions.length > 5000) throw new TypeError('Too many sessions for this range.');
    const durations = sessions.filter((session) => session.durationMinutes !== null).map((session) => session.durationMinutes);
    const exercises = [];
    for (const session of sessions) {
      for (const item of session.exercises) {
        if (query.exerciseId && item.exerciseId !== query.exerciseId) continue;
        exercises.push({
          sessionId: String(session._id), date: session.date, exerciseId: item.exerciseId,
          exerciseSnapshot: plain(item.exerciseSnapshot), ...summarizeSets(item.sets),
        });
      }
    }
    return {
      from, to, completedSessions: sessions.length,
      totalMinutes: durations.length ? durations.reduce((sum, item) => sum + item, 0) : null,
      averageDuration: durations.length ? Math.round(durations.reduce((sum, item) => sum + item, 0) / durations.length * 100) / 100 : null,
      durationComplete: sessions.length > 0 && durations.length === sessions.length,
      exercises,
    };
  },
};
