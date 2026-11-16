import { FINANCE_DEFAULT_CATEGORIES } from '../domain/categories.js';
import {
  calculateBudgetUsageFromTotals,
} from '../domain/budgetPlanning.js';
import { createMonthlyCashflowAccumulator } from '../domain/cashflow.js';
import { assertCurrencyCode } from '../domain/money.js';
import { financeAccountRepository } from '../repositories/financeAccountRepository.js';
import { financeCategoryRepository } from '../repositories/financeCategoryRepository.js';
import { financePlanningRepository } from '../repositories/financePlanningRepository.js';
import { financeTransactionRepository } from '../repositories/financeTransactionRepository.js';
import { financeError, requireObjectId } from '../financeErrors.js';
import { requestContext } from '../services/serviceHelpers.js';
import {
  calculateFinanceProjection,
  getPreviousComparisonPeriod,
  listMonthsInPeriod,
  makeAnalyticsKpi,
  parseAnalyticsPeriod,
  serializeAnalyticsCsv,
} from './domain/analytics.js';
import { financeSummaryService } from '../services/financeSummaryService.js';
import { financeNetWorthService } from '../services/financeNetWorthService.js';
import { financeInvestmentService } from '../services/financeInvestmentService.js';
import { financeSavingsGoalService } from '../services/financeSavingsGoalService.js';
import { financeRecurringService } from '../services/financeRecurringService.js';

const today = () => new Date().toISOString().slice(0, 10);
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

const safeSum = (values) => {
  const total = values.reduce((sum, value) => sum + BigInt(value), 0n);
  if (total > MAX_SAFE_BIGINT || total < -MAX_SAFE_BIGINT) {
    throw financeError(422, 'FINANCE_TOTAL_OUT_OF_RANGE');
  }
  return Number(total);
};

const rethrowAnalyticsValidationError = (error, field) => {
  if (!(error instanceof TypeError || error instanceof RangeError)) {
    throw error;
  }
  throw financeError(400, 'FINANCE_VALIDATION_FAILED', { field });
};

const dateMonthEnd = (month) => {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10);
};

const createRangeAccumulators = (range) =>
  new Map(
    listMonthsInPeriod(range).map((month) => {
      const monthStart = `${month}-01`;
      const monthEnd = dateMonthEnd(month);
      const from = range.from > monthStart ? range.from : monthStart;
      const to = range.to < monthEnd ? range.to : monthEnd;
      return [
        month,
        createMonthlyCashflowAccumulator({
          month,
          asOf: to,
          from,
          to,
        }),
      ];
    }),
  );

const collectRange = async (tenantId, range, filters) => {
  const comparison = getPreviousComparisonPeriod(range);
  const currentAccumulators = createRangeAccumulators(range);
  const comparisonAccumulators = createRangeAccumulators(comparison);
  const budgetAccumulators = new Map(
    listMonthsInPeriod(range).map((month) => [
      month,
      createMonthlyCashflowAccumulator({
        month,
        asOf: range.to < dateMonthEnd(month) ? range.to : dateMonthEnd(month),
      }),
    ]),
  );
  const cursor = financeTransactionRepository.findLedgerActivityByTenant(
    tenantId,
    {
      from: `${listMonthsInPeriod({
        from: comparison.from < range.from ? comparison.from : range.from,
        to: range.to,
      })[0]}-01`,
      to: range.to,
      ...(filters.accountId ? { accountId: filters.accountId } : {}),
    },
  );
  const allAccumulators = [
    ...currentAccumulators.values(),
    ...comparisonAccumulators.values(),
    ...budgetAccumulators.values(),
  ];
  try {
    for await (const transaction of cursor) {
      if (
        (filters.categoryId && transaction.categoryId !== filters.categoryId) ||
        (filters.currency && transaction.currency !== filters.currency) ||
        (filters.kind === 'income' && transaction.cashflowKind !== 'income') ||
        (filters.kind === 'expense' && transaction.cashflowKind !== 'expense') ||
        (filters.kind === 'transfer' && !transaction.transferRole)
      ) {
        continue;
      }
      for (const accumulator of allAccumulators) accumulator.add(transaction);
    }
  } finally {
    await cursor.close();
  }

  const finish = (accumulators) =>
    [...accumulators.entries()].flatMap(([month, accumulator]) =>
      accumulator.finish().map((entry) => ({ month, ...entry })),
    );
  return {
    comparison,
    current: finish(currentAccumulators),
    previous: finish(comparisonAccumulators),
    budgetActuals: finish(budgetAccumulators),
  };
};

