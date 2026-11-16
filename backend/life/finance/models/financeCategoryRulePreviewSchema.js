import mongoose, { Schema } from 'mongoose';

const financeCategoryRulePreviewSchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    actorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    ruleIds: [{ type: Schema.Types.ObjectId, ref: 'FinanceCategoryRule' }],
    ruleFingerprint: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
    filters: {
      from: { type: String, required: true },
      to: { type: String, required: true },
      accountId: { type: Schema.Types.ObjectId },
      includeManual: { type: Boolean, required: true },
    },
    changes: [{
      transactionId: { type: Schema.Types.ObjectId, required: true },
      expectedVersion: { type: Number, required: true },
      beforeCategoryId: { type: String },
      beforeCategoryOrigin: { type: String },
      afterCategoryId: { type: String, required: true },
      afterCategoryOrigin: { type: String, required: true },
      cashflowKind: { type: String, enum: ['income', 'expense'], required: true },
      cashflowMinor: { type: Number, required: true },
      ruleId: { type: Schema.Types.ObjectId, required: true },
      ruleName: { type: String, required: true, maxlength: 80 },
      bookingDate: { type: String, required: true },
      description: { type: String, required: true, maxlength: 500 },
      amountMinor: { type: Number, required: true },
      currency: { type: String, required: true, maxlength: 3 },
    }],
    status: { type: String, enum: ['ready', 'confirmed', 'stale'], default: 'ready', required: true },
    idempotencyKeyHash: { type: String },
    requestHash: { type: String },
    result: { type: Schema.Types.Mixed },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

financeCategoryRulePreviewSchema.index({ tenantId: 1, _id: 1 });
financeCategoryRulePreviewSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default
  mongoose.models.FinanceCategoryRulePreview ||
  mongoose.model('FinanceCategoryRulePreview', financeCategoryRulePreviewSchema);
