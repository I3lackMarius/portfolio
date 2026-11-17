import mongoose from 'mongoose';

const eventSchema = new mongoose.Schema({
  type: String, at: Date, from: String, to: String,
}, { _id: false });

const schema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  projectId: { type: mongoose.Schema.Types.ObjectId, required: true },
  goalId: { type: mongoose.Schema.Types.ObjectId, default: null },
  name: { type: String, required: true, maxlength: 200 },
  description: { type: String, default: '' },
  targetDate: { type: String, default: null },
  status: { type: String, enum: ['planned', 'completed', 'cancelled'], default: 'planned' },
  order: { type: Number, default: 0 },
  version: { type: Number, default: 1 },
  creationKeyHash: { type: String, required: true, select: false },
  requestHash: { type: String, required: true, select: false },
  events: { type: [eventSchema], default: [] },
}, { timestamps: true, versionKey: false });

schema.index({ tenantId: 1, userId: 1, creationKeyHash: 1 }, { unique: true });
schema.index({ tenantId: 1, userId: 1, projectId: 1, order: 1 });
schema.index({ tenantId: 1, userId: 1, goalId: 1, status: 1 });
schema.index({ tenantId: 1, userId: 1, status: 1, targetDate: 1 });

export default mongoose.model('ProductivityMilestone', schema);
