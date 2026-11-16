import { Buffer } from 'node:buffer';
import { getDefaultFinanceCategory } from '../domain/categories.js';
import {
  directionFromMoney,
  parseDecimalMoney,
} from '../domain/money.js';
import { validateCanonicalTransaction } from '../domain/transactions.js';
import { financeAccountRepository } from '../repositories/financeAccountRepository.js';
import { financeAuditRepository } from '../repositories/financeAuditRepository.js';
import { financeCategoryRepository } from '../repositories/financeCategoryRepository.js';
import { financeTransactionRepository } from '../repositories/financeTransactionRepository.js';
import { financeInvestmentRepository } from '../repositories/financeInvestmentRepository.js';
import {
  assertSameIdempotentRequest,
  hashIdempotencyKey,
  hashRequest,
} from '../idempotency.js';
import {
  assertAllowedKeys,
  financeError,
  requireObjectId,
  requireOwner,
} from '../financeErrors.js';
import { runFinanceTransaction } from './transactionRunner.js';
import { categorizeFinanceMovement } from './categoryRuleApplicator.js';
import {
  createAuditEntry,
  isDuplicateKeyError,
  replayOrConflict,
  requestContext,
  requireDateOnly,
  requireEnum,
  requireText,
} from './serviceHelpers.js';

const serializeTransaction = (transaction) => ({
  id: String(transaction._id),
  accountId: String(transaction.accountId),
  amountMinor: transaction.amountMinor,
  currency: transaction.currency,
  direction: transaction.direction,
  bookingDate: transaction.bookingDate,
  ...(transaction.valueDate ? { valueDate: transaction.valueDate } : {}),
  description: transaction.description,
  ...(transaction.counterparty ? { counterparty: transaction.counterparty } : {}),
  ...(transaction.categoryId ? { categoryId: transaction.categoryId } : {}),
  ...(transaction.categoryOrigin
    ? { categoryOrigin: transaction.categoryOrigin }
    : {}),
  cashflowKind: transaction.cashflowKind,
  cashflowMinor: transaction.cashflowMinor,
  status: transaction.status,
  origin: transaction.origin,
  ...(transaction.transferId
    ? {
        transferId: String(transaction.transferId),
        transferRole: transaction.transferRole,
      }
    : {}),
  ...(transaction.reversalOfTransactionId
    ? { reversalOfTransactionId: String(transaction.reversalOfTransactionId) }
    : {}),
  ...(transaction.mortgagePaymentId
    ? { mortgagePaymentId: String(transaction.mortgagePaymentId) }
    : {}),
  ...(transaction.correctedFromTransactionId
    ? {
        correctedFromTransactionId: String(
          transaction.correctedFromTransactionId,
        ),
      }
    : {}),
  createdAt: transaction.createdAt,
});

const accountDefinition = (account) => ({
  id: String(account._id),
  tenantId: String(account.tenantId),
  name: account.name,
  type: account.type,
  currency: account.currency,
  status: account.status,
  origin: account.origin,
  ...(account.provider ? { provider: account.provider } : {}),
  ...(account.providerLinkId
    ? { providerLinkId: account.providerLinkId }
    : {}),
  ...(account.providerAccountId
    ? { providerAccountId: account.providerAccountId }
    : {}),
  ...(account.maskedReference
    ? { maskedReference: account.maskedReference }
    : {}),
});

const parseManualInput = (body, currency) => {
  assertAllowedKeys(body, [
    'accountId',
    'amount',
    'kind',
    'description',
    'bookingDate',
    'categoryId',
    'counterparty',
  ]);
  const amount = parseDecimalMoney(body.amount, currency);
  if (amount.amountMinor <= 0) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED');
  }
  const kind = requireEnum(body.kind, ['income', 'expense']);
  const signedAmount =
    kind === 'income' ? amount.amountMinor : -amount.amountMinor;
  const description = requireText(body.description, { max: 500 });
  const bookingDate = requireDateOnly(body.bookingDate, 'bookingDate');
  const counterparty =
    body.counterparty === undefined
      ? undefined
      : requireText(body.counterparty, { max: 160 });
  const categoryId =
    body.categoryId === undefined
      ? undefined
      : requireText(body.categoryId, { max: 128 });

  return {
    amountMinor: signedAmount,
    currency,
    kind,
    description,
    bookingDate,
    ...(counterparty ? { counterparty } : {}),
    ...(categoryId ? { categoryId } : {}),
  };
};

