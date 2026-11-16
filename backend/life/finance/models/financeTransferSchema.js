import mongoose, { Schema } from 'mongoose';
import { assertCurrencyCode } from '../domain/money.js';
import { assertDateOnly } from '../domain/dateOnly.js';

const financeTransferSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    sourceAccountId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceAccount',
      required: true,
    },
    destinationAccountId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceAccount',
      required: true,
    },
    sourceAmountMinor: { type: Number, required: true },
    sourceCurrency: { type: String, required: true, uppercase: true },
    destinationAmountMinor: { type: Number, required: true },
    destinationCurrency: { type: String, required: true, uppercase: true },
    bookingDate: { type: String, required: true },
    feeAmountMinor: { type: Number },
    feeCurrency: { type: String },
    feeTreatment: { type: String, enum: ['included', 'separate'] },
    feeAccountId: { type: Schema.Types.ObjectId, ref: 'FinanceAccount' },
    sourceTransactionId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceTransaction',
      required: true,
    },
    destinationTransactionId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceTransaction',
      required: true,
    },
    feeTransactionId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceTransaction',
    },
    investmentOperationId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceInvestmentOperation',
    },
    status: {
      type: String,
      enum: ['completed', 'reversed'],
      default: 'completed',
      required: true,
    },
    reversedAt: { type: Date },
    reversedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reversalIdempotencyKeyHash: { type: String },
    reversalRequestHash: { type: String },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    idempotencyKeyHash: { type: String, required: true },
    requestHash: { type: String, required: true },
  },
  { timestamps: true },
);

financeTransferSchema.pre('validate', function validateFinanceTransfer() {
  for (const [field, value] of [
    ['sourceAmountMinor', this.sourceAmountMinor],
    ['destinationAmountMinor', this.destinationAmountMinor],
  ]) {
    if (!Number.isSafeInteger(value) || value <= 0) {
      this.invalidate(field, 'Transfer amounts must be positive safe integers.');
    }
  }
  for (const [field, value] of [
    ['sourceCurrency', this.sourceCurrency],
    ['destinationCurrency', this.destinationCurrency],
  ]) {
    try {
      assertCurrencyCode(value);
    } catch (error) {
      this.invalidate(field, error.message);
    }
  }
  try {
    assertDateOnly(this.bookingDate, 'bookingDate');
  } catch (error) {
    this.invalidate('bookingDate', error.message);
  }

  if (this.sourceAccountId?.equals(this.destinationAccountId)) {
    this.invalidate(
      'destinationAccountId',
      'A transfer requires two distinct accounts.',
    );
  }
  if (this.feeAmountMinor !== undefined) {
    if (!Number.isSafeInteger(this.feeAmountMinor) || this.feeAmountMinor <= 0) {
      this.invalidate('feeAmountMinor', 'Transfer fee must be a positive safe integer.');
    }
    try {
      assertCurrencyCode(this.feeCurrency);
    } catch (error) {
      this.invalidate('feeCurrency', error.message);
    }
    if (!this.feeTreatment) {
      this.invalidate('feeTreatment', 'Transfer fee treatment is required.');
    }
    if (this.feeCurrency !== this.sourceCurrency) {
      this.invalidate('feeCurrency', 'Transfer fee must use the source currency.');
    }
    if (
      this.feeTreatment === 'included' &&
      this.feeAmountMinor > this.sourceAmountMinor
    ) {
      this.invalidate(
        'feeAmountMinor',
        'An included fee cannot exceed the source transfer leg.',
      );
    }
    if (
      this.feeTreatment === 'separate' &&
      !this.feeAccountId?.equals(this.sourceAccountId)
    ) {
      this.invalidate(
        'feeAccountId',
        'A separate fee must be charged to the source account.',
      );
    }
  } else if (
    this.feeCurrency ||
    this.feeTreatment ||
    this.feeAccountId ||
    this.feeTransactionId
  ) {
    this.invalidate('feeAmountMinor', 'Fee details require a fee amount.');
  }

  if (this.status === 'reversed' && !this.reversedAt) {
    this.invalidate('reversedAt', 'Reversed transfers require a reversal timestamp.');
  }
});

financeTransferSchema.index(
  { tenantId: 1, idempotencyKeyHash: 1 },
  { unique: true },
);
financeTransferSchema.index(
  { tenantId: 1, reversalIdempotencyKeyHash: 1 },
  {
    unique: true,
    partialFilterExpression: {
      reversalIdempotencyKeyHash: { $type: 'string' },
    },
  },
);
financeTransferSchema.index({ tenantId: 1, bookingDate: -1, _id: -1 });

export default
  mongoose.models.FinanceTransfer ||
  mongoose.model('FinanceTransfer', financeTransferSchema);
