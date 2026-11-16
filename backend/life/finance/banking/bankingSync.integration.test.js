import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import test, { after, before, beforeEach } from 'node:test';
import FinanceAccount from '../models/financeAccountSchema.js';
import FinanceAudit from '../models/financeAuditSchema.js';
import FinanceCategoryRule from '../models/financeCategoryRuleSchema.js';
import FinanceTransaction from '../models/financeTransactionSchema.js';
import { financeAuditRepository } from '../repositories/financeAuditRepository.js';
import FinanceAccountLink from './models/financeAccountLinkSchema.js';
import FinanceBankBalanceSnapshot from './models/financeBankBalanceSnapshotSchema.js';
import FinanceBankConnection from './models/financeBankConnectionSchema.js';
import FinanceBankReviewCandidate from './models/financeBankReviewCandidateSchema.js';
import FinanceBankSyncLease from './models/financeBankSyncLeaseSchema.js';
import FinanceBankSyncRun from './models/financeBankSyncRunSchema.js';
import { encryptProviderReference, digestProviderIdentity } from './cryptography.js';
import { createFinanceBankSyncService } from './financeBankSyncService.js';
import { financeBankingSyncRepository } from './bankingSyncRepository.js';
import { runFinanceTransaction } from '../services/transactionRunner.js';

const config = {
  enabled: true,
  configured: true,
  environment: 'SANDBOX',
  activeDataKeyVersion: 'v1',
  dataKeys: new Map([['v1', Buffer.alloc(32, 19)]]),
};
const accountUid = '7c9eac7c-6e5f-45bf-91c3-0c560e30e6d9';
const sessionUid = '95e8926d-2f72-4027-aab3-29e8c5c6e8ac';
const validUntil = new Date('2026-04-01T00:00:00.000Z');
const idempotencyHeader = 'bank-sync-test-key-0001';

let mongo;
let service;
let tenantId;
let userId;
let connection;
let accountLink;
let account;
let clock;
let currentMembership;
let currentEntitlement;
let currentRole;
let transactions;
let expectedRange;

const context = (overrides = {}) => ({
  user: { _id: userId },
  life: {
    tenant: { _id: tenantId },
    membership: { role: 'owner' },
  },
  params: {
    connectionId: String(connection._id),
    accountLinkId: String(accountLink._id),
  },
  query: {},
  body: {
    mode: 'initial',
    from: '2026-03-01',
    to: '2026-03-05',
  },
  headers: { 'idempotency-key': idempotencyHeader },
  get(name) {
    return name.toLowerCase() === 'idempotency-key'
      ? this.headers['idempotency-key']
      : undefined;
  },
  ...overrides,
});

const defaultTransactions = () => [
  {
    status: 'BOOK',
    transaction_amount: { amount: '12.34', currency: 'EUR' },
    credit_debit_indicator: 'CRDT',
    booking_date: '2026-03-02',
    entry_reference: 'synthetic-entry-001',
    transaction_id: 'temporary-transaction-001',
    remittance_information: ['Synthetic refund'],
  },
  {
    status: 'PDNG',
    transaction_amount: { amount: '5.00', currency: 'EUR' },
    credit_debit_indicator: 'DBIT',
    transaction_date: '2026-03-03',
    transaction_id: 'temporary-pending-001',
    remittance_information: ['Synthetic pending purchase'],
  },
  {
    status: 'BOOK',
    transaction_amount: { amount: '2.00', currency: 'EUR' },
    credit_debit_indicator: 'DBIT',
    booking_date: '2026-03-03',
    transaction_id: 'booked-without-stable-reference',
  },
  {
    status: 'FUTURE',
    transaction_amount: { amount: '1.00', currency: 'EUR' },
    credit_debit_indicator: 'DBIT',
    booking_date: '2026-03-04',
    entry_reference: 'synthetic-entry-unknown',
  },
];

