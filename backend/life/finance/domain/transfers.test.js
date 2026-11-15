import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateAccountDefinition } from './accounts.js';
import { createTransferPair } from './transfers.js';

const sourceAccount = validateAccountDefinition({
  id: 'account-synthetic-eur-001',
  tenantId: 'tenant-synthetic-001',
  name: 'Synthetic EUR account',
  type: 'checking',
  currency: 'EUR',
  status: 'active',
  origin: 'manual',
});
const destinationAccount = validateAccountDefinition({
  id: 'account-synthetic-usd-001',
  tenantId: 'tenant-synthetic-001',
  name: 'Synthetic USD account',
  type: 'savings',
  currency: 'USD',
  status: 'active',
  origin: 'manual',
});

const transfer = (overrides = {}) =>
  createTransferPair({
    transferId: 'transfer-synthetic-001',
    tenantId: 'tenant-synthetic-001',
    sourceAccount,
    destinationAccount,
    sourceAmount: { amountMinor: 10000, currency: 'EUR' },
    destinationAmount: { amountMinor: 10850, currency: 'USD' },
    ...overrides,
  });

test('cross-currency transfer preserves each observed account amount and sign', () => {
  const result = transfer();
  assert.deepEqual(result.source.amount, {
    amountMinor: -10000,
    currency: 'EUR',
  });
  assert.deepEqual(result.destination.amount, {
    amountMinor: 10850,
    currency: 'USD',
  });
});

test('an included fee is metadata and does not create another ledger entry', () => {
  const result = transfer({
    fee: {
      amount: { amountMinor: 250, currency: 'EUR' },
      treatment: 'included',
    },
  });
  assert.equal(result.fee.amount.amountMinor, 250);
  assert.equal(result.fee.treatment, 'included');
  assert.equal('transactionId' in result.fee, false);
});

test('a separately posted fee must link to its own ledger transaction', () => {
  const result = transfer({
    fee: {
      amount: { amountMinor: 250, currency: 'EUR' },
      treatment: 'separate',
      transaction: {
        id: 'transaction-synthetic-fee-001',
        tenantId: 'tenant-synthetic-001',
        accountId: 'account-synthetic-eur-001',
        amountMinor: -250,
        currency: 'EUR',
      },
    },
  });
  assert.equal(result.fee.transactionId, 'transaction-synthetic-fee-001');
});

test('transfers reject same-account, cross-tenant, and inconsistent currency legs', () => {
  assert.throws(
    () => transfer({ destinationAccount: sourceAccount }),
    RangeError,
  );
  assert.throws(
    () =>
      transfer({
        destinationAccount: validateAccountDefinition({
          ...destinationAccount,
          tenantId: 'tenant-synthetic-other',
        }),
      }),
    RangeError,
  );
  assert.throws(
    () =>
      transfer({
        sourceAmount: { amountMinor: 10000, currency: 'USD' },
      }),
    RangeError,
  );
});

test('transfer magnitudes and fee treatment are explicit and validated', () => {
  assert.throws(
    () => transfer({ sourceAmount: { amountMinor: -100, currency: 'EUR' } }),
    RangeError,
  );
  assert.throws(
    () =>
      transfer({
        fee: {
          amount: { amountMinor: 10100, currency: 'EUR' },
          treatment: 'included',
        },
      }),
    RangeError,
  );
  assert.throws(
    () =>
      transfer({
        fee: {
          amount: { amountMinor: 100, currency: 'EUR' },
          treatment: 'separate',
          transaction: {
            id: 'transaction-synthetic-fee-001',
            tenantId: 'tenant-synthetic-001',
            accountId: 'account-synthetic-eur-001',
            amountMinor: -99,
            currency: 'EUR',
          },
        },
      }),
    RangeError,
  );
  assert.throws(
    () =>
      transfer({
        fee: {
          amount: { amountMinor: 100, currency: 'EUR' },
          treatment: 'separate',
        },
      }),
    TypeError,
  );
});
