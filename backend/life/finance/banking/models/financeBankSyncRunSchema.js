import mongoose, { Schema } from 'mongoose';

const countsSchema = new Schema(
  {
    pages: { type: Number, min: 0, default: 0 },
    received: { type: Number, min: 0, default: 0 },
    imported: { type: Number, min: 0, default: 0 },
    duplicates: { type: Number, min: 0, default: 0 },
    reviewCandidates: { type: Number, min: 0, default: 0 },
    pending: { type: Number, min: 0, default: 0 },
    invalid: { type: Number, min: 0, default: 0 },
    snapshots: { type: Number, min: 0, default: 0 },
  },
  { _id: false },
);

const financeBankSyncRunSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
    },
    connectionId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceBankConnection',
      required: true,
    },
    accountLinkId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceAccountLink',
      required: true,
    },
    financeAccountId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceAccount',
      required: true,
    },
    mode: { type: String, enum: ['initial', 'incremental', 'range'], required: true },
    requestedFrom: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    requestedTo: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    status: {
      type: String,
      enum: ['pending', 'running', 'completed', 'failed', 'cancelled'],
      default: 'pending',
      required: true,
    },
    idempotencyKeyHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
    requestHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
    fencingToken: { type: Number, min: 1 },
    counts: { type: countsSchema, default: () => ({}) },
    errorCode: { type: String, maxlength: 100 },
    historyCoverage: {
      type: String,
      enum: ['requested-range-only'],
      default: 'requested-range-only',
      required: true,
    },
    startedAt: { type: Date },
    completedAt: { type: Date },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

financeBankSyncRunSchema.index(
  { tenantId: 1, accountLinkId: 1, idempotencyKeyHash: 1 },
  { unique: true },
);
financeBankSyncRunSchema.index({
  tenantId: 1,
  accountLinkId: 1,
  status: 1,
  completedAt: -1,
});
financeBankSyncRunSchema.index({ tenantId: 1, connectionId: 1, createdAt: -1 });

export default
  mongoose.models.FinanceBankSyncRun ||
  mongoose.model('FinanceBankSyncRun', financeBankSyncRunSchema);