const createProviderClient = () => ({
  async getSession() {
    return {
      status: 'AUTHORIZED',
      access: { valid_until: validUntil.toISOString() },
      accounts: [accountUid],
    };
  },
  async getAccountBalances() {
    return {
      balances: [
        {
          name: 'Closing booked',
          balance_type: 'CLBD',
          balance_amount: { amount: '25.00', currency: 'EUR' },
          reference_date: '2026-03-04',
        },
      ],
    };
  },
  async getAccountTransactions(_uid, request) {
    assert.equal(request.dateFrom, expectedRange.from);
    assert.equal(request.dateTo, expectedRange.to);
    return { transactions, continuation_key: undefined };
  },
});

const createService = ({ client = createProviderClient(), auditRepository } = {}) =>
  createFinanceBankSyncService({
    configurationLoader: async () => config,
    client,
    ...(auditRepository ? { auditRepository } : {}),
    membershipService: {
      async resolveActiveMembershipAndTenant() {
        return currentMembership
          ? { membership: { role: currentRole } }
          : null;
      },
    },
    entitlementService: {
      async resolveEntitlementAccess() {
        return { allowed: currentEntitlement };
      },
    },
    now: () => new Date(clock),
  });

const cleanModels = async () =>
  Promise.all(
    [
      FinanceAccount,
      FinanceAudit,
      FinanceCategoryRule,
      FinanceTransaction,
      FinanceAccountLink,
      FinanceBankBalanceSnapshot,
      FinanceBankConnection,
      FinanceBankReviewCandidate,
      FinanceBankSyncLease,
      FinanceBankSyncRun,
    ].map((model) => model.deleteMany({})),
  );

before(
  async () => {
    mongo = await MongoMemoryReplSet.create({
      binary: { version: '7.0.14' },
      replSet: { count: 1 },
      instanceOpts: [{ dbName: 'life2_p06b_banking_sync_test' }],
    });
    await mongoose.connect(mongo.getUri());
    await Promise.all(
      [
        FinanceAccount,
        FinanceAudit,
        FinanceCategoryRule,
        FinanceTransaction,
        FinanceAccountLink,
        FinanceBankBalanceSnapshot,
        FinanceBankConnection,
        FinanceBankReviewCandidate,
        FinanceBankSyncLease,
        FinanceBankSyncRun,
      ].map((model) => model.init()),
    );
  },
  { timeout: 180_000 },
);

beforeEach(async () => {
  await cleanModels();
  tenantId = new mongoose.Types.ObjectId();
  userId = new mongoose.Types.ObjectId();
  clock = new Date('2026-03-05T12:00:00.000Z');
  currentMembership = true;
  currentEntitlement = true;
  currentRole = 'owner';
  transactions = defaultTransactions();
  expectedRange = { from: '2026-03-01', to: '2026-03-05' };
  account = await FinanceAccount.create({
    tenantId,
    name: 'Synthetic Bank Account',
    type: 'checking',
    currency: 'EUR',
    openingBalanceMinor: 10_000,
    openingDate: '2026-01-01',
    createdBy: userId,
    updatedBy: userId,
  });
  connection = await FinanceBankConnection.create({
    tenantId,
    provider: 'enable_banking',
    environment: 'SANDBOX',
    aspspName: 'Synthetic Bank',
    aspspCountry: 'FI',
    psuType: 'personal',
    status: 'authorized',
    providerSession: encryptProviderReference(sessionUid, config),
    providerSessionDigest: digestProviderIdentity(sessionUid, config).digest,
    authorizedAt: new Date('2026-03-01T00:00:00.000Z'),
    consentExpiresAt: validUntil,
    createdBy: userId,
  });
  accountLink = await FinanceAccountLink.create({
    tenantId,
    provider: 'enable_banking',
    connectionId: connection._id,
    financeAccountId: account._id,
    providerAccountUid: encryptProviderReference(accountUid, config),
    providerAccountUidDigest: digestProviderIdentity(accountUid, config).digest,
    currency: 'EUR',
    status: 'linked',
  });
  service = createService();
});

after(
  async () => {
    await mongoose.disconnect();
    await mongo?.stop();
  },
  { timeout: 30_000 },
);