const validateCategory = async (
  tenantId,
  categoryId,
  kind,
  { session, allowArchived = false } = {},
) => {
  if (!categoryId) return undefined;
  const defaultCategory = getDefaultFinanceCategory(categoryId);
  if (defaultCategory) {
    if (defaultCategory.kind !== kind) {
      throw financeError(400, 'FINANCE_CATEGORY_KIND_MISMATCH');
    }
    return defaultCategory.id;
  }
  const category = await financeCategoryRepository.findByTenantAndId(
    tenantId,
    categoryId,
    { session },
  );
  if (
    !category ||
    (!allowArchived && category.status !== 'active') ||
    category.kind !== kind
  ) {
    throw financeError(400, 'FINANCE_CATEGORY_INVALID');
  }
  return String(category._id);
};

const getReplay = async (tenantId, keyHash, requestHashValue) => {
  const existing =
    await financeTransactionRepository.findByTenantAndIdempotencyKey(
      tenantId,
      keyHash,
    );
  return replayOrConflict(existing, requestHashValue);
};

const makeManualEntry = ({
  tenantId,
  userId,
  account,
  input,
  categoryId,
  categoryOrigin,
  idempotencyKeyHash,
  requestHash: requestHashValue,
  correctedFromTransactionId,
}) => {
  const canonical = validateCanonicalTransaction(
    {
      id: 'pending-finance-transaction',
      tenantId: String(tenantId),
      accountId: String(account._id),
      amountMinor: input.amountMinor,
      currency: input.currency,
      bookingDate: input.bookingDate,
      description: input.description,
      status: 'booked',
      origin: 'manual',
      ...(input.counterparty ? { counterparty: input.counterparty } : {}),
      ...(categoryId ? { categoryId } : {}),
    },
    accountDefinition(account),
  );
  return {
    tenantId,
    accountId: account._id,
    amountMinor: canonical.amountMinor,
    currency: canonical.currency,
    direction: canonical.direction,
    bookingDate: canonical.bookingDate,
    description: canonical.description,
    ...(canonical.counterparty
      ? { counterparty: canonical.counterparty }
      : {}),
    ...(canonical.categoryId ? { categoryId: canonical.categoryId } : {}),
    ...(canonical.categoryId && categoryOrigin
      ? { categoryOrigin }
      : {}),
    cashflowKind: input.kind,
    cashflowMinor: Math.abs(canonical.amountMinor),
    status: 'booked',
    origin: 'manual',
    createdBy: userId,
    updatedBy: userId,
    ...(idempotencyKeyHash ? { idempotencyKeyHash } : {}),
    ...(requestHashValue ? { requestHash: requestHashValue } : {}),
    ...(correctedFromTransactionId
      ? { correctedFromTransactionId }
      : {}),
  };
};

const makeReversalEntry = ({
  tenantId,
  userId,
  original,
  bookingDate,
  description,
  idempotencyKeyHash,
  requestHash: requestHashValue,
}) => ({
  tenantId,
  accountId: original.accountId,
  amountMinor: -original.amountMinor,
  currency: original.currency,
  direction: directionFromMoney({
    amountMinor: -original.amountMinor,
    currency: original.currency,
  }),
  bookingDate,
  description,
  ...(original.counterparty ? { counterparty: original.counterparty } : {}),
  ...(original.categoryId ? { categoryId: original.categoryId } : {}),
  ...(original.categoryOrigin
    ? { categoryOrigin: original.categoryOrigin }
    : {}),
  cashflowKind: original.cashflowKind,
  cashflowMinor: -original.cashflowMinor,
  status: 'booked',
  origin: 'manual',
  reversalOfTransactionId: original._id,
  createdBy: userId,
  updatedBy: userId,
  ...(idempotencyKeyHash ? { idempotencyKeyHash } : {}),
  ...(requestHashValue ? { requestHash: requestHashValue } : {}),
});

