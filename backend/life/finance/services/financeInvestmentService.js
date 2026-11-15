import {
  assertInvestmentTimeline,
  InvestmentDomainError,
} from '../domain/investments.js';
import { hashIdempotencyKey, hashRequest } from '../idempotency.js';
import { financeAuditRepository } from '../repositories/financeAuditRepository.js';
import { financeInvestmentRepository } from '../repositories/financeInvestmentRepository.js';
import { financeError, requireOwner, requireObjectId } from '../financeErrors.js';
import { runFinanceTransaction } from './transactionRunner.js';
import {
  createAuditEntry,
  isDuplicateKeyError,
  requestContext,
  requireText,
} from './serviceHelpers.js';
import {
  createInvestmentSnapshot,
  makeInvestmentCursor,
  parseInvestmentAsOf,
  parseInvestmentCursor,
  parseInvestmentLimit,
  parseInvestmentOperationInput,
  parseInvestmentPortfolioInput,
  parseInvestmentValuationInput,
  serializeInvestmentOperation,
  serializeInvestmentPortfolio,
  serializeInvestmentValuation,
  sumInvestmentValues,
} from './financeInvestmentHelpers.js';

const collectOperations = async (tenantId, portfolioId, asOf, session) => {
  const cursor = financeInvestmentRepository.findOperationsForTimeline(
    tenantId,
    portfolioId,
    { asOf, session },
  );
  const operations = [];
  try {
    for await (const operation of cursor) operations.push(operation);
  } finally {
    await cursor.close();
  }
  return operations;
};

const serializePortfolioSummary = async (tenantId, portfolio, asOf) => {
  const [operations, valuations] = await Promise.all([
    collectOperations(tenantId, portfolio._id, asOf),
    financeInvestmentRepository.listValuations(
      tenantId,
      portfolio._id,
      asOf,
    ),
  ]);
  const snapshot = createInvestmentSnapshot(operations);
  const history = valuations.map(serializeInvestmentValuation);
  const valuation = history.at(-1) ?? null;
  const lastTradeDate = operations.reduce(
    (latest, operation) =>
      ['buy', 'sell'].includes(operation.kind) &&
      (!latest || operation.operationDate > latest)
        ? operation.operationDate
        : latest,
    null,
  );
  const hasPositions = snapshot.positions.length > 0;
  const valuationIsCurrent =
    valuation && (!lastTradeDate || valuation.valuationDate >= lastTradeDate);
  const securitiesValueMinor = hasPositions
    ? valuationIsCurrent
      ? valuation.securitiesValueMinor
      : undefined
    : 0;
  const totalValueMinor = securitiesValueMinor !== undefined
    ? sumInvestmentValues([
        snapshot.cashBalanceMinor,
        securitiesValueMinor,
      ])
    : undefined;
  const summary = {
    ...serializeInvestmentPortfolio(portfolio),
    asOf,
    cashBalanceMinor: snapshot.cashBalanceMinor,
    netContributionsMinor: snapshot.netContributionsMinor,
    positions: snapshot.positions.map((position) => ({
      ...position,
    })),
    valueStatus:
      totalValueMinor !== undefined
        ? 'available'
        : valuation
          ? 'stale'
          : 'unvalued',
    valuation,
    valuations: history,
    ...(totalValueMinor !== undefined
      ? {
          securitiesValueMinor,
          totalValueMinor,
          profitLossMinor: sumInvestmentValues([
            totalValueMinor,
            -snapshot.netContributionsMinor,
          ]),
        }
      : {}),
  };
  return summary;
};

const checkIdempotentReplay = (existing, requestHashValue) => {
  if (!existing) return null;
  if (existing.requestHash !== requestHashValue) {
    throw financeError(409, 'IDEMPOTENCY_KEY_REUSED');
  }
  return existing;
};

const requirePortfolio = async (tenantId, portfolioId) => {
  const id = requireObjectId(portfolioId);
  const portfolio =
    await financeInvestmentRepository.findPortfolioByTenantAndId(
      tenantId,
      id,
    );
  if (!portfolio) throw financeError(404, 'FINANCE_PORTFOLIO_NOT_FOUND');
  return { id, portfolio };
};

