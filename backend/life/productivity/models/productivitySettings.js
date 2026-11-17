import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  weeklyCapacityMinutes: { type: Number, default: null },
  timezone: { type: String, required: true },
  version: { type: Number, default: 1 },
}, { timestamps: true, versionKey: false });

schema.index({ tenantId: 1, userId: 1 }, { unique: true });
export default mongoose.model('ProductivitySettings', schema);
