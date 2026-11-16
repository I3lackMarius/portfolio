import mongoose, { Schema } from 'mongoose';
import { assertDateOnly } from '../domain/dateOnly.js';

const financeInvestmentOperationSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    portfolioId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceInvestmentPortfolio',
      required: true,
    },
    operationDate: { type: String, required: true },
    kind: {
      type: String,
      enum: [
        'buy',
        'sell',
        'opening_position',
        'contribution',
        'withdrawal',
        'dividend',
        'fee',
      ],
      required: true,
    },
    instrumentName: { type: String, trim: true, maxlength: 100 },
    symbol: { type: String, uppercase: true, trim: true, maxlength: 20 },
    quantityAtoms: { type: Number },
    unitPriceMinor: { type: Number },
    grossAmountMinor: { type: Number },
    costBasisMinor: { type: Number },
    feesMinor: { type: Number, default: 0 },
    amountMinor: { type: Number },
    cashDeltaMinor: { type: Number, required: true },
    netContributionMinor: { type: Number, required: true },
    note: { type: String, trim: true, maxlength: 200 },
    ledgerTransactionId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceTransaction',
    },
    linkedTransferId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceTransfer',
    },
    correctsOperationId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceInvestmentOperation',
    },
    correctionDate: { type: String },
    timelineCreatedAt: { type: Date },
    timelineOrderId: { type: Schema.Types.ObjectId },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    idempotencyKeyHash: { type: String, required: true },
    requestHash: { type: String, required: true },
  },
  { timestamps: true },
);

financeInvestmentOperationSchema.pre(
  'validate',
  function validateInvestmentOperation() {
    try {
      assertDateOnly(this.operationDate, 'operationDate');
    } catch (error) {
      this.invalidate('operationDate', error.message);
    }
    for (const field of [
      'cashDeltaMinor',
      'netContributionMinor',
      'feesMinor',
    ]) {
      if (!Number.isSafeInteger(this[field])) {
        this.invalidate(field, `${field} must be a safe integer.`);
      }
    }
    if (this.feesMinor < 0) {
      this.invalidate('feesMinor', 'Fees must be non-negative.');
    }
    if (this.correctionDate) {
      try {
        assertDateOnly(this.correctionDate, 'correctionDate');
      } catch {
        this.invalidate('correctionDate', 'Correction date must be a valid calendar date.');
      }
    }
    if (
      Boolean(this.correctsOperationId) !== Boolean(this.correctionDate) ||
      Boolean(this.correctsOperationId) !== Boolean(this.timelineCreatedAt) ||
      Boolean(this.correctsOperationId) !== Boolean(this.timelineOrderId)
    ) {
      this.invalidate(
        'correctsOperationId',
        'Investment corrections require effective ordering and a correction date.',
      );
    }
    if (['buy', 'sell', 'opening_position'].includes(this.kind)) {
      if (
        typeof this.instrumentName !== 'string' ||
        !this.instrumentName.trim() ||
        !/^[A-Z0-9][A-Z0-9.-]{0,19}$/.test(this.symbol ?? '')
      ) {
        this.invalidate('instrumentName', 'A trade requires an instrument name and symbol.');
      }
      const positionFieldsAreValid =
        Number.isSafeInteger(this.quantityAtoms) &&
        this.quantityAtoms > 0;
      if (this.kind === 'opening_position') {
        if (
          !positionFieldsAreValid ||
          !Number.isSafeInteger(this.costBasisMinor) ||
          this.costBasisMinor <= 0 ||
          this.cashDeltaMinor !== 0 ||
          this.netContributionMinor !== this.costBasisMinor ||
          this.feesMinor !== 0 ||
          this.unitPriceMinor !== undefined ||
          this.grossAmountMinor !== undefined ||
          this.amountMinor !== undefined
        ) {
          this.invalidate('costBasisMinor', 'Opening positions require quantity and positive cost basis without a cash movement.');
        }
      } else if (
        !Number.isSafeInteger(this.quantityAtoms) ||
        this.quantityAtoms <= 0 ||
        !Number.isSafeInteger(this.unitPriceMinor) ||
        this.unitPriceMinor <= 0 ||
        !Number.isSafeInteger(this.grossAmountMinor) ||
        this.grossAmountMinor <= 0 ||
        this.amountMinor !== undefined ||
        this.costBasisMinor !== undefined
      ) {
        this.invalidate('quantityAtoms', 'Trade quantity and price must be positive safe integers.');
      }
    } else if (
      !Number.isSafeInteger(this.amountMinor) ||
      this.amountMinor <= 0 ||
      this.quantityAtoms !== undefined ||
      this.unitPriceMinor !== undefined ||
      this.grossAmountMinor !== undefined ||
      this.costBasisMinor !== undefined ||
      this.instrumentName !== undefined ||
      this.symbol !== undefined
    ) {
      this.invalidate('amountMinor', 'Cash operations require a positive amount only.');
    }
  },
);

financeInvestmentOperationSchema.index({
  tenantId: 1,
  portfolioId: 1,
  operationDate: 1,
  createdAt: 1,
  _id: 1,
});
financeInvestmentOperationSchema.index(
  { tenantId: 1, idempotencyKeyHash: 1 },
  { unique: true },
);
financeInvestmentOperationSchema.index(
  { tenantId: 1, ledgerTransactionId: 1 },
  {
    unique: true,
    partialFilterExpression: { ledgerTransactionId: { $type: 'objectId' } },
  },
);
financeInvestmentOperationSchema.index(
  { tenantId: 1, portfolioId: 1, correctsOperationId: 1 },
  {
    unique: true,
    partialFilterExpression: { correctsOperationId: { $type: 'objectId' } },
  },
);

export default
  mongoose.models.FinanceInvestmentOperation ||
  mongoose.model('FinanceInvestmentOperation', financeInvestmentOperationSchema);
