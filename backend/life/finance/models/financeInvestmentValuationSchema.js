import mongoose, { Schema } from 'mongoose';
import { assertCurrencyCode } from '../domain/money.js';
import { assertDateOnly } from '../domain/dateOnly.js';

const financeInvestmentValuationSchema = new Schema(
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
    valuationDate: { type: String, required: true },
    securitiesValueMinor: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, uppercase: true },
    note: { type: String, trim: true, maxlength: 200 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    idempotencyKeyHash: { type: String, required: true },
    requestHash: { type: String, required: true },
  },
  { timestamps: true },
);

financeInvestmentValuationSchema.pre(
  'validate',
  function validateInvestmentValuation() {
    try {
      assertCurrencyCode(this.currency);
    } catch (error) {
      this.invalidate('currency', error.message);
    }
    try {
      assertDateOnly(this.valuationDate, 'valuationDate');
    } catch (error) {
      this.invalidate('valuationDate', error.message);
    }
    if (
      !Number.isSafeInteger(this.securitiesValueMinor) ||
      this.securitiesValueMinor < 0
    ) {
      this.invalidate(
        'securitiesValueMinor',
        'Securities value must be a non-negative safe integer.',
      );
    }
  },
);

financeInvestmentValuationSchema.index(
  { tenantId: 1, portfolioId: 1, valuationDate: 1 },
  { unique: true },
);
financeInvestmentValuationSchema.index(
  { tenantId: 1, portfolioId: 1, valuationDate: -1 },
);
financeInvestmentValuationSchema.index(
  { tenantId: 1, idempotencyKeyHash: 1 },
  { unique: true },
);

export default
  mongoose.models.FinanceInvestmentValuation ||
  mongoose.model('FinanceInvestmentValuation', financeInvestmentValuationSchema);
