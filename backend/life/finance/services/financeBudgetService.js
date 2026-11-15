import { calculateBudgetUsage } from '../domain/budgetPlanning.js';
import { financeAuditRepository } from '../repositories/financeAuditRepository.js';
import { financePlanningRepository } from '../repositories/financePlanningRepository.js';
import { financeTransactionRepository } from '../repositories/financeTransactionRepository.js';
import { hashIdempotencyKey, hashRequest } from '../idempotency.js';
import { financeError, requireOwner, requireObjectId } from '../financeErrors.js';
import { runFinanceTransaction } from './transactionRunner.js';
import {
  createAuditEntry,
  isDuplicateKeyError,
  requestContext,
  requireText,
} from './serviceHelpers.js';
import {
  requirePlanningCurrency,
  requirePlanningDate,
  requirePlanningMonth,
  requirePositiveAmount,
  validatePlanningAccount,
  validatePlanningCategory,
} from './financePlanningHelpers.js';

const serializeBudget = (budget) => ({
  id: String(budget._id),
  name: budget.name,
  period: budget.periodStart.slice(0, 7),
  currency: budget.currency,
  plannedMinor: budget.plannedMinor,
  allocations: (budget.allocations ?? []).map((allocation) => ({
    categoryId: allocation.categoryId,
    plannedMinor: allocation.plannedMinor,
  })),
  ...(budget.accountId ? { accountId: String(budget.accountId) } : {}),
  status: budget.status,
  updatedAt: budget.updatedAt,
});

const parseAllocations = async (tenantId, allocations, currency, plannedMinor) => {
  if (!Array.isArray(allocations) || allocations.length > 100) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED', {
      field: 'allocations',
    });
  }
  const seen = new Set();
  let total = 0n;
  const normalized = [];
  for (const allocation of allocations) {
    if (
      !allocation ||
      typeof allocation !== 'object' ||
      Array.isArray(allocation) ||
      Object.keys(allocation).some(
        (key) => !['categoryId', 'amount'].includes(key),
      )
    ) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED', {
        field: 'allocations',
      });
    }
    const categoryId = await validatePlanningCategory(
      tenantId,
      allocation.categoryId,
      'expense',
    );
    if (seen.has(categoryId)) {
      throw financeError(400, 'FINANCE_BUDGET_CATEGORY_DUPLICATE');
    }
    seen.add(categoryId);
    const amountMinor = requirePositiveAmount(
      allocation.amount,
      currency,
      'allocations',
    );
    total += BigInt(amountMinor);
    normalized.push({ categoryId, plannedMinor: amountMinor });
  }
  if (total > BigInt(plannedMinor)) {
    throw financeError(400, 'FINANCE_BUDGET_ALLOCATIONS_EXCEED_TOTAL');
  }
  return normalized;
};

const parseBudgetInput = async (tenantId, body, allowedKeys) => {
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => !allowedKeys.includes(key))
  ) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED');
  }
  const name = requireText(body.name, { max: 80 });
  const period = requirePlanningMonth(body.period);
  const currency = requirePlanningCurrency(body.currency);
  const plannedMinor = requirePositiveAmount(
    body.amount,
    currency,
    'amount',
  );
  const allocations =
    body.allocations === undefined
      ? []
      : await parseAllocations(
          tenantId,
          body.allocations,
          currency,
          plannedMinor,
        );
  const accountId = await validatePlanningAccount(
    tenantId,
    body.accountId,
    currency,
  );
  return {
    name,
    periodStart: period.start,
    currency,
    plannedMinor,
    allocations,
    ...(accountId ? { accountId } : {}),
  };
};

const getMonthTransactions = async (tenantId, period, asOf) => {
  const throughDate =
    asOf < period.start
      ? null
      : asOf < period.end
        ? asOf
        : period.end;
  if (!throughDate) return [];
  const cursor = financeTransactionRepository.findCashflowByTenant(
    tenantId,
    { from: period.start, to: throughDate },
  );
  const transactions = [];
  try {
    for await (const transaction of cursor) transactions.push(transaction);
  } finally {
    await cursor.close();
  }
  return transactions;
};

