import mongoose, { Schema } from 'mongoose';
import { assertCurrencyCode } from '../domain/money.js';
import { assertDateOnly } from '../domain/dateOnly.js';

const financeAssetValuationSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    assetId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceAsset',
      required: true,
    },
    valuationDate: { type: String, required: true },
    valueMinor: { type: Number, required: true, min: 1 },
    currency: { type: String, required: true, uppercase: true },
    note: { type: String, trim: true, maxlength: 200 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    idempotencyKeyHash: { type: String, required: true },
    requestHash: { type: String, required: true },
  },
  { timestamps: true },
);

financeAssetValuationSchema.pre(
  'validate',
  function validateAssetValuation() {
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
    if (!Number.isSafeInteger(this.valueMinor) || this.valueMinor <= 0) {
      this.invalidate('valueMinor', 'Asset value must be a positive safe integer.');
    }
  },
);

financeAssetValuationSchema.index(
  { tenantId: 1, assetId: 1, valuationDate: 1 },
  { unique: true },
);
financeAssetValuationSchema.index(
  { tenantId: 1, assetId: 1, valuationDate: -1 },
);
financeAssetValuationSchema.index(
  { tenantId: 1, idempotencyKeyHash: 1 },
  { unique: true },
);

export default
  mongoose.models.FinanceAssetValuation ||
  mongoose.model('FinanceAssetValuation', financeAssetValuationSchema);