const parseFilters = async (req, tenantId) => {
  const query = req.query ?? {};
  const filters = {};
  if (query.accountId) {
    const accountId = requireObjectId(query.accountId);
    const account = await financeAccountRepository.findByTenantAndId(
      tenantId,
      accountId,
    );
    if (!account) throw financeError(404, 'FINANCE_ACCOUNT_NOT_FOUND');
    filters.accountId = accountId;
  }
  if (query.categoryId) {
    const categoryId = String(query.categoryId);
    const isDefault = FINANCE_DEFAULT_CATEGORIES.some(
      ({ id }) => id === categoryId,
    );
    const category = isDefault
      ? true
      : await financeCategoryRepository.findByTenantAndId(
          tenantId,
          categoryId,
        );
    if (!category) throw financeError(404, 'FINANCE_CATEGORY_NOT_FOUND');
    filters.categoryId = categoryId;
  }
  if (query.currency) {
    try {
      filters.currency = assertCurrencyCode(query.currency);
    } catch (error) {
      rethrowAnalyticsValidationError(error, 'currency');
    }
  }
  if (query.kind) {
    if (!['income', 'expense', 'transfer'].includes(query.kind)) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED', { field: 'kind' });
    }
    filters.kind = query.kind;
  }
  return filters;
};

const getAnalyticsContext = async (req) => {
  const { tenantId } = requestContext(req);
  const query = req.query ?? {};
  const asOf = query.asOf
    ? query.asOf
    : today();
  let period;
  try {
    period = parseAnalyticsPeriod({
      period: query.period ?? 'current_month',
      from: query.from,
      to: query.to,
      asOf,
    });
  } catch (error) {
    rethrowAnalyticsValidationError(error, 'period');
  }
  const filters = await parseFilters(req, tenantId);
  const ledger = await collectRange(tenantId, period, filters);
  return { tenantId, period, filters, ledger };
};

const mapCurrencies = (rows) =>
  new Map(rows.map((row) => [row.currency, row]));

const aggregateBudgetUsage = async (
  tenantId,
  period,
  budgetActuals,
  asOf,
) => {
  const firstMonth = `${period.from.slice(0, 7)}-01`;
  const budgets = await financePlanningRepository.listBudgetsInRange(
    tenantId,
    firstMonth,
    `${period.to.slice(0, 7)}-01`,
  );
  const actualByMonth = new Map(
    budgetActuals.map((row) => [`${row.month}:${row.currency}`, row]),
  );
  return budgets.map((budget) => {
    const month = budget.periodStart.slice(0, 7);
    const actual = actualByMonth.get(`${month}:${budget.currency}`);
    const usage = calculateBudgetUsageFromTotals({
      budget: {
        period: month,
        currency: budget.currency,
        plannedMinor: budget.plannedMinor,
      },
      asOf: asOf < dateMonthEnd(month) ? asOf : dateMonthEnd(month),
      spentMinor: actual?.actual.expenseMinor ?? 0,
      categories: (actual?.actual.categories ?? []).map(
        ({ categoryId, amountMinor }) => ({ categoryId, amountMinor }),
      ),
    });
    return {
      id: String(budget._id),
      name: budget.name,
      status: budget.status,
      ...usage,
      allocations: budget.allocations.map((allocation) => {
        const spentMinor =
          usage.categories.find(
            ({ categoryId }) => categoryId === allocation.categoryId,
          )?.spentMinor ?? 0;
        return {
          categoryId: allocation.categoryId,
          plannedMinor: allocation.plannedMinor,
          spentMinor,
          remainingMinor: allocation.plannedMinor - spentMinor,
          overBudget: spentMinor > allocation.plannedMinor,
        };
      }),
    };
  });
};

