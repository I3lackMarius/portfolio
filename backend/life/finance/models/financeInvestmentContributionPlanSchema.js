import mongoose, { Schema } from 'mongoose';
import { assertDateOnly } from '../domain/dateOnly.js';

const financeInvestmentContributionPlanSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    portfolioId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceInvestmentPortfolio',
      required: true,
    },
    monthlyAmountMinor: { type: Number, required: true },
    startDate: { type: String, required: true },
    endDate: { type: String },
    status: {
      type: String,
      enum: ['active', 'paused'],
      default: 'active',
      required: true,
    },
    revision: { type: Number, min: 0, default: 0, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    idempotencyKeyHash: { type: String },
    requestHash: { type: String },
  },
  { timestamps: true },
);

financeInvestmentContributionPlanSchema.pre(
  'validate',
  function validateInvestmentContributionPlan() {
    if (
      !Number.isSafeInteger(this.monthlyAmountMinor) ||
      this.monthlyAmountMinor <= 0
    ) {
      this.invalidate(
        'monthlyAmountMinor',
        'Monthly contributions must be positive safe integers.',
      );
    }
    for (const field of ['startDate', 'endDate']) {
      if (this[field] === undefined) continue;
      try {
        assertDateOnly(this[field], field);
      } catch {
        this.invalidate(field, `${field} must be a valid calendar date.`);
      }
    }
    if (this.endDate && this.endDate < this.startDate) {
      this.invalidate('endDate', 'The plan end date cannot precede its start date.');
    }
    if (!Number.isSafeInteger(this.revision) || this.revision < 0) {
      this.invalidate('revision', 'Revision must be a non-negative safe integer.');
    }
  },
);

financeInvestmentContributionPlanSchema.index(
  { tenantId: 1, portfolioId: 1 },
  { unique: true },
);
financeInvestmentContributionPlanSchema.index(
  { tenantId: 1, idempotencyKeyHash: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKeyHash: { $type: 'string' } },
  },
);

export default
  mongoose.models.FinanceInvestmentContributionPlan ||
  mongoose.model(
    'FinanceInvestmentContributionPlan',
    financeInvestmentContributionPlanSchema,
  );
