import mongoose, { Schema } from 'mongoose';
import { assertCurrencyCode } from '../domain/money.js';
import { assertDateOnly } from '../domain/dateOnly.js';

const financeRecurringPlanSchema = new Schema(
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
      enum: ['income', 'expense', 'savings', 'investment'],
      required: true,
    },
    amountMinor: { type: Number, required: true, min: 1 },
    currency: { type: String, required: true, uppercase: true },
    frequency: {
      type: String,
      enum: ['weekly', 'monthly', 'quarterly', 'yearly'],
      required: true,
    },
    startDate: { type: String, required: true },
    endDate: { type: String },
    categoryId: { type: String, maxlength: 128 },
    accountId: { type: Schema.Types.ObjectId, ref: 'FinanceAccount' },
    status: {
      type: String,
      enum: ['active', 'paused', 'archived'],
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

financeRecurringPlanSchema.pre(
  'validate',
  function validateRecurringPlan() {
    try {
      assertCurrencyCode(this.currency);
    } catch (error) {
      this.invalidate('currency', error.message);
    }
    for (const field of ['startDate', 'endDate']) {
      if (!this[field]) continue;
      try {
        assertDateOnly(this[field], field);
      } catch (error) {
        this.invalidate(field, error.message);
      }
    }
    if (
      this.endDate &&
      this.startDate &&
      this.endDate < this.startDate
    ) {
      this.invalidate('endDate', 'End date cannot precede start date.');
    }
    if (!Number.isSafeInteger(this.amountMinor) || this.amountMinor <= 0) {
      this.invalidate('amountMinor', 'Recurring amount must be a positive safe integer.');
    }
    if (typeof this.name !== 'string' || !this.name.trim() || this.name.length > 100) {
      this.invalidate('name', 'Recurring name must contain 1 to 100 characters.');
    }
    if (
      ['income', 'expense'].includes(this.kind) &&
      !this.categoryId
    ) {
      this.invalidate('categoryId', 'Income and expense plans require a category.');
    }
    if (this.status === 'archived' && !this.archivedAt) {
      this.archivedAt = new Date();
    }
    if (this.status !== 'archived') this.archivedAt = undefined;
  },
);

financeRecurringPlanSchema.index({ tenantId: 1, status: 1, startDate: 1 });
financeRecurringPlanSchema.index(
  { tenantId: 1, idempotencyKeyHash: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKeyHash: { $type: 'string' } },
  },
);

export default
  mongoose.models.FinanceRecurringPlan ||
  mongoose.model('FinanceRecurringPlan', financeRecurringPlanSchema);