const categoryNames = async (tenantId) => {
  const names = new Map(
    FINANCE_DEFAULT_CATEGORIES.map(({ id, name }) => [id, name]),
  );
  const custom = await financeCategoryRepository.listByTenant(tenantId, {
    includeArchived: true,
  });
  for (const category of custom) names.set(String(category._id), category.name);
  return names;
};

const buildKpis = ({
  period,
  asOf,
  cashflows,
  summary,
  netWorth,
  investments,
  budgets,
  recurring,
  goals,
}) => {
  const kpis = [];
  const currencies = new Set([
    ...cashflows.map(({ currency }) => currency),
    ...summary.accounts.map(({ currency }) => currency),
    ...netWorth.currencies.map(({ currency }) => currency),
    ...investments.portfolios.map(({ currency }) => currency),
    ...budgets.map(({ currency }) => currency),
  ]);
  const flowByCurrency = mapCurrencies(cashflows);
  const balanceByCurrency = mapCurrencies(summary.balancesByCurrency);
  const netWorthByCurrency = mapCurrencies(netWorth.currencies);

  for (const currency of [...currencies].sort()) {
    const flow = flowByCurrency.get(currency)?.actual ?? {
      incomeMinor: 0,
      expenseMinor: 0,
      transferInMinor: 0,
      transferOutMinor: 0,
      netCashflowMinor: 0,
      unclassifiedBankMovementCount: 0,
    };
    const operatingSurplus = flow.incomeMinor - flow.expenseMinor;
    const warnings = flow.unclassifiedBankMovementCount
      ? [`${flow.unclassifiedBankMovementCount} unclassified bank movements are excluded.`]
      : [];
    const addMoney = (id, name, definition, value, source, status, extra = {}) =>
      kpis.push(
        makeAnalyticsKpi({
          id: `${id}:${currency}`,
          name,
          definition,
          period,
          unit: currency,
          value,
          source,
          asOf,
          status,
          warnings,
          ...extra,
        }),
      );
    addMoney(
      'income_actual',
      'Actual income',
      'Booked ledger income classified by Finance; internal transfers are excluded.',
      flow.incomeMinor,
      'canonical_ledger',
      flow.incomeMinor === 0 ? 'zero' : 'available',
    );
    addMoney(
      'expenses_actual',
      'Actual expenses',
      'Booked classified expenses, including transfer fees and linked reversals.',
      flow.expenseMinor,
      'canonical_ledger',
      flow.expenseMinor === 0 ? 'zero' : 'available',
    );
    addMoney(
      'consumption_actual',
      'Consumption spending',
      'Recorded expense cash-flow amount; this is not investment principal or internal transfer principal.',
      flow.expenseMinor,
      'canonical_ledger',
      flow.expenseMinor === 0 ? 'zero' : 'available',
    );
    addMoney(
      'cashflow_net',
      'Net cash flow',
      'Income minus expenses plus internal transfers in less transfers out; FX pairs remain separate.',
      flow.netCashflowMinor,
      'canonical_ledger',
      flow.netCashflowMinor === 0 ? 'zero' : 'available',
    );
    addMoney(
      'savings_net',
      'Operating surplus',
      'Actual income minus classified expenses; excludes internal transfers and is not the change in cash.',
      operatingSurplus,
      'canonical_ledger',
      operatingSurplus === 0 ? 'zero' : 'available',
    );
    const rateAvailable = flow.incomeMinor > 0;
    addMoney(
      'savings_rate',
      'Savings rate',
      'Operating surplus divided by positive actual income for the selected period.',
      rateAvailable
        ? Number(((BigInt(operatingSurplus) * 10_000n) / BigInt(flow.incomeMinor))) / 100
        : null,
      'canonical_ledger',
      rateAvailable ? 'available' : 'unavailable',
      {
        unit: 'percent',
        warnings: rateAvailable
          ? warnings
          : [...warnings, 'A positive income denominator is required.'],
      },
    );

    const budgetsInCurrency = budgets.filter(
      ({ currency: budgetCurrency }) => budgetCurrency === currency,
    );
    if (budgetsInCurrency.length) {
      const planned = safeSum(
        budgetsInCurrency.map(({ plannedMinor }) => plannedMinor),
      );
      const used = safeSum(
        budgetsInCurrency.map(({ spentMinor }) => spentMinor),
      );
      addMoney(
        'budget_planned',
        'Budget planned',
        'Sum of active budget amounts in the selected months.',
        planned,
        'finance_budget',
        planned === 0 ? 'zero' : 'available',
      );
      addMoney(
        'budget_used',
        'Budget used',
        'Existing P07A budget-consumption formula over booked expenses and reversals.',
        used,
        'finance_budget',
        used === 0 ? 'zero' : 'available',
      );
      addMoney(
        'budget_remaining',
        'Budget remaining',
        'Planned budget minus recorded usage; may be negative when over budget.',
        safeSum(budgetsInCurrency.map(({ remainingMinor }) => remainingMinor)),
        'finance_budget',
        'available',
      );
    }

    const balance = balanceByCurrency.get(currency);
    addMoney(
      'liquidity',
      'Known account liquidity',
      'Sum of account balances supported by explicit opening balances and booked ledger entries.',
      balance?.amountMinor ?? null,
      'finance_summary',
      balance?.status ?? 'unavailable',
      {
        warnings:
          balance?.status === 'partial'
            ? [...warnings, `${balance.unavailableAccounts} account balances are unavailable.`]
            : warnings,
      },
    );
    const worth = netWorthByCurrency.get(currency);
    const knownAssets = worth
      ? safeSum([
          worth.cashMinor,
          worth.assetsMinor,
          worth.investmentCashMinor,
          worth.securitiesValueMinor,
        ])
      : null;
    addMoney(
      'assets_total',
      'Known assets',
      'Known cash, user-entered assets, broker cash, and valued securities; unvalued amounts are not imputed.',
      knownAssets,
      'finance_net_worth',
      worth?.status ?? 'unavailable',
    );
    addMoney(
      'liabilities_total',
      'Known liabilities',
      'Known latest user-entered liability valuations as of the selected date.',
      worth?.liabilitiesMinor ?? null,
      'finance_net_worth',
      worth?.status ?? 'unavailable',
    );
    addMoney(
      'net_worth',
      'Known net worth',
      'Known assets less known liabilities; partial when any source balance or valuation is unavailable.',
      worth?.knownNetWorthMinor ?? null,
      'finance_net_worth',
      worth?.status ?? 'unavailable',
    );

    const currencyPortfolios = investments.portfolios.filter(
      ({ currency: portfolioCurrency }) => portfolioCurrency === currency,
    );
    if (currencyPortfolios.length) {
      addMoney(
        'investment_capital',
        'Net investment contributions',
        'Sum of P07C net-contribution fields; not a realized-return or tax-lot calculation.',
        safeSum(currencyPortfolios.map(({ netContributionsMinor }) => netContributionsMinor)),
        'investment_operations',
        'available',
      );
      const valued = currencyPortfolios.filter(
        ({ securitiesValueMinor }) => Number.isSafeInteger(securitiesValueMinor),
      );
      addMoney(
        'investment_value',
        'Valued investment securities',
        'Manual portfolio valuations only; does not include investment cash.',
        safeSum(valued.map(({ securitiesValueMinor }) => securitiesValueMinor)),
        'investment_valuations',
        valued.length === currencyPortfolios.length ? 'available' : 'partial',
        {
          warnings:
            valued.length === currencyPortfolios.length
              ? warnings
              : [...warnings, 'One or more portfolios have missing or stale valuations.'],
        },
      );
    }

    const recurringExpenses = recurring.occurrences
      .filter(
        ({ kind, currency: occurrenceCurrency, status }) =>
          kind === 'expense' &&
          occurrenceCurrency === currency &&
          ['expected', 'late'].includes(status),
      )
      .map(({ amountMinor }) => amountMinor);
    const recurringExpense = safeSum(recurringExpenses);
    addMoney(
      'recurring_expense_forecast',
      'Upcoming recurring expenses',
      `Unresolved recurring expense occurrences in ${recurring.month}; not added to actuals.`,
      recurringExpense,
      'recurring_plans',
      recurringExpense === 0 ? 'zero' : 'available',
      { period: recurring.month },
    );
  }

  const goalCurrencies = new Set(goals.goals.map(({ currency }) => currency));
  for (const currency of goalCurrencies) {
    const matchingGoals = goals.goals.filter((goal) => goal.currency === currency);
    kpis.push(
      makeAnalyticsKpi({
        id: `savings_goal_progress:${currency}`,
        name: 'Savings goal progress',
        definition: 'Sum of virtual contribution progress divided by each goal target; contributions do not add another asset.',
        period,
        unit: 'percent',
        value:
          matchingGoals.length > 0
            ? matchingGoals.reduce(
                (sum, goal) =>
                  sum + Math.min(100, goal.progressPercent ?? 0),
                0,
              ) / matchingGoals.length
            : 0,
        source: 'savings_goals',
        asOf,
        status: matchingGoals.length ? 'available' : 'zero',
        warnings: ['Goal allocations are virtual and are not added to liquidity or net worth.'],
      }),
    );
  }
  kpis.push(
    makeAnalyticsKpi({
      id: 'financial_runway',
      name: 'Financial runway',
      definition: 'Liquid account balances divided by explicitly configured essential expenses.',
      period,
      unit: 'months',
      value: null,
      source: 'account_balances_and_essential_categories',
      asOf,
      status: 'unavailable',
      warnings: ['Essential expense categories have not been configured; illiquid assets and credit are excluded.'],
    }),
  );
  return kpis;
};

