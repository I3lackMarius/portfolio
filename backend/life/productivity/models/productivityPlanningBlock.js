import mongoose from 'mongoose';

const eventSchema = new mongoose.Schema({
  type: String, at: Date, from: String, to: String,
}, { _id: false });

const schema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  title: { type: String, required: true, maxlength: 200 },
  date: { type: String, required: true },
  endDate: { type: String, required: true },
  startTime: { type: String, required: true },
  endTime: { type: String, required: true },
  timezone: { type: String, required: true },
  startChoice: { type: String, enum: ['reject', 'earlier', 'later'], default: 'reject' },
  endChoice: { type: String, enum: ['reject', 'earlier', 'later'], default: 'reject' },
  startAt: { type: Date, required: true },
  endAt: { type: Date, required: true },
  minutes: { type: Number, required: true },
  taskId: { type: mongoose.Schema.Types.ObjectId, default: null },
  projectId: { type: mongoose.Schema.Types.ObjectId, default: null },
  occurrenceDate: { type: String, default: null },
  status: { type: String, enum: ['planned', 'completed', 'cancelled'], default: 'planned' },
  notes: { type: String, default: '' },
  version: { type: Number, default: 1 },
  creationKeyHash: { type: String, required: true, select: false },
  requestHash: { type: String, required: true, select: false },
  events: { type: [eventSchema], default: [] },
}, { timestamps: true, versionKey: false });

schema.index({ tenantId: 1, userId: 1, creationKeyHash: 1 }, { unique: true });
schema.index({ tenantId: 1, userId: 1, date: 1, status: 1 });
schema.index({ tenantId: 1, userId: 1, status: 1, startAt: 1 });
export default mongoose.model('ProductivityPlanningBlock', schema);
