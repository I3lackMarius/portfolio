import mongoose, { Schema } from 'mongoose';

const financeImportRowSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
    },
    batchId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceImportBatch',
      required: true,
    },
    worksheet: { type: String, required: true, maxlength: 31 },
    sourceRowNumber: { type: Number, min: 1, required: true },
    cells: { type: [Schema.Types.Mixed], required: true },
    header: { type: [String] },
    transaction: { type: Schema.Types.Mixed },
    status: {
      type: String,
      enum: [
        'uploaded',
        'ready',
        'invalid',
        'exact_duplicate',
        'review_candidate',
        'confirmed',
        'skipped',
      ],
      default: 'uploaded',
      required: true,
    },
    errorCode: { type: String },
    exactFingerprint: { type: String, match: /^[a-f0-9]{64}$/ },
    candidateFingerprint: { type: String, match: /^[a-f0-9]{64}$/ },
    candidateTransactionIds: [{ type: Schema.Types.ObjectId }],
    decision: { type: String, enum: ['import', 'skip'] },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

financeImportRowSchema.index(
  { tenantId: 1, batchId: 1, worksheet: 1, sourceRowNumber: 1 },
  { unique: true },
);
financeImportRowSchema.index(
  { tenantId: 1, candidateFingerprint: 1, sourceRowNumber: 1 },
);
financeImportRowSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default
  mongoose.models.FinanceImportRow ||
  mongoose.model('FinanceImportRow', financeImportRowSchema);
