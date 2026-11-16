import mongoose from 'mongoose';
import FinanceBudget from '../models/financeBudgetSchema.js';
import FinanceRecurringOccurrence from '../models/financeRecurringOccurrenceSchema.js';
import FinanceRecurringPlan from '../models/financeRecurringPlanSchema.js';
import FinanceSavingsContribution from '../models/financeSavingsContributionSchema.js';
import FinanceSavingsGoal from '../models/financeSavingsGoalSchema.js';
import { requireTenantId } from '../financeErrors.js';

const withSession = (query, session) =>
  session ? query.session(session) : query;

const validId = (value) => mongoose.isValidObjectId(value);

export const financePlanningRepository = {
  listBudgets(tenantId, periodStart) {
    const tenant = requireTenantId(tenantId);
    return FinanceBudget.find({
      tenantId: tenant,
      ...(periodStart ? { periodStart } : {}),
    })
      .sort({ periodStart: -1, currency: 1, _id: 1 })
      .lean();
  },

  listBudgetsInRange(tenantId, from, to) {
    const tenant = requireTenantId(tenantId);
    return FinanceBudget.find({
      tenantId: tenant,
      periodStart: { $gte: from, $lte: to },
      status: 'active',
    })
      .sort({ periodStart: 1, currency: 1, _id: 1 })
      .lean();
  },

  findBudgetByTenantAndId(tenantId, budgetId, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    if (!validId(budgetId)) return Promise.resolve(null);
    return withSession(
      FinanceBudget.findOne({ tenantId: tenant, _id: budgetId }),
      session,
    );
  },

  findBudgetByIdempotencyKey(tenantId, keyHash, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceBudget.findOne({ tenantId: tenant, idempotencyKeyHash: keyHash }),
      session,
    );
  },

  findActiveBudget(tenantId, periodStart, currency, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceBudget.findOne({
        tenantId: tenant,
        periodStart,
        currency,
        status: 'active',
      }),
      session,
    );
  },

  createBudget(data, session) {
    requireTenantId(data.tenantId);
    return FinanceBudget.create([data], { session }).then(([budget]) => budget);
  },

  listRecurringPlans(tenantId, { includeArchived = false } = {}) {
    const tenant = requireTenantId(tenantId);
    return FinanceRecurringPlan.find({
      tenantId: tenant,
      ...(includeArchived ? {} : { status: { $ne: 'archived' } }),
    })
      .sort({ startDate: 1, _id: 1 })
      .lean();
  },

  findRecurringPlanByTenantAndId(tenantId, planId, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    if (!validId(planId)) return Promise.resolve(null);
    return withSession(
      FinanceRecurringPlan.findOne({ tenantId: tenant, _id: planId }),
      session,
    );
  },

  findRecurringPlanByIdempotencyKey(tenantId, keyHash, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceRecurringPlan.findOne({ tenantId: tenant, idempotencyKeyHash: keyHash }),
      session,
    );
  },

  createRecurringPlan(data, session) {
    requireTenantId(data.tenantId);
    return FinanceRecurringPlan.create([data], { session }).then(([plan]) => plan);
  },

  listRecurringOccurrences(tenantId, planIds, from, to) {
    const tenant = requireTenantId(tenantId);
    if (!Array.isArray(planIds) || planIds.some((id) => !validId(id))) {
      return Promise.resolve([]);
    }
    if (planIds.length === 0) return Promise.resolve([]);
    return FinanceRecurringOccurrence.find({
      tenantId: tenant,
      planId: { $in: planIds },
      occurrenceDate: { $gte: from, $lte: to },
    })
      .sort({ occurrenceDate: 1 })
      .lean();
  },

  findRecurringOccurrence(tenantId, planId, occurrenceDate, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    if (!validId(planId)) return Promise.resolve(null);
    return withSession(
      FinanceRecurringOccurrence.findOne({
        tenantId: tenant,
        planId,
        occurrenceDate,
      }),
      session,
    );
  },

  findOccurrenceByIdempotencyKey(tenantId, keyHash, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceRecurringOccurrence.findOne({
        tenantId: tenant,
        idempotencyKeyHash: keyHash,
      }),
      session,
    );
  },

  createRecurringOccurrence(data, session) {
    requireTenantId(data.tenantId);
    return FinanceRecurringOccurrence.create([data], { session }).then(
      ([occurrence]) => occurrence,
    );
  },

  saveRecurringOccurrence(occurrence, session) {
    return occurrence.save(session ? { session } : undefined);
  },

  listSavingsGoals(tenantId) {
    const tenant = requireTenantId(tenantId);
    return FinanceSavingsGoal.find({ tenantId: tenant })
      .sort({ status: 1, targetDate: 1, _id: 1 })
      .lean();
  },

  findSavingsGoalByTenantAndId(tenantId, goalId, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    if (!validId(goalId)) return Promise.resolve(null);
    return withSession(
      FinanceSavingsGoal.findOne({ tenantId: tenant, _id: goalId }),
      session,
    );
  },

  findSavingsGoalByIdempotencyKey(tenantId, keyHash, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceSavingsGoal.findOne({ tenantId: tenant, idempotencyKeyHash: keyHash }),
      session,
    );
  },

  createSavingsGoal(data, session) {
    requireTenantId(data.tenantId);
    return FinanceSavingsGoal.create([data], { session }).then(([goal]) => goal);
  },

  listSavingsContributions(tenantId, goalIds = []) {
    const tenant = requireTenantId(tenantId);
    if (!Array.isArray(goalIds) || goalIds.some((id) => !validId(id))) {
      return Promise.resolve([]);
    }
    if (goalIds.length === 0) return Promise.resolve([]);
    return FinanceSavingsContribution.find({
      tenantId: tenant,
      goalId: { $in: goalIds },
    })
      .sort({ contributionDate: -1, _id: -1 })
      .lean();
  },

  findSavingsContributionByIdempotencyKey(
    tenantId,
    goalId,
    keyHash,
    { session } = {},
  ) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceSavingsContribution.findOne({
        tenantId: tenant,
        goalId,
        idempotencyKeyHash: keyHash,
      }),
      session,
    );
  },

  createSavingsContribution(data, session) {
    requireTenantId(data.tenantId);
    return FinanceSavingsContribution.create([data], { session }).then(
      ([contribution]) => contribution,
    );
  },
};
