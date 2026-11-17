import { assertJournalDate, assertJournalTimeZone } from '../../journal/domain/journal.js';

const TYPES = ['strength', 'cardio', 'mobility', 'bodyweight', 'other'];
const STATES = ['planned', 'in_progress', 'completed', 'cancelled'];

const keys = (value, allowed) => {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some((key) => !allowed.includes(key))) {
    throw new TypeError('Invalid fitness fields.');
  }
};

const text = (value, max, required = false) => {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) {
    throw new TypeError('Invalid fitness text.');
  }
  return value.trim();
};

const number = (value, min, max, integer = false) => {
  if (value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max ||
      (integer && !Number.isSafeInteger(value)) ||
      (!integer && Math.abs(value * 100 - Math.round(value * 100)) > 1e-8)) {
    throw new TypeError('Invalid fitness number.');
  }
  return value;
};

const nullable = (value, min, max, integer = false) =>
  value == null ? null : number(value, min, max, integer);

const timestamp = (value) => {
  if (value === null) return null;
  if (typeof value !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
      Number.isNaN(Date.parse(value))) {
    throw new TypeError('Invalid fitness timestamp.');
  }
  assertJournalDate(value.slice(0, 10));
  return new Date(value);
};

const type = (value) => {
  if (!TYPES.includes(value)) throw new TypeError('Invalid exercise type.');
  return value;
};

export const validateExercise = (input, { partial = false } = {}) => {
  keys(input, ['name', 'type', 'primaryMuscle', 'secondaryMuscles', 'equipment', 'description', 'technicalNotes', 'status']);
  const result = {};
  for (const [field, max] of Object.entries({
    name: 100, primaryMuscle: 100, equipment: 100, description: 2000, technicalNotes: 2000,
  })) {
    if (Object.hasOwn(input, field)) result[field] = text(input[field], max, field === 'name');
    else if (!partial && field === 'name') throw new TypeError('Exercise name is required.');
  }
  if (Object.hasOwn(input, 'type')) result.type = type(input.type);
  else if (!partial) throw new TypeError('Exercise type is required.');
  if (Object.hasOwn(input, 'secondaryMuscles')) {
    if (!Array.isArray(input.secondaryMuscles) || input.secondaryMuscles.length > 10) {
      throw new TypeError('Invalid secondary muscles.');
    }
    result.secondaryMuscles = input.secondaryMuscles.map((item) => text(item, 100, true));
  }
  if (Object.hasOwn(input, 'status')) {
    if (!['active', 'archived'].includes(input.status)) throw new TypeError('Invalid exercise status.');
    result.status = input.status;
  }
  return result;
};

export const validatePlannedExercise = (input) => {
  keys(input, ['exerciseId', 'sets', 'reps', 'weightKg', 'restSeconds', 'durationMinutes']);
  return {
    exerciseId: text(input.exerciseId, 100, true),
    sets: nullable(input.sets, 0, 100, true),
    reps: nullable(input.reps, 0, 1000, true),
    weightKg: nullable(input.weightKg, 0, 1000),
    restSeconds: nullable(input.restSeconds, 0, 86400, true),
    durationMinutes: nullable(input.durationMinutes, 0, 1440),
  };
};

export const validateTemplate = (input, { partial = false } = {}) => {
  keys(input, ['name', 'description', 'objective', 'exercises', 'durationMinutes', 'plannedDay', 'status']);
  const result = {};
  for (const [field, max] of Object.entries({ name: 100, description: 2000, objective: 500 })) {
    if (Object.hasOwn(input, field)) result[field] = text(input[field], max, field === 'name');
    else if (!partial && field === 'name') throw new TypeError('Template name is required.');
  }
  if (Object.hasOwn(input, 'exercises')) {
    if (!Array.isArray(input.exercises) || input.exercises.length > 100) throw new TypeError('Invalid exercises.');
    result.exercises = input.exercises.map(validatePlannedExercise);
  }
  if (Object.hasOwn(input, 'durationMinutes')) result.durationMinutes = nullable(input.durationMinutes, 0, 1440);
  if (Object.hasOwn(input, 'plannedDay')) {
    result.plannedDay = input.plannedDay === null ? null : number(input.plannedDay, 0, 6, true);
  }
  if (Object.hasOwn(input, 'status')) {
    if (!['active', 'archived'].includes(input.status)) throw new TypeError('Invalid template status.');
    result.status = input.status;
  }
  return result;
};

export const validateSet = (input) => {
  keys(input, ['kind', 'completed', 'reps', 'weight', 'unit', 'durationSeconds', 'distanceMeters', 'rpe', 'rir', 'notes']);
  if (!['warmup', 'work'].includes(input.kind) || typeof input.completed !== 'boolean') {
    throw new TypeError('Invalid set.');
  }
  if (!['kg', 'lb'].includes(input.unit)) throw new TypeError('Invalid weight unit.');
  const weight = nullable(input.weight, 0, input.unit === 'kg' ? 1000 : 2204.62);
  return {
    kind: input.kind,
    completed: input.completed,
    reps: nullable(input.reps, 0, 1000, true),
    weight,
    unit: input.unit,
    durationSeconds: nullable(input.durationSeconds, 0, 86400, true),
    distanceMeters: nullable(input.distanceMeters, 0, 1000000),
    rpe: nullable(input.rpe, 0, 10),
    rir: nullable(input.rir, 0, 100),
    notes: input.notes == null ? '' : text(input.notes, 2000),
  };
};

