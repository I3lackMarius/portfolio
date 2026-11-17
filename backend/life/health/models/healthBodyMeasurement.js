import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  date: { type: String, required: true },
  recordedAt: { type: Date, required: true },
  weightKg: { type: Number, default: null },
  heightCm: { type: Number, default: null },
  waistCm: { type: Number, default: null },
  hipsCm: { type: Number, default: null },
  chestCm: { type: Number, default: null },
  armCm: { type: Number, default: null },
  thighCm: { type: Number, default: null },
  bodyFatPercent: { type: Number, default: null },
  restingHeartRate: { type: Number, default: null },
  notes: { type: String, default: '' },
  source: { type: String, enum: ['manual'], default: 'manual' },
  deletedAt: { type: Date, default: null },
  version: { type: Number, default: 1 },
  creationKeyHash: { type: String, required: true, select: false },
  requestHash: { type: String, required: true, select: false },
}, { timestamps: true, versionKey: false });

schema.index({ tenantId: 1, userId: 1, creationKeyHash: 1 }, { unique: true });
schema.index({ tenantId: 1, userId: 1, deletedAt: 1, date: -1, recordedAt: -1, _id: -1 });

export default mongoose.models.HealthBodyMeasurement ||
  mongoose.model('HealthBodyMeasurement', schema);