test('bank sync imports only booked stable entries and stages pending and ambiguous rows', async () => {
  await FinanceCategoryRule.create({
    tenantId,
    name: 'Synthetic bank salary rule',
    priority: 10,
    conditions: [
      { field: 'description', operator: 'contains', value: 'Synthetic refund' },
    ],
    categoryId: 'system:salary',
    kind: 'income',
    createdBy: userId,
    updatedBy: userId,
  });
  const result = await service.runSync(context());
  assert.equal(result.status, 'completed');
  assert.deepEqual(result.counts, {
    pages: 1,
    received: 4,
    imported: 1,
    duplicates: 0,
    reviewCandidates: 2,
    pending: 1,
    invalid: 1,
    snapshots: 1,
  });
  const [stored] = await FinanceTransaction.find({ tenantId }).lean();
  assert.equal(stored.amountMinor, 1234);
  assert.equal(stored.direction, 'increase');
  assert.equal(stored.cashflowKind, 'income');
  assert.equal(stored.cashflowMinor, 1234);
  assert.equal(stored.origin, 'bank_sync');
  assert.equal(stored.categoryId, 'system:salary');
  assert.equal(stored.categoryOrigin, 'rule');
  assert.equal(
    stored.bankIdentity.entryReferenceDigests[0].digest.length,
    64,
  );
  assert.equal(
    JSON.stringify(stored).includes('synthetic-entry-001'),
    false,
  );
  const refreshedAccount = await FinanceAccount.findById(account._id).lean();
  assert.equal(refreshedAccount.ledgerRevision, 1);
  assert.equal(
    await FinanceBankBalanceSnapshot.countDocuments({ tenantId }),
    1,
  );
  assert.equal(
    await FinanceBankReviewCandidate.countDocuments({
      tenantId,
      status: 'pending',
    }),
    3,
  );
  await FinanceTransaction.create({
    tenantId,
    accountId: account._id,
    amountMinor: 500,
    currency: 'EUR',
    direction: 'increase',
    bookingDate: '2026-03-05',
    description: 'Synthetic later movement',
    cashflowKind: 'income',
    cashflowMinor: 500,
    status: 'booked',
    origin: 'manual',
    createdBy: userId,
    updatedBy: userId,
  });
  const balances = await service.listBalances(
    context({ params: { financeAccountId: String(account._id) } }),
  );
  assert.equal(balances.ledger.amountMinor, 11_734);
  assert.equal(balances.comparison.status, 'comparison_only');
  assert.equal(balances.comparison.balanceType, 'CLBD');
  assert.equal(balances.comparison.referenceDate, '2026-03-04');
  assert.equal(balances.comparison.ledgerAmountMinor, 11_234);
  assert.equal(balances.comparison.differenceMinor, 8_734);
});

test('bank sync follows continuation keys across empty pages', async () => {
  const client = createProviderClient();
  const continuationKeys = [];
  let page = 0;
  client.getAccountTransactions = async (_uid, request) => {
    continuationKeys.push(request.continuationKey);
    page += 1;
    if (page === 1) {
      return {
        transactions: [defaultTransactions()[0]],
        continuation_key: 'synthetic-page-2',
      };
    }
    if (page === 2) {
      return { transactions: [], continuation_key: 'synthetic-page-3' };
    }
    return {
      transactions: [defaultTransactions()[1]],
      continuation_key: undefined,
    };
  };
  service = createService({ client });

  const result = await service.runSync(context());

  assert.deepEqual(continuationKeys, [
    undefined,
    'synthetic-page-2',
    'synthetic-page-3',
  ]);
  assert.equal(result.counts.pages, 3);
  assert.equal(result.counts.received, 2);
  assert.equal(result.counts.imported, 1);
  assert.equal(result.counts.pending, 1);
});

