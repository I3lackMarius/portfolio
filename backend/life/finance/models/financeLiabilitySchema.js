import mongoose, { Schema } from 'mongoose';
import { assertCurrencyCode } from '../domain/money.js';

const financeLiabilitySchema = new Schema(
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
      enum: ['mortgage', 'loan', 'credit_card', 'other'],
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

financeLiabilitySchema.pre('validate', function validateFinanceLiability() {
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
    this.invalidate('name', 'Liability name must contain 1 to 100 characters.');
  }
  if (this.status === 'archived' && !this.archivedAt) {
    this.archivedAt = new Date();
  }
  if (this.status === 'active') this.archivedAt = undefined;
});

financeLiabilitySchema.index({ tenantId: 1, status: 1, name: 1, _id: 1 });
financeLiabilitySchema.index(
  { tenantId: 1, idempotencyKeyHash: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKeyHash: { $type: 'string' } },
  },
);

export default
  mongoose.models.FinanceLiability ||
  mongoose.model('FinanceLiability', financeLiabilitySchema);
