import mongoose, { Schema } from 'mongoose';
import { assertCurrencyCode } from '../domain/money.js';
import { assertDateOnly } from '../domain/dateOnly.js';

const financeLiabilityValuationSchema = new Schema(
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
    valuationDate: { type: String, required: true },
    balanceMinor: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, uppercase: true },
    note: { type: String, trim: true, maxlength: 200 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    idempotencyKeyHash: { type: String, required: true },
    requestHash: { type: String, required: true },
  },
  { timestamps: true },
);

financeLiabilityValuationSchema.pre(
  'validate',
  function validateLiabilityValuation() {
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
    if (!Number.isSafeInteger(this.balanceMinor) || this.balanceMinor < 0) {
      this.invalidate(
        'balanceMinor',
        'Liability balance must be a non-negative safe integer.',
      );
    }
  },
);

financeLiabilityValuationSchema.index(
  { tenantId: 1, liabilityId: 1, valuationDate: 1 },
  { unique: true },
);
financeLiabilityValuationSchema.index(
  { tenantId: 1, liabilityId: 1, valuationDate: -1 },
);
financeLiabilityValuationSchema.index(
  { tenantId: 1, idempotencyKeyHash: 1 },
  { unique: true },
);

export default
  mongoose.models.FinanceLiabilityValuation ||
  mongoose.model('FinanceLiabilityValuation', financeLiabilityValuationSchema);
