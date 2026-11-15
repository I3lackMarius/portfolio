import { listRecurringDates, parseFinanceMonth } from '../domain/budgetPlanning.js';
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
  requirePlanningEnum,
  requirePositiveAmount,
  validatePlanningAccount,
  validatePlanningCategory,
} from './financePlanningHelpers.js';

const serializePlan = (plan) => ({
  id: String(plan._id),
  name: plan.name,
  kind: plan.kind,
  amountMinor: plan.amountMinor,
  currency: plan.currency,
  frequency: plan.frequency,
  startDate: plan.startDate,
  ...(plan.endDate ? { endDate: plan.endDate } : {}),
  ...(plan.categoryId ? { categoryId: plan.categoryId } : {}),
  ...(plan.accountId ? { accountId: String(plan.accountId) } : {}),
  status: plan.status,
});

const serializeOccurrence = (occurrence) => ({
  id: occurrence._id ? String(occurrence._id) : undefined,
  date: occurrence.occurrenceDate,
  status: occurrence.status,
  ...(occurrence.transactionId
    ? { transactionId: String(occurrence.transactionId) }
    : {}),
  ...(occurrence.note ? { note: occurrence.note } : {}),
});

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

const parsePlan = async (tenantId, body, allowedKeys) => {
  requireBody(body, allowedKeys);
  const name = requireText(body.name, { max: 100 });
  const kind = requirePlanningEnum(body.kind, [
    'income',
    'expense',
    'savings',
    'investment',
  ]);
  const currency = requirePlanningCurrency(body.currency);
  const amountMinor = requirePositiveAmount(
    body.amount,
    currency,
    'amount',
  );
  const frequency = requirePlanningEnum(body.frequency, [
    'weekly',
    'monthly',
    'quarterly',
    'yearly',
  ]);
  const startDate = requirePlanningDate(body.startDate, 'startDate');
  const endDate = body.endDate
    ? requirePlanningDate(body.endDate, 'endDate')
    : undefined;
  if (endDate && endDate < startDate) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED', {
      field: 'endDate',
    });
  }
  const categoryId =
    kind === 'income' || kind === 'expense'
      ? await validatePlanningCategory(
          tenantId,
          body.categoryId,
          kind,
        )
      : undefined;
  const accountId = await validatePlanningAccount(
    tenantId,
    body.accountId,
    currency,
  );
  return {
    name,
    kind,
    amountMinor,
    currency,
    frequency,
    startDate,
    ...(endDate ? { endDate } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(accountId ? { accountId } : {}),
  };
};

const getOccurrencesForPlan = (plan, from, to) => {
  if (plan.status !== 'active') return [];
  return listRecurringDates({
    startDate: plan.startDate,
    endDate: plan.endDate,
    frequency: plan.frequency,
    from,
    to,
  });
};

const sameRequest = (existing, requestHashValue) => {
  if (existing.requestHash !== requestHashValue) {
    throw financeError(409, 'IDEMPOTENCY_KEY_REUSED');
  }
  return existing;
};

