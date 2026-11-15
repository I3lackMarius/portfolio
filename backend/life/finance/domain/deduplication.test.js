import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  classifyTransactionMatch,
  createEventCandidateFingerprint,
  createExactFingerprint,
} from './deduplication.js';

const exactProviderIdentity = (overrides = {}) =>
  createExactFingerprint({
    tenantId: 'tenant-synthetic-001',
    accountId: 'account-synthetic-001',
    sourceKey: 'sample-bank',
    providerTransactionId: 'provider-tx-synthetic-001',
    providerIdIsStable: true,
    ...overrides,
  });

const eventCandidate = (overrides = {}) =>
  createEventCandidateFingerprint({
    tenantId: 'tenant-synthetic-001',
    accountId: 'account-synthetic-001',
    bookingDate: '2026-11-15',
    amountMinor: -1250,
    currency: 'EUR',
    description: ' Synthetic   Example Market ',
    counterparty: 'Example Market',
    ...overrides,
  });

test('stable provider identifiers are fingerprinted within tenant, account, and source', () => {
  const exact = exactProviderIdentity();
  assert.equal(exact, exactProviderIdentity());
  assert.notEqual(
    exact,
    exactProviderIdentity({ tenantId: 'tenant-synthetic-other' }),
  );
  assert.notEqual(
    exact,
    exactProviderIdentity({ accountId: 'account-synthetic-other' }),
  );
  assert.notEqual(
    exact,
    exactProviderIdentity({ sourceKey: 'other-bank' }),
  );
});

test('provider identifiers are not exact identities unless the adapter declares them stable', () => {
  assert.throws(
    () => exactProviderIdentity({ providerIdIsStable: false }),
    TypeError,
  );
  assert.throws(
    () =>
      createExactFingerprint({
        tenantId: 'tenant-synthetic-001',
        accountId: 'account-synthetic-001',
        sourceKey: 'sample-bank',
      }),
    TypeError,
  );
});

test('an exact file-row fingerprint is idempotent for the same source row', () => {
  const input = {
    tenantId: 'tenant-synthetic-001',
    accountId: 'account-synthetic-001',
    sourceKey: 'sample-csv',
    fileDigest: 'a'.repeat(64),
    rowNumber: 4,
  };
  assert.equal(createExactFingerprint(input), createExactFingerprint(input));
  assert.notEqual(
    createExactFingerprint(input),
    createExactFingerprint({ ...input, rowNumber: 5 }),
  );
  assert.throws(
    () => createExactFingerprint({ ...input, fileDigest: 'not-a-digest' }),
    TypeError,
  );
});

test('event candidates normalize text but retain tenant/account and amount scope', () => {
  const baseline = eventCandidate();
  assert.equal(
    baseline.signature,
    eventCandidate({
      description: 'synthetic example market',
      counterparty: ' example market ',
    }).signature,
  );
  assert.notEqual(
    baseline.signature,
    eventCandidate({ tenantId: 'tenant-synthetic-other' }).signature,
  );
  assert.notEqual(
    baseline.signature,
    eventCandidate({ accountId: 'account-synthetic-other' }).signature,
  );
  assert.notEqual(
    baseline.signature,
    eventCandidate({ amountMinor: -1300 }).signature,
  );
  assert.notEqual(
    baseline.signature,
    eventCandidate({ currency: 'USD' }).signature,
  );
});

test('ambiguous equivalent events are review candidates, never exact duplicates', () => {
  const first = {
    id: 'transaction-synthetic-001',
    tenantId: 'tenant-synthetic-001',
    accountId: 'account-synthetic-001',
    eventCandidateFingerprint: eventCandidate(),
  };
  const second = {
    id: 'transaction-synthetic-002',
    tenantId: 'tenant-synthetic-001',
    accountId: 'account-synthetic-001',
    eventCandidateFingerprint: eventCandidate(),
  };
  assert.equal(classifyTransactionMatch(first, second), 'review_candidate');
  assert.equal(
    classifyTransactionMatch(
      { exactFingerprint: exactProviderIdentity(), ...first },
      { exactFingerprint: exactProviderIdentity(), ...second },
    ),
    'exact',
  );
  assert.equal(
    classifyTransactionMatch(
      first,
      { ...second, id: first.id },
    ),
    'same_record',
  );
  assert.equal(
    classifyTransactionMatch(first, {
      ...second,
      id: first.id,
      tenantId: 'tenant-synthetic-other',
      eventCandidateFingerprint: eventCandidate({
        tenantId: 'tenant-synthetic-other',
      }),
    }),
    'none',
  );
  assert.notEqual(
    classifyTransactionMatch({ id: first.id }, { id: first.id }),
    'same_record',
  );
});

test('candidate matching tolerates a bounded pending-to-booked date shift', () => {
  const pending = {
    eventCandidateFingerprint: eventCandidate({
      bookingDate: '2026-11-14',
    }),
  };
  const booked = {
    eventCandidateFingerprint: eventCandidate({
      bookingDate: '2026-11-16',
    }),
  };
  assert.equal(classifyTransactionMatch(pending, booked), 'review_candidate');
  assert.equal(
    classifyTransactionMatch(
      pending,
      {
        eventCandidateFingerprint: eventCandidate({
          bookingDate: '2026-11-20',
        }),
      },
    ),
    'none',
  );
  assert.equal(
    classifyTransactionMatch(
      { exactFingerprint: '' },
      { exactFingerprint: '' },
    ),
    'none',
  );
});

test('same-day identical legitimate purchases remain separately representable', () => {
  const purchases = [
    { id: 'transaction-synthetic-a', eventCandidateFingerprint: eventCandidate() },
    { id: 'transaction-synthetic-b', eventCandidateFingerprint: eventCandidate() },
  ];
  assert.notEqual(purchases[0].id, purchases[1].id);
  assert.equal(
    classifyTransactionMatch(purchases[0], purchases[1]),
    'review_candidate',
  );
});

test('invalid candidate date windows are rejected', () => {
  assert.throws(
    () => classifyTransactionMatch({}, {}, { maxDateDifferenceDays: -1 }),
    TypeError,
  );
});
