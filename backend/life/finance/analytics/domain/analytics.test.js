import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateFinanceProjection,
  getPreviousComparisonPeriod,
  listMonthsInPeriod,
  parseAnalyticsPeriod,
  serializeAnalyticsCsv,
} from './analytics.js';
import { createMonthlyCashflowAccumulator } from '../../domain/cashflow.js';

test('analytics periods preserve partial-month comparison boundaries and leap dates', () => {
  const period = parseAnalyticsPeriod({
    period: 'current_month',
    asOf: '2024-03-15',
  });
  assert.deepEqual(period, {
    period: 'current_month',
    from: '2024-03-01',
    to: '2024-03-15',
    days: 15,
  });
  assert.deepEqual(getPreviousComparisonPeriod(period), {
    from: '2024-02-01',
    to: '2024-02-15',
    days: 15,
  });
  assert.deepEqual(
    listMonthsInPeriod({ from: '2024-12-20', to: '2025-02-01' }),
    ['2024-12', '2025-01', '2025-02'],
  );
  assert.throws(
    () =>
      parseAnalyticsPeriod({
        period: 'custom',
        from: '2026-02-01',
        to: '2026-02-30',
        asOf: '2026-03-01',
      }),
    /valid YYYY-MM-DD/,
  );
});

test('cash-flow accumulator preserves canonical transfer, expense, and unclassified rules', () => {
  const accumulator = createMonthlyCashflowAccumulator({
    month: '2026-11',
    asOf: '2026-11-30',
  });
  const transactions = [
    {
      bookingDate: '2026-11-01',
      status: 'booked',
      currency: 'EUR',
      cashflowKind: 'income',
      cashflowMinor: 200_000,
      amountMinor: 200_000,
    },
    {
      bookingDate: '2026-11-02',
      status: 'booked',
      currency: 'EUR',
      cashflowKind: 'expense',
      cashflowMinor: 70_000,
      amountMinor: -70_000,
      categoryId: 'system:food',
    },
    {
      bookingDate: '2026-11-03',
      status: 'booked',
      currency: 'EUR',
      cashflowKind: null,
      cashflowMinor: 0,
      amountMinor: -20_000,
      transferRole: 'source',
    },
    {
      bookingDate: '2026-11-03',
      status: 'booked',
      currency: 'EUR',
      cashflowKind: null,
      cashflowMinor: 0,
      amountMinor: 20_000,
      transferRole: 'destination',
    },
    {
      bookingDate: '2026-11-04',
      status: 'pending',
      currency: 'EUR',
      cashflowKind: 'expense',
      cashflowMinor: 99_000,
      amountMinor: -99_000,
    },
    {
      bookingDate: '2026-11-05',
      status: 'booked',
      currency: 'EUR',
      cashflowKind: null,
      cashflowMinor: 0,
      amountMinor: -1_000,
      origin: 'bank_sync',
    },
  ];
  for (const transaction of transactions) accumulator.add(transaction);
  const [result] = accumulator.finish();
  assert.equal(result.actual.incomeMinor, 200_000);
  assert.equal(result.actual.expenseMinor, 70_000);
  assert.equal(result.actual.netCashflowMinor, 130_000);
  assert.equal(result.actual.unclassifiedBankMovementCount, 1);
  assert.deepEqual(result.actual.categories, [
    { categoryId: 'system:food', amountMinor: 70_000 },
  ]);
  const plan = {
    _id: 'plan-1',
    id: 'plan-1',
    status: 'active',
    startDate: '2026-11-01',
    endDate: '2026-11-30',
    frequency: 'monthly',
    kind: 'income',
    currency: 'EUR',
    amountMinor: 1_000,
  };
  const [firstForecast] = accumulator.finish([plan]);
  const [repeatedForecast] = accumulator.finish([plan]);
  assert.equal(firstForecast.forecast.incomeMinor, 1_000);
  assert.deepEqual(repeatedForecast, firstForecast);
});

const zeroReturnInputs = {
  horizonMonths: 12,
  initialCashMinor: 0,
  initialInvestmentMinor: 500_000,
  initialDebtMinor: 0,
  monthlyIncomeMinor: 50_000,
  monthlyFixedExpenseMinor: 0,
  monthlyVariableExpenseMinor: 0,
  monthlyInvestmentContributionMinor: 50_000,
  monthlyDebtPaymentMinor: 0,
  monthlyDebtPrincipalMinor: 0,
  annualReturnBasisPoints: 0,
  annualInflationBasisPoints: 0,
};

test('forecast uses month-end contributions and zero return without changing inputs', () => {
  const assumptions = structuredClone(zeroReturnInputs);
  const result = calculateFinanceProjection(assumptions);
  assert.equal(result.final.investmentValueMinor, 1_100_000);
  assert.equal(result.contributedMinor, 1_100_000);
  assert.equal(result.investmentResultMinor, 0);
  assert.equal(result.final.cashMinor, 0);
  assert.deepEqual(assumptions, zeroReturnInputs);
});

test('forecast reports negative returns, inflation, debt, and rejects unsafe assumptions', () => {
  const result = calculateFinanceProjection({
    ...zeroReturnInputs,
    horizonMonths: 3,
    initialCashMinor: 50_000,
    initialInvestmentMinor: 100_000,
    initialDebtMinor: 30_000,
    monthlyDebtPaymentMinor: 5_000,
    monthlyDebtPrincipalMinor: 4_000,
    annualReturnBasisPoints: -1_000,
    annualInflationBasisPoints: 2_000,
  });
  assert.ok(result.final.investmentValueMinor < 100_000 + 3 * 50_000);
  assert.equal(result.final.debtMinor, 18_000);
  assert.ok(result.final.realNetWorthMinor < result.final.nominalNetWorthMinor);
  assert.throws(
    () =>
      calculateFinanceProjection({
        ...zeroReturnInputs,
        horizonMonths: 121,
      }),
    /between 1 and 120/,
  );
  assert.throws(
    () =>
      calculateFinanceProjection({
        ...zeroReturnInputs,
        monthlyDebtPrincipalMinor: 1,
      }),
    /cannot exceed/,
  );
});

test('CSV export quotes delimiters and neutralizes spreadsheet formulas', () => {
  const csv = serializeAnalyticsCsv(
    ['category', 'amount', 'notes'],
    [
      {
        category: '=HYPERLINK("https://example.test")',
        amount: -1234,
        notes: 'casa, "verde"\r\n€',
      },
    ],
  );
  assert.equal(
    csv,
    '"category","amount","notes"\r\n"\'=HYPERLINK(""https://example.test"")","-1234","casa, ""verde""\r\n€"',
  );
});
