import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateMonthlyCashflow } from './cashflow.js';

test('cash flow separates spending, internal transfers, fees and forecasts', () => {
  const result = calculateMonthlyCashflow({
    month: '2026-11',
    asOf: '2026-11-15',
    transactions: [
      {
        status: 'booked',
        bookingDate: '2026-11-02',
        currency: 'EUR',
        cashflowKind: 'income',
        cashflowMinor: 200000,
        amountMinor: 200000,
      },
      {
        status: 'booked',
        bookingDate: '2026-11-03',
        currency: 'EUR',
        cashflowKind: 'expense',
        cashflowMinor: 10000,
        amountMinor: -10000,
        categoryId: 'system:food',
      },
      {
        status: 'booked',
        bookingDate: '2026-11-04',
        currency: 'EUR',
        cashflowKind: 'expense',
        cashflowMinor: 250,
        amountMinor: -10000,
        transferRole: 'source',
      },
      {
        status: 'booked',
        bookingDate: '2026-11-04',
        currency: 'EUR',
        cashflowKind: null,
        cashflowMinor: 0,
        amountMinor: 9750,
        transferRole: 'destination',
      },
      {
        status: 'pending',
        bookingDate: '2026-11-05',
        currency: 'EUR',
        cashflowKind: 'expense',
        cashflowMinor: 50000,
        amountMinor: -50000,
      },
      {
        status: 'booked',
        bookingDate: '2026-11-06',
        currency: 'USD',
        cashflowKind: 'expense',
        cashflowMinor: 3000,
        amountMinor: -3000,
        categoryId: 'system:food',
      },
      {
        status: 'booked',
        bookingDate: '2026-11-07',
        currency: 'EUR',
        cashflowKind: null,
        cashflowMinor: 0,
        amountMinor: -5000,
        origin: 'bank_sync',
      },
    ],
    plans: [
      {
        _id: 'rent',
        name: 'Rent',
        kind: 'expense',
        amountMinor: 90000,
        currency: 'EUR',
        frequency: 'monthly',
        startDate: '2026-11-01',
        status: 'active',
      },
      {
        _id: 'saving',
        name: 'Emergency fund',
        kind: 'savings',
        amountMinor: 20000,
        currency: 'EUR',
        frequency: 'monthly',
        startDate: '2026-11-01',
        status: 'active',
      },
      {
        _id: 'paused',
        kind: 'expense',
        amountMinor: 99999,
        currency: 'EUR',
        frequency: 'monthly',
        startDate: '2026-11-01',
        status: 'paused',
      },
    ],
    occurrences: [{ planId: 'rent', occurrenceDate: '2026-11-01', status: 'recorded' }],
  });

  assert.deepEqual(result, [
    {
      currency: 'EUR',
      actual: {
        incomeMinor: 200000,
        expenseMinor: 10250,
        transferInMinor: 9750,
        transferOutMinor: 9750,
        netCashflowMinor: 189750,
        categories: [{ categoryId: 'system:food', amountMinor: 10000 }],
        unclassifiedBankMovementCount: 1,
      },
      forecast: {
        incomeMinor: 0,
        expenseMinor: 0,
        savingsContributionMinor: 20000,
        investmentContributionMinor: 0,
        disposableMinor: -20000,
      },
    },
    {
      currency: 'USD',
      actual: {
        incomeMinor: 0,
        expenseMinor: 3000,
        transferInMinor: 0,
        transferOutMinor: 0,
        netCashflowMinor: -3000,
        categories: [{ categoryId: 'system:food', amountMinor: 3000 }],
        unclassifiedBankMovementCount: 0,
      },
      forecast: {
        incomeMinor: 0,
        expenseMinor: 0,
        savingsContributionMinor: 0,
        investmentContributionMinor: 0,
        disposableMinor: 0,
      },
    },
  ]);
});

test('cash flow retains currencies separately and rejects unsafe totals', () => {
  assert.throws(
    () =>
      calculateMonthlyCashflow({
        month: '2026-11',
        asOf: '2026-11-15',
        transactions: [
          {
            status: 'booked',
            bookingDate: '2026-11-01',
            currency: 'EUR',
            cashflowKind: 'income',
            cashflowMinor: Number.MAX_SAFE_INTEGER,
          },
          {
            status: 'booked',
            bookingDate: '2026-11-02',
            currency: 'EUR',
            cashflowKind: 'income',
            cashflowMinor: 1,
          },
        ],
        plans: [],
        occurrences: [],
      }),
    /safe integer range/,
  );
});
