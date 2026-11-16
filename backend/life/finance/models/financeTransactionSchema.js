import mongoose, { Schema } from 'mongoose';
import { assertCurrencyCode } from '../domain/money.js';
import { assertDateOnly } from '../domain/dateOnly.js';

const financeTransactionSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    accountId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceAccount',
      required: true,
    },
    amountMinor: { type: Number, required: true },
    currency: { type: String, required: true, uppercase: true },
    direction: { type: String, enum: ['increase', 'decrease'], required: true },
    bookingDate: { type: String, required: true },
    valueDate: { type: String },
    description: { type: String, required: true, trim: true, maxlength: 500 },
    counterparty: { type: String, trim: true, maxlength: 160 },
    categoryId: { type: String },
    categoryOrigin: { type: String, enum: ['manual', 'rule'] },
    cashflowKind: { type: String, enum: ['income', 'expense', null], default: null },
    cashflowMinor: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['pending', 'booked', 'reversed'],
      default: 'booked',
      required: true,
    },
    origin: {
      type: String,
      enum: ['manual', 'import', 'bank_sync'],
      default: 'manual',
      required: true,
    },
    provider: {
      type: String,
      lowercase: true,
      match: /^[a-z0-9][a-z0-9._-]{0,63}$/,
    },
    sourceReference: {
      importBatchId: { type: String, maxlength: 128 },
      importRowId: { type: String, maxlength: 128 },
      syncRunId: { type: String, maxlength: 128 },
    },
    providerTransactionDate: { type: String },
    bankIdentity: {
      provider: { type: String, lowercase: true, match: /^[a-z0-9][a-z0-9._-]{0,63}$/ },
      environment: { type: String, enum: ['SANDBOX', 'PRODUCTION'] },
      entryReferenceDigests: [
        {
          keyVersion: { type: String, required: true, maxlength: 32 },
          digest: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
        },
      ],
    },
    exactFingerprint: { type: String, match: /^[a-f0-9]{64}$/ },
    eventCandidateFingerprint: {
      signature: { type: String, match: /^[a-f0-9]{64}$/ },
      bookingDate: { type: String },
    },
    transferId: { type: Schema.Types.ObjectId, ref: 'FinanceTransfer' },
    transferRole: {
      type: String,
      enum: [
        'source',
        'destination',
        'fee',
        'reversal_source',
        'reversal_destination',
        'reversal_fee',
      ],
    },
    mortgagePaymentId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceMortgagePayment',
    },
    investmentOperationId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceInvestmentOperation',
    },
    reversalOfTransactionId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceTransaction',
    },
    correctedFromTransactionId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceTransaction',
    },
    reversedByTransactionId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceTransaction',
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    idempotencyKeyHash: { type: String },
    requestHash: { type: String },
  },
  { timestamps: true },
);