export const validateCardio = (input) => {
  if (input === null) return null;
  keys(input, ['activity', 'durationSeconds', 'distanceMeters', 'averageHeartRate', 'maxHeartRate', 'calories', 'calorieSource', 'notes']);
  const calories = nullable(input.calories, 0, 10000);
  if ((calories === null && input.calorieSource != null) ||
      (calories !== null && !['declared', 'estimated'].includes(input.calorieSource))) {
    throw new TypeError('Calorie source is required.');
  }
  return {
    activity: text(input.activity, 100, true),
    durationSeconds: nullable(input.durationSeconds, 0, 86400, true),
    distanceMeters: nullable(input.distanceMeters, 0, 1000000),
    averageHeartRate: nullable(input.averageHeartRate, 20, 250, true),
    maxHeartRate: nullable(input.maxHeartRate, 20, 250, true),
    calories,
    calorieSource: input.calorieSource ?? null,
    notes: input.notes == null ? '' : text(input.notes, 2000),
  };
};

export const validateSession = (input, { partial = false } = {}) => {
  keys(input, ['date', 'timezone', 'type', 'status', 'startedAt', 'endedAt', 'durationMinutes', 'exercises', 'notes', 'rpe']);
  const result = {};
  if (Object.hasOwn(input, 'date')) result.date = assertJournalDate(input.date);
  else if (!partial) throw new TypeError('Session date is required.');
  if (Object.hasOwn(input, 'timezone')) result.timezone = assertJournalTimeZone(input.timezone);
  else if (!partial) throw new TypeError('Session timezone is required.');
  if (Object.hasOwn(input, 'type')) result.type = type(input.type);
  else if (!partial) throw new TypeError('Session type is required.');
  if (Object.hasOwn(input, 'status')) {
    if (!STATES.includes(input.status)) throw new TypeError('Invalid session status.');
    result.status = input.status;
  }
  for (const field of ['startedAt', 'endedAt']) {
    if (Object.hasOwn(input, field)) result[field] = timestamp(input[field]);
  }
  if (Object.hasOwn(input, 'durationMinutes')) result.durationMinutes = nullable(input.durationMinutes, 0, 1440);
  if (Object.hasOwn(input, 'rpe')) result.rpe = nullable(input.rpe, 0, 10);
  if (Object.hasOwn(input, 'notes')) result.notes = text(input.notes, 5000);
  if (Object.hasOwn(input, 'exercises')) {
    if (!Array.isArray(input.exercises) || input.exercises.length > 100) throw new TypeError('Invalid session exercises.');
    result.exercises = input.exercises.map((exercise) => {
      keys(exercise, ['entryId', 'exerciseId', 'sets', 'cardio']);
      if (!Array.isArray(exercise.sets) || exercise.sets.length > 100) throw new TypeError('Invalid session sets.');
      return {
        ...(exercise.entryId == null ? {} : { entryId: text(exercise.entryId, 100, true) }),
        exerciseId: text(exercise.exerciseId, 100, true),
        sets: exercise.sets.map(validateSet),
        cardio: exercise.cardio == null ? null : validateCardio(exercise.cardio),
      };
    });
  }
  return result;
};

export const assertSessionConsistency = (session) => {
  if (session.startedAt && session.endedAt && new Date(session.endedAt) < new Date(session.startedAt)) {
    throw new TypeError('Session end precedes start.');
  }
};

export const weightKg = (weight, unit) =>
  weight === null ? null : unit === 'lb' ? weight * 0.45359237 : weight;

export const summarizeSets = (sets) => {
  const completed = sets.filter((set) => set.completed);
  const known = completed.filter((set) => set.reps !== null && set.weight !== null);
  const knownReps = completed.filter((set) => set.reps !== null);
  const weights = completed.filter((set) => set.weight !== null).map((set) => weightKg(set.weight, set.unit));
  return {
    sets: completed.length,
    reps: knownReps.length ? knownReps.reduce((total, set) => total + set.reps, 0) : null,
    repsComplete: completed.length > 0 && knownReps.length === completed.length,
    volumeKg: known.length ? Math.round(known.reduce((total, set) => total + set.reps * weightKg(set.weight, set.unit), 0) * 10000) / 10000 : null,
    volumeComplete: completed.length > 0 && known.length === completed.length,
    maxWeightKg: weights.length ? Math.round(Math.max(...weights) * 10000) / 10000 : null,
  };
};

export const cardioMetrics = (cardio) => {
  if (!cardio || cardio.durationSeconds == null || cardio.distanceMeters == null ||
      cardio.durationSeconds <= 0 || cardio.distanceMeters <= 0) {
    return { speedKph: null, paceSecondsPerKm: null };
  }
  return {
    speedKph: Math.round((cardio.distanceMeters / 1000) / (cardio.durationSeconds / 3600) * 100) / 100,
    paceSecondsPerKm: Math.round(cardio.durationSeconds / (cardio.distanceMeters / 1000)),
  };
};