const getOverviewData = async (req, { includePortfolioData = false } = {}) => {
  const { tenantId, period, filters, ledger } = await getAnalyticsContext(req);
  const asOf = req.query?.asOf ?? today();
  const [budgets, summary, netWorth, investments, recurring, goals, categories] =
    await Promise.all([
      aggregateBudgetUsage(tenantId, period, ledger.budgetActuals, asOf),
      includePortfolioData
        ? financeSummaryService.get({ ...req, query: { ...req.query, asOf } })
        : Promise.resolve({ accounts: [], balancesByCurrency: [] }),
      includePortfolioData
        ? financeNetWorthService.get({ ...req, query: { ...req.query, asOf } })
        : Promise.resolve({ currencies: [] }),
      includePortfolioData
        ? financeInvestmentService.list({
            ...req,
            query: { ...req.query, asOf, includeArchived: 'true' },
          })
        : Promise.resolve({ portfolios: [] }),
      includePortfolioData
        ? financeRecurringService.list({
            ...req,
            query: { ...req.query, month: period.to.slice(0, 7), asOf },
          })
        : Promise.resolve({ month: period.to.slice(0, 7), occurrences: [] }),
      includePortfolioData
        ? financeSavingsGoalService.list({
            ...req,
            query: { ...req.query, asOf },
          })
        : Promise.resolve({ goals: [] }),
      categoryNames(tenantId),
    ]);
  const currentByCurrency = mapCurrencies(ledger.current);
  const previousByCurrency = mapCurrencies(ledger.previous);
  const currencies = new Set([
    ...summary.accounts.map(({ currency }) => currency),
    ...netWorth.currencies.map(({ currency }) => currency),
    ...investments.portfolios.map(({ currency }) => currency),
    ...currentByCurrency.keys(),
    ...previousByCurrency.keys(),
  ]);
  const cashflows = [...currencies].sort().map((currency) => {
    const current =
      currentByCurrency.get(currency) ??
      {
        actual: {
          incomeMinor: 0,
          expenseMinor: 0,
          transferInMinor: 0,
          transferOutMinor: 0,
          netCashflowMinor: 0,
          categories: [],
          unclassifiedBankMovementCount: 0,
        },
      };
    const previous =
      previousByCurrency.get(currency)?.actual ??
      { incomeMinor: 0, expenseMinor: 0, netCashflowMinor: 0 };
    return {
      currency,
      ...current,
      operatingSurplusMinor:
        current.actual.incomeMinor - current.actual.expenseMinor,
      comparison: {
        incomeMinor: previous.incomeMinor,
        expenseMinor: previous.expenseMinor,
        netCashflowMinor: previous.netCashflowMinor,
      },
      categories: current.actual.categories.map((category) => ({
        ...category,
        name: categories.get(category.categoryId) ?? 'Archived category',
      })),
    };
  });
  const kpis = includePortfolioData
    ? buildKpis({
        period: { from: period.from, to: period.to },
        asOf,
        cashflows,
        summary,
        netWorth,
        investments,
        budgets,
        recurring,
        goals,
      })
    : [];
  return {
    tenantId,
    asOf,
    period,
    filters,
    cashflows,
    budgets,
    recurring,
    goals: goals.goals,
    summary,
    netWorth,
    investments,
    kpis,
    trends: ledger.current.map(({ month: monthKey, currency, actual }) => ({
      month: monthKey,
      currency,
      incomeMinor: actual.incomeMinor,
      expenseMinor: actual.expenseMinor,
      cashflowMinor: actual.netCashflowMinor,
      operatingSurplusMinor: actual.incomeMinor - actual.expenseMinor,
    })),
  };
};