financeTransactionSchema.pre(
  'validate',
  function validateFinanceTransaction() {
    let currencyIsValid = true;
    try {
      assertCurrencyCode(this.currency);
    } catch (error) {
      currencyIsValid = false;
      this.invalidate('currency', error.message);
    }
    if (!Number.isSafeInteger(this.amountMinor) || this.amountMinor === 0) {
      this.invalidate(
        'amountMinor',
        'Transaction amount must be a non-zero safe integer.',
      );
    } else if (currencyIsValid) {
      const direction = this.amountMinor > 0 ? 'increase' : 'decrease';
      if (this.direction && this.direction !== direction) {
        this.invalidate('direction', 'Direction must match the signed amount.');
      } else {
        this.direction = direction;
      }
    }

    try {
      assertDateOnly(this.bookingDate, 'bookingDate');
    } catch (error) {
      this.invalidate('bookingDate', error.message);
    }
    if (this.valueDate) {
      try {
        assertDateOnly(this.valueDate, 'valueDate');
      } catch (error) {
        this.invalidate('valueDate', error.message);
      }
    }
    if (this.providerTransactionDate) {
      try {
        assertDateOnly(this.providerTransactionDate, 'providerTransactionDate');
      } catch (error) {
        this.invalidate('providerTransactionDate', error.message);
      }
    }

    if (
      typeof this.description !== 'string' ||
      this.description.trim().length === 0
    ) {
      this.invalidate('description', 'Transaction description is required.');
    }
    if (!Number.isSafeInteger(this.cashflowMinor)) {
      this.invalidate('cashflowMinor', 'Cash-flow amount must be a safe integer.');
    }
    if (this.origin !== 'manual' && !this.provider) {
      this.invalidate('provider', 'Imported transactions require a provider key.');
    }
    if (
      this.origin === 'import' &&
      (!this.sourceReference?.importBatchId ||
        !this.sourceReference?.importRowId)
    ) {
      this.invalidate(
        'sourceReference',
        'Imported transactions require batch and row references.',
      );
    }
    if (
      this.origin === 'bank_sync' &&
      !this.sourceReference?.syncRunId
    ) {
      this.invalidate(
        'sourceReference',
        'Synchronized transactions require a sync-run reference.',
      );
    }
    if (
      this.exactFingerprint &&
      (!this.eventCandidateFingerprint?.signature ||
        !this.eventCandidateFingerprint?.bookingDate)
    ) {
      this.invalidate(
        'eventCandidateFingerprint',
        'Exact import fingerprints require an event candidate fingerprint.',
      );
    }
    if (this.eventCandidateFingerprint?.bookingDate) {
      try {
        assertDateOnly(
          this.eventCandidateFingerprint.bookingDate,
          'eventCandidateFingerprint.bookingDate',
        );
      } catch (error) {
        this.invalidate('eventCandidateFingerprint.bookingDate', error.message);
      }
    }

    const isTransfer = Boolean(this.transferRole);
    const isMortgagePayment = Boolean(this.mortgagePaymentId);
    const isInvestmentOperation = Boolean(this.investmentOperationId);
    const isFeeTransfer = ['fee', 'reversal_fee'].includes(this.transferRole);
    const isIncludedFeeLeg = ['source', 'reversal_source'].includes(
      this.transferRole,
    );
    if (isTransfer && !this.transferId) {
      this.invalidate('transferId', 'Transfer movements require a transfer ID.');
    }
    if (
      isTransfer &&
      !isFeeTransfer &&
      !isIncludedFeeLeg &&
      this.cashflowKind !== null
    ) {
      this.invalidate(
        'cashflowKind',
        'Transfer movements are excluded from income and expenses.',
      );
    }
    if (
      (isFeeTransfer || isIncludedFeeLeg && this.cashflowKind !== null) &&
      this.cashflowKind !== 'expense'
    ) {
      this.invalidate('cashflowKind', 'Transfer fees are expenses.');
    }
    if (this.transferRole === 'fee') {
      if (this.amountMinor >= 0 || this.cashflowMinor !== Math.abs(this.amountMinor)) {
        this.invalidate(
          'amountMinor',
          'A transfer fee must decrease its account and be recorded as an expense.',
        );
      }
    }
    if (this.transferRole === 'source' && this.cashflowKind !== null) {
      if (
        this.amountMinor >= 0 ||
        this.cashflowMinor <= 0 ||
        this.categoryId !== 'system:fees'
      ) {
        this.invalidate(
          'cashflowMinor',
          'Included transfer fees must be recorded on the source leg.',
        );
      }
    }
    if (this.transferRole === 'reversal_source' && this.cashflowKind !== null) {
      if (
        this.amountMinor <= 0 ||
        this.cashflowMinor >= 0 ||
        this.categoryId !== 'system:fees'
      ) {
        this.invalidate(
          'cashflowMinor',
          'Reversed included fees must be credited on the source leg.',
        );
      }
    }
    if (this.transferRole === 'reversal_fee') {
      if (this.amountMinor <= 0 || this.cashflowMinor !== -this.amountMinor) {
        this.invalidate(
          'amountMinor',
          'A reversed transfer fee must restore its account and expense total.',
        );
      }
    }
    if (
      !isTransfer &&
      !this.reversalOfTransactionId &&
      !this.cashflowKind &&
      !isInvestmentOperation &&
      this.origin !== 'bank_sync'
    ) {
      this.invalidate('cashflowKind', 'Manual movements require an income or expense type.');
    }
    if (
      this.origin === 'bank_sync' &&
      !this.cashflowKind &&
      this.cashflowMinor !== 0
    ) {
      this.invalidate(
        'cashflowMinor',
        'Unclassified bank movements must not affect classified cash flow.',
      );
    }
    if (isMortgagePayment && (
      isTransfer ||
      isInvestmentOperation ||
      this.amountMinor >= 0 ||
      this.cashflowKind !== 'expense' ||
      this.cashflowMinor < 0 ||
      this.cashflowMinor > Math.abs(this.amountMinor)
    )) {
      this.invalidate(
        'mortgagePaymentId',
        'Linked mortgage payments must be expense debits with principal excluded from cash flow.',
      );
    }
    if (isInvestmentOperation && !this.cashflowKind && this.cashflowMinor !== 0) {
      this.invalidate(
        'cashflowMinor',
        'Investment movements without a cash-flow classification must have zero cash flow.',
      );
    }
    if (!isTransfer && !this.reversalOfTransactionId && this.cashflowKind) {
      const expectedSign = this.cashflowKind === 'income' ? 1 : -1;
      if (Math.sign(this.amountMinor) !== expectedSign) {
        this.invalidate(
          'amountMinor',
          'Amount sign must agree with the selected income or expense type.',
        );
      }
      if (
        !isMortgagePayment &&
        this.cashflowMinor !== Math.abs(this.amountMinor)
      ) {
        this.invalidate(
          'cashflowMinor',
          'Cash-flow amount must match the movement magnitude.',
        );
      }
    }
    if (this.status === 'reversed' && !this.reversedByTransactionId) {
      this.invalidate(
        'reversedByTransactionId',
        'Reversed movements require a linked reversal.',
      );
    }
    if (this.status !== 'reversed' && this.reversedByTransactionId) {
      this.invalidate(
        'reversedByTransactionId',
        'Only reversed movements can link a reversal.',
      );
    }
    if (this.reversalOfTransactionId && this.status !== 'booked') {
      this.invalidate('status', 'A reversal entry must be booked.');
    }
    if (this.reversalOfTransactionId && this.correctedFromTransactionId) {
      this.invalidate(
        'correctedFromTransactionId',
        'A transaction cannot be both a reversal and a correction.',
      );
    }
  },
);

