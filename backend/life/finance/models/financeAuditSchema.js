import mongoose, { Schema } from 'mongoose';

const financeAuditSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    actorUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    entityType: {
      type: String,
      enum: [
        'account',
        'asset',
        'assetValuation',
        'category',
        'categoryRule',
        'categoryRulePreview',
        'transaction',
        'transfer',
        'importBatch',
        'investmentOperation',
        'investmentPortfolio',
        'investmentContributionPlan',
        'investmentValuation',
        'liability',
        'liabilityValuation',
        'mortgagePayment',
        'fxRate',
        'bankSync',
        'bankAccountLink',
        'budget',
        'recurringPlan',
        'recurringOccurrence',
        'savingsGoal',
        'savingsContribution',
      ],
      required: true,
    },
    entityId: { type: String, required: true },
    action: {
      type: String,
      enum: [
        'created',
        'updated',
        'archived',
        'restored',
        'reversed',
        'imported',
        'synced',
        'reviewed',
        'contributed',
        'withdrawn',
        'valued',
        'recategorized',
        'paid',
      ],
      required: true,
    },
    changes: [
      {
        field: { type: String, required: true },
        before: { type: Schema.Types.Mixed },
        after: { type: Schema.Types.Mixed },
      },
    ],
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

financeAuditSchema.index({
  tenantId: 1,
  entityType: 1,
  entityId: 1,
  createdAt: -1,
});

export default
  mongoose.models.FinanceAudit ||
  mongoose.model('FinanceAudit', financeAuditSchema);
