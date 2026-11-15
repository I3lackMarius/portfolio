import mongoose, { Schema } from 'mongoose';
import { validateAccountDefinition } from '../domain/accounts.js';
import { assertDateOnly } from '../domain/dateOnly.js';

const financeAccountSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    type: {
      type: String,
      enum: ['checking', 'savings', 'payment_card', 'cash'],
      required: true,
    },
    currency: { type: String, required: true, uppercase: true },
    status: {
      type: String,
      enum: ['active', 'archived'],
      default: 'active',
      required: true,
    },
    ledgerRevision: { type: Number, default: 0, min: 0, required: true },
    origin: {
      type: String,
      enum: ['manual', 'import', 'bank_sync'],
      default: 'manual',
      required: true,
    },
    provider: { type: String, lowercase: true },
    providerLinkId: { type: String },
    providerAccountId: { type: String },
    maskedReference: { type: String },
    openingBalanceMinor: { type: Number },
    openingDate: { type: String },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    archivedAt: { type: Date },
    archivedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    idempotencyKeyHash: { type: String },
    requestHash: { type: String },
  },
  { timestamps: true },
);

financeAccountSchema.pre('validate', function validateFinanceAccount() {
  const definition = validateAccountDefinition({
    id: String(this._id),
    tenantId: String(this.tenantId),
    name: this.name,
    type: this.type,
    currency: this.currency,
    status: this.status,
    origin: this.origin,
    provider: this.provider,
    providerLinkId: this.providerLinkId,
    providerAccountId: this.providerAccountId,
    maskedReference: this.maskedReference,
  });
  this.name = definition.name;
  this.currency = definition.currency;
  if (!Number.isSafeInteger(this.ledgerRevision) || this.ledgerRevision < 0) {
    this.invalidate('ledgerRevision', 'Ledger revision must be a non-negative safe integer.');
  }

  if (this.openingBalanceMinor !== undefined) {
    if (!Number.isSafeInteger(this.openingBalanceMinor)) {
      this.invalidate(
        'openingBalanceMinor',
        'Opening balance must be a safe integer in minor units.',
      );
    }
    if (typeof this.openingDate !== 'string') {
      this.invalidate(
        'openingDate',
        'Opening date is required when an opening balance is provided.',
      );
    } else {
      try {
        assertDateOnly(this.openingDate, 'openingDate');
      } catch {
        this.invalidate('openingDate', 'Opening date must be a valid calendar date.');
      }
    }
  } else if (this.openingDate !== undefined && this.openingDate !== null) {
    this.invalidate(
      'openingDate',
      'Opening balance is required when an opening date is provided.',
    );
  }

  if (this.status === 'archived' && !this.archivedAt) {
    this.archivedAt = new Date();
  }
  if (this.status === 'active') {
    this.archivedAt = undefined;
    this.archivedBy = undefined;
  }
});

financeAccountSchema.index({ tenantId: 1, status: 1, name: 1, _id: 1 });
financeAccountSchema.index(
  { tenantId: 1, provider: 1, providerLinkId: 1, providerAccountId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      providerLinkId: { $type: 'string' },
      providerAccountId: { $type: 'string' },
    },
  },
);
financeAccountSchema.index(
  { tenantId: 1, idempotencyKeyHash: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKeyHash: { $type: 'string' } },
  },
);

export default
  mongoose.models.FinanceAccount ||
  mongoose.model('FinanceAccount', financeAccountSchema);
