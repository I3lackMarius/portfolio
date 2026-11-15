import mongoose, { Schema } from 'mongoose';
import { assertCurrencyCode } from '../domain/money.js';
import { assertDateOnly } from '../domain/dateOnly.js';
import { parseFinanceMonth } from '../domain/budgetPlanning.js';

const allocationSchema = new Schema(
  {
    categoryId: { type: String, required: true, maxlength: 128 },
    plannedMinor: { type: Number, required: true, min: 1 },
  },
  { _id: false },
);

const financeBudgetSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    periodStart: { type: String, required: true },
    currency: { type: String, required: true, uppercase: true },
    plannedMinor: { type: Number, required: true, min: 1 },
    allocations: { type: [allocationSchema], default: [] },
    accountId: { type: Schema.Types.ObjectId, ref: 'FinanceAccount' },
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

financeBudgetSchema.pre('validate', function validateFinanceBudget() {
  try {
    assertCurrencyCode(this.currency);
  } catch (error) {
    this.invalidate('currency', error.message);
  }
  try {
    if (typeof this.periodStart !== 'string' || !this.periodStart.endsWith('-01')) {
      throw new TypeError('Budget period must start on the first day of a month.');
    }
    parseFinanceMonth(this.periodStart.slice(0, 7));
    assertDateOnly(this.periodStart, 'periodStart');
  } catch (error) {
    this.invalidate('periodStart', error.message);
  }
  if (!Number.isSafeInteger(this.plannedMinor) || this.plannedMinor <= 0) {
    this.invalidate('plannedMinor', 'Budget amount must be a positive safe integer.');
  }
  if (typeof this.name !== 'string' || !this.name.trim() || this.name.length > 80) {
    this.invalidate('name', 'Budget name must contain 1 to 80 characters.');
  }
  const categories = new Set();
  let allocated = 0n;
  for (const allocation of this.allocations ?? []) {
    if (categories.has(allocation.categoryId)) {
      this.invalidate('allocations', 'Budget categories must be unique.');
    }
    categories.add(allocation.categoryId);
    if (
      typeof allocation.categoryId !== 'string' ||
      allocation.categoryId.length === 0 ||
      !Number.isSafeInteger(allocation.plannedMinor) ||
      allocation.plannedMinor <= 0
    ) {
      this.invalidate('allocations', 'Budget allocations must be positive safe amounts.');
      continue;
    }
    allocated += BigInt(allocation.plannedMinor);
  }
  if (
    Number.isSafeInteger(this.plannedMinor) &&
    allocated > BigInt(this.plannedMinor)
  ) {
    this.invalidate('allocations', 'Category allocations cannot exceed the total budget.');
  }
  if (this.status === 'archived' && !this.archivedAt) {
    this.archivedAt = new Date();
  }
  if (this.status === 'active') this.archivedAt = undefined;
});

financeBudgetSchema.index(
  { tenantId: 1, periodStart: 1, currency: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'active' },
  },
);
financeBudgetSchema.index({ tenantId: 1, periodStart: -1, status: 1 });
financeBudgetSchema.index(
  { tenantId: 1, idempotencyKeyHash: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKeyHash: { $type: 'string' } },
  },
);

export default
  mongoose.models.FinanceBudget ||
  mongoose.model('FinanceBudget', financeBudgetSchema);