test('interrupted pagination commits no ledger or snapshot and advances no checkpoint', async () => {
  const client = createProviderClient();
  let page = 0;
  client.getAccountTransactions = async () => {
    page += 1;
    if (page === 1) {
      return {
        transactions: [defaultTransactions()[0]],
        continuation_key: 'synthetic-next-page',
      };
    }
    throw Object.assign(new Error('Synthetic provider interruption'), {
      code: 'SYNTHETIC_PROVIDER_INTERRUPTED',
    });
  };
  service = createService({ client });

  await assert.rejects(() => service.runSync(context()), {
    code: 'SYNTHETIC_PROVIDER_INTERRUPTED',
  });
  assert.equal(await FinanceTransaction.countDocuments({ tenantId }), 0);
  assert.equal(
    await FinanceBankBalanceSnapshot.countDocuments({ tenantId }),
    0,
  );
  const failedRun = await FinanceBankSyncRun.findOne({ tenantId }).lean();
  assert.equal(failedRun.status, 'failed');

  await assert.rejects(
    () =>
      service.runSync(
        context({
          body: { mode: 'incremental' },
          headers: { 'idempotency-key': 'bank-sync-no-checkpoint-key' },
          get(name) {
            return name.toLowerCase() === 'idempotency-key'
              ? this.headers['idempotency-key']
              : undefined;
          },
        }),
      ),
    { code: 'FINANCE_BANK_SYNC_INITIAL_REQUIRED' },
  );
});

test('concurrent sync for one account link is rejected while a lease is held', async () => {
  const client = createProviderClient();
  let signalFetchStarted;
  const fetchStarted = new Promise((resolve) => {
    signalFetchStarted = resolve;
  });
  let releaseFetch;
  const fetchGate = new Promise((resolve) => {
    releaseFetch = resolve;
  });
  client.getAccountTransactions = async () => {
    signalFetchStarted();
    await fetchGate;
    return { transactions: [], continuation_key: undefined };
  };
  service = createService({ client });

  const firstRun = service.runSync(context());
  await fetchStarted;
  try {
    await assert.rejects(
      () =>
        service.runSync(
          context({
            headers: { 'idempotency-key': 'bank-sync-concurrent-key-02' },
            get(name) {
              return name.toLowerCase() === 'idempotency-key'
                ? this.headers['idempotency-key']
                : undefined;
            },
          }),
        ),
      { code: 'FINANCE_BANK_SYNC_ALREADY_RUNNING' },
    );
  } finally {
    releaseFetch();
  }
  assert.equal((await firstRun).status, 'completed');
});

test('transaction failure rolls back bank movement and balance snapshot together', async () => {
  transactions = [defaultTransactions()[0]];
  const failingAuditRepository = {
    ...financeAuditRepository,
    async create(record, session) {
      if (record.entityType === 'bankSync') {
        throw Object.assign(new Error('Synthetic audit persistence failure'), {
          code: 'SYNTHETIC_AUDIT_FAILURE',
        });
      }
      return financeAuditRepository.create(record, session);
    },
  };
  service = createService({ auditRepository: failingAuditRepository });

  await assert.rejects(() => service.runSync(context()), {
    code: 'SYNTHETIC_AUDIT_FAILURE',
  });
  assert.equal(await FinanceTransaction.countDocuments({ tenantId }), 0);
  assert.equal(
    await FinanceBankBalanceSnapshot.countDocuments({ tenantId }),
    0,
  );
  assert.equal(
    (await FinanceAccount.findById(account._id)).ledgerRevision,
    0,
  );
});

test('bank sync is idempotent and suppresses repeated stable references', async () => {
  const first = await service.runSync(context());
  const replay = await service.runSync(context());
  assert.equal(replay.id, first.id);

  const second = await service.runSync(
    context({
      headers: { 'idempotency-key': 'bank-sync-test-key-0002' },
      get(name) {
        return name.toLowerCase() === 'idempotency-key'
          ? this.headers['idempotency-key']
          : undefined;
      },
    }),
  );
  assert.equal(second.counts.imported, 0);
  assert.equal(second.counts.duplicates, 1);
  assert.equal(await FinanceTransaction.countDocuments({ tenantId }), 1);
  assert.equal(
    (await FinanceAccount.findById(account._id)).ledgerRevision,
    1,
  );
});