export const financeInvestmentService = {
  async list(req, { includeArchived: forceIncludeArchived = false } = {}) {
    const { tenantId } = requestContext(req);
    const asOf = parseInvestmentAsOf(req.query?.asOf);
    const portfolios = await financeInvestmentRepository.listPortfolios(
      tenantId,
      {
        includeArchived:
          forceIncludeArchived || req.query?.includeArchived === 'true',
      },
    );
    return {
      asOf,
      portfolios: await Promise.all(
        portfolios.map((portfolio) =>
          serializePortfolioSummary(tenantId, portfolio, asOf),
        ),
      ),
    };
  },

  async create(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const input = parseInvestmentPortfolioInput(req.body);
    const keyHash = hashIdempotencyKey(
      req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'],
    );
    const requestHashValue = hashRequest(input);
    const existing =
      await financeInvestmentRepository.findPortfolioByIdempotencyKey(
        tenantId,
        keyHash,
      );
    if (checkIdempotentReplay(existing, requestHashValue)) {
      return serializeInvestmentPortfolio(existing);
    }

    try {
      const portfolio = await runFinanceTransaction(async (session) => {
        const created =
          await financeInvestmentRepository.createPortfolio(
            {
              ...input,
              tenantId,
              status: 'active',
              revision: 0,
              createdBy: userId,
              updatedBy: userId,
              idempotencyKeyHash: keyHash,
              requestHash: requestHashValue,
            },
            session,
          );
        await financeAuditRepository.create(
          createAuditEntry({
            tenantId,
            actorUserId: userId,
            entityType: 'investmentPortfolio',
            entityId: created._id,
            action: 'created',
            changes: [
              { field: 'name', after: input.name },
              { field: 'currency', after: input.currency },
            ],
          }),
          session,
        );
        return created;
      });
      return serializeInvestmentPortfolio(portfolio);
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      const replay =
        await financeInvestmentRepository.findPortfolioByIdempotencyKey(
          tenantId,
          keyHash,
        );
      if (checkIdempotentReplay(replay, requestHashValue)) {
        return serializeInvestmentPortfolio(replay);
      }
      throw financeError(409, 'FINANCE_CONFLICT');
    }
  },

  async update(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const { id, portfolio } = await requirePortfolio(
      tenantId,
      req.params?.portfolioId,
    );
    const body = req.body;
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).length === 0 ||
      Object.keys(body).some((key) => !['name', 'status'].includes(key))
    ) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED');
    }
    const changes = [];
    if (Object.hasOwn(body, 'name')) {
      const name = requireText(body.name, {
        max: 100,
        code: 'FINANCE_VALIDATION_FAILED',
      });
      if (name !== portfolio.name) {
        changes.push({ field: 'name', before: portfolio.name, after: name });
      }
    }
    if (Object.hasOwn(body, 'status')) {
      if (!['active', 'archived'].includes(body.status)) {
        throw financeError(400, 'FINANCE_VALIDATION_FAILED');
      }
      if (body.status !== portfolio.status) {
        changes.push({
          field: 'status',
          before: portfolio.status,
          after: body.status,
        });
      }
    }
    if (!changes.length) return serializeInvestmentPortfolio(portfolio);

    const updated = await runFinanceTransaction(async (session) => {
      const latest =
        await financeInvestmentRepository.findPortfolioByTenantAndId(
          tenantId,
          id,
          { session },
        );
      if (!latest) throw financeError(404, 'FINANCE_PORTFOLIO_NOT_FOUND');
      if (latest.updatedAt.getTime() !== portfolio.updatedAt.getTime()) {
        throw financeError(409, 'FINANCE_PORTFOLIO_CHANGED');
      }
      for (const { field, after } of changes) latest[field] = after;
      latest.updatedBy = userId;
      const saved = await latest.save({ session });
      await financeAuditRepository.create(
        createAuditEntry({
          tenantId,
          actorUserId: userId,
          entityType: 'investmentPortfolio',
          entityId: id,
          action:
            body.status === 'archived'
              ? 'archived'
              : body.status === 'active'
                ? 'restored'
                : 'updated',
          changes,
        }),
        session,
      );
      return saved;
    });
    return serializeInvestmentPortfolio(updated);
  },

  async listOperations(req) {
    const { tenantId } = requestContext(req);
    const { id, portfolio } = await requirePortfolio(
      tenantId,
      req.params?.portfolioId,
    );
    const query = req.query ?? {};
    const asOf = query.asOf ? parseInvestmentAsOf(query.asOf) : undefined;
    const limit = parseInvestmentLimit(query.limit);
    const cursor = parseInvestmentCursor(query.cursor);
    const rows = await financeInvestmentRepository.listOperationsPage(
      tenantId,
      id,
      { limit, cursor, asOf },
    );
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page.at(-1);
    return {
      currency: portfolio.currency,
      operations: page.map((operation) =>
        serializeInvestmentOperation(operation, portfolio.currency),
      ),
      ...(hasMore && last ? { nextCursor: makeInvestmentCursor(last) } : {}),
    };
  },

  async createOperation(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const { id, portfolio } = await requirePortfolio(
      tenantId,
      req.params?.portfolioId,
    );
    if (portfolio.status !== 'active') {
      throw financeError(409, 'FINANCE_PORTFOLIO_ARCHIVED');
    }
    const input = parseInvestmentOperationInput(
      req.body,
      portfolio.currency,
    );
    const keyHash = hashIdempotencyKey(
      req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'],
    );
    const requestHashValue = hashRequest({
      portfolioId: String(id),
      ...input,
    });
    const existing =
      await financeInvestmentRepository.findOperationByIdempotencyKey(
        tenantId,
        keyHash,
      );
    if (checkIdempotentReplay(existing, requestHashValue)) {
      return serializeInvestmentOperation(existing, portfolio.currency);
    }

    try {
      const operation = await runFinanceTransaction(async (session) => {
        const locked =
          await financeInvestmentRepository.incrementRevision(
            tenantId,
            id,
            userId,
            session,
          );
        if (!locked) throw financeError(409, 'FINANCE_PORTFOLIO_ARCHIVED');
        const existingOperations = await collectOperations(
          tenantId,
          id,
          undefined,
          session,
        );
        // A new same-day entry is validated after entries already recorded.
        const candidate = {
          ...input,
          createdAt: new Date(Date.now() + 1),
          _id: 'ffffffffffffffffffffffff',
        };
        try {
          assertInvestmentTimeline([...existingOperations, candidate]);
        } catch (error) {
          if (error instanceof InvestmentDomainError) {
            throw financeError(409, error.code);
          }
          throw error;
        }
        const created =
          await financeInvestmentRepository.createOperation(
            {
              ...input,
              tenantId,
              portfolioId: id,
              createdBy: userId,
              idempotencyKeyHash: keyHash,
              requestHash: requestHashValue,
            },
            session,
          );
        await financeAuditRepository.create(
          createAuditEntry({
            tenantId,
            actorUserId: userId,
            entityType: 'investmentOperation',
            entityId: created._id,
            action: input.kind === 'contribution' ? 'contributed' : 'created',
            changes: [
              { field: 'kind', after: input.kind },
              { field: 'operationDate', after: input.operationDate },
              { field: 'cashDeltaMinor', after: input.cashDeltaMinor },
            ],
          }),
          session,
        );
        return created;
      });
      return serializeInvestmentOperation(operation, portfolio.currency);
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      const replay =
        await financeInvestmentRepository.findOperationByIdempotencyKey(
          tenantId,
          keyHash,
        );
      if (checkIdempotentReplay(replay, requestHashValue)) {
        return serializeInvestmentOperation(replay, portfolio.currency);
      }
      throw financeError(409, 'FINANCE_CONFLICT');
    }
  },

  async addValuation(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const { id, portfolio } = await requirePortfolio(
      tenantId,
      req.params?.portfolioId,
    );
    if (portfolio.status !== 'active') {
      throw financeError(409, 'FINANCE_PORTFOLIO_ARCHIVED');
    }
    const input = parseInvestmentValuationInput(req.body, portfolio.currency);
    const keyHash = hashIdempotencyKey(
      req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'],
    );
    const requestHashValue = hashRequest({
      portfolioId: String(id),
      ...input,
    });
    const existing =
      await financeInvestmentRepository.findValuationByIdempotencyKey(
        tenantId,
        keyHash,
      );
    if (checkIdempotentReplay(existing, requestHashValue)) {
      return serializeInvestmentValuation(existing);
    }

    try {
      const valuation = await runFinanceTransaction(async (session) => {
        const locked =
          await financeInvestmentRepository.incrementRevision(
            tenantId,
            id,
            userId,
            session,
          );
        if (!locked) throw financeError(409, 'FINANCE_PORTFOLIO_ARCHIVED');
        const created = await financeInvestmentRepository.createValuation(
          {
            ...input,
            tenantId,
            portfolioId: id,
            currency: portfolio.currency,
            createdBy: userId,
            idempotencyKeyHash: keyHash,
            requestHash: requestHashValue,
          },
          session,
        );
        await financeAuditRepository.create(
          createAuditEntry({
            tenantId,
            actorUserId: userId,
            entityType: 'investmentValuation',
            entityId: created._id,
            action: 'valued',
            changes: [
              {
                field: 'securitiesValueMinor',
                after: input.securitiesValueMinor,
              },
              { field: 'valuationDate', after: input.valuationDate },
            ],
          }),
          session,
        );
        return created;
      });
      return serializeInvestmentValuation(valuation);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const replay =
          await financeInvestmentRepository.findValuationByIdempotencyKey(
            tenantId,
            keyHash,
          );
        if (checkIdempotentReplay(replay, requestHashValue)) {
          return serializeInvestmentValuation(replay);
        }
        throw financeError(409, 'FINANCE_VALUATION_DATE_ALREADY_EXISTS');
      }
      throw error;
    }
  },
};
