import mongoose from 'mongoose';
import { TASK_PRIORITIES, TASK_STATUSES, RECURRENCE_FREQUENCIES } from '../domain/tasks.js';

const recurrenceSchema = new mongoose.Schema({
  frequency: { type: String, enum: RECURRENCE_FREQUENCIES, required: true },
  startDate: { type: String, required: true },
  endDate: { type: String, default: null },
  dayOfWeek: { type: Number, required: true },
  dayOfMonth: { type: Number, required: true },
  active: { type: Boolean, default: true },
}, { _id: false });

const eventSchema = new mongoose.Schema({
  type: { type: String, required: true },
  at: { type: Date, required: true },
  from: { type: String, default: null },
  to: { type: String, default: null },
}, { _id: false });

const schema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  title: { type: String, required: true, maxlength: 200 },
  description: { type: String, default: '' },
  status: { type: String, enum: TASK_STATUSES, default: 'inbox' },
  priority: { type: String, enum: TASK_PRIORITIES, default: 'none' },
  priorityOrder: { type: Number, default: 0 },
  plannedDate: { type: String, default: null },
  dueDate: { type: String, default: null },
  dueTime: { type: String, default: null },
  timezone: { type: String, default: null },
  completedAt: { type: Date, default: null },
  estimatedMinutes: { type: Number, default: null },
  projectId: { type: mongoose.Schema.Types.ObjectId, default: null },
  milestoneId: { type: mongoose.Schema.Types.ObjectId, default: null },
  parentTaskId: { type: mongoose.Schema.Types.ObjectId, default: null },
  tags: { type: [String], default: [] },
  notes: { type: String, default: '' },
  order: { type: Number, default: 0 },
  recurrence: { type: recurrenceSchema, default: null },
  archived: { type: Boolean, default: false },
  version: { type: Number, default: 1 },
  creationKeyHash: { type: String, required: true, select: false },
  requestHash: { type: String, required: true, select: false },
  events: { type: [eventSchema], default: [] },
}, { timestamps: true, versionKey: false });

schema.index({ tenantId: 1, userId: 1, creationKeyHash: 1 }, { unique: true });
schema.index({ tenantId: 1, userId: 1, archived: 1, status: 1, plannedDate: 1 });
schema.index({ tenantId: 1, userId: 1, parentTaskId: 1 });
schema.index({ tenantId: 1, userId: 1, projectId: 1, archived: 1 });
schema.index({ tenantId: 1, userId: 1, archived: 1, status: 1, completedAt: 1 });
schema.index({ tenantId: 1, userId: 1, archived: 1, dueDate: 1 });

export default mongoose.model('ProductivityTask', schema);
