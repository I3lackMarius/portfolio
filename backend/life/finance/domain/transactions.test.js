import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateAccountDefinition } from './accounts.js';
import { validateCanonicalTransaction } from './transactions.js';

const account = validateAccountDefinition({
  id: 'account-synthetic-001',
  tenantId: 'tenant-synthetic-001',
  name: 'Synthetic account',
  type: 'checking',
  currency: 'EUR',
  status: 'active',
  origin: 'manual',
});

const transaction = {
  id: 'transaction-synthetic-001',
  tenantId: account.tenantId,
  accountId: account.id,
  amountMinor: -1234,
  currency: 'EUR',
  bookingDate: '2026-11-15',
  status: 'booked',
  description: 'Synthetic purchase',
  origin: 'manual',
};

test('canonical transactions derive account-balance direction from the signed delta', () => {
  const expense = validateCanonicalTransaction(transaction, account);
  assert.equal(expense.direction, 'decrease');
  assert.equal(expense.amountMinor, -1234);

  const income = validateCanonicalTransaction(
    { ...transaction, amountMinor: 5000 },
    account,
  );
  assert.equal(income.direction, 'increase');
});

test('canonical transactions reject contradictory direction and zero amount', () => {
  assert.throws(
    () =>
      validateCanonicalTransaction(
        { ...transaction, direction: 'increase' },
        account,
      ),
    RangeError,
  );
  assert.throws(
    () =>
      validateCanonicalTransaction(
        { ...transaction, amountMinor: 0 },
        account,
      ),
    TypeError,
  );
});

test('tenant, account, and currency must agree', () => {
  assert.throws(
    () =>
      validateCanonicalTransaction(
        { ...transaction, tenantId: 'tenant-synthetic-other' },
        account,
      ),
    RangeError,
  );
  assert.throws(
    () =>
      validateCanonicalTransaction(
        { ...transaction, accountId: 'account-synthetic-other' },
        account,
      ),
    RangeError,
  );
  assert.throws(
    () =>
      validateCanonicalTransaction(
        { ...transaction, currency: 'USD' },
        account,
      ),
    RangeError,
  );
});

test('booking and optional value dates must be valid calendar dates', () => {
  assert.throws(() =>
    validateCanonicalTransaction(
      { ...transaction, bookingDate: '2026-02-30' },
      account,
    ),
    TypeError,
  );
  assert.throws(() =>
    validateCanonicalTransaction(
      { ...transaction, bookingDate: '2026-13-01' },
      account,
    ),
    TypeError,
  );
  assert.throws(() =>
    validateCanonicalTransaction(
      { ...transaction, valueDate: '15/11/2026' },
      account,
    ),
  );
  assert.equal(
    validateCanonicalTransaction(
      { ...transaction, valueDate: '2026-11-14' },
      account,
    ).valueDate,
    '2026-11-14',
  );
});

test('import and bank-synchronized transactions preserve explicit provenance', () => {
  assert.throws(() =>
    validateCanonicalTransaction(
      { ...transaction, origin: 'import', provider: 'sample-bank' },
      account,
    ),
  );
  const imported = validateCanonicalTransaction(
    {
      ...transaction,
      origin: 'import',
      provider: 'sample-bank',
      sourceReference: {
        importBatchId: 'batch-synthetic-001',
        importRowId: 'row-synthetic-001',
      },
      externalIds: { providerTransactionId: 'provider-tx-synthetic-001' },
    },
    account,
  );
  assert.equal(imported.sourceReference.importBatchId, 'batch-synthetic-001');
  assert.equal(
    imported.externalIds.providerTransactionId,
    'provider-tx-synthetic-001',
  );
  assert.throws(() =>
    validateCanonicalTransaction(
      {
        ...transaction,
        origin: 'bank_sync',
        provider: 'sample-bank',
      },
      account,
    ),
  );
});

test('reversals remain linked records instead of mutating the original amount', () => {
  assert.throws(() =>
    validateCanonicalTransaction(
      { ...transaction, status: 'reversed' },
      account,
    ),
  );
  const reversal = validateCanonicalTransaction(
    {
      ...transaction,
      id: 'transaction-synthetic-reversal-001',
      amountMinor: 1234,
      reversalOfTransactionId: transaction.id,
    },
    account,
  );
  assert.equal(reversal.reversalOfTransactionId, transaction.id);

  const reversed = validateCanonicalTransaction(
    {
      ...transaction,
      status: 'reversed',
      reversedByTransactionId: reversal.id,
    },
    account,
  );
  assert.equal(reversed.status, 'reversed');
});
