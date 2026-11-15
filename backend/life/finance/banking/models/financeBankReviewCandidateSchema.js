import mongoose, { Schema } from 'mongoose';

const normalizedTransactionSchema = new Schema(
  {
    amountMinor: { type: Number },
    currency: { type: String, match: /^[A-Z]{3}$/ },
    direction: { type: String, enum: ['increase', 'decrease'] },
    bookingDate: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
    valueDate: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
    providerTransactionDate: {
      type: String,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    description: { type: String, maxlength: 500 },
    counterparty: { type: String, maxlength: 160 },
    status: { type: String, maxlength: 32 },
  },
  { _id: false },
);

const financeBankReviewCandidateSchema = new Schema(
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
    latestSyncRunId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceBankSyncRun',
    },
    kind: {
      type: String,
      enum: [
        'possible_duplicate',
        'identity_conflict',
        'pending',
        'invalid',
        'unknown_status',
        'cancelled',
      ],
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'resolved'],
      default: 'pending',
      required: true,
    },
    decision: {
      type: String,
      enum: ['link', 'import_distinct', 'ignore', 'booked'],
    },
    candidateKeyVersion: { type: String, required: true, maxlength: 32 },
    candidateKeyDigest: {
      type: String,
      required: true,
      match: /^[a-f0-9]{64}$/,
    },
    payloadDigest: { type: String, match: /^[a-f0-9]{64}$/ },
    entryReferenceDigests: [
      {
        keyVersion: { type: String, required: true, maxlength: 32 },
        digest: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
      },
    ],
    temporaryTransactionIdDigests: [
      {
        keyVersion: { type: String, required: true, maxlength: 32 },
        digest: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
      },
    ],
    occurrence: { type: Number, min: 0, default: 0, required: true },
    normalizedTransaction: { type: normalizedTransactionSchema },
    candidateTransactionIds: [{ type: Schema.Types.ObjectId, ref: 'FinanceTransaction' }],
    resolutionTransactionId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceTransaction',
    },
    reasonCode: { type: String, maxlength: 100 },
    observationCount: { type: Number, min: 1, default: 1, required: true },
    firstSeenAt: { type: Date, required: true },
    lastSeenAt: { type: Date, required: true },
    resolvedAt: { type: Date },
  },
  { timestamps: true },
);

financeBankReviewCandidateSchema.index(
  { tenantId: 1, accountLinkId: 1, candidateKeyVersion: 1, candidateKeyDigest: 1 },
  { unique: true },
);
financeBankReviewCandidateSchema.index({
  tenantId: 1,
  financeAccountId: 1,
  status: 1,
  createdAt: -1,
});
financeBankReviewCandidateSchema.index({
  tenantId: 1,
  accountLinkId: 1,
  'temporaryTransactionIdDigests.digest': 1,
});

export default
  mongoose.models.FinanceBankReviewCandidate ||
  mongoose.model('FinanceBankReviewCandidate', financeBankReviewCandidateSchema);
