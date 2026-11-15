import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  syntheticFinanceAccounts,
  syntheticFinanceTransactions,
} from './syntheticFinance.js';
import { validateAccountDefinition } from '../domain/accounts.js';
import { validateCanonicalTransaction } from '../domain/transactions.js';
import {
  classifyTransactionMatch,
  createEventCandidateFingerprint,
} from '../domain/deduplication.js';

test('synthetic fixtures contain no raw bank account reference and satisfy domain contracts', () => {
  const accounts = syntheticFinanceAccounts.map(validateAccountDefinition);
  assert.ok(accounts.every((account) => account.tenantId === 'tenant-synthetic-001'));
  const transactions = syntheticFinanceTransactions.map((transaction) => {
    const account = accounts.find(({ id }) => id === transaction.accountId);
    return validateCanonicalTransaction(transaction, account);
  });
  assert.equal(transactions.length, 2);
  assert.equal('iban' in syntheticFinanceAccounts[0], false);
  assert.equal('cardNumber' in syntheticFinanceAccounts[0], false);
});

test('synthetic cross-source identical events are review candidates only', () => {
  const [imported, synchronized] = syntheticFinanceTransactions;
  const importedCandidate = createEventCandidateFingerprint({
    tenantId: imported.tenantId,
    accountId: imported.accountId,
    bookingDate: imported.bookingDate,
    amountMinor: imported.amountMinor,
    currency: imported.currency,
    description: imported.description,
  });
  const synchronizedCandidate = createEventCandidateFingerprint({
    tenantId: synchronized.tenantId,
    accountId: synchronized.accountId,
    bookingDate: synchronized.bookingDate,
    amountMinor: synchronized.amountMinor,
    currency: synchronized.currency,
    description: synchronized.description,
  });
  assert.equal(
    importedCandidate.signature,
    synchronizedCandidate.signature,
  );
  assert.equal(
    classifyTransactionMatch(
      {
        ...imported,
        eventCandidateFingerprint: importedCandidate,
      },
      {
        ...synchronized,
        eventCandidateFingerprint: synchronizedCandidate,
      },
    ),
    'review_candidate',
  );
});
