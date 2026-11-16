import mongoose, { Schema } from 'mongoose';
import { assertDateOnly } from '../domain/dateOnly.js';
import { assertCurrencyCode } from '../domain/money.js';

const mortgageTermsSchema = new Schema(
  {
    annualInterestRateBasisPoints: { type: Number, min: 0, max: 100_000 },
    monthlyPaymentMinor: { type: Number, min: 1 },
    termMonths: { type: Number, min: 1, max: 600 },
    startDate: { type: String },
  },
  { _id: false },
);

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
    mortgageTerms: { type: mortgageTermsSchema, default: undefined },
    revision: { type: Number, default: 0, min: 0, required: true },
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
  if (this.mortgageTerms && this.kind !== 'mortgage') {
    this.invalidate('mortgageTerms', 'Mortgage terms require a mortgage liability.');
  }
  if (this.mortgageTerms) {
    const terms = this.mortgageTerms;
    if (
      !Number.isSafeInteger(terms.annualInterestRateBasisPoints) ||
      terms.annualInterestRateBasisPoints < 0 ||
      terms.annualInterestRateBasisPoints > 100_000 ||
      !Number.isSafeInteger(terms.monthlyPaymentMinor) ||
      terms.monthlyPaymentMinor <= 0 ||
      !Number.isSafeInteger(terms.termMonths) ||
      terms.termMonths < 1 ||
      terms.termMonths > 600
    ) {
      this.invalidate('mortgageTerms', 'Mortgage terms are invalid.');
    }
    try {
      assertDateOnly(terms.startDate, 'startDate');
    } catch (error) {
      this.invalidate('mortgageTerms.startDate', error.message);
    }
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
