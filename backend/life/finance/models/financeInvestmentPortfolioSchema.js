import mongoose, { Schema } from 'mongoose';
import { assertCurrencyCode } from '../domain/money.js';

const financeInvestmentPortfolioSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    cashAccountId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceAccount',
    },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    currency: { type: String, required: true, uppercase: true },
    status: {
      type: String,
      enum: ['active', 'archived'],
      default: 'active',
      required: true,
    },
    revision: { type: Number, default: 0, min: 0, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    idempotencyKeyHash: { type: String },
    requestHash: { type: String },
    archivedAt: { type: Date },
  },
  { timestamps: true },
);

financeInvestmentPortfolioSchema.pre(
  'validate',
  function validateInvestmentPortfolio() {
    try {
      assertCurrencyCode(this.currency);
    } catch (error) {
      this.invalidate('currency', error.message);
    }
    if (
      typeof this.name !== 'string' ||
      !this.name.trim() ||
      this.name.length > 100
    ) {
      this.invalidate('name', 'Portfolio name must contain 1 to 100 characters.');
    }
    if (!Number.isSafeInteger(this.revision) || this.revision < 0) {
      this.invalidate('revision', 'Portfolio revision must be a non-negative safe integer.');
    }
    if (this.status === 'archived' && !this.archivedAt) {
      this.archivedAt = new Date();
    }
    if (this.status === 'active') this.archivedAt = undefined;
  },
);

financeInvestmentPortfolioSchema.index({
  tenantId: 1,
  status: 1,
  name: 1,
  _id: 1,
});
financeInvestmentPortfolioSchema.index(
  { tenantId: 1, cashAccountId: 1 },
  {
    unique: true,
    partialFilterExpression: { cashAccountId: { $type: 'objectId' } },
  },
);
financeInvestmentPortfolioSchema.index(
  { tenantId: 1, idempotencyKeyHash: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKeyHash: { $type: 'string' } },
  },
);

export default
  mongoose.models.FinanceInvestmentPortfolio ||
  mongoose.model('FinanceInvestmentPortfolio', financeInvestmentPortfolioSchema);
