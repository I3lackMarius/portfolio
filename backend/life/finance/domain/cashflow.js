import { parseFinanceMonth, listRecurringDates } from './budgetPlanning.js';
import { assertDateOnly } from './dateOnly.js';

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

const addMinor = (current, value) => {
  if (!Number.isSafeInteger(value)) {
    throw new TypeError('Cash-flow amount must be a safe integer');
  }
  const result = current + BigInt(value);
  if (result > MAX_SAFE_BIGINT || result < -MAX_SAFE_BIGINT) {
    throw new RangeError('Cash-flow total exceeds the safe integer range');
  }
  return result;
};

const asSafeMinor = (value) => {
  if (value > MAX_SAFE_BIGINT || value < -MAX_SAFE_BIGINT) {
    throw new RangeError('Cash-flow total exceeds the safe integer range');
  }
  return Number(value);
};

const createTotals = () => ({
  income: 0n,
  expense: 0n,
  transferIn: 0n,
  transferOut: 0n,
  forecastIncome: 0n,
  forecastExpense: 0n,
  forecastSavings: 0n,
  forecastInvestment: 0n,
  unclassifiedBankMovements: 0,
  categories: new Map(),
});

export const calculateMonthlyCashflow = ({
  month,
  asOf,
  transactions,
  plans,
  occurrences,
}) => {
  const period = parseFinanceMonth(month);
  assertDateOnly(asOf, 'asOf');
  if (!Array.isArray(transactions) || !Array.isArray(plans) || !Array.isArray(occurrences)) {
    throw new TypeError('Cash-flow inputs must be arrays');
  }
  const throughDate =
    asOf < period.start
      ? null
      : asOf < period.end
        ? asOf
        : period.end;
  const totalsByCurrency = new Map();
  const ensure = (currency) => {
    if (!totalsByCurrency.has(currency)) {
      totalsByCurrency.set(currency, createTotals());
    }
    return totalsByCurrency.get(currency);
  };

  for (const transaction of transactions) {
    if (
      !throughDate ||
      transaction.bookingDate < period.start ||
      transaction.bookingDate > throughDate ||
      !['booked', 'reversed'].includes(transaction.status)
    ) {
      continue;
    }
    const totals = ensure(transaction.currency);
    if (transaction.cashflowKind === 'income') {
      totals.income = addMinor(totals.income, transaction.cashflowMinor);
    } else if (transaction.cashflowKind === 'expense') {
      totals.expense = addMinor(totals.expense, transaction.cashflowMinor);
      if (transaction.categoryId) {
        totals.categories.set(
          transaction.categoryId,
          addMinor(
            totals.categories.get(transaction.categoryId) ?? 0n,
            transaction.cashflowMinor,
          ),
        );
      }
    }

    if (
      [
        'source',
        'destination',
        'reversal_source',
        'reversal_destination',
      ].includes(transaction.transferRole)
    ) {
      const transferAmount =
        ['source', 'reversal_source'].includes(transaction.transferRole) &&
        transaction.cashflowKind === 'expense'
          ? transaction.amountMinor + transaction.cashflowMinor
          : transaction.amountMinor;
      if (transferAmount > 0) {
        totals.transferIn = addMinor(totals.transferIn, transferAmount);
      } else if (transferAmount < 0) {
        totals.transferOut = addMinor(totals.transferOut, -transferAmount);
      }
    } else if (
      transaction.origin === 'bank_sync' &&
      !transaction.cashflowKind &&
      !transaction.transferRole
    ) {
      totals.unclassifiedBankMovements += 1;
    }
  }

  const savedByPlanDate = new Map(
    occurrences.map((occurrence) => [
      `${occurrence.planId}:${occurrence.occurrenceDate}`,
      occurrence,
    ]),
  );
  for (const plan of plans) {
    if (plan.status !== 'active') continue;
    for (const date of listRecurringDates({
      startDate: plan.startDate,
      endDate: plan.endDate,
      frequency: plan.frequency,
      from: period.start,
      to: period.end,
      limit: 120,
    })) {
      if (
        savedByPlanDate.has(`${plan._id}:${date}`) ||
        savedByPlanDate.has(`${plan.id}:${date}`)
      ) {
        continue;
      }
      const totals = ensure(plan.currency);
      if (plan.kind === 'income') {
        totals.forecastIncome = addMinor(
          totals.forecastIncome,
          plan.amountMinor,
        );
      } else if (plan.kind === 'expense') {
        totals.forecastExpense = addMinor(
          totals.forecastExpense,
          plan.amountMinor,
        );
      } else if (plan.kind === 'savings') {
        totals.forecastSavings = addMinor(
          totals.forecastSavings,
          plan.amountMinor,
        );
      } else if (plan.kind === 'investment') {
        totals.forecastInvestment = addMinor(
          totals.forecastInvestment,
          plan.amountMinor,
        );
      }
    }
  }

  return [...totalsByCurrency.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([currency, totals]) => {
      const netCashflow =
        totals.income -
        totals.expense +
        totals.transferIn -
        totals.transferOut;
      const forecastDisposable =
        totals.forecastIncome -
        totals.forecastExpense -
        totals.forecastSavings -
        totals.forecastInvestment;
      return {
        currency,
        actual: {
          incomeMinor: asSafeMinor(totals.income),
          expenseMinor: asSafeMinor(totals.expense),
          transferInMinor: asSafeMinor(totals.transferIn),
          transferOutMinor: asSafeMinor(totals.transferOut),
          netCashflowMinor: asSafeMinor(netCashflow),
          categories: [...totals.categories.entries()].map(
            ([categoryId, amount]) => ({
              categoryId,
              amountMinor: asSafeMinor(amount),
            }),
          ),
          unclassifiedBankMovementCount: totals.unclassifiedBankMovements,
        },
        forecast: {
          incomeMinor: asSafeMinor(totals.forecastIncome),
          expenseMinor: asSafeMinor(totals.forecastExpense),
          savingsContributionMinor: asSafeMinor(totals.forecastSavings),
          investmentContributionMinor: asSafeMinor(totals.forecastInvestment),
          disposableMinor: asSafeMinor(forecastDisposable),
        },
      };
    });
};
