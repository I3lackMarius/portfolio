import mongoose, { Schema } from 'mongoose';

export const ENABLE_BANKING_BALANCE_TYPES = Object.freeze([
  'CLAV',
  'CLBD',
  'FWAV',
  'INFO',
  'ITAV',
  'ITBD',
  'OPAV',
  'OPBD',
  'PRCD',
  'OTHR',
  'VALU',
  'XPCD',
]);

const financeBankBalanceSnapshotSchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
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
    syncRunId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceBankSyncRun',
      required: true,
    },
    balanceType: {
      type: String,
      enum: ENABLE_BANKING_BALANCE_TYPES,
      required: true,
    },
    amountMinor: { type: Number, required: true },
    currency: { type: String, required: true, match: /^[A-Z]{3}$/ },
    referenceDate: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
    capturedAt: { type: Date, required: true },
    source: {
      type: String,
      enum: ['enable_banking'],
      default: 'enable_banking',
      required: true,
    },
    validationStatus: {
      type: String,
      enum: ['valid'],
      default: 'valid',
      required: true,
    },
  },
  { timestamps: true },
);

financeBankBalanceSnapshotSchema.index(
  { tenantId: 1, syncRunId: 1, balanceType: 1, currency: 1 },
  { unique: true },
);
financeBankBalanceSnapshotSchema.index({
  tenantId: 1,
  financeAccountId: 1,
  capturedAt: -1,
});
financeBankBalanceSnapshotSchema.index({
  tenantId: 1,
  financeAccountId: 1,
  balanceType: 1,
  currency: 1,
  referenceDate: -1,
});

export default
  mongoose.models.FinanceBankBalanceSnapshot ||
  mongoose.model('FinanceBankBalanceSnapshot', financeBankBalanceSnapshotSchema);
