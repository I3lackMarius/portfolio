import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateBudgetUsage,
  listRecurringDates,
  parseFinanceMonth,
} from './budgetPlanning.js';

test('parses month boundaries including leap years', () => {
  assert.deepEqual(parseFinanceMonth('2024-02'), {
    month: '2024-02',
    start: '2024-02-01',
    end: '2024-02-29',
    daysInMonth: 29,
  });
  assert.throws(() => parseFinanceMonth('2024-13'), /YYYY-MM/);
});

test('monthly recurring dates preserve the original end-of-month anchor', () => {
  assert.deepEqual(
    listRecurringDates({
      startDate: '2024-01-31',
      endDate: undefined,
      frequency: 'monthly',
      from: '2024-02-01',
      to: '2024-04-30',
    }),
    ['2024-02-29', '2024-03-31', '2024-04-30'],
  );
});

test('yearly recurrence preserves leap-day intent and respects the end date', () => {
  assert.deepEqual(
    listRecurringDates({
      startDate: '2024-02-29',
      endDate: '2028-02-29',
      frequency: 'yearly',
      from: '2024-01-01',
      to: '2030-01-01',
    }),
    ['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29'],
  );
});

test('budget usage excludes transfers and pending rows while refunds reduce spend', () => {
  const usage = calculateBudgetUsage({
    budget: {
      period: '2026-11',
      currency: 'EUR',
      plannedMinor: 10000,
    },
    asOf: '2026-11-15',
    transactions: [
      {
        status: 'booked',
        cashflowKind: 'expense',
        cashflowMinor: 4000,
        currency: 'EUR',
        bookingDate: '2026-11-03',
        categoryId: 'system:food',
      },
      {
        status: 'booked',
        cashflowKind: 'expense',
        cashflowMinor: -500,
        currency: 'EUR',
        bookingDate: '2026-11-04',
        categoryId: 'system:food',
      },
      {
        status: 'pending',
        cashflowKind: 'expense',
        cashflowMinor: 7000,
        currency: 'EUR',
        bookingDate: '2026-11-05',
        categoryId: 'system:food',
      },
      {
        status: 'booked',
        cashflowKind: null,
        cashflowMinor: 0,
        currency: 'EUR',
        bookingDate: '2026-11-06',
        transferRole: 'source',
      },
      {
        status: 'booked',
        cashflowKind: 'expense',
        cashflowMinor: 3000,
        currency: 'USD',
        bookingDate: '2026-11-07',
        categoryId: 'system:food',
      },
      {
        status: 'booked',
        cashflowKind: 'expense',
        cashflowMinor: 900,
        currency: 'EUR',
        bookingDate: '2026-10-31',
        categoryId: 'system:food',
      },
    ],
  });

  assert.equal(usage.spentMinor, 3500);
  assert.equal(usage.remainingMinor, 6500);
  assert.equal(usage.percentUsed, 35);
  assert.equal(usage.overBudget, false);
  assert.equal(usage.daysRemaining, 15);
  assert.deepEqual(usage.categories, [
    { categoryId: 'system:food', spentMinor: 3500 },
  ]);
});

test('budget usage fails explicitly on unsafe totals', () => {
  assert.throws(
    () =>
      calculateBudgetUsage({
        budget: { period: '2026-11', currency: 'EUR', plannedMinor: 1000 },
        asOf: '2026-11-15',
        transactions: [
          {
            status: 'booked',
            cashflowKind: 'expense',
            cashflowMinor: Number.MAX_SAFE_INTEGER,
            currency: 'EUR',
            bookingDate: '2026-11-01',
            categoryId: 'system:food',
          },
          {
            status: 'booked',
            cashflowKind: 'expense',
            cashflowMinor: 1,
            currency: 'EUR',
            bookingDate: '2026-11-02',
            categoryId: 'system:food',
          },
        ],
      }),
    /safe integer range/,
  );
});