export const financeBudgetService = {
  async list(req) {
    const { tenantId } = requestContext(req);
    const month =
      req.query?.month ?? new Date().toISOString().slice(0, 7);
    const period = requirePlanningMonth(month);
    const asOf = req.query?.asOf
      ? requirePlanningDate(req.query.asOf, 'asOf')
      : new Date().toISOString().slice(0, 10);
    const [budgets, transactions] = await Promise.all([
      financePlanningRepository.listBudgets(tenantId, period.start),
      getMonthTransactions(tenantId, period, asOf),
    ]);
    return {
      month: period.month,
      asOf,
      budgets: budgets.map((budget) => {
        const usage = calculateBudgetUsage({
          budget: {
            period: period.month,
            currency: budget.currency,
            plannedMinor: budget.plannedMinor,
          },
          transactions,
          asOf,
        });
        const actualByCategory = new Map(
          usage.categories.map(({ categoryId, spentMinor }) => [
            categoryId,
            spentMinor,
          ]),
        );
        return {
          ...serializeBudget(budget),
          usage: {
            ...usage,
            categorySpending: usage.categories,
            categories: budget.allocations.map((allocation) => {
              const spentMinor =
                actualByCategory.get(allocation.categoryId) ?? 0;
              return {
                categoryId: allocation.categoryId,
                plannedMinor: allocation.plannedMinor,
                spentMinor,
                remainingMinor: allocation.plannedMinor - spentMinor,
                overBudget: spentMinor > allocation.plannedMinor,
              };
            }),
          },
        };
      }),
    };
  },

  async create(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const input = await parseBudgetInput(
      tenantId,
      req.body,
      ['name', 'period', 'currency', 'amount', 'allocations', 'accountId'],
    );
    const keyHash = hashIdempotencyKey(
      req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'],
    );
    const requestHashValue = hashRequest(input);
    const existing =
      await financePlanningRepository.findBudgetByIdempotencyKey(
        tenantId,
        keyHash,
      );
    if (existing) {
      if (existing.requestHash !== requestHashValue) {
        throw financeError(409, 'IDEMPOTENCY_KEY_REUSED');
      }
      return serializeBudget(existing);
    }

    try {
      const budget = await runFinanceTransaction(async (session) => {
        const duplicate = await financePlanningRepository.findActiveBudget(
          tenantId,
          input.periodStart,
          input.currency,
          { session },
        );
        if (duplicate) throw financeError(409, 'FINANCE_BUDGET_ALREADY_EXISTS');
        const created = await financePlanningRepository.createBudget(
          {
            ...input,
            tenantId,
            status: 'active',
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
            entityType: 'budget',
            entityId: created._id,
            action: 'created',
            changes: [
              { field: 'period', after: input.periodStart.slice(0, 7) },
              { field: 'plannedMinor', after: input.plannedMinor },
            ],
          }),
          session,
        );
        return created;
      });
      return serializeBudget(budget);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const replay =
          await financePlanningRepository.findBudgetByIdempotencyKey(
            tenantId,
            keyHash,
          );
        if (replay) {
          if (replay.requestHash !== requestHashValue) {
            throw financeError(409, 'IDEMPOTENCY_KEY_REUSED');
          }
          return serializeBudget(replay);
        }
        throw financeError(409, 'FINANCE_BUDGET_ALREADY_EXISTS');
      }
      throw error;
    }
  },

  async update(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const budgetId = requireObjectId(req.params?.budgetId);
    const allowedKeys = ['name', 'amount', 'allocations', 'accountId', 'status'];
    const body = req.body;
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).length === 0 ||
      Object.keys(body).some((key) => !allowedKeys.includes(key))
    ) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED');
    }
    const current =
      await financePlanningRepository.findBudgetByTenantAndId(
        tenantId,
        budgetId,
      );
    if (!current) throw financeError(404, 'FINANCE_BUDGET_NOT_FOUND');
    const changes = [];
    if (Object.hasOwn(body, 'name')) {
      changes.push({
        field: 'name',
        before: current.name,
        after: requireText(body.name, { max: 80 }),
      });
    }
    if (Object.hasOwn(body, 'amount')) {
      const plannedMinor = requirePositiveAmount(
        body.amount,
        current.currency,
        'amount',
      );
      changes.push({
        field: 'plannedMinor',
        before: current.plannedMinor,
        after: plannedMinor,
      });
    }
    if (Object.hasOwn(body, 'allocations')) {
      changes.push({
        field: 'allocations',
        before: current.allocations,
        after: await parseAllocations(
          tenantId,
          body.allocations,
          current.currency,
          changes.find(({ field }) => field === 'plannedMinor')?.after ??
            current.plannedMinor,
        ),
      });
    }
    if (Object.hasOwn(body, 'accountId')) {
      changes.push({
        field: 'accountId',
        before: current.accountId,
        after: await validatePlanningAccount(
          tenantId,
          body.accountId,
          current.currency,
        ),
      });
    }
    if (Object.hasOwn(body, 'status')) {
      if (!['active', 'archived'].includes(body.status)) {
        throw financeError(400, 'FINANCE_VALIDATION_FAILED');
      }
      changes.push({
        field: 'status',
        before: current.status,
        after: body.status,
      });
    }
    if (
      !changes.some(
        ({ before, after }) => JSON.stringify(before) !== JSON.stringify(after),
      )
    ) {
      return serializeBudget(current);
    }
    try {
      const updated = await runFinanceTransaction(async (session) => {
        const latest =
          await financePlanningRepository.findBudgetByTenantAndId(
            tenantId,
            budgetId,
            { session },
          );
        if (!latest) throw financeError(404, 'FINANCE_BUDGET_NOT_FOUND');
        if (latest.updatedAt.getTime() !== current.updatedAt.getTime()) {
          throw financeError(409, 'FINANCE_BUDGET_CHANGED');
        }
        for (const { field, after } of changes) {
          if (field === 'plannedMinor') latest.plannedMinor = after;
          else if (field === 'allocations') latest.allocations = after;
          else if (field === 'accountId') latest.accountId = after;
          else latest[field] = after;
        }
        latest.updatedBy = userId;
        const saved = await latest.save({ session });
        await financeAuditRepository.create(
          createAuditEntry({
            tenantId,
            actorUserId: userId,
            entityType: 'budget',
            entityId: budgetId,
            action:
              body.status === 'archived'
                ? 'archived'
                : body.status === 'active'
                  ? 'restored'
                  : 'updated',
            changes: changes.map(({ field, before, after }) => ({
              field,
              before,
              after,
            })),
          }),
          session,
        );
        return saved;
      });
      return serializeBudget(updated);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw financeError(409, 'FINANCE_BUDGET_ALREADY_EXISTS');
      }
      throw error;
    }
  },

  async copy(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const budgetId = requireObjectId(req.params?.budgetId);
    const body = req.body;
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).length !== 1 ||
      !Object.hasOwn(body, 'period')
    ) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED');
    }
    const source =
      await financePlanningRepository.findBudgetByTenantAndId(
        tenantId,
        budgetId,
      );
    if (!source) throw financeError(404, 'FINANCE_BUDGET_NOT_FOUND');
    const target = requirePlanningMonth(body.period);
    const sourceMonth = requirePlanningMonth(source.periodStart.slice(0, 7));
    const nextMonth = new Date(
      `${sourceMonth.end}T00:00:00.000Z`,
    );
    nextMonth.setUTCDate(nextMonth.getUTCDate() + 1);
    if (nextMonth.toISOString().slice(0, 7) !== target.month) {
      throw financeError(400, 'FINANCE_BUDGET_COPY_MUST_TARGET_NEXT_MONTH');
    }
    const keyHash = hashIdempotencyKey(
      req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'],
    );
    const input = {
      sourceId: String(source._id),
      period: target.month,
    };
    const requestHashValue = hashRequest(input);
    const existing =
      await financePlanningRepository.findBudgetByIdempotencyKey(
        tenantId,
        keyHash,
      );
    if (existing) {
      if (existing.requestHash !== requestHashValue) {
        throw financeError(409, 'IDEMPOTENCY_KEY_REUSED');
      }
      return serializeBudget(existing);
    }
    try {
      const copied = await runFinanceTransaction(async (session) => {
        if (
          await financePlanningRepository.findActiveBudget(
            tenantId,
            target.start,
            source.currency,
            { session },
          )
        ) {
          throw financeError(409, 'FINANCE_BUDGET_ALREADY_EXISTS');
        }
        const created = await financePlanningRepository.createBudget(
          {
            tenantId,
            name: source.name,
            periodStart: target.start,
            currency: source.currency,
            plannedMinor: source.plannedMinor,
            allocations: source.allocations.map((allocation) => ({
              categoryId: allocation.categoryId,
              plannedMinor: allocation.plannedMinor,
            })),
            ...(source.accountId ? { accountId: source.accountId } : {}),
            status: 'active',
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
            entityType: 'budget',
            entityId: created._id,
            action: 'created',
            changes: [
              { field: 'copiedFrom', after: String(source._id) },
              { field: 'period', after: target.month },
            ],
          }),
          session,
        );
        return created;
      });
      return serializeBudget(copied);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const replay =
          await financePlanningRepository.findBudgetByIdempotencyKey(
            tenantId,
            keyHash,
          );
        if (replay) {
          if (replay.requestHash !== requestHashValue) {
            throw financeError(409, 'IDEMPOTENCY_KEY_REUSED');
          }
          return serializeBudget(replay);
        }
        throw financeError(409, 'FINANCE_BUDGET_ALREADY_EXISTS');
      }
      throw error;
    }
  },
};
