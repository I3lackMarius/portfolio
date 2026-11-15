import { financeAuditRepository } from '../repositories/financeAuditRepository.js';
import { financePlanningRepository } from '../repositories/financePlanningRepository.js';
import { financeTransactionRepository } from '../repositories/financeTransactionRepository.js';
import { hashIdempotencyKey, hashRequest } from '../idempotency.js';
import {
  financeError,
  requireOwner,
  requireObjectId,
} from '../financeErrors.js';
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
  requirePositiveAmount,
  validatePlanningAccount,
} from './financePlanningHelpers.js';

const serializeContribution = (contribution) => ({
  id: String(contribution._id),
  amountMinor: contribution.amountMinor,
  currency: contribution.currency,
  date: contribution.contributionDate,
  ...(contribution.transactionId
    ? { transactionId: String(contribution.transactionId) }
    : {}),
  ...(contribution.note ? { note: contribution.note } : {}),
});

const safeNumber = (value) => {
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw financeError(422, 'FINANCE_TOTAL_OUT_OF_RANGE');
  }
  return Number(value);
};

const serializeGoal = (goal, contributions, asOf) => {
  const observedContributions = contributions.filter(
    ({ contributionDate }) => contributionDate <= asOf,
  );
  const total = observedContributions.reduce(
    (sum, contribution) => sum + BigInt(contribution.amountMinor),
    0n,
  );
  const target = BigInt(goal.targetMinor);
  const remaining = total >= target ? 0n : target - total;
  const totalMinor = safeNumber(total);
  const remainingMinor = safeNumber(remaining);
  const progressPercent = Number((total * 10000n) / target) / 100;
  let requiredMonthlyMinor = null;
  let projection = { status: 'unavailable', reason: 'target_date_not_set' };
  if (remaining === 0n) {
    projection = { status: 'reached' };
  } else if (goal.targetDate) {
    if (goal.targetDate <= asOf) {
      projection = { status: 'unavailable', reason: 'target_date_passed' };
    } else {
      const currentMonth = asOf.slice(0, 7).split('-').map(Number);
      const targetMonth = goal.targetDate.slice(0, 7).split('-').map(Number);
      const months = Math.max(
        1,
        (targetMonth[0] - currentMonth[0]) * 12 +
          targetMonth[1] -
          currentMonth[1],
      );
      requiredMonthlyMinor = safeNumber(
        (remaining + BigInt(months) - 1n) / BigInt(months),
      );
    }
  }

  const contributionMonths = new Set(
    observedContributions.map(({ contributionDate }) =>
      contributionDate.slice(0, 7),
    ),
  );
  if (remaining > 0n && contributionMonths.size >= 2) {
    const averageMonthly =
      total / BigInt(contributionMonths.size);
    if (averageMonthly > 0n) {
      const monthsToTarget = Number(
        (remaining + averageMonthly - 1n) / averageMonthly,
      );
      const currentDate = new Date(`${asOf}T00:00:00.000Z`);
      currentDate.setUTCDate(1);
      currentDate.setUTCMonth(currentDate.getUTCMonth() + monthsToTarget);
      const estimatedDate = new Date(
        Date.UTC(
          currentDate.getUTCFullYear(),
          currentDate.getUTCMonth() + 1,
          0,
        ),
      )
        .toISOString()
        .slice(0, 10);
      projection = {
        status: 'estimated',
        estimatedDate,
        basedOnContributionMonths: contributionMonths.size,
      };
    }
  }

  return {
    id: String(goal._id),
    name: goal.name,
    targetMinor: goal.targetMinor,
    currency: goal.currency,
    ...(goal.targetDate ? { targetDate: goal.targetDate } : {}),
    ...(goal.accountId ? { accountId: String(goal.accountId) } : {}),
    status: goal.status,
    accumulatedMinor: totalMinor,
    remainingMinor,
    progressPercent,
    requiredMonthlyMinor,
    projection,
    contributions: observedContributions.map(serializeContribution),
  };
};

const requireBody = (body, allowedKeys) => {
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => !allowedKeys.includes(key))
  ) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED');
  }
};

