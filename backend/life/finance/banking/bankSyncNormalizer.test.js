import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeBankBalances,
  normalizeBankTransaction,
} from './bankSyncNormalizer.js';

test('bank transaction amount sign is applied once from the credit/debit indicator', () => {
  const credit = normalizeBankTransaction(
    {
      status: 'BOOK',
      transaction_amount: { amount: '12.34', currency: 'EUR' },
      credit_debit_indicator: 'CRDT',
      booking_date: '2026-03-01',
    },
    'EUR',
  );
  const debit = normalizeBankTransaction(
    {
      status: 'BOOK',
      transaction_amount: { amount: '12.34', currency: 'EUR' },
      credit_debit_indicator: 'DBIT',
      booking_date: '2026-03-01',
    },
    'EUR',
  );
  assert.equal(credit.transaction.amountMinor, 1234);
  assert.equal(debit.transaction.amountMinor, -1234);
  assert.equal(debit.kind, 'booked');
});

test('pending, unknown, and malformed transactions are staged and never marked booked', () => {
  const pending = normalizeBankTransaction(
    {
      status: 'PDNG',
      transaction_amount: { amount: '8.00', currency: 'EUR' },
      credit_debit_indicator: 'DBIT',
      transaction_date: '2026-03-01',
    },
    'EUR',
  );
  const unknown = normalizeBankTransaction(
    {
      status: 'OTHER_STATUS',
      transaction_amount: { amount: '8.00', currency: 'EUR' },
      credit_debit_indicator: 'DBIT',
      booking_date: '2026-03-01',
    },
    'EUR',
  );
  const malformed = normalizeBankTransaction(
    {
      status: 'BOOK',
      transaction_amount: { amount: '-8.00', currency: 'EUR' },
      credit_debit_indicator: 'DBIT',
      booking_date: '2026-03-01',
    },
    'EUR',
  );
  assert.equal(pending.kind, 'pending');
  assert.equal(unknown.kind, 'unknown_status');
  assert.equal(malformed.kind, 'invalid');
  assert.equal(Object.hasOwn(malformed, 'transaction'), false);
});

test('balances retain their sign and reject unsupported types and currencies', () => {
  const result = normalizeBankBalances(
    [
      {
        balance_type: 'CLBD',
        balance_amount: { amount: '-2.50', currency: 'EUR' },
        reference_date: '2026-03-01',
      },
      {
        balance_type: 'UNKN',
        balance_amount: { amount: '3.00', currency: 'EUR' },
      },
      {
        balance_type: 'CLAV',
        balance_amount: { amount: '4.00', currency: 'USD' },
      },
    ],
    'EUR',
  );
  assert.equal(result.balances.length, 1);
  assert.equal(result.balances[0].amountMinor, -250);
  assert.equal(result.invalidCount, 2);
});