financeTransactionSchema.index({
  tenantId: 1,
  accountId: 1,
  bookingDate: -1,
  _id: -1,
});
financeTransactionSchema.index(
  { tenantId: 1, idempotencyKeyHash: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKeyHash: { $type: 'string' } },
  },
);
financeTransactionSchema.index(
  {
    tenantId: 1,
    accountId: 1,
    'bankIdentity.provider': 1,
    'bankIdentity.environment': 1,
    'bankIdentity.entryReferenceDigests.keyVersion': 1,
    'bankIdentity.entryReferenceDigests.digest': 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      'bankIdentity.entryReferenceDigests.digest': { $type: 'string' },
    },
  },
);
financeTransactionSchema.index(
  { tenantId: 1, accountId: 1, exactFingerprint: 1 },
  {
    unique: true,
    partialFilterExpression: { exactFingerprint: { $type: 'string' } },
  },
);
financeTransactionSchema.index({
  tenantId: 1,
  accountId: 1,
  'eventCandidateFingerprint.signature': 1,
  'eventCandidateFingerprint.bookingDate': 1,
});
financeTransactionSchema.index(
  { tenantId: 1, transferId: 1, transferRole: 1 },
  {
    unique: true,
    partialFilterExpression: { transferRole: { $type: 'string' } },
  },
);
financeTransactionSchema.index({
  tenantId: 1,
  cashflowKind: 1,
  bookingDate: -1,
});
financeTransactionSchema.index(
  { tenantId: 1, correctedFromTransactionId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      correctedFromTransactionId: { $type: 'objectId' },
    },
  },
);
financeTransactionSchema.index(
  { tenantId: 1, mortgagePaymentId: 1 },
  {
    unique: true,
    partialFilterExpression: { mortgagePaymentId: { $type: 'objectId' } },
  },
);
financeTransactionSchema.index(
  { tenantId: 1, investmentOperationId: 1 },
  {
    unique: true,
    partialFilterExpression: { investmentOperationId: { $type: 'objectId' } },
  },
);
financeTransactionSchema.index(
  { tenantId: 1, reversalOfTransactionId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      reversalOfTransactionId: { $type: 'objectId' },
    },
  },
);

export default
  mongoose.models.FinanceTransaction ||
  mongoose.model('FinanceTransaction', financeTransactionSchema);
