import mongoose, { Schema } from 'mongoose';
import { assertCurrencyCode } from '../domain/money.js';
import { assertDateOnly } from '../domain/dateOnly.js';

const financeSavingsGoalSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    targetMinor: { type: Number, required: true, min: 1 },
    currency: { type: String, required: true, uppercase: true },
    targetDate: { type: String },
    accountId: { type: Schema.Types.ObjectId, ref: 'FinanceAccount' },
    status: {
      type: String,
      enum: ['active', 'completed', 'archived'],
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

financeSavingsGoalSchema.pre('validate', function validateSavingsGoal() {
  try {
    assertCurrencyCode(this.currency);
  } catch (error) {
    this.invalidate('currency', error.message);
  }
  if (this.targetDate) {
    try {
      assertDateOnly(this.targetDate, 'targetDate');
    } catch (error) {
      this.invalidate('targetDate', error.message);
    }
  }
  if (!Number.isSafeInteger(this.targetMinor) || this.targetMinor <= 0) {
    this.invalidate('targetMinor', 'Goal target must be a positive safe integer.');
  }
  if (typeof this.name !== 'string' || !this.name.trim() || this.name.length > 100) {
    this.invalidate('name', 'Goal name must contain 1 to 100 characters.');
  }
  if (this.status === 'archived' && !this.archivedAt) {
    this.archivedAt = new Date();
  }
  if (this.status !== 'archived') this.archivedAt = undefined;
});

financeSavingsGoalSchema.index({ tenantId: 1, status: 1, targetDate: 1 });
financeSavingsGoalSchema.index(
  { tenantId: 1, idempotencyKeyHash: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKeyHash: { $type: 'string' } },
  },
);

export default
  mongoose.models.FinanceSavingsGoal ||
  mongoose.model('FinanceSavingsGoal', financeSavingsGoalSchema);
