import mongoose, { Schema } from 'mongoose';
import {
  assertJournalDate,
  assertJournalTimeZone,
  JOURNAL_HABIT_STATES,
  JOURNAL_MOOD_OPTIONS,
} from '../domain/journal.js';

const habitResponseSchema = new Schema(
  {
    habitId: { type: String, required: true, maxlength: 64 },
    labelSnapshot: { type: String, required: true, maxlength: 100 },
    value: { type: String, enum: JOURNAL_HABIT_STATES, required: true },
  },
  { _id: false },
);

const wellbeingSchema = new Schema(
  {
    sleepHours: { type: Number, default: null, min: 0, max: 24 },
    waterLiters: { type: Number, default: null, min: 0, max: 30 },
    steps: { type: Number, default: null, min: 0, max: 300000 },
    workoutMinutes: { type: Number, default: null, min: 0, max: 1440 },
    energy: { type: Number, default: null, min: 1, max: 10 },
  },
  { _id: false },
);

const reflectionSchema = new Schema(
  {
    success: { type: String, default: '', maxlength: 5000 },
    difficulty: { type: String, default: '', maxlength: 5000 },
    lesson: { type: String, default: '', maxlength: 5000 },
    gratitude: { type: String, default: '', maxlength: 5000 },
    tomorrowFocus: { type: String, default: '', maxlength: 5000 },
  },
  { _id: false },
);

const storySchema = new Schema(
  {
    whatHappened: { type: String, default: '', maxlength: 5000 },
    howIFelt: { type: String, default: '', maxlength: 5000 },
    thoughtToKeep: { type: String, default: '', maxlength: 5000 },
  },
  { _id: false },
);

const metricProvenanceSchema = new Schema(
  {
    source: { type: String, enum: ['journal', 'health', 'workout'], required: true },
    version: { type: Number, min: 1, required: true },
    at: { type: Date, required: true },
  },
  { _id: false },
);

const metricEventSchema = new Schema(
  {
    field: {
      type: String,
      enum: ['sleepHours', 'waterLiters', 'steps', 'workoutMinutes', 'energy', 'mood'],
      required: true,
    },
    value: { type: Schema.Types.Mixed, default: null },
    source: { type: String, enum: ['journal', 'health', 'workout'], required: true },
    version: { type: Number, min: 1, required: true },
    at: { type: Date, required: true },
  },
  { _id: false },
);

const metricOperationSchema = new Schema(
  {
    keyHash: { type: String, required: true },
    requestHash: { type: String, required: true },
  },
  { _id: false },
);

const journalEntrySchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
    },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    journalDate: { type: String, required: true },
    timezone: { type: String, required: true, default: 'Europe/Rome' },
    status: {
      type: String,
      enum: ['draft', 'completed'],
      default: 'draft',
      required: true,
    },
    version: { type: Number, min: 1, default: 1, required: true },
    habitResponses: { type: [habitResponseSchema], default: [] },
    wellbeing: { type: wellbeingSchema, default: () => ({}) },
    mood: { type: [String], enum: JOURNAL_MOOD_OPTIONS, default: [] },
    reflections: { type: reflectionSchema, default: () => ({}) },
    story: { type: storySchema, default: () => ({}) },
    healthNotes: { type: String, default: '', maxlength: 5000 },
    notes: { type: String, default: '', maxlength: 5000 },
    sharedMetricProvenance: {
      sleepHours: { type: metricProvenanceSchema, default: undefined },
      waterLiters: { type: metricProvenanceSchema, default: undefined },
      steps: { type: metricProvenanceSchema, default: undefined },
      workoutMinutes: { type: metricProvenanceSchema, default: undefined },
      energy: { type: metricProvenanceSchema, default: undefined },
      mood: { type: metricProvenanceSchema, default: undefined },
    },
    sharedMetricEvents: { type: [metricEventSchema], default: [], select: false },
    sharedMetricOperations: { type: [metricOperationSchema], default: [], select: false },
  },
  { timestamps: true, versionKey: false },
);

journalEntrySchema.pre('validate', function validateJournalEntry() {
  try {
    assertJournalDate(this.journalDate);
  } catch {
    this.invalidate('journalDate', 'journalDate must be a valid calendar date.');
  }
  try {
    assertJournalTimeZone(this.timezone);
  } catch {
    this.invalidate('timezone', 'timezone must be a valid IANA timezone.');
  }
  const ids = (this.habitResponses ?? []).map(({ habitId }) => habitId);
  if (new Set(ids).size !== ids.length) {
    this.invalidate('habitResponses', 'Habit responses must be unique.');
  }
});

journalEntrySchema.index(
  { tenantId: 1, userId: 1, journalDate: 1 },
  { unique: true },
);

export default
  mongoose.models.JournalEntry ||
  mongoose.model('JournalEntry', journalEntrySchema);
