import mongoose, { Schema } from 'mongoose';
import { assertCurrencyCode } from '../domain/money.js';
import { assertDateOnly } from '../domain/dateOnly.js';

const financeFxRateSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    baseCurrency: { type: String, required: true, uppercase: true },
    quoteCurrency: { type: String, required: true, uppercase: true },
    rateScaled: { type: Number, required: true, min: 1 },
    effectiveDate: { type: String, required: true },
    note: { type: String, trim: true, maxlength: 200 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    idempotencyKeyHash: { type: String, required: true },
    requestHash: { type: String, required: true },
  },
  { timestamps: true },
);

financeFxRateSchema.pre('validate', function validateFinanceFxRate() {
  for (const field of ['baseCurrency', 'quoteCurrency']) {
    try {
      assertCurrencyCode(this[field]);
    } catch (error) {
      this.invalidate(field, error.message);
    }
  }
  if (this.baseCurrency === this.quoteCurrency) {
    this.invalidate('quoteCurrency', 'FX currencies must be different.');
  }
  try {
    assertDateOnly(this.effectiveDate, 'effectiveDate');
  } catch (error) {
    this.invalidate('effectiveDate', error.message);
  }
  if (!Number.isSafeInteger(this.rateScaled) || this.rateScaled <= 0) {
    this.invalidate('rateScaled', 'FX rate must be a positive safe integer.');
  }
});

financeFxRateSchema.index(
  { tenantId: 1, baseCurrency: 1, quoteCurrency: 1, effectiveDate: 1 },
  { unique: true },
);
financeFxRateSchema.index(
  { tenantId: 1, idempotencyKeyHash: 1 },
  { unique: true },
);

export default
  mongoose.models.FinanceFxRate ||
  mongoose.model('FinanceFxRate', financeFxRateSchema);
