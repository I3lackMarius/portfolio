import mongoose, { Schema } from 'mongoose';
import { assertCurrencyCode } from '../domain/money.js';
import { assertDateOnly } from '../domain/dateOnly.js';

const financeSavingsContributionSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    goalId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceSavingsGoal',
      required: true,
    },
    amountMinor: { type: Number, required: true, min: 1 },
    currency: { type: String, required: true, uppercase: true },
    contributionDate: { type: String, required: true },
    transactionId: { type: Schema.Types.ObjectId, ref: 'FinanceTransaction' },
    note: { type: String, trim: true, maxlength: 200 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    idempotencyKeyHash: { type: String, required: true },
    requestHash: { type: String, required: true },
  },
  { timestamps: true },
);

financeSavingsContributionSchema.pre(
  'validate',
  function validateContribution() {
    try {
      assertCurrencyCode(this.currency);
    } catch (error) {
      this.invalidate('currency', error.message);
    }
    try {
      assertDateOnly(this.contributionDate, 'contributionDate');
    } catch (error) {
      this.invalidate('contributionDate', error.message);
    }
    if (!Number.isSafeInteger(this.amountMinor) || this.amountMinor <= 0) {
      this.invalidate('amountMinor', 'Contribution must be a positive safe integer.');
    }
  },
);

financeSavingsContributionSchema.index(
  { tenantId: 1, goalId: 1, idempotencyKeyHash: 1 },
  { unique: true },
);
financeSavingsContributionSchema.index(
  { tenantId: 1, transactionId: 1 },
  {
    unique: true,
    partialFilterExpression: { transactionId: { $type: 'objectId' } },
  },
);
financeSavingsContributionSchema.index({ tenantId: 1, goalId: 1, contributionDate: 1 });

export default
  mongoose.models.FinanceSavingsContribution ||
  mongoose.model('FinanceSavingsContribution', financeSavingsContributionSchema);