const buildInsights = (data) => {
  const insights = [];
  for (const budget of data.budgets) {
    if (budget.overBudget) {
      insights.push({
        id: `budget-over:${budget.id}`,
        type: 'budget_overrun',
        severity: 'warning',
        rule: 'recorded_spend_exceeds_active_budget',
        period: budget.period,
        data: {
          spentMinor: budget.spentMinor,
          plannedMinor: budget.plannedMinor,
        },
        threshold: budget.plannedMinor,
        explanation: `Recorded spending exceeds the active ${budget.currency} budget.`,
        suggestedAction: 'Review the affected budget allocations.',
        destination: '/private/modules/finance',
      });
    }
  }
  for (const row of data.cashflows) {
    if (row.actual.expenseMinor > row.comparison.expenseMinor) {
      insights.push({
        id: `expense-period-increase:${row.currency}:${data.period.from}`,
        type: 'expense_period_increase',
        severity: 'info',
        rule: 'selected_period_expenses_exceed_previous_equal_day_count',
        period: { from: data.period.from, to: data.period.to },
        data: {
          selectedExpenseMinor: row.actual.expenseMinor,
          priorExpenseMinor: row.comparison.expenseMinor,
        },
        threshold: row.comparison.expenseMinor,
        explanation: `Recorded expenses are higher than the immediately preceding ${data.period.days}-day period in ${row.currency}.`,
        destination: '/private/modules/finance',
      });
    }
    if (row.actual.unclassifiedBankMovementCount > 0) {
      insights.push({
        id: `unclassified-bank-movements:${row.currency}:${data.period.from}`,
        type: 'unclassified_movements',
        severity: 'info',
        rule: 'bank_sync_movements_without_owner_classification',
        period: { from: data.period.from, to: data.period.to },
        data: { count: row.actual.unclassifiedBankMovementCount },
        threshold: 1,
        explanation: 'Unclassified bank-synchronized movements are not included in income or expense totals.',
        suggestedAction: 'Review and categorize the bank movements.',
        destination: '/private/modules/finance',
      });
    }
  }
  return insights;
};

