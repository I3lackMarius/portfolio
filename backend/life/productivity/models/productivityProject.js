import mongoose from 'mongoose';

const eventSchema = new mongoose.Schema({
  type: String, at: Date, from: String, to: String,
}, { _id: false });

const schema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  name: { type: String, required: true, maxlength: 200 },
  description: { type: String, default: '' },
  status: { type: String, enum: ['planned', 'active', 'paused', 'completed', 'cancelled', 'archived'], default: 'planned' },
  priority: { type: String, enum: ['none', 'low', 'medium', 'high', 'urgent'], default: 'none' },
  startDate: { type: String, default: null },
  dueDate: { type: String, default: null },
  tags: { type: [String], default: [] },
  area: { type: String, default: '' },
  version: { type: Number, default: 1 },
  creationKeyHash: { type: String, required: true, select: false },
  requestHash: { type: String, required: true, select: false },
  events: { type: [eventSchema], default: [] },
}, { timestamps: true, versionKey: false });

schema.index({ tenantId: 1, userId: 1, creationKeyHash: 1 }, { unique: true });
schema.index({ tenantId: 1, userId: 1, status: 1, updatedAt: -1 });

export default mongoose.model('ProductivityProject', schema);
