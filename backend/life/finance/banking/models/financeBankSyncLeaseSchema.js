import mongoose, { Schema } from 'mongoose';

const financeBankSyncLeaseSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
    },
    accountLinkId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceAccountLink',
      required: true,
    },
    runId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceBankSyncRun',
      required: true,
    },
    fencingToken: { type: Number, min: 1, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

financeBankSyncLeaseSchema.index(
  { tenantId: 1, accountLinkId: 1 },
  { unique: true },
);

export default
  mongoose.models.FinanceBankSyncLease ||
  mongoose.model('FinanceBankSyncLease', financeBankSyncLeaseSchema);
