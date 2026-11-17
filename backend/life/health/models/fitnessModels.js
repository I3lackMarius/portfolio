import mongoose, { Schema } from 'mongoose';

const common = {
  tenantId: { type: Schema.Types.ObjectId, required: true },
  userId: { type: Schema.Types.ObjectId, required: true },
  creationKeyHash: { type: String, required: true, select: false },
  requestHash: { type: String, required: true, select: false },
  version: { type: Number, min: 1, default: 1 },
};

const snapshot = new Schema({
  id: { type: String, required: true },
  name: { type: String, required: true },
  type: { type: String, required: true },
  primaryMuscle: { type: String, default: '' },
  equipment: { type: String, default: '' },
  source: { type: String, enum: ['system', 'personal'], required: true },
}, { _id: false });

const planned = new Schema({
  exerciseId: { type: String, required: true },
  exerciseSnapshot: { type: snapshot, required: true },
  sets: { type: Number, default: null },
  reps: { type: Number, default: null },
  weightKg: { type: Number, default: null },
  restSeconds: { type: Number, default: null },
  durationMinutes: { type: Number, default: null },
}, { _id: false });

const set = new Schema({
  kind: { type: String, enum: ['warmup', 'work'], required: true },
  completed: { type: Boolean, required: true },
  reps: { type: Number, default: null },
  weight: { type: Number, default: null },
  unit: { type: String, enum: ['kg', 'lb'], required: true },
  durationSeconds: { type: Number, default: null },
  distanceMeters: { type: Number, default: null },
  rpe: { type: Number, default: null },
  rir: { type: Number, default: null },
  notes: { type: String, default: '' },
}, { _id: false });

const cardio = new Schema({
  activity: { type: String, required: true },
  durationSeconds: { type: Number, default: null },
  distanceMeters: { type: Number, default: null },
  averageHeartRate: { type: Number, default: null },
  maxHeartRate: { type: Number, default: null },
  calories: { type: Number, default: null },
  calorieSource: { type: String, enum: ['declared', 'estimated', null], default: null },
  notes: { type: String, default: '' },
}, { _id: false });

const sessionExercise = new Schema({
  entryId: { type: String, required: true },
  exerciseId: { type: String, required: true },
  exerciseSnapshot: { type: snapshot, required: true },
  planned: { type: planned, default: null },
  sets: { type: [set], default: [] },
  cardio: { type: cardio, default: null },
}, { _id: false });

const options = { timestamps: true, versionKey: false };
const exerciseSchema = new Schema({
  ...common,
  name: { type: String, required: true },
  type: { type: String, required: true },
  primaryMuscle: { type: String, default: '' },
  secondaryMuscles: { type: [String], default: [] },
  equipment: { type: String, default: '' },
  description: { type: String, default: '' },
  technicalNotes: { type: String, default: '' },
  status: { type: String, enum: ['active', 'archived'], default: 'active' },
  source: { type: String, enum: ['personal'], default: 'personal' },
}, options);
const templateSchema = new Schema({
  ...common,
  name: { type: String, required: true },
  description: { type: String, default: '' },
  objective: { type: String, default: '' },
  exercises: { type: [planned], default: [] },
  durationMinutes: { type: Number, default: null },
  plannedDay: { type: Number, default: null },
  status: { type: String, enum: ['active', 'archived'], default: 'active' },
}, options);
const sessionSchema = new Schema({
  ...common,
  date: { type: String, required: true },
  timezone: { type: String, required: true },
  type: { type: String, required: true },
  status: { type: String, enum: ['planned', 'in_progress', 'completed', 'cancelled'], default: 'planned' },
  templateId: { type: String, default: null },
  templateSnapshot: { type: Schema.Types.Mixed, default: null },
  startedAt: { type: Date, default: null },
  endedAt: { type: Date, default: null },
  durationMinutes: { type: Number, default: null },
  exercises: { type: [sessionExercise], default: [] },
  notes: { type: String, default: '' },
  rpe: { type: Number, default: null },
  deletedAt: { type: Date, default: null },
}, options);

for (const schema of [exerciseSchema, templateSchema, sessionSchema]) {
  schema.index({ tenantId: 1, userId: 1, creationKeyHash: 1 }, { unique: true });
}
sessionSchema.index({ tenantId: 1, userId: 1, date: -1 });
const workoutDaySchema = new Schema({
  tenantId: { type: Schema.Types.ObjectId, required: true },
  userId: { type: Schema.Types.ObjectId, required: true },
  date: { type: String, required: true },
  revision: { type: Number, default: 0 },
}, { versionKey: false });
workoutDaySchema.index({ tenantId: 1, userId: 1, date: 1 }, { unique: true });

export const HealthExercise = mongoose.models.HealthExercise || mongoose.model('HealthExercise', exerciseSchema);
export const HealthWorkoutTemplate = mongoose.models.HealthWorkoutTemplate || mongoose.model('HealthWorkoutTemplate', templateSchema);
export const HealthWorkoutSession = mongoose.models.HealthWorkoutSession || mongoose.model('HealthWorkoutSession', sessionSchema);
export const HealthWorkoutDay = mongoose.models.HealthWorkoutDay || mongoose.model('HealthWorkoutDay', workoutDaySchema);
