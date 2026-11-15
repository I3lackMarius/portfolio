import mongoose, { Schema } from 'mongoose';
import { assertDateOnly } from '../domain/dateOnly.js';

const financeRecurringOccurrenceSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    planId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceRecurringPlan',
      required: true,
    },
    occurrenceDate: { type: String, required: true },
    status: {
      type: String,
      enum: ['recorded', 'skipped', 'cancelled'],
      required: true,
    },
    transactionId: { type: Schema.Types.ObjectId, ref: 'FinanceTransaction' },
    note: { type: String, trim: true, maxlength: 200 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    idempotencyKeyHash: { type: String, required: true },
    requestHash: { type: String, required: true },
  },
  { timestamps: true },
);

financeRecurringOccurrenceSchema.pre(
  'validate',
  function validateOccurrence() {
    try {
      assertDateOnly(this.occurrenceDate, 'occurrenceDate');
    } catch (error) {
      this.invalidate('occurrenceDate', error.message);
    }
    if (this.status === 'recorded' && !this.transactionId) {
      this.invalidate('transactionId', 'Recorded occurrences require an existing ledger movement.');
    }
    if (this.status !== 'recorded' && this.transactionId) {
      this.invalidate('transactionId', 'Only recorded occurrences can link a ledger movement.');
    }
  },
);

financeRecurringOccurrenceSchema.index(
  { tenantId: 1, planId: 1, occurrenceDate: 1 },
  { unique: true },
);
financeRecurringOccurrenceSchema.index(
  { tenantId: 1, transactionId: 1 },
  {
    unique: true,
    partialFilterExpression: { transactionId: { $type: 'objectId' } },
  },
);
financeRecurringOccurrenceSchema.index(
  { tenantId: 1, idempotencyKeyHash: 1 },
  { unique: true },
);

export default
  mongoose.models.FinanceRecurringOccurrence ||
  mongoose.model('FinanceRecurringOccurrence', financeRecurringOccurrenceSchema);