export const financeRecurringService = {
  async list(req) {
    const { tenantId } = requestContext(req);
    const month = req.query?.month ?? new Date().toISOString().slice(0, 7);
    let period;
    try {
      period = parseFinanceMonth(month);
    } catch {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED', {
        field: 'month',
      });
    }
    const asOf = req.query?.asOf
      ? requirePlanningDate(req.query.asOf, 'asOf')
      : new Date().toISOString().slice(0, 10);
    const plans = await financePlanningRepository.listRecurringPlans(
      tenantId,
      { includeArchived: true },
    );
    const savedOccurrences =
      await financePlanningRepository.listRecurringOccurrences(
        tenantId,
        plans.map(({ _id }) => _id),
        period.start,
        period.end,
      );
    const savedByPlanDate = new Map(
      savedOccurrences.map((occurrence) => [
        `${occurrence.planId}:${occurrence.occurrenceDate}`,
        occurrence,
      ]),
    );
    const occurrences = plans.flatMap((plan) =>
      getOccurrencesForPlan(plan, period.start, period.end).map((date) => {
        const saved = savedByPlanDate.get(`${plan._id}:${date}`);
        return {
          ...serializeOccurrence(
            saved ?? {
              occurrenceDate: date,
              status: date < asOf ? 'late' : 'expected',
            },
          ),
          planId: String(plan._id),
          planName: plan.name,
          kind: plan.kind,
          amountMinor: plan.amountMinor,
          currency: plan.currency,
        };
      }),
    );
    return {
      month: period.month,
      plans: plans.map(serializePlan),
      occurrences: occurrences.sort((left, right) =>
        left.date.localeCompare(right.date),
      ),
    };
  },

  async create(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const input = await parsePlan(
      tenantId,
      req.body,
      [
        'name',
        'kind',
        'amount',
        'currency',
        'frequency',
        'startDate',
        'endDate',
        'categoryId',
        'accountId',
      ],
    );
    const keyHash = hashIdempotencyKey(
      req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'],
    );
    const requestHashValue = hashRequest(input);
    const existing =
      await financePlanningRepository.findRecurringPlanByIdempotencyKey(
        tenantId,
        keyHash,
      );
    if (existing) return serializePlan(sameRequest(existing, requestHashValue));

    try {
      const plan = await runFinanceTransaction(async (session) => {
        const replay =
          await financePlanningRepository.findRecurringPlanByIdempotencyKey(
            tenantId,
            keyHash,
            { session },
          );
        if (replay) return sameRequest(replay, requestHashValue);
        const created =
          await financePlanningRepository.createRecurringPlan(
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
            entityType: 'recurringPlan',
            entityId: created._id,
            action: 'created',
            changes: [
              { field: 'kind', after: created.kind },
              { field: 'amountMinor', after: created.amountMinor },
            ],
          }),
          session,
        );
        return created;
      });
      return serializePlan(plan);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const replay =
          await financePlanningRepository.findRecurringPlanByIdempotencyKey(
            tenantId,
            keyHash,
          );
        if (replay) return serializePlan(sameRequest(replay, requestHashValue));
      }
      throw error;
    }
  },

  async update(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const planId = requireObjectId(req.params?.planId);
    const body = req.body;
    const allowed = [
      'name',
      'amount',
      'frequency',
      'startDate',
      'endDate',
      'categoryId',
      'accountId',
      'status',
    ];
    requireBody(body, allowed);
    if (Object.keys(body).length === 0) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED');
    }
    const plan =
      await financePlanningRepository.findRecurringPlanByTenantAndId(
        tenantId,
        planId,
      );
    if (!plan) throw financeError(404, 'FINANCE_RECURRING_PLAN_NOT_FOUND');
    const changes = [];
    if (Object.hasOwn(body, 'name')) {
      changes.push({ field: 'name', after: requireText(body.name, { max: 100 }) });
    }
    if (Object.hasOwn(body, 'amount')) {
      changes.push({
        field: 'amountMinor',
        after: requirePositiveAmount(body.amount, plan.currency, 'amount'),
      });
    }
    if (Object.hasOwn(body, 'frequency')) {
      changes.push({
        field: 'frequency',
        after: requirePlanningEnum(body.frequency, [
          'weekly',
          'monthly',
          'quarterly',
          'yearly',
        ]),
      });
    }
    if (Object.hasOwn(body, 'startDate')) {
      changes.push({
        field: 'startDate',
        after: requirePlanningDate(body.startDate, 'startDate'),
      });
    }
    if (Object.hasOwn(body, 'endDate')) {
      changes.push({
        field: 'endDate',
        after: body.endDate
          ? requirePlanningDate(body.endDate, 'endDate')
          : undefined,
      });
    }
    const nextStart =
      changes.find(({ field }) => field === 'startDate')?.after ??
      plan.startDate;
    const nextEnd = Object.hasOwn(body, 'endDate')
      ? changes.find(({ field }) => field === 'endDate').after
      : plan.endDate;
    if (nextEnd && nextEnd < nextStart) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED', {
        field: 'endDate',
      });
    }
    if (Object.hasOwn(body, 'categoryId')) {
      if (!['income', 'expense'].includes(plan.kind)) {
        throw financeError(400, 'FINANCE_VALIDATION_FAILED', {
          field: 'categoryId',
        });
      }
      changes.push({
        field: 'categoryId',
        after: await validatePlanningCategory(
          tenantId,
          body.categoryId,
          plan.kind,
        ),
      });
    }
    if (Object.hasOwn(body, 'accountId')) {
      changes.push({
        field: 'accountId',
        after: await validatePlanningAccount(
          tenantId,
          body.accountId,
          plan.currency,
        ),
      });
    }
    if (Object.hasOwn(body, 'status')) {
      changes.push({
        field: 'status',
        after: requirePlanningEnum(body.status, [
          'active',
          'paused',
          'archived',
        ]),
      });
    }
    if (
      !changes.some(
        ({ field, after }) => JSON.stringify(plan[field]) !== JSON.stringify(after),
      )
    ) {
      return serializePlan(plan);
    }
    const updated = await runFinanceTransaction(async (session) => {
      const latest =
        await financePlanningRepository.findRecurringPlanByTenantAndId(
          tenantId,
          planId,
          { session },
        );
      if (!latest) throw financeError(404, 'FINANCE_RECURRING_PLAN_NOT_FOUND');
      if (latest.updatedAt.getTime() !== plan.updatedAt.getTime()) {
        throw financeError(409, 'FINANCE_RECURRING_PLAN_CHANGED');
      }
      const auditChanges = [];
      for (const { field, after } of changes) {
        const before = latest[field];
        latest[field] = after;
        auditChanges.push({ field, before, after });
      }
      latest.updatedBy = userId;
      const saved = await latest.save({ session });
      await financeAuditRepository.create(
        createAuditEntry({
          tenantId,
          actorUserId: userId,
          entityType: 'recurringPlan',
          entityId: planId,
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
    return serializePlan(updated);
  },

  async recordOccurrence(req) {
    return this.setOccurrence(req, 'recorded');
  },

  async skipOccurrence(req) {
    return this.setOccurrence(req, 'skipped');
  },

  async setOccurrence(req, status) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const planId = requireObjectId(req.params?.planId);
    const occurrenceDate = requirePlanningDate(
      req.params?.occurrenceDate,
      'occurrenceDate',
    );
    const body = req.body ?? {};
    const allowed = status === 'recorded' ? ['transactionId'] : ['note'];
    requireBody(body, allowed);
    const plan =
      await financePlanningRepository.findRecurringPlanByTenantAndId(
        tenantId,
        planId,
      );
    if (!plan || plan.status !== 'active') {
      throw financeError(404, 'FINANCE_RECURRING_PLAN_NOT_FOUND');
    }
    if (
      !getOccurrencesForPlan(plan, occurrenceDate, occurrenceDate).includes(
        occurrenceDate,
      )
    ) {
      throw financeError(400, 'FINANCE_RECURRING_OCCURRENCE_INVALID');
    }
    let transaction;
    if (status === 'recorded') {
      const transactionId = requireObjectId(body.transactionId);
      transaction = await financeTransactionRepository.findByTenantAndId(
        tenantId,
        transactionId,
      );
      const typeMatches =
        plan.kind === 'income' || plan.kind === 'expense'
          ? transaction?.cashflowKind === plan.kind
          : transaction?.transferRole === 'destination' &&
            transaction.amountMinor > 0;
      if (
        !transaction ||
        transaction.status !== 'booked' ||
        transaction.currency !== plan.currency ||
        transaction.bookingDate !== occurrenceDate ||
        !typeMatches
      ) {
        throw financeError(400, 'FINANCE_RECURRING_TRANSACTION_INVALID');
      }
    }
    const payload = {
      planId: String(planId),
      occurrenceDate,
      status,
      ...(transaction ? { transactionId: String(transaction._id) } : {}),
      ...(body.note ? { note: requireText(body.note, { max: 200 }) } : {}),
    };
    const keyHash = hashIdempotencyKey(
      req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'],
    );
    const requestHashValue = hashRequest(payload);
    const savedByKey =
      await financePlanningRepository.findOccurrenceByIdempotencyKey(
        tenantId,
        keyHash,
      );
    if (savedByKey) {
      return serializeOccurrence(sameRequest(savedByKey, requestHashValue));
    }
    try {
      const { occurrence } = await runFinanceTransaction(
        async (session) => {
          const current =
            await financePlanningRepository.findRecurringOccurrence(
              tenantId,
              planId,
              occurrenceDate,
              { session },
            );
          if (current) {
            if (
              current.status === status &&
              String(current.transactionId ?? '') ===
                String(transaction?._id ?? '') &&
              (current.note ?? '') === (payload.note ?? '')
            ) {
              return { occurrence: current };
            }
            if (!(current.status === 'skipped' && status === 'recorded')) {
              throw financeError(409, 'FINANCE_RECURRING_OCCURRENCE_CHANGED');
            }
            current.status = status;
            current.transactionId = transaction?._id;
            current.note = payload.note;
            current.updatedBy = userId;
            current.idempotencyKeyHash = keyHash;
            current.requestHash = requestHashValue;
            await current.save({ session });
            await financeAuditRepository.create(
              createAuditEntry({
                tenantId,
                actorUserId: userId,
                entityType: 'recurringOccurrence',
                entityId: current._id,
                action: 'updated',
                changes: [
                  { field: 'status', before: 'skipped', after: status },
                  { field: 'transactionId', after: String(transaction._id) },
                ],
              }),
              session,
            );
            return { occurrence: current };
          }

          const newOccurrence =
            await financePlanningRepository.createRecurringOccurrence(
              {
                tenantId,
                planId,
                occurrenceDate,
                status,
                ...(transaction ? { transactionId: transaction._id } : {}),
                ...(payload.note ? { note: payload.note } : {}),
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
              entityType: 'recurringOccurrence',
              entityId: newOccurrence._id,
              action: 'created',
              changes: [
                { field: 'status', after: status },
                ...(transaction
                  ? [{ field: 'transactionId', after: String(transaction._id) }]
                  : []),
              ],
            }),
            session,
          );
          return { occurrence: newOccurrence };
        },
      );
      return serializeOccurrence(occurrence);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw financeError(409, 'FINANCE_RECURRING_OCCURRENCE_CHANGED');
      }
      throw error;
    }
  },
};
