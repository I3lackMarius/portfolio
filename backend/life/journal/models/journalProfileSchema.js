import mongoose, { Schema } from 'mongoose';
import {
  assertJournalTimeZone,
  DEFAULT_JOURNAL_TIME_ZONE,
} from '../domain/journal.js';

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