const reportRows = (data, type) => {
  if (type === 'monthly' || type === 'annual') {
    return data.trends.map((row) => ({
      period: row.month,
      currency: row.currency,
      incomeMinor: row.incomeMinor,
      expenseMinor: row.expenseMinor,
      cashflowMinor: row.cashflowMinor,
      operatingSurplusMinor: row.operatingSurplusMinor,
      dataStatus: 'actual',
    }));
  }
  if (type === 'net-worth') {
    return data.netWorth.currencies.map((row) => ({
      period: data.asOf,
      currency: row.currency,
      cashMinor: row.cashMinor,
      assetsMinor: row.assetsMinor,
      liabilitiesMinor: row.liabilitiesMinor,
      netWorthMinor: row.knownNetWorthMinor,
      dataStatus: row.status,
    }));
  }
  if (type === 'investments') {
    return data.investments.portfolios.map((portfolio) => ({
      portfolio: portfolio.name,
      currency: portfolio.currency,
      netContributionsMinor: portfolio.netContributionsMinor,
      investmentCashMinor: portfolio.cashBalanceMinor,
      securitiesValueMinor: portfolio.securitiesValueMinor ?? '',
      valuationStatus: portfolio.valueStatus,
      performanceStatus: 'unavailable_without_realized_cost_basis',
    }));
  }
  throw financeError(400, 'FINANCE_VALIDATION_FAILED', { field: 'type' });
};