test('incremental idempotency uses original request parameters after later runs', async () => {
  await service.runSync(context());
  const incrementalRequest = {
    mode: 'incremental',
  };
  const idempotentContext = (key) =>
    context({
      body: incrementalRequest,
      headers: { 'idempotency-key': key },
      get(name) {
        return name.toLowerCase() === 'idempotency-key'
          ? this.headers['idempotency-key']
          : undefined;
      },
    });

  expectedRange = { from: '2026-03-02', to: '2026-03-05' };
  const original = await service.runSync(
    idempotentContext('bank-sync-incremental-key-01'),
  );
  expectedRange = { from: '2026-03-02', to: '2026-03-10' };
  await service.runSync(
    context({
      body: { mode: 'incremental', to: '2026-03-10' },
      headers: { 'idempotency-key': 'bank-sync-incremental-key-02' },
      get(name) {
        return name.toLowerCase() === 'idempotency-key'
          ? this.headers['idempotency-key']
          : undefined;
      },
    }),
  );

  const replay = await service.runSync(
    idempotentContext('bank-sync-incremental-key-01'),
  );
  assert.equal(replay.id, original.id);
});

test('cross-source matches are reviewed and can be imported as distinct movements', async () => {
  transactions = [defaultTransactions()[0]];
  await FinanceTransaction.create({
    tenantId,
    accountId: account._id,
    amountMinor: 1234,
    currency: 'EUR',
    direction: 'increase',
    bookingDate: '2026-03-02',
    description: 'Synthetic refund',
    cashflowKind: 'income',
    cashflowMinor: 1234,
    status: 'booked',
    origin: 'manual',
    createdBy: userId,
    updatedBy: userId,
  });
  const run = await service.runSync(context());
  assert.equal(run.counts.imported, 0);
  assert.equal(run.counts.reviewCandidates, 1);
  const candidate = await FinanceBankReviewCandidate.findOne({
    tenantId,
    kind: 'possible_duplicate',
  });
  assert.ok(candidate);
  const review = await service.listCandidates(
    context({ query: { connectionId: String(connection._id) } }),
  );
  assert.equal(review.items[0].candidateTransactions.length, 1);
  assert.equal(
    review.items[0].candidateTransactions[0].description,
    'Synthetic refund',
  );

  const resolved = await service.resolveCandidate(
    context({
      params: { candidateId: String(candidate._id) },
      body: { decision: 'import_distinct' },
    }),
  );
  assert.equal(resolved.status, 'resolved');
  assert.equal(resolved.decision, 'import_distinct');
  assert.equal(await FinanceTransaction.countDocuments({ tenantId }), 2);
  assert.equal(
    await FinanceTransaction.countDocuments({
      tenantId,
      origin: 'bank_sync',
    }),
    1,
  );
  assert.equal(
    (await FinanceAccount.findById(account._id)).ledgerRevision,
    1,
  );
});

test('Finance members can read banking history and balances but cannot sync', async () => {
  await service.runSync(context());
  currentRole = 'member';
  service = createService();

  const runs = await service.listRuns(context());
  const candidates = await service.listCandidates(
    context({ query: { connectionId: String(connection._id) } }),
  );
  const balances = await service.listBalances(
    context({ params: { financeAccountId: String(account._id) } }),
  );

  assert.equal(runs.items.length, 1);
  assert.equal(candidates.items.length, 3);
  assert.equal(balances.ledger.status, 'available');
  await assert.rejects(() => service.runSync(context()), {
    code: 'FINANCE_OWNER_REQUIRED',
  });
});

test('reviewing a match links its stable identity to the existing ledger row', async () => {
  transactions = [defaultTransactions()[0]];
  const [manual] = await FinanceTransaction.create([
    {
      tenantId,
      accountId: account._id,
      amountMinor: 1234,
      currency: 'EUR',
      direction: 'increase',
      bookingDate: '2026-03-01',
      description: 'Different CSV merchant label',
      cashflowKind: 'income',
      cashflowMinor: 1234,
      status: 'booked',
      origin: 'manual',
      createdBy: userId,
      updatedBy: userId,
    },
  ]);
  await service.runSync(context());
  const candidate = await FinanceBankReviewCandidate.findOne({
    tenantId,
    kind: 'possible_duplicate',
  });
  const resolved = await service.resolveCandidate(
    context({
      params: { candidateId: String(candidate._id) },
      body: {
        decision: 'link',
        candidateTransactionId: String(manual._id),
      },
    }),
  );
  assert.equal(resolved.decision, 'link');
  const linked = await FinanceTransaction.findById(manual._id).lean();
  assert.equal(linked.bankIdentity.entryReferenceDigests.length, 1);

  const nextRun = await service.runSync(
    context({
      headers: { 'idempotency-key': 'bank-sync-test-key-0003' },
      get(name) {
        return name.toLowerCase() === 'idempotency-key'
          ? this.headers['idempotency-key']
          : undefined;
      },
    }),
  );
  assert.equal(nextRun.counts.duplicates, 1);
  assert.equal(await FinanceTransaction.countDocuments({ tenantId }), 1);
});

