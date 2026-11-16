import mongoose, { Schema } from 'mongoose';
import {
  assertJournalTimeZone,
  DEFAULT_WELLBEING_TARGETS,
  DEFAULT_JOURNAL_TIME_ZONE,
} from '../domain/journal.js';

const wellbeingTargetsSchema = new Schema(
  {
    sleepHours: {
      type: Number,
      default: DEFAULT_WELLBEING_TARGETS.sleepHours,
      min: 0,
      max: 24,
    },
    waterLiters: {
      type: Number,
      default: DEFAULT_WELLBEING_TARGETS.waterLiters,
      min: 0,
      max: 30,
    },
    steps: {
      type: Number,
      default: DEFAULT_WELLBEING_TARGETS.steps,
      min: 0,
      max: 300000,
    },
    workoutMinutes: {
      type: Number,
      default: DEFAULT_WELLBEING_TARGETS.workoutMinutes,
      min: 0,
      max: 1440,
    },
  },
  { _id: false },
);

const journalHabitSchema = new Schema(
  {
    name: { type: String, required: true, maxlength: 80 },
    frequencyPerWeek: { type: Number, min: 1, max: 7, default: 7 },
    status: {
      type: String,
      enum: ['active', 'archived'],
      default: 'active',
      required: true,
    },
    sortOrder: { type: Number, min: 0, default: 0, required: true },
  },
  { timestamps: true },
);

const journalProfileSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
    },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    timezone: {
      type: String,
      required: true,
      default: DEFAULT_JOURNAL_TIME_ZONE,
    },
    version: { type: Number, min: 1, default: 1, required: true },
    habits: { type: [journalHabitSchema], default: [] },
    wellbeingTargets: {
      type: wellbeingTargetsSchema,
      default: () => ({}),
    },
  },
  { timestamps: true, versionKey: false },
);

journalProfileSchema.pre('validate', function validateJournalProfile() {
  try {
    assertJournalTimeZone(this.timezone);
  } catch {
    this.invalidate('timezone', 'timezone must be a valid IANA timezone.');
  }
});

journalProfileSchema.index({ tenantId: 1, userId: 1 }, { unique: true });

export default
  mongoose.models.JournalProfile ||
  mongoose.model('JournalProfile', journalProfileSchema);