export const financeSavingsGoalService = {
  async list(req) {
    const { tenantId } = requestContext(req);
    const asOf = req.query?.asOf
      ? requirePlanningDate(req.query.asOf, 'asOf')
      : new Date().toISOString().slice(0, 10);
    const goals = await financePlanningRepository.listSavingsGoals(tenantId);
    const contributions =
      await financePlanningRepository.listSavingsContributions(
        tenantId,
        goals.map(({ _id }) => _id),
      );
    const byGoal = new Map(goals.map(({ _id }) => [String(_id), []]));
    for (const contribution of contributions) {
      byGoal.get(String(contribution.goalId))?.push(contribution);
    }
    return {
      asOf,
      goals: goals.map((goal) =>
        serializeGoal(goal, byGoal.get(String(goal._id)) ?? [], asOf),
      ),
    };
  },

  async create(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const body = req.body;
    requireBody(body, ['name', 'target', 'currency', 'targetDate', 'accountId']);
    const name = requireText(body.name, { max: 100 });
    const currency = requirePlanningCurrency(body.currency);
    const targetMinor = requirePositiveAmount(
      body.target,
      currency,
      'target',
    );
    const targetDate = body.targetDate
      ? requirePlanningDate(body.targetDate, 'targetDate')
      : undefined;
    const accountId = await validatePlanningAccount(
      tenantId,
      body.accountId,
      currency,
    );
    const input = {
      name,
      targetMinor,
      currency,
      ...(targetDate ? { targetDate } : {}),
      ...(accountId ? { accountId } : {}),
    };
    const keyHash = hashIdempotencyKey(
      req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'],
    );
    const requestHashValue = hashRequest(input);
    const existing =
      await financePlanningRepository.findSavingsGoalByIdempotencyKey(
        tenantId,
        keyHash,
      );
    if (existing) {
      if (existing.requestHash !== requestHashValue) {
        throw financeError(409, 'IDEMPOTENCY_KEY_REUSED');
      }
      return this.serializeCreated(existing, tenantId);
    }

    try {
      const goal = await runFinanceTransaction(async (session) => {
        const replay =
          await financePlanningRepository.findSavingsGoalByIdempotencyKey(
            tenantId,
            keyHash,
            { session },
          );
        if (replay) {
          if (replay.requestHash !== requestHashValue) {
            throw financeError(409, 'IDEMPOTENCY_KEY_REUSED');
          }
          return replay;
        }
        const created = await financePlanningRepository.createSavingsGoal(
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
            entityType: 'savingsGoal',
            entityId: created._id,
            action: 'created',
            changes: [
              { field: 'targetMinor', after: targetMinor },
              { field: 'currency', after: currency },
            ],
          }),
          session,
        );
        return created;
      });
      return this.serializeCreated(goal, tenantId);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const replay =
          await financePlanningRepository.findSavingsGoalByIdempotencyKey(
            tenantId,
            keyHash,
          );
        if (replay && replay.requestHash === requestHashValue) {
          return this.serializeCreated(replay, tenantId);
        }
      }
      throw error;
    }
  },

  async update(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const goalId = requireObjectId(req.params?.goalId);
    const body = req.body;
    const allowed = ['name', 'target', 'targetDate', 'status', 'accountId'];
    requireBody(body, allowed);
    if (Object.keys(body).length === 0) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED');
    }
    const goal = await financePlanningRepository.findSavingsGoalByTenantAndId(
      tenantId,
      goalId,
    );
    if (!goal) throw financeError(404, 'FINANCE_SAVINGS_GOAL_NOT_FOUND');
    const changes = [];
    if (Object.hasOwn(body, 'name')) {
      changes.push({ field: 'name', after: requireText(body.name, { max: 100 }) });
    }
    if (Object.hasOwn(body, 'target')) {
      changes.push({
        field: 'targetMinor',
        after: requirePositiveAmount(body.target, goal.currency, 'target'),
      });
    }
    if (Object.hasOwn(body, 'targetDate')) {
      changes.push({
        field: 'targetDate',
        after: body.targetDate
          ? requirePlanningDate(body.targetDate, 'targetDate')
          : undefined,
      });
    }
    if (Object.hasOwn(body, 'status')) {
      if (!['active', 'completed', 'archived'].includes(body.status)) {
        throw financeError(400, 'FINANCE_VALIDATION_FAILED');
      }
      if (body.status === 'completed') {
        const contributions =
          await financePlanningRepository.listSavingsContributions(
            tenantId,
            [goal._id],
          );
        const contributed = contributions.reduce(
          (sum, contribution) =>
            contribution.contributionDate <=
            new Date().toISOString().slice(0, 10)
              ? sum + BigInt(contribution.amountMinor)
              : sum,
          0n,
        );
        const nextTarget = BigInt(
          changes.find(({ field }) => field === 'targetMinor')?.after ??
            goal.targetMinor,
        );
        if (contributed < nextTarget) {
          throw financeError(400, 'FINANCE_SAVINGS_GOAL_NOT_REACHED');
        }
      }
      changes.push({ field: 'status', after: body.status });
    }
    if (Object.hasOwn(body, 'accountId')) {
      changes.push({
        field: 'accountId',
        after: await validatePlanningAccount(
          tenantId,
          body.accountId,
          goal.currency,
        ),
      });
    }
    if (
      !changes.some(
        ({ field, after }) =>
          JSON.stringify(goal[field]) !== JSON.stringify(after),
      )
    ) {
      return this.serializeCreated(goal, tenantId);
    }
    const updated = await runFinanceTransaction(async (session) => {
      const latest =
        await financePlanningRepository.findSavingsGoalByTenantAndId(
          tenantId,
          goalId,
          { session },
        );
      if (!latest) throw financeError(404, 'FINANCE_SAVINGS_GOAL_NOT_FOUND');
      if (latest.updatedAt.getTime() !== goal.updatedAt.getTime()) {
        throw financeError(409, 'FINANCE_SAVINGS_GOAL_CHANGED');
      }
      const auditChanges = [];
      for (const { field, after } of changes) {
        auditChanges.push({ field, before: latest[field], after });
        latest[field] = after;
      }
      latest.updatedBy = userId;
      const saved = await latest.save({ session });
      await financeAuditRepository.create(
        createAuditEntry({
          tenantId,
          actorUserId: userId,
          entityType: 'savingsGoal',
          entityId: goalId,
          action:
            body.status === 'archived'
              ? 'archived'
              : body.status === 'active'
                ? 'restored'
                : 'updated',
          changes: auditChanges,
        }),
        session,
      );
      return saved;
    });
    return this.serializeCreated(updated, tenantId);
  },

  async addContribution(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const goalId = requireObjectId(req.params?.goalId);
    const body = req.body;
    requireBody(body, ['amount', 'date', 'transactionId', 'note']);
    const goal = await financePlanningRepository.findSavingsGoalByTenantAndId(
      tenantId,
      goalId,
    );
    if (!goal || goal.status !== 'active') {
      throw financeError(404, 'FINANCE_SAVINGS_GOAL_NOT_FOUND');
    }
    const amountMinor = requirePositiveAmount(
      body.amount,
      goal.currency,
      'amount',
    );
    const contributionDate = requirePlanningDate(body.date, 'date');
    if (contributionDate > new Date().toISOString().slice(0, 10)) {
      throw financeError(400, 'FINANCE_SAVINGS_CONTRIBUTION_INVALID');
    }
    const note = body.note ? requireText(body.note, { max: 200 }) : undefined;
    let transaction;
    if (body.transactionId !== undefined) {
      const transactionId = requireObjectId(body.transactionId);
      transaction = await financeTransactionRepository.findByTenantAndId(
        tenantId,
        transactionId,
      );
      const isEligible =
        transaction?.status === 'booked' &&
        transaction.currency === goal.currency &&
        ((transaction.transferRole === 'destination' &&
          transaction.amountMinor > 0) ||
          (transaction.cashflowKind === 'income' &&
            transaction.amountMinor > 0));
      const availableMinor =
        transaction?.cashflowKind === 'income'
          ? transaction.cashflowMinor
          : transaction?.amountMinor;
      if (
        !isEligible ||
        amountMinor > availableMinor ||
        transaction.bookingDate !== contributionDate
      ) {
        throw financeError(400, 'FINANCE_SAVINGS_CONTRIBUTION_INVALID');
      }
    }
    const payload = {
      goalId: String(goalId),
      amountMinor,
      currency: goal.currency,
      contributionDate,
      ...(transaction ? { transactionId: String(transaction._id) } : {}),
      ...(note ? { note } : {}),
    };
    const keyHash = hashIdempotencyKey(
      req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'],
    );
    const requestHashValue = hashRequest(payload);
    const existing =
      await financePlanningRepository.findSavingsContributionByIdempotencyKey(
        tenantId,
        goalId,
        keyHash,
      );
    if (existing) {
      if (existing.requestHash !== requestHashValue) {
        throw financeError(409, 'IDEMPOTENCY_KEY_REUSED');
      }
      return serializeContribution(existing);
    }
    try {
      const contribution = await runFinanceTransaction(async (session) => {
        const replay =
          await financePlanningRepository.findSavingsContributionByIdempotencyKey(
            tenantId,
            goalId,
            keyHash,
            { session },
          );
        if (replay) {
          if (replay.requestHash !== requestHashValue) {
            throw financeError(409, 'IDEMPOTENCY_KEY_REUSED');
          }
          return replay;
        }
        const created =
          await financePlanningRepository.createSavingsContribution(
            {
              tenantId,
              goalId,
              amountMinor,
              currency: goal.currency,
              contributionDate,
              ...(transaction ? { transactionId: transaction._id } : {}),
              ...(note ? { note } : {}),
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
            entityType: 'savingsContribution',
            entityId: created._id,
            action: 'contributed',
            changes: [
              { field: 'amountMinor', after: amountMinor },
              ...(transaction
                ? [{ field: 'transactionId', after: String(transaction._id) }]
                : []),
            ],
          }),
          session,
        );
        return created;
      });
      return serializeContribution(contribution);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const replay =
          await financePlanningRepository.findSavingsContributionByIdempotencyKey(
            tenantId,
            goalId,
            keyHash,
          );
        if (replay && replay.requestHash === requestHashValue) {
          return serializeContribution(replay);
        }
        throw financeError(409, 'FINANCE_SAVINGS_CONTRIBUTION_ALREADY_LINKED');
      }
      throw error;
    }
  },

  async serializeCreated(goal, tenantId) {
    const contributions =
      await financePlanningRepository.listSavingsContributions(
        tenantId,
        [goal._id],
      );
    return serializeGoal(
      goal,
      contributions,
      new Date().toISOString().slice(0, 10),
    );
  },
};
