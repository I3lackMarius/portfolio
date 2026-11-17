import mongoose from 'mongoose';

const eventSchema = new mongoose.Schema({
  type: String,
  at: Date,
  previousValue: Number,
  currentValue: Number,
  achieved: Boolean,
  from: String,
  to: String,
}, { _id: false });

const schema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  title: { type: String, required: true, maxlength: 200 },
  description: { type: String, default: '' },
  category: { type: String, default: '' },
  startDate: { type: String, default: null },
  targetDate: { type: String, default: null },
  status: { type: String, enum: ['planned', 'active', 'completed', 'cancelled', 'archived'], default: 'planned' },
  measurement: { type: String, enum: ['binary', 'numeric', 'milestones'], required: true },
  initialValue: { type: Number, default: null },
  targetValue: { type: Number, default: null },
  currentValue: { type: Number, default: null },
  unit: { type: String, default: '' },
  achieved: { type: Boolean, default: false },
  projectId: { type: mongoose.Schema.Types.ObjectId, default: null },
  version: { type: Number, default: 1 },
  creationKeyHash: { type: String, required: true, select: false },
  requestHash: { type: String, required: true, select: false },
  events: { type: [eventSchema], default: [] },
}, { timestamps: true, versionKey: false });

schema.index({ tenantId: 1, userId: 1, creationKeyHash: 1 }, { unique: true });
schema.index({ tenantId: 1, userId: 1, status: 1, targetDate: 1 });

export default mongoose.model('ProductivityGoal', schema);
