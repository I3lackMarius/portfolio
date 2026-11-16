import { parseDecimalMoney } from '../domain/money.js';
import { financeAccountRepository } from '../repositories/financeAccountRepository.js';
import { financeAuditRepository } from '../repositories/financeAuditRepository.js';
import { financeInvestmentRepository } from '../repositories/financeInvestmentRepository.js';
import {
  FinanceError,
  assertAllowedKeys,
  financeError,
  requireObjectId,
  requireOwner,
} from '../financeErrors.js';
import {
  assertSameIdempotentRequest,
  hashIdempotencyKey,
  hashRequest,
} from '../idempotency.js';
import { runFinanceTransaction } from './transactionRunner.js';
import {
  createAuditEntry,
  isDuplicateKeyError,
  replayOrConflict,
  requestContext,
  requireDateOnly,
  requireEnum,
  requireText,
} from './serviceHelpers.js';

const TYPES = ['checking', 'savings', 'payment_card', 'cash'];

const serializeAccount = (account) => ({
  id: String(account._id),
  name: account.name,
  type: account.type,
  currency: account.currency,
  status: account.status,
  origin: account.origin,
  ...(account.maskedReference
    ? { maskedReference: account.maskedReference }
    : {}),
  ...(account.openingBalanceMinor !== undefined
    ? {
        openingBalanceMinor: account.openingBalanceMinor,
        openingDate: account.openingDate,
      }
    : {}),
  createdAt: account.createdAt,
  updatedAt: account.updatedAt,
});

const getReplay = async (tenantId, keyHash, requestHashValue) => {
  const existing =
    await financeAccountRepository.findByTenantAndIdempotencyKey(
      tenantId,
      keyHash,
    );
  return replayOrConflict(existing, requestHashValue);
};

export const financeAccountService = {
  async list(req) {
    const { tenantId } = requestContext(req);
    const includeArchived = req.query?.includeArchived === 'true';
    const accounts = await financeAccountRepository.listByTenant(tenantId, {
      includeArchived,
    });
    return accounts.map(serializeAccount);
  },

  async get(req) {
    const { tenantId } = requestContext(req);
    const accountId = requireObjectId(req.params?.accountId);
    const account = await financeAccountRepository.findByTenantAndId(
      tenantId,
      accountId,
    );
    if (!account) throw financeError(404, 'FINANCE_ACCOUNT_NOT_FOUND');
    return serializeAccount(account);
  },

  async create(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    assertAllowedKeys(req.body, [
      'name',
      'type',
      'currency',
      'openingBalance',
      'openingDate',
    ]);

    const name = requireText(req.body.name, { max: 120 });
    const type = requireEnum(req.body.type, TYPES);
    const currency =
      typeof req.body.currency === 'string'
        ? req.body.currency.toUpperCase()
        : req.body.currency;
    const hasOpeningBalance = Object.hasOwn(req.body, 'openingBalance');
    const hasOpeningDate = Object.hasOwn(req.body, 'openingDate');
    if (hasOpeningBalance !== hasOpeningDate) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED');
    }

    const openingBalance = hasOpeningBalance
      ? parseDecimalMoney(req.body.openingBalance, currency)
      : undefined;
    const openingDate = hasOpeningDate
      ? requireDateOnly(req.body.openingDate, 'openingDate')
      : undefined;
    const normalized = {
      name,
      type,
      currency,
      ...(openingBalance
        ? {
            openingBalanceMinor: openingBalance.amountMinor,
            openingDate,
          }
        : {}),
    };
    const keyHash = hashIdempotencyKey(
      req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'],
    );
    const requestHashValue = hashRequest(normalized);

    const replay = await getReplay(tenantId, keyHash, requestHashValue);
    if (replay) return serializeAccount(replay);

    try {
      const account = await runFinanceTransaction(async (session) => {
        const existing =
          await financeAccountRepository.findByTenantAndIdempotencyKey(
            tenantId,
            keyHash,
            { session },
          );
        if (existing) {
          assertSameIdempotentRequest(existing, requestHashValue);
          return existing;
        }

        const created = await financeAccountRepository.create(
          {
            ...normalized,
            tenantId,
            status: 'active',
            origin: 'manual',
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
            entityType: 'account',
            entityId: created._id,
            action: 'created',
            changes: [
              { field: 'name', after: created.name },
              { field: 'type', after: created.type },
              { field: 'currency', after: created.currency },
              ...(openingBalance
                ? [
                    {
                      field: 'openingBalanceMinor',
                      after: openingBalance.amountMinor,
                    },
                    { field: 'openingDate', after: openingDate },
                  ]
                : []),
            ],
          }),
          session,
        );
        return created;
      });
      return serializeAccount(account);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const duplicate = await getReplay(tenantId, keyHash, requestHashValue);
        if (duplicate) return serializeAccount(duplicate);
      }
      if (error instanceof FinanceError) throw error;
      throw error;
    }
  },

  async update(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    assertAllowedKeys(req.body, ['name', 'status']);
    if (Object.keys(req.body).length === 0) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED');
    }
    const accountId = requireObjectId(req.params?.accountId);
    const account = await financeAccountRepository.findByTenantAndId(
      tenantId,
      accountId,
    );
    if (!account) throw financeError(404, 'FINANCE_ACCOUNT_NOT_FOUND');
    if (account.origin !== 'manual') {
      throw financeError(409, 'FINANCE_ACCOUNT_MANAGED_EXTERNALLY');
    }

    const update = { updatedBy: userId };
    const changes = [];
    if (Object.hasOwn(req.body, 'name')) {
      const name = requireText(req.body.name, { max: 120 });
      changes.push({ field: 'name', before: account.name, after: name });
      update.name = name;
    }
    if (Object.hasOwn(req.body, 'status')) {
      const status = requireEnum(req.body.status, ['active', 'archived']);
      if (status !== account.status) {
        update.status = status;
        update.archivedAt = status === 'archived' ? new Date() : null;
        update.archivedBy = status === 'archived' ? userId : null;
        changes.push({ field: 'status', before: account.status, after: status });
      }
    }
    if (changes.length === 0) return serializeAccount(account);

    const updated = await runFinanceTransaction(async (session) => {
      const current = await financeAccountRepository.findByTenantAndId(
        tenantId,
        accountId,
        { session },
      );
      if (!current) throw financeError(404, 'FINANCE_ACCOUNT_NOT_FOUND');
      if (
        update.status === 'archived' &&
        (await financeInvestmentRepository.findPortfolioByCashAccountId(
          tenantId,
          accountId,
          { session },
        ))
      ) {
        throw financeError(409, 'FINANCE_INVESTMENT_CASH_ACCOUNT_LOCKED');
      }
      if (current.updatedAt.getTime() !== account.updatedAt.getTime()) {
        throw financeError(409, 'FINANCE_ACCOUNT_CHANGED');
      }
      const saved = await financeAccountRepository.updateByTenant(
        tenantId,
        accountId,
        update,
        { session },
      );
      await financeAuditRepository.create(
        createAuditEntry({
          tenantId,
          actorUserId: userId,
          entityType: 'account',
          entityId: accountId,
          action:
            update.status === 'archived'
              ? 'archived'
              : update.status === 'active'
                ? 'restored'
                : 'updated',
          changes,
        }),
        session,
      );
      return saved;
    });
    return serializeAccount(updated);
  },
};
