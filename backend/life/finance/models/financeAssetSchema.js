import mongoose, { Schema } from 'mongoose';
import { assertCurrencyCode } from '../domain/money.js';

const financeAssetSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    kind: {
      type: String,
      enum: ['property', 'vehicle', 'valuable', 'other'],
      required: true,
    },
    ownershipBasisPoints: {
      type: Number,
      min: 1,
      max: 10_000,
      default: 10_000,
      required: true,
    },
    currency: { type: String, required: true, uppercase: true },
    status: {
      type: String,
      enum: ['active', 'archived'],
      default: 'active',
      required: true,
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    idempotencyKeyHash: { type: String },
    requestHash: { type: String },
    archivedAt: { type: Date },
  },
  { timestamps: true },
);

financeAssetSchema.pre('validate', function validateFinanceAsset() {
  try {
    assertCurrencyCode(this.currency);
  } catch (error) {
    this.invalidate('currency', error.message);
  }
  if (typeof this.name !== 'string' || !this.name.trim() || this.name.length > 100) {
    this.invalidate('name', 'Asset name must contain 1 to 100 characters.');
  }
  if (
    !Number.isSafeInteger(this.ownershipBasisPoints) ||
    this.ownershipBasisPoints < 1 ||
    this.ownershipBasisPoints > 10_000 ||
    (this.kind !== 'property' && this.ownershipBasisPoints !== 10_000)
  ) {
    this.invalidate(
      'ownershipBasisPoints',
      'Ownership share is valid only for property assets and must be 0.01% to 100%.',
    );
  }
  if (this.status === 'archived' && !this.archivedAt) {
    this.archivedAt = new Date();
  }
  if (this.status === 'active') this.archivedAt = undefined;
});

financeAssetSchema.index({ tenantId: 1, status: 1, name: 1, _id: 1 });
financeAssetSchema.index(
  { tenantId: 1, idempotencyKeyHash: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKeyHash: { $type: 'string' } },
  },
);

export default
  mongoose.models.FinanceAsset ||
  mongoose.model('FinanceAsset', financeAssetSchema);
