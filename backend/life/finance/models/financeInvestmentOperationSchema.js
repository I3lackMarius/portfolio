import mongoose, { Schema } from 'mongoose';
import { assertDateOnly } from '../domain/dateOnly.js';

const financeInvestmentOperationSchema = new Schema(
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
    operationDate: { type: String, required: true },
    kind: {
      type: String,
      enum: ['buy', 'sell', 'contribution', 'withdrawal', 'dividend', 'fee'],
      required: true,
    },
    instrumentName: { type: String, trim: true, maxlength: 100 },
    symbol: { type: String, uppercase: true, trim: true, maxlength: 20 },
    quantityAtoms: { type: Number },
    unitPriceMinor: { type: Number },
    grossAmountMinor: { type: Number },
    feesMinor: { type: Number, default: 0 },
    amountMinor: { type: Number },
    cashDeltaMinor: { type: Number, required: true },
    netContributionMinor: { type: Number, required: true },
    note: { type: String, trim: true, maxlength: 200 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    idempotencyKeyHash: { type: String, required: true },
    requestHash: { type: String, required: true },
  },
  { timestamps: true },
);

financeInvestmentOperationSchema.pre(
  'validate',
  function validateInvestmentOperation() {
    try {
      assertDateOnly(this.operationDate, 'operationDate');
    } catch (error) {
      this.invalidate('operationDate', error.message);
    }
    for (const field of [
      'cashDeltaMinor',
      'netContributionMinor',
      'feesMinor',
    ]) {
      if (!Number.isSafeInteger(this[field])) {
        this.invalidate(field, `${field} must be a safe integer.`);
      }
    }
    if (this.feesMinor < 0) {
      this.invalidate('feesMinor', 'Fees must be non-negative.');
    }
    if (['buy', 'sell'].includes(this.kind)) {
      if (
        typeof this.instrumentName !== 'string' ||
        !this.instrumentName.trim() ||
        !/^[A-Z0-9][A-Z0-9.-]{0,19}$/.test(this.symbol ?? '')
      ) {
        this.invalidate('instrumentName', 'A trade requires an instrument name and symbol.');
      }
      if (
        !Number.isSafeInteger(this.quantityAtoms) ||
        this.quantityAtoms <= 0 ||
        !Number.isSafeInteger(this.unitPriceMinor) ||
        this.unitPriceMinor <= 0 ||
        !Number.isSafeInteger(this.grossAmountMinor) ||
        this.grossAmountMinor <= 0 ||
        this.amountMinor !== undefined
      ) {
        this.invalidate('quantityAtoms', 'Trade quantity and price must be positive safe integers.');
      }
    } else if (
      !Number.isSafeInteger(this.amountMinor) ||
      this.amountMinor <= 0 ||
      this.quantityAtoms !== undefined ||
      this.unitPriceMinor !== undefined ||
      this.grossAmountMinor !== undefined ||
      this.instrumentName !== undefined ||
      this.symbol !== undefined
    ) {
      this.invalidate('amountMinor', 'Cash operations require a positive amount only.');
    }
  },
);

financeInvestmentOperationSchema.index({
  tenantId: 1,
  portfolioId: 1,
  operationDate: 1,
  createdAt: 1,
  _id: 1,
});
financeInvestmentOperationSchema.index(
  { tenantId: 1, idempotencyKeyHash: 1 },
  { unique: true },
);

export default
  mongoose.models.FinanceInvestmentOperation ||
  mongoose.model('FinanceInvestmentOperation', financeInvestmentOperationSchema);
