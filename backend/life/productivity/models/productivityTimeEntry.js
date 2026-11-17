import mongoose from 'mongoose';

const eventSchema = new mongoose.Schema({
  type: String, at: Date, previousMinutes: Number, minutes: Number, from: String, to: String,
}, { _id: false });

const schema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  taskId: { type: mongoose.Schema.Types.ObjectId, required: true },
  projectId: { type: mongoose.Schema.Types.ObjectId, default: null },
  occurrenceDate: { type: String, default: null },
  mode: { type: String, enum: ['duration', 'interval'], default: 'duration' },
  date: { type: String, required: true },
  endDate: { type: String, default: null },
  startTime: { type: String, default: null },
  endTime: { type: String, default: null },
  timezone: { type: String, default: null },
  startChoice: { type: String, enum: ['reject', 'earlier', 'later'], default: 'reject' },
  endChoice: { type: String, enum: ['reject', 'earlier', 'later'], default: 'reject' },
  startAt: { type: Date, default: null },
  endAt: { type: Date, default: null },
  minutes: { type: Number, required: true },
  notes: { type: String, default: '' },
  status: { type: String, enum: ['active', 'cancelled'], default: 'active' },
  version: { type: Number, default: 1 },
  creationKeyHash: { type: String, required: true, select: false },
  requestHash: { type: String, required: true, select: false },
  events: { type: [eventSchema], default: [] },
}, { timestamps: true, versionKey: false });

schema.index({ tenantId: 1, userId: 1, creationKeyHash: 1 }, { unique: true });
schema.index({ tenantId: 1, userId: 1, date: 1, status: 1 });
schema.index({ tenantId: 1, userId: 1, taskId: 1, status: 1 });
schema.index({ tenantId: 1, userId: 1, projectId: 1, status: 1 });
export default mongoose.model('ProductivityTimeEntry', schema);
