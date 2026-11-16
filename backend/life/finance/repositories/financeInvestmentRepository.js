import mongoose from 'mongoose';
import FinanceInvestmentOperation from '../models/financeInvestmentOperationSchema.js';
import FinanceInvestmentPortfolio from '../models/financeInvestmentPortfolioSchema.js';
import FinanceInvestmentValuation from '../models/financeInvestmentValuationSchema.js';
import FinanceInvestmentContributionPlan from '../models/financeInvestmentContributionPlanSchema.js';
import { requireTenantId } from '../financeErrors.js';

const withSession = (query, session) =>
  session ? query.session(session) : query;

const tenantObjectId = (tenantId) => requireTenantId(tenantId);

export const financeInvestmentRepository = {
  createPortfolio(data, session) {
    tenantObjectId(data.tenantId);
    return FinanceInvestmentPortfolio.create([data], { session }).then(
      ([portfolio]) => portfolio,
    );
  },

  createOperation(data, session) {
    tenantObjectId(data.tenantId);
    return FinanceInvestmentOperation.create([data], { session }).then(
      ([operation]) => operation,
    );
  },

  createValuation(data, session) {
    tenantObjectId(data.tenantId);
    return FinanceInvestmentValuation.create([data], { session }).then(
      ([valuation]) => valuation,
    );
  },

  findPortfolioByTenantAndId(tenantId, portfolioId, { session } = {}) {
    const tenant = tenantObjectId(tenantId);
    if (!mongoose.isValidObjectId(portfolioId)) return Promise.resolve(null);
    return withSession(
      FinanceInvestmentPortfolio.findOne({
        _id: portfolioId,
        tenantId: tenant,
      }),
      session,
    );
  },

  findPortfolioByCashAccountId(tenantId, cashAccountId, { session } = {}) {
    return withSession(
      FinanceInvestmentPortfolio.findOne({
        tenantId: tenantObjectId(tenantId),
        cashAccountId,
      }),
      session,
    );
  },

  findPortfolioByIdempotencyKey(tenantId, keyHash, { session } = {}) {
    return withSession(
      FinanceInvestmentPortfolio.findOne({
        tenantId: tenantObjectId(tenantId),
        idempotencyKeyHash: keyHash,
      }),
      session,
    );
  },

  findOperationByIdempotencyKey(tenantId, keyHash, { session } = {}) {
    return withSession(
      FinanceInvestmentOperation.findOne({
        tenantId: tenantObjectId(tenantId),
        idempotencyKeyHash: keyHash,
      }),
      session,
    );
  },

  findOperationByTenantAndPortfolioAndId(
    tenantId,
    portfolioId,
    operationId,
    { session } = {},
  ) {
    if (!mongoose.isValidObjectId(operationId)) return Promise.resolve(null);
    return withSession(
      FinanceInvestmentOperation.findOne({
        _id: operationId,
        tenantId: tenantObjectId(tenantId),
        portfolioId,
      }),
      session,
    );
  },

  findCorrectionByOperationId(
    tenantId,
    portfolioId,
    operationId,
    { session } = {},
  ) {
    return withSession(
      FinanceInvestmentOperation.findOne({
        tenantId: tenantObjectId(tenantId),
        portfolioId,
        correctsOperationId: operationId,
      }),
      session,
    );
  },

  findValuationByIdempotencyKey(tenantId, keyHash, { session } = {}) {
    return withSession(
      FinanceInvestmentValuation.findOne({
        tenantId: tenantObjectId(tenantId),
        idempotencyKeyHash: keyHash,
      }),
      session,
    );
  },

  listPortfolios(tenantId, { includeArchived = false, session } = {}) {
    return withSession(
      FinanceInvestmentPortfolio.find({
        tenantId: tenantObjectId(tenantId),
        ...(includeArchived ? {} : { status: 'active' }),
      }).sort({ name: 1, _id: 1 }),
      session,
    );
  },

  incrementRevision(tenantId, portfolioId, userId, session) {
    return withSession(
      FinanceInvestmentPortfolio.findOneAndUpdate(
        {
          _id: portfolioId,
          tenantId: tenantObjectId(tenantId),
          status: 'active',
        },
        { $inc: { revision: 1 }, $set: { updatedBy: userId } },
        { new: true, runValidators: true, session },
      ),
      session,
    );
  },

  findOperationsForTimeline(
    tenantId,
    portfolioId,
    { session, asOf } = {},
  ) {
    const query = FinanceInvestmentOperation.find({
      tenantId: tenantObjectId(tenantId),
      portfolioId,
      ...(asOf ? { operationDate: { $lte: asOf } } : {}),
    }).sort({ operationDate: 1, createdAt: 1, _id: 1 });
    return withSession(query, session).cursor();
  },

  listOperationsPage(
    tenantId,
    portfolioId,
    { limit, cursor, asOf, session },
  ) {
    const query = {
      tenantId: tenantObjectId(tenantId),
      portfolioId,
      ...(asOf ? { operationDate: { $lte: asOf } } : {}),
      ...(cursor
        ? {
            $or: [
              { operationDate: { $lt: cursor.operationDate } },
              {
                operationDate: cursor.operationDate,
                _id: { $lt: new mongoose.Types.ObjectId(cursor.id) },
              },
            ],
          }
        : {}),
    };
    return withSession(
      FinanceInvestmentOperation.find(query)
        .sort({ operationDate: -1, _id: -1 })
        .limit(limit + 1),
      session,
    );
  },

  listValuations(tenantId, portfolioId, asOf, { session } = {}) {
    return withSession(
      FinanceInvestmentValuation.find({
        tenantId: tenantObjectId(tenantId),
        portfolioId,
        valuationDate: { $lte: asOf },
      }).sort({ valuationDate: 1, _id: 1 }),
      session,
    );
  },

  findContributionPlan(tenantId, portfolioId, { session } = {}) {
    return withSession(
      FinanceInvestmentContributionPlan.findOne({
        tenantId: tenantObjectId(tenantId),
        portfolioId,
      }),
      session,
    );
  },

  createContributionPlan(data, session) {
    tenantObjectId(data.tenantId);
    return FinanceInvestmentContributionPlan.create([data], { session }).then(
      ([plan]) => plan,
    );
  },

  updateContributionPlan(
    tenantId,
    portfolioId,
    expectedRevision,
    update,
    session,
  ) {
    const { unset, ...fields } = update;
    return withSession(
      FinanceInvestmentContributionPlan.findOneAndUpdate(
        {
          tenantId: tenantObjectId(tenantId),
          portfolioId,
          revision: expectedRevision,
        },
        {
          $set: fields,
          ...(unset ? { $unset: unset } : {}),
          $inc: { revision: 1 },
        },
        { new: true, runValidators: true, session },
      ),
      session,
    );
  },
};

export {
  FinanceInvestmentOperation,
  FinanceInvestmentPortfolio,
  FinanceInvestmentValuation,
};
