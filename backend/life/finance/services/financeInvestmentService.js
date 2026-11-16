import {
  assertInvestmentTimeline,
  getEffectiveInvestmentOperations,
  InvestmentDomainError,
} from '../domain/investments.js';
import { directionFromMoney, parseDecimalMoney } from '../domain/money.js';
import { financeAccountRepository } from '../repositories/financeAccountRepository.js';
import { hashIdempotencyKey, hashRequest } from '../idempotency.js';
import { financeAuditRepository } from '../repositories/financeAuditRepository.js';
import { financeInvestmentRepository } from '../repositories/financeInvestmentRepository.js';
import { financeTransactionRepository } from '../repositories/financeTransactionRepository.js';
import { financeError, requireOwner, requireObjectId } from '../financeErrors.js';
import { runFinanceTransaction } from './transactionRunner.js';
import {
  createAuditEntry,
  isDuplicateKeyError,
  requestContext,
  requireDateOnly,
  requireEnum,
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
const collectOperationHistory = async (
  tenantId,
  portfolioId,
  asOf,
  session,
) => {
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

const collectOperations = async (tenantId, portfolioId, asOf, session) =>
  getEffectiveInvestmentOperations(
    await collectOperationHistory(tenantId, portfolioId, asOf, session),
    asOf,
  );

const hasZeroCurrentLedgerBalance = async (tenantId, account, session) => {
  let balance = BigInt(account.openingBalanceMinor);
  const today = new Date().toISOString().slice(0, 10);
  const cursor = financeTransactionRepository.findBookedForAccountAfter(
    tenantId,
    account._id,
    account.openingDate,
    today,
    { session },
  );
  try {
    for await (const transaction of cursor) {
      balance += BigInt(transaction.amountMinor);
    }
  } finally {
    await cursor.close();
  }
  return balance === 0n;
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
    realizedProfitLossMinor: snapshot.realizedProfitLossMinor,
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

const operationCashflow = (input) => {
  if (input.kind === 'dividend') {
    return {
      cashflowKind: 'income',
      cashflowMinor: input.cashDeltaMinor,
      categoryId: 'system:other-income',
    };
  }
  if (input.kind === 'fee') {
    return {
      cashflowKind: 'expense',
      cashflowMinor: Math.abs(input.cashDeltaMinor),
      categoryId: 'system:fees',
    };
  }
  return { cashflowKind: null, cashflowMinor: 0 };
};

const serializeContributionPlan = (plan) =>
  plan
    ? {
        id: String(plan._id),
        monthlyAmountMinor: plan.monthlyAmountMinor,
        startDate: plan.startDate,
        ...(plan.endDate ? { endDate: plan.endDate } : {}),
        status: plan.status,
        revision: plan.revision,
      }
    : null;

const shiftMonth = (month, offset) => {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year, monthNumber - 1 + offset, 1))
    .toISOString()
    .slice(0, 7);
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

const createInvestmentLedgerEntry = async ({
  tenantId,
  userId,
  portfolio,
  operation,
  ledgerBookingDate = operation.operationDate,
  session,
}) => {
  if (!portfolio.cashAccountId) {
    throw financeError(409, 'FINANCE_INVESTMENT_CASH_ACCOUNT_REQUIRED');
  }
  if (['contribution', 'withdrawal'].includes(operation.kind)) {
    throw financeError(409, 'FINANCE_INVESTMENT_TRANSFER_REQUIRED');
  }
  if (operation.kind === 'opening_position') return undefined;

  const account = await financeAccountRepository.bumpLedgerRevision(
    tenantId,
    portfolio.cashAccountId,
    { session, updatedBy: userId },
  );
  if (
    !account ||
    account.status !== 'active' ||
    account.currency !== portfolio.currency ||
    account.origin !== 'manual' ||
    operation.operationDate < account.openingDate
  ) {
    throw financeError(409, 'FINANCE_INVESTMENT_CASH_ACCOUNT_INVALID');
  }
  const classification = operationCashflow(operation);
  if (operation.ledgerTransactionId) {
    const transaction = await financeTransactionRepository.findByTenantAndId(
      tenantId,
      operation.ledgerTransactionId,
      { session },
    );
    if (
      !transaction ||
      transaction.accountId.toString() !== account._id.toString() ||
      transaction.amountMinor !== operation.cashDeltaMinor ||
      transaction.currency !== portfolio.currency ||
      transaction.bookingDate !== operation.operationDate ||
      transaction.status !== 'booked' ||
      transaction.transferId ||
      transaction.mortgagePaymentId ||
      transaction.investmentOperationId ||
      transaction.reversalOfTransactionId ||
      transaction.correctedFromTransactionId
    ) {
      throw financeError(409, 'FINANCE_INVESTMENT_LEDGER_MOVEMENT_INVALID');
    }
    return { transaction, classification };
  }

  return {
    transaction: null,
    account,
    classification,
    ledgerBookingDate,
  };
};

const linkInvestmentLedgerEntry = async ({
  tenantId,
  userId,
  operation,
  transaction,
  account,
  classification,
  ledgerBookingDate = operation.operationDate,
  session,
}) => {
  if (transaction) {
    const linked =
      await financeTransactionRepository.updateInvestmentOperationForTenant({
        tenantId,
        transactionId: transaction._id,
        expectedVersion: transaction.__v,
        investmentOperationId: operation._id,
        cashflowKind: classification.cashflowKind,
        cashflowMinor: classification.cashflowMinor,
        categoryId: classification.categoryId,
        updatedBy: userId,
        session,
      });
    if (!linked) {
      throw financeError(409, 'FINANCE_INVESTMENT_LEDGER_MOVEMENT_INVALID');
    }
    operation.ledgerTransactionId = linked._id;
    await operation.save({ session });
    return linked;
  }

  const movement = await financeTransactionRepository.create(
    {
      tenantId,
      accountId: account._id,
      amountMinor: operation.cashDeltaMinor,
      currency: account.currency,
      direction: directionFromMoney({
        amountMinor: operation.cashDeltaMinor,
        currency: account.currency,
      }),
      bookingDate: ledgerBookingDate,
      description: `Investment ${operation.kind}: ${operation.symbol ?? operation.note ?? operation._id}`,
      ...(classification.categoryId
        ? {
            categoryId: classification.categoryId,
            categoryOrigin: 'manual',
          }
        : {}),
      cashflowKind: classification.cashflowKind,
      cashflowMinor: classification.cashflowMinor,
      status: 'booked',
      origin: 'manual',
      investmentOperationId: operation._id,
      createdBy: userId,
      updatedBy: userId,
    },
    session,
  );
  operation.ledgerTransactionId = movement._id;
  await operation.save({ session });
  return movement;
};

export const recordInvestmentTransfer = async ({
  tenantId,
  userId,
  portfolio,
  transfer,
  cashAccount,
  transaction,
  kind,
  amountMinor,
  cashDeltaMinor,
  netContributionMinor,
  session,
}) => {
  const date = transfer.bookingDate;
  if (
    !portfolio.cashAccountId ||
    portfolio.status !== 'active' ||
    transaction.accountId.toString() !== portfolio.cashAccountId.toString() ||
    !cashAccount ||
    cashAccount.currency !== portfolio.currency ||
    transaction.bookingDate < cashAccount.openingDate ||
    transaction.currency !== portfolio.currency
  ) {
    throw financeError(409, 'FINANCE_INVESTMENT_CASH_ACCOUNT_INVALID');
  }
  const locked =
    await financeInvestmentRepository.incrementRevision(
      tenantId,
      portfolio._id,
      userId,
      session,
    );
  if (!locked) throw financeError(409, 'FINANCE_PORTFOLIO_ARCHIVED');
  const history = await collectOperationHistory(
    tenantId,
    portfolio._id,
    undefined,
    session,
  );
  const input = {
    kind,
    operationDate: date,
    amountMinor,
    feesMinor: 0,
    cashDeltaMinor,
    netContributionMinor,
    ledgerTransactionId: transaction._id,
    linkedTransferId: transfer._id,
  };
  const candidate = {
    ...input,
    createdAt: new Date(Date.now() + 1),
    _id: 'ffffffffffffffffffffffff',
  };
  try {
    assertInvestmentTimeline(
      getEffectiveInvestmentOperations([...history, candidate]),
    );
  } catch (error) {
    if (error instanceof InvestmentDomainError) {
      throw financeError(409, error.code);
    }
    throw error;
  }
  const keyHash = hashIdempotencyKey(
    `investment-transfer:${transfer._id}:${transaction._id}`,
  );
  const requestHashValue = hashRequest({
    portfolioId: String(portfolio._id),
    transferId: String(transfer._id),
    transactionId: String(transaction._id),
    kind,
    cashDeltaMinor,
  });
  const operation = await financeInvestmentRepository.createOperation(
    {
      ...input,
      tenantId,
      portfolioId: portfolio._id,
      createdBy: userId,
      idempotencyKeyHash: keyHash,
      requestHash: requestHashValue,
    },
    session,
  );
  const linked =
    await financeTransactionRepository.updateInvestmentOperationForTenant({
      tenantId,
      transactionId: transaction._id,
      expectedVersion: transaction.__v,
      investmentOperationId: operation._id,
      preserveClassification: true,
      allowTransfer: true,
      allowReversal: Boolean(transaction.reversalOfTransactionId),
      updatedBy: userId,
      session,
    });
  if (!linked) {
    throw financeError(409, 'FINANCE_INVESTMENT_LEDGER_MOVEMENT_INVALID');
  }
  await financeAuditRepository.create(
    createAuditEntry({
      tenantId,
      actorUserId: userId,
      entityType: 'investmentOperation',
      entityId: operation._id,
      action:
        kind === 'contribution'
          ? 'contributed'
          : kind === 'withdrawal'
            ? 'withdrawn'
            : 'created',
      changes: [
        { field: 'kind', after: kind },
        { field: 'operationDate', after: date },
        { field: 'cashDeltaMinor', after: cashDeltaMinor },
        { field: 'linkedTransferId', after: String(transfer._id) },
        { field: 'ledgerTransactionId', after: String(transaction._id) },
      ],
    }),
    session,
  );
  return operation;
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
    const normalized = {
      ...input,
      cashAccountId: String(input.cashAccountId),
    };
    const keyHash = hashIdempotencyKey(
      req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'],
    );
    const requestHashValue = hashRequest(normalized);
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
        const cashAccount = await financeAccountRepository.findByTenantAndId(
          tenantId,
          input.cashAccountId,
          { session },
        );
        if (
          !cashAccount ||
          cashAccount.status !== 'active' ||
          cashAccount.origin !== 'manual' ||
          cashAccount.currency !== input.currency ||
          cashAccount.openingBalanceMinor !== 0 ||
          !cashAccount.openingDate
        ) {
          throw financeError(409, 'FINANCE_INVESTMENT_CASH_ACCOUNT_INVALID');
        }
        const lockedAccount =
          await financeAccountRepository.bumpLedgerRevision(
            tenantId,
            cashAccount._id,
            { session, updatedBy: userId },
          );
        if (!lockedAccount) {
          throw financeError(409, 'FINANCE_ACCOUNT_NOT_ACTIVE');
        }
        if (
          !(await hasZeroCurrentLedgerBalance(
            tenantId,
            lockedAccount,
            session,
          ))
        ) {
          throw financeError(409, 'FINANCE_INVESTMENT_CASH_ACCOUNT_INVALID');
        }
        const created =
          await financeInvestmentRepository.createPortfolio(
            {
              ...normalized,
              cashAccountId: lockedAccount._id,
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
              {
                field: 'cashAccountId',
                after: String(lockedAccount._id),
              },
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
      if (body.status === 'archived' && latest.status !== 'archived') {
        const operations = await collectOperations(
          tenantId,
          id,
          undefined,
          session,
        );
        const snapshot = createInvestmentSnapshot(operations);
        if (snapshot.cashBalanceMinor !== 0 || snapshot.positions.length > 0) {
          throw financeError(409, 'FINANCE_INVESTMENT_PORTFOLIO_NOT_EMPTY');
        }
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

  async listUnlinkedMovements(req) {
    const { tenantId } = requestContext(req);
    const { portfolio } = await requirePortfolio(
      tenantId,
      req.params?.portfolioId,
    );
    const transactions =
      await financeTransactionRepository.listUnlinkedInvestmentMovements(
        tenantId,
        portfolio.cashAccountId,
      );
    return {
      transactions: transactions.map((transaction) => ({
        id: String(transaction._id),
        amountMinor: transaction.amountMinor,
        currency: transaction.currency,
        direction: transaction.direction,
        bookingDate: transaction.bookingDate,
        description: transaction.description,
      })),
    };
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
        const ledgerLink = await createInvestmentLedgerEntry({
          tenantId,
          userId,
          portfolio: locked,
          operation: input,
          session,
        });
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
        if (ledgerLink) {
          await linkInvestmentLedgerEntry({
            tenantId,
            userId,
            operation: created,
            ...ledgerLink,
            session,
          });
        }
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
              ...(created.ledgerTransactionId
                ? [
                    {
                      field: 'ledgerTransactionId',
                      after: String(created.ledgerTransactionId),
                    },
                  ]
                : []),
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

  async correctOperation(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const { id, portfolio } = await requirePortfolio(
      tenantId,
      req.params?.portfolioId,
    );
    if (portfolio.status !== 'active') {
      throw financeError(409, 'FINANCE_PORTFOLIO_ARCHIVED');
    }
    const operationId = requireObjectId(req.params?.operationId);
    const input = parseInvestmentOperationInput(
      req.body,
      portfolio.currency,
    );
    if (
      input.ledgerTransactionId ||
      ['contribution', 'withdrawal'].includes(input.kind)
    ) {
      throw financeError(409, 'FINANCE_INVESTMENT_CORRECTION_NOT_SUPPORTED');
    }
    const correctionDate = new Date().toISOString().slice(0, 10);
    const keyHash = hashIdempotencyKey(
      req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'],
    );
    const requestHashValue = hashRequest({
      portfolioId: String(id),
      operationId: String(operationId),
      input,
      correctionDate,
    });
    const replay =
      await financeInvestmentRepository.findOperationByIdempotencyKey(
        tenantId,
        keyHash,
      );
    if (checkIdempotentReplay(replay, requestHashValue)) {
      return serializeInvestmentOperation(replay, portfolio.currency);
    }

    try {
      const corrected = await runFinanceTransaction(async (session) => {
        const existing =
          await financeInvestmentRepository.findOperationByIdempotencyKey(
            tenantId,
            keyHash,
            { session },
          );
        if (existing) {
          if (existing.requestHash !== requestHashValue) {
            throw financeError(409, 'IDEMPOTENCY_KEY_REUSED');
          }
          return existing;
        }
        const locked =
          await financeInvestmentRepository.incrementRevision(
            tenantId,
            id,
            userId,
            session,
          );
        if (!locked) throw financeError(409, 'FINANCE_PORTFOLIO_ARCHIVED');
        const original =
          await financeInvestmentRepository.findOperationByTenantAndPortfolioAndId(
            tenantId,
            id,
            operationId,
            { session },
          );
        if (!original) {
          throw financeError(404, 'FINANCE_INVESTMENT_OPERATION_NOT_FOUND');
        }
        if (original.linkedTransferId) {
          throw financeError(
            409,
            'FINANCE_INVESTMENT_TRANSFER_CORRECTION_REQUIRES_REVERSAL',
          );
        }
        if (
          await financeInvestmentRepository.findCorrectionByOperationId(
            tenantId,
            id,
            operationId,
            { session },
          )
        ) {
          throw financeError(409, 'FINANCE_INVESTMENT_OPERATION_ALREADY_CORRECTED');
        }

        const timelineOrderId =
          original.timelineOrderId ?? original._id;
        const timelineCreatedAt =
          original.timelineCreatedAt ?? original.createdAt;
        const ledgerTransaction = original.ledgerTransactionId
          ? await financeTransactionRepository.findByTenantAndId(
              tenantId,
              original.ledgerTransactionId,
              { session },
            )
          : null;
        if (
          original.ledgerTransactionId &&
          (!ledgerTransaction ||
            ledgerTransaction.status !== 'booked' ||
            String(ledgerTransaction.investmentOperationId) !==
              String(original._id) ||
            ledgerTransaction.transferId ||
            ledgerTransaction.mortgagePaymentId)
        ) {
          throw financeError(409, 'FINANCE_INVESTMENT_LEDGER_MOVEMENT_INVALID');
        }
        if (ledgerTransaction) {
          const account =
            await financeAccountRepository.bumpLedgerRevision(
              tenantId,
              ledgerTransaction.accountId,
              { session, updatedBy: userId },
            );
          if (!account) {
            throw financeError(409, 'FINANCE_INVESTMENT_CASH_ACCOUNT_INVALID');
          }
          const reversal = await financeTransactionRepository.create(
            {
              tenantId,
              accountId: ledgerTransaction.accountId,
              amountMinor: -ledgerTransaction.amountMinor,
              currency: ledgerTransaction.currency,
              direction: directionFromMoney({
                amountMinor: -ledgerTransaction.amountMinor,
                currency: ledgerTransaction.currency,
              }),
              bookingDate: correctionDate,
              description: `Correction reversal: ${ledgerTransaction.description}`.slice(
                0,
                500,
              ),
              ...(ledgerTransaction.categoryId
                ? { categoryId: ledgerTransaction.categoryId }
                : {}),
              cashflowKind: ledgerTransaction.cashflowKind,
              cashflowMinor: -ledgerTransaction.cashflowMinor,
              status: 'booked',
              origin: 'manual',
              reversalOfTransactionId: ledgerTransaction._id,
              createdBy: userId,
              updatedBy: userId,
            },
            session,
          );
          ledgerTransaction.status = 'reversed';
          ledgerTransaction.reversedByTransactionId = reversal._id;
          ledgerTransaction.updatedBy = userId;
          await ledgerTransaction.save({ session });
          await financeAuditRepository.create(
            createAuditEntry({
              tenantId,
              actorUserId: userId,
              entityType: 'transaction',
              entityId: ledgerTransaction._id,
              action: 'reversed',
              changes: [
                { field: 'status', before: 'booked', after: 'reversed' },
                {
                  field: 'reversedByTransactionId',
                  after: String(reversal._id),
                },
              ],
            }),
            session,
          );
        }

        const history = await collectOperationHistory(
          tenantId,
          id,
          undefined,
          session,
        );
        const candidate = {
          ...input,
          correctsOperationId: original._id,
          correctionDate,
          timelineCreatedAt,
          timelineOrderId,
          createdAt: new Date(Date.now() + 1),
          _id: 'ffffffffffffffffffffffff',
        };
        try {
          assertInvestmentTimeline([
            ...getEffectiveInvestmentOperations(history),
            candidate,
          ]);
        } catch (error) {
          if (error instanceof InvestmentDomainError) {
            throw financeError(409, error.code);
          }
          throw error;
        }
        const ledgerLink = await createInvestmentLedgerEntry({
          tenantId,
          userId,
          portfolio: locked,
          operation: input,
          ledgerBookingDate: correctionDate,
          session,
        });
        const operation =
          await financeInvestmentRepository.createOperation(
            {
              ...input,
              tenantId,
              portfolioId: id,
              correctsOperationId: original._id,
              correctionDate,
              timelineCreatedAt,
              timelineOrderId,
              createdBy: userId,
              idempotencyKeyHash: keyHash,
              requestHash: requestHashValue,
            },
            session,
          );
        if (ledgerLink) {
          await linkInvestmentLedgerEntry({
            tenantId,
            userId,
            operation,
            ...ledgerLink,
            session,
          });
        }
        await financeAuditRepository.create(
          createAuditEntry({
            tenantId,
            actorUserId: userId,
            entityType: 'investmentOperation',
            entityId: original._id,
            action: 'updated',
            changes: [
              {
                field: 'supersededByOperationId',
                after: String(operation._id),
              },
              { field: 'correctionDate', after: correctionDate },
            ],
          }),
          session,
        );
        await financeAuditRepository.create(
          createAuditEntry({
            tenantId,
            actorUserId: userId,
            entityType: 'investmentOperation',
            entityId: operation._id,
            action: 'created',
            changes: [
              { field: 'correctsOperationId', after: String(original._id) },
              { field: 'correctionDate', after: correctionDate },
              { field: 'kind', after: operation.kind },
              { field: 'cashDeltaMinor', after: operation.cashDeltaMinor },
            ],
          }),
          session,
        );
        return operation;
      });
      return serializeInvestmentOperation(corrected, portfolio.currency);
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      const duplicate =
        await financeInvestmentRepository.findOperationByIdempotencyKey(
          tenantId,
          keyHash,
        );
      if (checkIdempotentReplay(duplicate, requestHashValue)) {
        return serializeInvestmentOperation(duplicate, portfolio.currency);
      }
      throw financeError(409, 'FINANCE_INVESTMENT_OPERATION_ALREADY_CORRECTED');
    }
  },

  async getContributionPlan(req) {
    const { tenantId } = requestContext(req);
    const { id, portfolio } = await requirePortfolio(
      tenantId,
      req.params?.portfolioId,
    );
    const asOf = parseInvestmentAsOf(req.query?.asOf);
    const plan = await financeInvestmentRepository.findContributionPlan(
      tenantId,
      id,
    );
    if (!plan) return { plan: null, periods: [], currency: portfolio.currency };

    const operations = await collectOperations(
      tenantId,
      id,
      asOf,
    );
    const actualByMonth = new Map();
    for (const operation of operations) {
      if (operation.kind !== 'contribution') continue;
      const month = operation.operationDate.slice(0, 7);
      actualByMonth.set(
        month,
        sumInvestmentValues([
          actualByMonth.get(month) ?? 0,
          operation.cashDeltaMinor,
        ]),
      );
    }

    const firstMonth = shiftMonth(asOf.slice(0, 7), -11);
    const lastMonth = shiftMonth(asOf.slice(0, 7), 11);
    const startMonth = plan.startDate.slice(0, 7);
    const endMonth = plan.endDate?.slice(0, 7);
    const from = startMonth > firstMonth ? startMonth : firstMonth;
    const until = endMonth && endMonth < lastMonth ? endMonth : lastMonth;
    const periods = [];
    for (let month = from; month <= until; month = shiftMonth(month, 1)) {
      const isPlanned =
        plan.status === 'active' &&
        month >= startMonth &&
        (!endMonth || month <= endMonth);
      periods.push({
        month,
        plannedMinor: isPlanned ? plan.monthlyAmountMinor : 0,
        actualMinor: actualByMonth.get(month) ?? 0,
      });
    }
    return {
      plan: serializeContributionPlan(plan),
      periods,
      currency: portfolio.currency,
    };
  },

  async saveContributionPlan(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const { id, portfolio } = await requirePortfolio(
      tenantId,
      req.params?.portfolioId,
    );
    if (portfolio.status !== 'active') {
      throw financeError(409, 'FINANCE_PORTFOLIO_ARCHIVED');
    }
    const body = req.body;
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).some(
        (key) =>
          !['monthlyAmount', 'startDate', 'endDate', 'status', 'revision'].includes(
            key,
          ),
      )
    ) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED');
    }
    let monthlyAmountMinor;
    try {
      monthlyAmountMinor = parseDecimalMoney(
        body.monthlyAmount,
        portfolio.currency,
      ).amountMinor;
    } catch {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED', {
        field: 'monthlyAmount',
      });
    }
    if (monthlyAmountMinor <= 0) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED', {
        field: 'monthlyAmount',
      });
    }
    const startDate = requireDateOnly(body.startDate, 'startDate');
    const endDate =
      body.endDate === undefined || body.endDate === ''
        ? undefined
        : requireDateOnly(body.endDate, 'endDate');
    if (endDate && endDate < startDate) {
      throw financeError(400, 'FINANCE_DATE_RANGE_INVALID');
    }
    const status = requireEnum(body.status ?? 'active', ['active', 'paused']);
    if (
      body.revision !== undefined &&
      (!Number.isSafeInteger(body.revision) || body.revision < 0)
    ) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED', {
        field: 'revision',
      });
    }

    const result = await runFinanceTransaction(async (session) => {
      const current =
        await financeInvestmentRepository.findContributionPlan(
          tenantId,
          id,
          { session },
        );
      const changes = [
        {
          field: 'monthlyAmountMinor',
          before: current?.monthlyAmountMinor,
          after: monthlyAmountMinor,
        },
        {
          field: 'startDate',
          before: current?.startDate,
          after: startDate,
        },
        {
          field: 'endDate',
          before: current?.endDate,
          after: endDate,
        },
        { field: 'status', before: current?.status, after: status },
      ].filter((change) => change.before !== change.after);

      if (current) {
        if (body.revision !== current.revision) {
          throw financeError(409, 'FINANCE_INVESTMENT_PLAN_CHANGED');
        }
        const updated =
          await financeInvestmentRepository.updateContributionPlan(
            tenantId,
            id,
            current.revision,
            {
              monthlyAmountMinor,
              startDate,
              ...(endDate ? { endDate } : {}),
              ...(!endDate ? { unset: { endDate: 1 } } : {}),
              status,
              updatedBy: userId,
            },
            session,
          );
        if (!updated) {
          throw financeError(409, 'FINANCE_INVESTMENT_PLAN_CHANGED');
        }
        await financeAuditRepository.create(
          createAuditEntry({
            tenantId,
            actorUserId: userId,
            entityType: 'investmentContributionPlan',
            entityId: updated._id,
            action: 'updated',
            changes,
          }),
          session,
        );
        return updated;
      }

      if (body.revision !== undefined && body.revision !== 0) {
        throw financeError(409, 'FINANCE_INVESTMENT_PLAN_CHANGED');
      }
      const created =
        await financeInvestmentRepository.createContributionPlan(
          {
            tenantId,
            portfolioId: id,
            monthlyAmountMinor,
            startDate,
            ...(endDate ? { endDate } : {}),
            status,
            revision: 0,
            createdBy: userId,
            updatedBy: userId,
          },
          session,
        );
      await financeAuditRepository.create(
        createAuditEntry({
          tenantId,
          actorUserId: userId,
          entityType: 'investmentContributionPlan',
          entityId: created._id,
          action: 'created',
          changes,
        }),
        session,
      );
      return created;
    });
    return { plan: serializeContributionPlan(result) };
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
