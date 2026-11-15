import mongoose, { Schema } from 'mongoose';

const financeImportBatchSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
    },
    accountId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceAccount',
      required: true,
    },
    uploadedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    fileName: { type: String, required: true, maxlength: 128 },
    fileDigest: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
    format: { type: String, enum: ['csv', 'xlsx'], required: true },
    adapter: {
      type: String,
      enum: ['generic.csv', 'generic.xlsx'],
      required: true,
    },
    status: {
      type: String,
      enum: [
        'uploaded',
        'previewed',
        'partially_confirmed',
        'confirmed',
        'cancelled',
      ],
      default: 'uploaded',
      required: true,
    },
    version: { type: Number, min: 1, default: 1, required: true },
    selectedWorksheet: { type: String, maxlength: 31 },
    worksheets: [
      {
        _id: false,
        name: { type: String, required: true, maxlength: 31 },
        rowCount: { type: Number, min: 0, required: true },
      },
    ],
    delimiter: { type: String, enum: [',', ';', '\t'] },
    mapping: { type: Schema.Types.Mixed },
    counts: {
      total: { type: Number, min: 0, default: 0 },
      ready: { type: Number, min: 0, default: 0 },
      invalid: { type: Number, min: 0, default: 0 },
      exactDuplicates: { type: Number, min: 0, default: 0 },
      reviewCandidates: { type: Number, min: 0, default: 0 },
      confirmed: { type: Number, min: 0, default: 0 },
      skipped: { type: Number, min: 0, default: 0 },
    },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

financeImportBatchSchema.index({ tenantId: 1, createdAt: -1 });
financeImportBatchSchema.index(
  { tenantId: 1, accountId: 1, status: 1, createdAt: -1 },
);
financeImportBatchSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default
  mongoose.models.FinanceImportBatch ||
  mongoose.model('FinanceImportBatch', financeImportBatchSchema);