export const financeAnalyticsService = {
  async summary(req) {
    const data = await getOverviewData(req, { includePortfolioData: true });
    return {
      period: data.period,
      asOf: data.asOf,
      currencies: data.cashflows,
      trends: data.trends,
      filters: data.filters,
      budgets: data.budgets,
      goals: data.goals,
      kpis: data.kpis,
      insights: buildInsights(data),
      comparisonDefinition: 'Current month compares through the same calendar day in the preceding month; other periods compare the immediately preceding equal-day-count range.',
      definitions: {
        cashflow: 'Classified income less classified expenses plus transfers in less transfers out; currencies remain separate.',
        savings: 'Actual income less classified expenses; not the change in cash or wealth.',
        budget: 'P07A booked expense and reversal classification; planned, used, and remaining totals are kept per currency.',
        investment: 'Portfolio contributions and manual valuations are shown separately; no annualized return is inferred.',
        missing: 'Unavailable values remain null and are not represented as zero.',
      },
    };
  },

  async cashflow(req) {
    const { period, ledger } = await getAnalyticsContext(req);
    return {
      period,
      currencies: ledger.current,
      comparison: { period: ledger.comparison, currencies: ledger.previous },
      definitions: {
        actual: 'Canonical booked ledger only; internal transfer principal is separate from consumption.',
        operatingSurplus: 'Classified income minus classified expenses.',
        netCashflow: 'Classified income minus expenses plus internal transfers in less transfers out.',
        currencies: 'No amounts are summed across currencies.',
      },
    };
  },

  async expenses(req) {
    const data = await getOverviewData(req);
    const categories = data.cashflows.flatMap((row) =>
      row.categories.map((category) => ({
        currency: row.currency,
        ...category,
      })),
    );
    return {
      period: data.period,
      categories,
      monthly: data.trends.map((row) => ({
        month: row.month,
        currency: row.currency,
        expenseMinor: row.expenseMinor,
      })),
      budgets: data.budgets,
      filters: data.filters,
      warnings: [
        'Unclassified bank movements are excluded from categorized spending.',
        'Fixed and variable classifications are not available in the current Finance domain.',
        'Currencies are not converted.',
      ],
    };
  },

  async trends(req) {
    const data = await getOverviewData(req);
    return {
      period: data.period,
      rows: data.trends,
      comparison: data.cashflows.map((row) => ({
        currency: row.currency,
        currentExpenseMinor: row.actual.expenseMinor,
        priorExpenseMinor: row.comparison.expenseMinor,
        currentIncomeMinor: row.actual.incomeMinor,
        priorIncomeMinor: row.comparison.incomeMinor,
      })),
    };
  },

  async netWorth(req) {
    const asOf = req.query?.asOf ?? today();
    return financeNetWorthService.get({
      ...req,
      query: { ...req.query, asOf },
    });
  },

  async investments(req) {
    return financeInvestmentService.list({
      ...req,
      query: {
        ...req.query,
        asOf: req.query?.asOf ?? today(),
        includeArchived: 'true',
      },
    });
  },

  async insights(req) {
    const data = await getOverviewData(req, { includePortfolioData: true });
    return {
      period: data.period,
      generatedAt: data.asOf,
      insights: buildInsights(data),
      limitations: [
        'Rules are deterministic and use only available ledger, budget, and valuation data.',
        'No purchase/sale recommendation, bank-age alert, or balance reconciliation is generated.',
      ],
    };
  },

  async forecast(req) {
    const body = req.body;
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      typeof body.currency !== 'string'
    ) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED', {
        field: 'forecast',
      });
    }
    try {
      const { currency: inputCurrency, ...assumptions } = body;
      const currency = assertCurrencyCode(inputCurrency);
      const input = calculateFinanceProjection(assumptions);
      return {
        ...input,
        currency,
      };
    } catch (error) {
      rethrowAnalyticsValidationError(error, 'forecast');
    }
  },

  async scenarios(req) {
    const body = req.body;
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).some((key) => !['scenarios', 'currency'].includes(key)) ||
      typeof body.currency !== 'string' ||
      !Array.isArray(body.scenarios) ||
      body.scenarios.length < 1 ||
      body.scenarios.length > 3
    ) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED', {
        field: 'scenarios',
      });
    }
    let currency;
    try {
      currency = assertCurrencyCode(body.currency);
    } catch (error) {
      rethrowAnalyticsValidationError(error, 'currency');
    }
    const ids = new Set();
    const scenarios = body.scenarios.map((scenario) => {
      if (
        !scenario ||
        typeof scenario !== 'object' ||
        !['base', 'prudent', 'custom'].includes(scenario.id) ||
        ids.has(scenario.id)
      ) {
        throw financeError(400, 'FINANCE_VALIDATION_FAILED', {
          field: 'scenarios',
        });
      }
      ids.add(scenario.id);
      try {
        return {
          id: scenario.id,
          currency,
          projection: calculateFinanceProjection(scenario.assumptions),
        };
      } catch (error) {
        rethrowAnalyticsValidationError(error, `scenarios.${scenario.id}`);
      }
    });
    return {
      scenarios,
      warning: 'Scenario labels are not guarantees. Each assumption set is user-supplied and simulations do not modify Finance data.',
    };
  },

  async reports(req) {
    const query = req.query ?? {};
    let reportType = query.type ?? 'monthly';
    let periodQuery = query;
    if (reportType === 'monthly') {
      const month = query.month ?? today().slice(0, 7);
      const monthNumber = Number(month.split('-')[1]);
      if (
        !/^\d{4}-\d{2}$/.test(month) ||
        monthNumber < 1 ||
        monthNumber > 12
      ) {
        throw financeError(400, 'FINANCE_VALIDATION_FAILED', {
          field: 'month',
        });
      }
      const end = dateMonthEnd(month);
      periodQuery = {
        ...query,
        period: 'custom',
        from: `${month}-01`,
        to: end > today() ? today() : end,
        asOf: end > today() ? today() : end,
      };
    } else if (reportType === 'annual') {
      const year = query.year ?? today().slice(0, 4);
      if (!/^\d{4}$/.test(year)) {
        throw financeError(400, 'FINANCE_VALIDATION_FAILED', {
          field: 'year',
        });
      }
      const yearEnd = `${year}-12-31`;
      const asOf = yearEnd > today() ? today() : yearEnd;
      periodQuery = {
        ...query,
        period: 'custom',
        from: `${year}-01-01`,
        to: asOf,
        asOf,
      };
    }
    if (!['monthly', 'annual', 'net-worth', 'investments'].includes(reportType)) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED', { field: 'type' });
    }
    const data = await getOverviewData(
      { ...req, query: periodQuery },
      { includePortfolioData: true },
    );
    const rows = reportRows(data, reportType);
    const categories =
      reportType === 'monthly' || reportType === 'annual'
        ? data.cashflows.flatMap((row) =>
            row.categories.map((category) => ({
              period:
                reportType === 'annual'
                  ? data.period.from.slice(0, 4)
                  : data.period.from.slice(0, 7),
              currency: row.currency,
              ...category,
            })),
          )
        : [];
    return {
      type: reportType,
      period: data.period,
      asOf: data.asOf,
      rows,
      categories,
      warnings: [
        ...(reportType === 'annual'
          ? ['Historical net-worth trend is omitted unless dated valuations exist; current values are not backfilled.']
          : []),
        ...(reportType === 'investments'
          ? ['Annualized, realized, and tax-lot performance is not calculated.']
          : []),
      ],
    };
  },

  async exportReport(req) {
    const report = await this.reports(req);
    const warningText = report.warnings.join('; ');
    const rows = [
      ...report.rows.map((row) => ({
        section: 'summary',
        ...row,
        warnings: warningText,
      })),
      ...report.categories.map((row) => ({
        section: 'category',
        ...row,
        warnings: warningText,
      })),
    ];
    const headers = [
      ...new Set(rows.flatMap((row) => Object.keys(row))),
    ];
    if (!headers.length) {
      headers.push('section', 'period', 'currency', 'dataStatus', 'warnings');
    }
    const csv = serializeAnalyticsCsv(
      headers,
      rows.map((row) =>
        Object.fromEntries(headers.map((header) => [header, row[header]])),
      ),
    );
    return {
      csv,
      filename: `life-finance-${report.type}-${report.asOf}.csv`,
    };
  },
};
