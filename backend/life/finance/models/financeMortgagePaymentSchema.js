import mongoose, { Schema } from 'mongoose';
import { assertCurrencyCode } from '../domain/money.js';
import { assertDateOnly } from '../domain/dateOnly.js';

const financeMortgagePaymentSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    liabilityId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceLiability',
      required: true,
    },
    transactionId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceTransaction',
      required: true,
    },
    paymentDate: { type: String, required: true },
    currency: { type: String, required: true, uppercase: true },
    principalMinor: { type: Number, required: true, min: 0 },
    interestMinor: { type: Number, required: true, min: 0 },
    feesMinor: { type: Number, required: true, min: 0 },
    balanceBeforeMinor: { type: Number, required: true, min: 0 },
    balanceAfterMinor: { type: Number, required: true, min: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    idempotencyKeyHash: { type: String, required: true },
    requestHash: { type: String, required: true },
  },
  { timestamps: true },
);

financeMortgagePaymentSchema.pre(
  'validate',
  function validateFinanceMortgagePayment() {
    try {
      assertCurrencyCode(this.currency);
    } catch (error) {
      this.invalidate('currency', error.message);
    }
    try {
      assertDateOnly(this.paymentDate, 'paymentDate');
    } catch (error) {
      this.invalidate('paymentDate', error.message);
    }
    for (const field of [
      'principalMinor',
      'interestMinor',
      'feesMinor',
      'balanceBeforeMinor',
      'balanceAfterMinor',
    ]) {
      if (!Number.isSafeInteger(this[field]) || this[field] < 0) {
        this.invalidate(field, `${field} must be a non-negative safe integer.`);
      }
    }
    if (
      this.balanceBeforeMinor - this.principalMinor !==
      this.balanceAfterMinor
    ) {
      this.invalidate('balanceAfterMinor', 'Mortgage principal balance is inconsistent.');
    }
  },
);

financeMortgagePaymentSchema.index(
  { tenantId: 1, transactionId: 1 },
  { unique: true },
);
financeMortgagePaymentSchema.index({
  tenantId: 1,
  liabilityId: 1,
  paymentDate: 1,
  createdAt: 1,
  _id: 1,
});
financeMortgagePaymentSchema.index(
  { tenantId: 1, idempotencyKeyHash: 1 },
  { unique: true },
);

export default
  mongoose.models.FinanceMortgagePayment ||
  mongoose.model('FinanceMortgagePayment', financeMortgagePaymentSchema);