const toCursor = ({ bookingDate, id }) =>
  Buffer.from(JSON.stringify({ bookingDate, id }), 'utf8').toString('base64url');

const parseCursor = (cursor) => {
  if (cursor === undefined) return undefined;
  if (typeof cursor !== 'string' || cursor.length > 256) {
    throw financeError(400, 'FINANCE_CURSOR_INVALID');
  }
  let value;
  try {
    value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    throw financeError(400, 'FINANCE_CURSOR_INVALID');
  }
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value.bookingDate) ||
    !requireObjectId(value.id)
  ) {
    throw financeError(400, 'FINANCE_CURSOR_INVALID');
  }
  return { bookingDate: value.bookingDate, id: value.id };
};

const parseLimit = (value) => {
  if (value === undefined) return 50;
  const limit = Number(value);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw financeError(400, 'FINANCE_LIMIT_INVALID');
  }
  return limit;
};

export const financeTransactionService = {
  async list(req) {
    const { tenantId } = requestContext(req);
    const query = req.query ?? {};
    const from = query.from
      ? requireDateOnly(query.from, 'from')
      : undefined;
    const to = query.to ? requireDateOnly(query.to, 'to') : undefined;
    if (from && to && from > to) {
      throw financeError(400, 'FINANCE_DATE_RANGE_INVALID');
    }
    const filters = {
      ...(query.accountId
        ? { accountId: requireObjectId(query.accountId) }
        : {}),
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
      ...(query.categoryId
        ? { categoryId: requireText(query.categoryId, { max: 128 })
        }
        : {}),
      ...(query.kind
        ? { cashflowKind: requireEnum(query.kind, ['income', 'expense']) }
        : {}),
      status: 'booked',
      limit: parseLimit(query.limit),
      cursor: parseCursor(query.cursor),
    };
    const rows = await financeTransactionRepository.listByTenant(
      tenantId,
      filters,
    );
    const hasMore = rows.length > filters.limit;
    const page = hasMore ? rows.slice(0, filters.limit) : rows;
    const last = page.at(-1);
    return {
      transactions: page.map(serializeTransaction),
      ...(hasMore && last
        ? {
            nextCursor: toCursor({
              bookingDate: last.bookingDate,
              id: String(last._id),
            }),
          }
        : {}),
    };
  },

  async create(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const accountId = requireObjectId(req.body?.accountId);
    const account = await financeAccountRepository.findByTenantAndId(
      tenantId,
      accountId,
    );
    if (!account) throw financeError(404, 'FINANCE_ACTIVE_ACCOUNT_NOT_FOUND');
    const input = parseManualInput(req.body, account.currency);
    const categoryId = await validateCategory(
      tenantId,
      input.categoryId,
      input.kind,
      { allowArchived: true },
    );
    const normalized = {
      accountId: String(account._id),
      ...input,
      ...(categoryId ? { categoryId } : {}),
    };
    const keyHash = hashIdempotencyKey(
      req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'],
    );
    const requestHashValue = hashRequest(normalized);
    const replay = await getReplay(tenantId, keyHash, requestHashValue);
    if (replay) return serializeTransaction(replay);
    if (account.status !== 'active') {
      throw financeError(404, 'FINANCE_ACTIVE_ACCOUNT_NOT_FOUND');
    }
    const activeCategoryId = await validateCategory(
      tenantId,
      input.categoryId,
      input.kind,
    );

    try {
      const transaction = await runFinanceTransaction(async (session) => {
        const existing =
          await financeTransactionRepository.findByTenantAndIdempotencyKey(
            tenantId,
            keyHash,
            { session },
          );
        if (existing) {
          assertSameIdempotentRequest(existing, requestHashValue);
          return existing;
        }
        const currentAccount =
          await financeAccountRepository.findByTenantAndId(
            tenantId,
            accountId,
            { session },
          );
        if (!currentAccount || currentAccount.status !== 'active') {
          throw financeError(404, 'FINANCE_ACTIVE_ACCOUNT_NOT_FOUND');
        }
        if (
          await financeInvestmentRepository.findPortfolioByCashAccountId(
            tenantId,
            accountId,
            { session },
          )
        ) {
          throw financeError(409, 'FINANCE_INVESTMENT_LEDGER_OPERATION_REQUIRED');
        }
        const accountForLedger =
          await financeAccountRepository.bumpLedgerRevision(
            tenantId,
            accountId,
            { session, updatedBy: userId },
          );
        if (!accountForLedger) {
          throw financeError(409, 'FINANCE_ACCOUNT_NOT_ACTIVE');
        }
        const currentCategoryId = await validateCategory(
          tenantId,
          input.categoryId,
          input.kind,
          { session },
        );
        const classified = input.categoryId
          ? {
              movement: {
                categoryId: currentCategoryId,
                categoryOrigin: 'manual',
                cashflowKind: input.kind,
              },
            }
          : await categorizeFinanceMovement(
              tenantId,
              {
                ...input,
                accountId: String(accountForLedger._id),
                origin: 'manual',
                cashflowKind: input.kind,
                cashflowMinor: Math.abs(input.amountMinor),
              },
              { session },
            );
        const created = await financeTransactionRepository.create(
          makeManualEntry({
            tenantId,
            userId,
            account: accountForLedger,
            input,
            categoryId:
              classified.movement.categoryId ??
              currentCategoryId ??
              activeCategoryId,
            categoryOrigin:
              classified.movement.categoryOrigin ??
              (currentCategoryId ? 'manual' : undefined),
            idempotencyKeyHash: keyHash,
            requestHash: requestHashValue,
          }),
          session,
        );
        await financeAuditRepository.create(
          createAuditEntry({
            tenantId,
            actorUserId: userId,
            entityType: 'transaction',
            entityId: created._id,
            action: 'created',
            changes: [
              { field: 'amountMinor', after: created.amountMinor },
              { field: 'currency', after: created.currency },
              { field: 'bookingDate', after: created.bookingDate },
              { field: 'accountId', after: String(created.accountId) },
            ],
          }),
          session,
        );
        return created;
      });
      return serializeTransaction(transaction);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const duplicate = await getReplay(tenantId, keyHash, requestHashValue);
        if (duplicate) return serializeTransaction(duplicate);
      }
      throw error;
    }
  },

  async reverse(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    assertAllowedKeys(req.body ?? {}, ['bookingDate', 'description']);
    const transactionId = requireObjectId(req.params?.transactionId);
    const original = await financeTransactionRepository.findByTenantAndId(
      tenantId,
      transactionId,
    );
    if (original?.mortgagePaymentId) {
      throw financeError(409, 'FINANCE_MORTGAGE_PAYMENT_LOCKED');
    }
    if (original?.investmentOperationId) {
      throw financeError(409, 'FINANCE_INVESTMENT_OPERATION_LOCKED');
    }
    if (!original) throw financeError(404, 'FINANCE_TRANSACTION_NOT_FOUND');
    const bookingDate = req.body?.bookingDate
      ? requireDateOnly(req.body.bookingDate, 'bookingDate')
      : new Date().toISOString().slice(0, 10);
    const description =
      req.body?.description === undefined
        ? 'Reversal'
        : requireText(req.body.description, { max: 500 });
    const normalized = { transactionId: String(transactionId), bookingDate, description };
    const keyHash = hashIdempotencyKey(
      req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'],
    );
    const requestHashValue = hashRequest(normalized);
    const replay = await getReplay(tenantId, keyHash, requestHashValue);
    if (replay) return { reversal: serializeTransaction(replay) };
    if (
      original.status !== 'booked' ||
      original.origin !== 'manual' ||
      original.transferId ||
      original.reversalOfTransactionId
    ) {
      throw financeError(409, 'FINANCE_TRANSACTION_NOT_REVERSIBLE');
    }

    try {
      return await runFinanceTransaction(async (session) => {
        const current = await financeTransactionRepository.findByTenantAndId(
          tenantId,
          transactionId,
          { session },
        );
        if (!current || current.status !== 'booked' || current.transferId) {
          throw financeError(409, 'FINANCE_TRANSACTION_NOT_REVERSIBLE');
        }
        if (current.mortgagePaymentId) {
          throw financeError(409, 'FINANCE_MORTGAGE_PAYMENT_LOCKED');
        }
        if (current.investmentOperationId) {
          throw financeError(409, 'FINANCE_INVESTMENT_OPERATION_LOCKED');
        }
        const ledgerAccount = await financeAccountRepository.bumpLedgerRevision(
          tenantId,
          current.accountId,
          { session, requireActive: false, updatedBy: userId },
        );
        if (!ledgerAccount) {
          throw financeError(404, 'FINANCE_ACCOUNT_NOT_FOUND');
        }
        const reversal = await financeTransactionRepository.create(
          makeReversalEntry({
            tenantId,
            userId,
            original: current,
            bookingDate,
            description,
            idempotencyKeyHash: keyHash,
            requestHash: requestHashValue,
          }),
          session,
        );
        current.status = 'reversed';
        current.reversedByTransactionId = reversal._id;
        current.updatedBy = userId;
        await current.save({ session });
        await financeAuditRepository.create(
          createAuditEntry({
            tenantId,
            actorUserId: userId,
            entityType: 'transaction',
            entityId: current._id,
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
        await financeAuditRepository.create(
          createAuditEntry({
            tenantId,
            actorUserId: userId,
            entityType: 'transaction',
            entityId: reversal._id,
            action: 'created',
            changes: [
              {
                field: 'reversalOfTransactionId',
                after: String(current._id),
              },
              { field: 'amountMinor', after: reversal.amountMinor },
            ],
          }),
          session,
        );
        return { reversal: serializeTransaction(reversal) };
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const duplicate = await getReplay(tenantId, keyHash, requestHashValue);
        if (duplicate) return { reversal: serializeTransaction(duplicate) };
      }
      throw error;
    }
  },

  async correct(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const transactionId = requireObjectId(req.params?.transactionId);
    const original = await financeTransactionRepository.findByTenantAndId(
      tenantId,
      transactionId,
    );
    if (original?.mortgagePaymentId) {
      throw financeError(409, 'FINANCE_MORTGAGE_PAYMENT_LOCKED');
    }
    if (original?.investmentOperationId) {
      throw financeError(409, 'FINANCE_INVESTMENT_OPERATION_LOCKED');
    }
    if (!original) throw financeError(404, 'FINANCE_TRANSACTION_NOT_FOUND');
    const input = parseManualInput(
      { ...req.body, accountId: String(original.accountId) },
      original.currency,
    );
    const categoryId = await validateCategory(
      tenantId,
      input.categoryId,
      input.kind,
      { allowArchived: true },
    );
    const normalized = {
      transactionId: String(transactionId),
      ...input,
      ...(categoryId ? { categoryId } : {}),
    };
    const keyHash = hashIdempotencyKey(
      req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'],
    );
    const requestHashValue = hashRequest(normalized);
    const replay = await getReplay(tenantId, keyHash, requestHashValue);
    if (replay) {
      const reversal =
        await financeTransactionRepository.findReversalForTransaction(
          tenantId,
          transactionId,
        );
      if (!reversal) throw financeError(500, 'FINANCE_CORRECTION_INCOMPLETE');
      return {
        reversal: serializeTransaction(reversal),
        corrected: serializeTransaction(replay),
      };
    }
    if (
      original.status !== 'booked' ||
      original.origin !== 'manual' ||
      original.transferId ||
      original.reversalOfTransactionId
    ) {
      throw financeError(409, 'FINANCE_TRANSACTION_NOT_CORRECTABLE');
    }
    const activeCategoryId = await validateCategory(
      tenantId,
      input.categoryId,
      input.kind,
    );

    try {
      return await runFinanceTransaction(async (session) => {
        const current = await financeTransactionRepository.findByTenantAndId(
          tenantId,
          transactionId,
          { session },
        );
        if (
          !current ||
          current.status !== 'booked' ||
          current.transferId ||
          current.mortgagePaymentId
          || current.investmentOperationId
        ) {
          throw financeError(409, 'FINANCE_TRANSACTION_NOT_CORRECTABLE');
        }
        const account = await financeAccountRepository.findByTenantAndId(
          tenantId,
          current.accountId,
          { session },
        );
        if (!account || account.status !== 'active') {
          throw financeError(409, 'FINANCE_ACCOUNT_NOT_ACTIVE');
        }
        const accountForLedger =
          await financeAccountRepository.bumpLedgerRevision(
            tenantId,
            current.accountId,
            { session, updatedBy: userId },
          );
        if (!accountForLedger) {
          throw financeError(409, 'FINANCE_ACCOUNT_NOT_ACTIVE');
        }
        const currentCategoryId = await validateCategory(
          tenantId,
          input.categoryId,
          input.kind,
          { session },
        );
        const reversal = await financeTransactionRepository.create(
          makeReversalEntry({
            tenantId,
            userId,
            original: current,
            bookingDate: input.bookingDate,
            description: `Reversal of ${current.description}`.slice(0, 500),
          }),
          session,
        );
        current.status = 'reversed';
        current.reversedByTransactionId = reversal._id;
        current.updatedBy = userId;
        await current.save({ session });

        const classified = input.categoryId
          ? {
              movement: {
                categoryId: currentCategoryId,
                categoryOrigin: 'manual',
              },
            }
          : await categorizeFinanceMovement(
              tenantId,
              {
                ...input,
                accountId: String(accountForLedger._id),
                origin: 'manual',
                cashflowKind: input.kind,
                cashflowMinor: Math.abs(input.amountMinor),
              },
              { session },
            );
        const corrected = await financeTransactionRepository.create(
          makeManualEntry({
            tenantId,
            userId,
            account: accountForLedger,
            input,
            categoryId:
              classified.movement.categoryId ??
              currentCategoryId ??
              activeCategoryId,
            categoryOrigin:
              classified.movement.categoryOrigin ??
              (currentCategoryId ? 'manual' : undefined),
            idempotencyKeyHash: keyHash,
            requestHash: requestHashValue,
            correctedFromTransactionId: current._id,
          }),
          session,
        );
        await financeAuditRepository.create(
          createAuditEntry({
            tenantId,
            actorUserId: userId,
            entityType: 'transaction',
            entityId: current._id,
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
        await financeAuditRepository.create(
          createAuditEntry({
            tenantId,
            actorUserId: userId,
            entityType: 'transaction',
            entityId: corrected._id,
            action: 'created',
            changes: [
              {
                field: 'correctedFromTransactionId',
                after: String(current._id),
              },
              { field: 'amountMinor', after: corrected.amountMinor },
            ],
          }),
          session,
        );
        return {
          reversal: serializeTransaction(reversal),
          corrected: serializeTransaction(corrected),
        };
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const duplicate = await getReplay(tenantId, keyHash, requestHashValue);
        if (duplicate) {
          const reversal =
            await financeTransactionRepository.findReversalForTransaction(
              tenantId,
              transactionId,
            );
          if (reversal) {
            return {
              reversal: serializeTransaction(reversal),
              corrected: serializeTransaction(duplicate),
            };
          }
        }
      }
      throw error;
    }
  },
};

export { serializeTransaction };
