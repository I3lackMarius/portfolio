import mongoose from 'mongoose';
import { PERSONAL_GOAL_UNITS } from '../domain/health.js';

const schema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  metric: { type: String, enum: Object.keys(PERSONAL_GOAL_UNITS), required: true },
  target: { type: Number, required: true },
  startDate: { type: String, required: true },
  targetDate: { type: String, default: null },
  status: { type: String, enum: ['active', 'completed', 'archived'], default: 'active' },
  version: { type: Number, default: 1 },
  creationKeyHash: { type: String, required: true, select: false },
  requestHash: { type: String, required: true, select: false },
}, { timestamps: true, versionKey: false });

schema.index({ tenantId: 1, userId: 1, creationKeyHash: 1 }, { unique: true });
schema.index({ tenantId: 1, userId: 1, status: 1, createdAt: -1 });

export default mongoose.models.HealthGoal || mongoose.model('HealthGoal', schema);
