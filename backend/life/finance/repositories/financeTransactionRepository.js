import mongoose from 'mongoose';
import FinanceTransaction from '../models/financeTransactionSchema.js';
import { requireTenantId } from '../financeErrors.js';

const withSession = (query, session) =>
  session ? query.session(session) : query;

export const financeTransactionRepository = {
  create(data, session) {
    requireTenantId(data.tenantId);
    return FinanceTransaction.create([data], { session }).then(
      ([transaction]) => transaction,
    );
  },

  findByTenantAndId(tenantId, transactionId, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    if (!mongoose.isValidObjectId(transactionId)) return Promise.resolve(null);
    return withSession(
      FinanceTransaction.findOne({
        _id: transactionId,
        tenantId: tenant,
      }),
      session,
    );
  },

  findByTenantAndIdempotencyKey(tenantId, keyHash, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceTransaction.findOne({
        tenantId: tenant,
        idempotencyKeyHash: keyHash,
      }),
      session,
    );
  },

  findByTenantAccountFingerprint(
    tenantId,
    accountId,
    exactFingerprint,
    { session } = {},
  ) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceTransaction.findOne({
        tenantId: tenant,
        accountId,
        exactFingerprint,
      }),
      session,
    );
  },

  findByTenantAccountBankIdentity({
    tenantId,
    accountId,
    provider,
    environment,
    identityDigests,
    session,
  }) {
    const tenant = requireTenantId(tenantId);
    if (!Array.isArray(identityDigests) || identityDigests.length === 0) {
      return Promise.resolve(null);
    }
    return withSession(
      FinanceTransaction.findOne({
        tenantId: tenant,
        accountId,
        'bankIdentity.provider': provider,
        'bankIdentity.environment': environment,
        'bankIdentity.entryReferenceDigests': {
          $elemMatch: {
            $or: identityDigests.map(({ keyVersion, digest }) => ({
              keyVersion,
              digest,
            })),
          },
        },
      }),
      session,
    );
  },

  updateBankIdentityForTenantAccount({
    tenantId,
    accountId,
    transactionId,
    provider,
    environment,
    identityDigests,
    session,
  }) {
    const tenant = requireTenantId(tenantId);
    if (
      !mongoose.isValidObjectId(accountId) ||
      !mongoose.isValidObjectId(transactionId) ||
      !Array.isArray(identityDigests) ||
      identityDigests.length === 0
    ) {
      return Promise.resolve(null);
    }
    return withSession(
      FinanceTransaction.findOneAndUpdate(
        {
          _id: transactionId,
          tenantId: tenant,
          accountId,
          $or: [
            { 'bankIdentity.entryReferenceDigests': { $exists: false } },
            { 'bankIdentity.entryReferenceDigests': { $size: 0 } },
          ],
        },
        {
          $set: {
            bankIdentity: {
              provider,
              environment,
              entryReferenceDigests: identityDigests,
            },
          },
        },
        { new: true, runValidators: true, session },
      ),
      session,
    );
  },

  findForBankSyncDeduplication({
    tenantId,
    accountId,
    fromDate,
    toDate,
    session,
    limit = 500,
  }) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceTransaction.find({
        tenantId: tenant,
        accountId,
        status: { $in: ['booked', 'reversed'] },
        bookingDate: { $gte: fromDate, $lte: toDate },
      })
        .select(
          '_id tenantId accountId amountMinor currency bookingDate description counterparty eventCandidateFingerprint exactFingerprint origin',
        )
        .sort({ bookingDate: 1, _id: 1 })
        .limit(limit + 1),
      session,
    );
  },

  findForBankReview({ tenantId, accountId, transactionIds }) {
    const tenant = requireTenantId(tenantId);
    if (
        !mongoose.isValidObjectId(accountId) ||
        !Array.isArray(transactionIds) ||
        transactionIds.length > 50 ||
        transactionIds.some((id) => !mongoose.isValidObjectId(id))
    ) {
        return Promise.resolve([]);
    }
    if (transactionIds.length === 0) return Promise.resolve([]);
    return FinanceTransaction.find({
        tenantId: tenant,
        accountId,
        _id: { $in: transactionIds },
    })
        .select(
          '_id amountMinor currency direction bookingDate description counterparty status',
        )
        .lean();
  },

  findCandidatesByTenantAccount(
    tenantId,
    accountId,
    signature,
    fromDate,
    toDate,
    { session } = {},
  ) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceTransaction.find({
        tenantId: tenant,
        accountId,
        'eventCandidateFingerprint.signature': signature,
        'eventCandidateFingerprint.bookingDate': {
          $gte: fromDate,
          $lte: toDate,
        },
      })
        .sort({ 'eventCandidateFingerprint.bookingDate': 1, _id: 1 })
        .limit(10),
      session,
    );
  },

  findReversalForTransaction(tenantId, transactionId, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceTransaction.findOne({
        tenantId: tenant,
        reversalOfTransactionId: transactionId,
      }),
      session,
    );
  },

  findReversalsByTenantAndTransfer(tenantId, transferId, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceTransaction.find({
        tenantId: tenant,
        transferId,
        transferRole: {
          $in: ['reversal_source', 'reversal_destination', 'reversal_fee'],
        },
      }).sort({ _id: 1 }),
      session,
    );
  },

  listForCategoryRulePreview(tenantId, { from, to, accountId, limit, session }) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceTransaction.find({
        tenantId: tenant,
        status: 'booked',
        bookingDate: { $gte: from, $lte: to },
        investmentOperationId: { $exists: false },
        ...(accountId ? { accountId } : {}),
      })
        .sort({ bookingDate: 1, _id: 1 })
        .limit(limit),
      session,
    );
  },

  updateCategoryForTenant({
    tenantId,
    transactionId,
    expectedVersion,
    categoryId,
    categoryOrigin,
    cashflowKind,
    cashflowMinor,
    session,
  }) {
    const tenant = requireTenantId(tenantId);
    return FinanceTransaction.findOneAndUpdate(
      {
        _id: transactionId,
        tenantId: tenant,
        status: 'booked',
        __v: expectedVersion,
        investmentOperationId: { $exists: false },
      },
      {
        $set: { categoryId, categoryOrigin, cashflowKind, cashflowMinor },
        $inc: { __v: 1 },
      },
      { new: true, runValidators: true, session },
    );
  },

  updateMortgagePaymentForTenant({
    tenantId,
    transactionId,
    expectedVersion,
    mortgagePaymentId,
    cashflowMinor,
    updatedBy,
    session,
  }) {
    const tenant = requireTenantId(tenantId);
    return FinanceTransaction.findOneAndUpdate(
      {
        _id: transactionId,
        tenantId: tenant,
        status: 'booked',
        __v: expectedVersion,
        mortgagePaymentId: { $exists: false },
        transferId: { $exists: false },
      },
      {
        $set: {
          mortgagePaymentId,
          categoryId: 'system:housing',
          categoryOrigin: 'manual',
          cashflowKind: 'expense',
          cashflowMinor,
          updatedBy,
        },
        $inc: { __v: 1 },
      },
      { new: true, runValidators: true, session },
    );
  },

  updateInvestmentOperationForTenant({
    tenantId,
    transactionId,
    expectedVersion,
    investmentOperationId,
    cashflowKind,
    cashflowMinor,
    categoryId,
    preserveClassification = false,
    allowTransfer = false,
    allowReversal = false,
    updatedBy,
    session,
  }) {
    const tenant = requireTenantId(tenantId);
    const update = {
      investmentOperationId,
      updatedBy,
    };
    if (!preserveClassification) {
      update.cashflowKind = cashflowKind ?? null;
      update.cashflowMinor = cashflowMinor ?? 0;
      if (categoryId) {
        update.categoryId = categoryId;
        update.categoryOrigin = 'manual';
      } else {
        update.categoryId = null;
        update.categoryOrigin = null;
      }
    }
    return FinanceTransaction.findOneAndUpdate(
      {
        _id: transactionId,
        tenantId: tenant,
        status: 'booked',
        __v: expectedVersion,
        investmentOperationId: { $exists: false },
        mortgagePaymentId: { $exists: false },
        ...(!allowTransfer ? { transferId: { $exists: false } } : {}),
        ...(!allowReversal
          ? {
              reversalOfTransactionId: { $exists: false },
              correctedFromTransactionId: { $exists: false },
            }
          : {}),
      },
      {
        $set: update,
        $inc: { __v: 1 },
      },
      { new: true, runValidators: true, session },
    );
  },

  listByTenant(tenantId, filters, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    const queryFilter = {
      tenantId: tenant,
      ...(filters.accountId ? { accountId: filters.accountId } : {}),
      ...(filters.from || filters.to
        ? {
            bookingDate: {
              ...(filters.from ? { $gte: filters.from } : {}),
              ...(filters.to ? { $lte: filters.to } : {}),
            },
          }
        : {}),
      ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
      ...(filters.cashflowKind
        ? { cashflowKind: filters.cashflowKind }
        : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.transferId ? { transferId: filters.transferId } : {}),
    };

    if (filters.cursor) {
      queryFilter.$or = [
        { bookingDate: { $lt: filters.cursor.bookingDate } },
        {
          bookingDate: filters.cursor.bookingDate,
          _id: { $lt: filters.cursor.id },
        },
      ];
    }

    return withSession(
      FinanceTransaction.find(queryFilter)
        .sort({ bookingDate: -1, _id: -1 })
        .limit(filters.limit + 1),
      session,
    );
  },

  countByTenant(tenantId, filters = {}) {
    const tenant = requireTenantId(tenantId);
    return FinanceTransaction.countDocuments({
      tenantId: tenant,
      ...(filters.accountId ? { accountId: filters.accountId } : {}),
      ...(filters.status ? { status: filters.status } : {}),
    });
  },

  findBookedForAccountAfter(
    tenantId,
    accountId,
    fromDate,
    toDate,
    { session } = {},
  ) {
    const tenant = requireTenantId(tenantId);
    const query = FinanceTransaction.find({
      tenantId: tenant,
      accountId,
      status: { $in: ['booked', 'reversed'] },
      bookingDate: {
        $gte: fromDate,
        ...(toDate ? { $lte: toDate } : {}),
      },
    })
      .select('amountMinor')
      .lean();
    return (session ? query.session(session) : query).cursor();
  },

  listUnlinkedInvestmentMovements(tenantId, accountId, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceTransaction.find({
        tenantId: tenant,
        accountId,
        status: 'booked',
        investmentOperationId: { $exists: false },
        transferId: { $exists: false },
        mortgagePaymentId: { $exists: false },
        reversalOfTransactionId: { $exists: false },
        correctedFromTransactionId: { $exists: false },
      })
        .sort({ bookingDate: -1, _id: -1 })
        .limit(100),
      session,
    );
  },

  findCashflowByTenant(tenantId, { from, to }) {
    const tenant = requireTenantId(tenantId);
    return FinanceTransaction.find({
      tenantId: tenant,
      status: { $in: ['booked', 'reversed'] },
      cashflowKind: { $in: ['income', 'expense'] },
      bookingDate: { $gte: from, $lte: to },
    })
      .select(
      'accountId amountMinor currency bookingDate description categoryId cashflowKind cashflowMinor status transferId transferRole createdAt',
      )
      .sort({ bookingDate: -1, _id: -1 })
      .lean()
      .cursor();
  },

  findLedgerActivityByTenant(tenantId, { from, to, accountId }) {
    const tenant = requireTenantId(tenantId);
    return FinanceTransaction.find({
      tenantId: tenant,
      ...(accountId ? { accountId } : {}),
      status: { $in: ['booked', 'reversed'] },
      bookingDate: { $gte: from, $lte: to },
    })
      .select(
        'accountId amountMinor currency bookingDate categoryId cashflowKind cashflowMinor status origin transferId transferRole',
      )
      .sort({ bookingDate: 1, _id: 1 })
      .lean()
      .cursor();
  },

  findLatestByTenant(tenantId, limit) {
    const tenant = requireTenantId(tenantId);
    return FinanceTransaction.find({
      tenantId: tenant,
      status: 'booked',
    })
      .sort({ bookingDate: -1, _id: -1 })
      .limit(limit)
      .lean();
  },

  aggregateByTenant(tenantId, pipeline) {
    const tenant = requireTenantId(tenantId);
    return FinanceTransaction.aggregate([
      { $match: { tenantId: tenant } },
      ...pipeline,
    ]);
  },
};

export { FinanceTransaction };