test('membership revoked during provider reads prevents ledger and snapshot writes', async () => {
  const client = createProviderClient();
  client.getAccountTransactions = async () => {
    currentMembership = false;
    return { transactions, continuation_key: undefined };
  };
  service = createService({ client });
  await assert.rejects(() => service.runSync(context()), {
    code: 'TENANT_ACCESS_DENIED',
  });
  assert.equal(await FinanceTransaction.countDocuments({ tenantId }), 0);
  assert.equal(
    await FinanceBankBalanceSnapshot.countDocuments({ tenantId }),
    0,
  );
  const run = await FinanceBankSyncRun.findOne({ tenantId }).lean();
  assert.equal(run.status, 'failed');
  assert.equal(run.errorCode, 'TENANT_ACCESS_DENIED');
});

test('Finance entitlement revoked during provider reads prevents persistence', async () => {
  const client = createProviderClient();
  client.getAccountTransactions = async () => {
    currentEntitlement = false;
    return { transactions, continuation_key: undefined };
  };
  service = createService({ client });

  await assert.rejects(() => service.runSync(context()), {
    code: 'MODULE_ACCESS_DENIED',
  });
  assert.equal(await FinanceTransaction.countDocuments({ tenantId }), 0);
  assert.equal(
    await FinanceBankBalanceSnapshot.countDocuments({ tenantId }),
    0,
  );
  const run = await FinanceBankSyncRun.findOne({ tenantId }).lean();
  assert.equal(run.status, 'failed');
  assert.equal(run.errorCode, 'MODULE_ACCESS_DENIED');
});

test('sync resources cannot be accessed through a different tenant context', async () => {
  let providerCalls = 0;
  const client = createProviderClient();
  client.getSession = async () => {
    providerCalls += 1;
    return {
      status: 'AUTHORIZED',
      access: { valid_until: validUntil.toISOString() },
      accounts: [accountUid],
    };
  };
  service = createService({ client });

  await assert.rejects(
    () =>
      service.runSync(
        context({
          life: {
            tenant: { _id: new mongoose.Types.ObjectId() },
            membership: { role: 'owner' },
          },
        }),
      ),
    { code: 'ENABLE_BANKING_CONNECTION_NOT_FOUND' },
  );
  assert.equal(providerCalls, 0);
  assert.equal(await FinanceBankSyncRun.countDocuments({ tenantId }), 0);
});

test('lease fencing prevents an expired run from committing after takeover', async () => {
  const firstRun = new mongoose.Types.ObjectId();
  const secondRun = new mongoose.Types.ObjectId();
  const firstNow = new Date('2026-03-05T12:00:00.000Z');
  const firstLease = await runFinanceTransaction((session) =>
    financeBankingSyncRepository.acquireLease(
      tenantId,
      accountLink._id,
      firstRun,
      firstNow,
      1000,
      { session },
    ),
  );
  const secondNow = new Date(firstNow.getTime() + 1001);
  const secondLease = await runFinanceTransaction((session) =>
    financeBankingSyncRepository.acquireLease(
      tenantId,
      accountLink._id,
      secondRun,
      secondNow,
      1000,
      { session },
    ),
  );
  assert.equal(secondLease.fencingToken, firstLease.fencingToken + 1);
  assert.equal(
    await financeBankingSyncRepository.hasCurrentLease(
      tenantId,
      accountLink._id,
      firstRun,
      firstLease.fencingToken,
      secondNow,
    ),
    null,
  );
  assert.ok(
    await financeBankingSyncRepository.hasCurrentLease(
      tenantId,
      accountLink._id,
      secondRun,
      secondLease.fencingToken,
      secondNow,
    ),
  );
});
