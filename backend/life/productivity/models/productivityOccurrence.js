import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  taskId: { type: mongoose.Schema.Types.ObjectId, required: true },
  date: { type: String, required: true },
  completed: { type: Boolean, required: true },
  completedAt: { type: Date, default: null },
  version: { type: Number, default: 1 },
  events: [{
    _id: false,
    completed: { type: Boolean, required: true },
    at: { type: Date, required: true },
  }],
}, { timestamps: true, versionKey: false });

schema.index({ tenantId: 1, userId: 1, taskId: 1, date: 1 }, { unique: true });
schema.index({ tenantId: 1, userId: 1, completed: 1, completedAt: 1 });

export default mongoose.model('ProductivityOccurrence', schema);
