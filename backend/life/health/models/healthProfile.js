import mongoose from 'mongoose';
import { DEFAULT_JOURNAL_TIME_ZONE } from '../../journal/domain/journal.js';

const schema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  timezone: { type: String, default: DEFAULT_JOURNAL_TIME_ZONE },
  units: { type: String, enum: ['metric', 'imperial'], default: 'metric' },
  heightCm: { type: Number, default: null },
  heightHistory: {
    type: [{
      value: { type: Number, default: null },
      at: { type: Date, required: true },
      version: { type: Number, required: true },
      _id: false,
    }],
    default: [],
  },
  notes: { type: String, default: '' },
  version: { type: Number, default: 1 },
}, { timestamps: true, versionKey: false });

schema.index({ tenantId: 1, userId: 1 }, { unique: true });

export default mongoose.models.HealthProfile || mongoose.model('HealthProfile', schema);
