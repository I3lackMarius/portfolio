import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import test, { after, before, beforeEach } from 'node:test';
import { entitlementRepository } from '../../core/entitlementRepository.js';
import { membershipRepository } from '../../core/membershipRepository.js';
import { tenantService } from '../../core/tenantService.js';
import { runFinanceTransaction } from '../services/transactionRunner.js';
import FinanceAccountLink from './models/financeAccountLinkSchema.js';
import FinanceBankAuthorization from './models/financeBankAuthorizationSchema.js';
import FinanceBankConnection from './models/financeBankConnectionSchema.js';
import FinanceAccount from '../models/financeAccountSchema.js';
import { createFinanceBankingService } from './financeBankingService.js';

const redirectUrl =
  'https://portfolio.example.test/private/modules/finance/banking/callback';
const accountUid = '7c9eac7c-6e5f-45bf-91c3-0c560e30e6d9';
const renewedAccountUid = '8d4a9b5b-1e4d-40bc-a687-2caad42f078e';
const providerAccounts = (uid) => [
  {
    uid,
    currency: 'EUR',
    identification_hash: 'synthetic-bank-account-identity',
    identification_hashes: ['synthetic-bank-account-identity'],
    cash_account_type: 'CACC',
  },
];
const aspsp = {
  name: 'Synthetic Bank',
  country: 'FI',
  psu_types: ['personal'],
  auth_methods: [
    {
      name: 'REDIRECT',
      psu_type: 'personal',
      approach: 'REDIRECT',
      hidden_method: false,
    },
  ],
  maximum_consent_validity: 15_552_000,
  beta: false,
};

let mongo;
let service;
let userId;
let tenant;
let now;
let authorizedCodes;
let deletedSessions;
let authorizationRequests;
let sessionCounter;
let sessionStatus;

const config = {
  enabled: true,
  configured: true,
  environment: 'SANDBOX',
  applicationId: 'synthetic-app-id',
  redirectUrl,
  activeDataKeyVersion: 'v1',
  dataKeys: new Map([['v1', Buffer.alloc(32, 13)]]),
};

const requestContext = (overrides = {}) => ({
  user: { _id: userId },
  life: {
    tenant,
    membership: { role: 'owner' },
  },
  query: {},
  params: {},
  body: {},
  ...overrides,
});

const createProviderClient = () => ({
  async getApplication() {
    return {
      environment: 'SANDBOX',
      active: true,
      redirect_urls: [redirectUrl],
      services: ['AIS'],
    };
  },
  async listAspsps() {
    return { aspsps: [aspsp] };
  },
  async startAuthorization(body) {
    authorizationRequests.push(body);
    return { url: 'https://auth.enablebanking.com/ais/start?synthetic=1' };
  },
  async authorizeSession(code) {
    authorizedCodes.push(code);
    sessionCounter += 1;
    const uid = sessionCounter === 1 ? accountUid : renewedAccountUid;
    return {
      session_id: `95e8926d-2f72-4027-aab3-${String(sessionCounter).padStart(12, '0')}`,
      accounts: providerAccounts(uid),
      aspsp: { name: aspsp.name, country: aspsp.country },
      psu_type: 'personal',
      access: {
        valid_until: authorizationRequests.at(-1).access.valid_until,
        balances: true,
        transactions: true,
      },
    };
  },
  async getSession() {
    return {
      status: sessionStatus,
      access: { valid_until: authorizationRequests.at(-1).access.valid_until },
      accounts: [sessionCounter === 1 ? accountUid : renewedAccountUid],
    };
  },
  async deleteSession(sessionId) {
    deletedSessions.push(sessionId);
    return { message: 'OK' };
  },
});

const createAuthorization = async ({ renewalConnectionId } = {}) => {
  const result = await service.startAuthorization(
    requestContext({
      body: {
        aspspName: aspsp.name,
        country: aspsp.country,
        psuType: 'personal',
        ...(renewalConnectionId ? { renewalConnectionId } : {}),
      },
    }),
  );
  return { result, state: authorizationRequests.at(-1).state };
};

const callback = (state, code, overrides = {}) =>
  service.callback(
    requestContext({
      method: 'POST',
      body: { state, code },
      ...overrides,
    }),
  );

const createFinanceAccount = () =>
  FinanceAccount.create({
    tenantId: tenant._id,
    name: 'Synthetic Checking',
    type: 'checking',
    currency: 'EUR',
    createdBy: userId,
    updatedBy: userId,
  });

before(
  async () => {
    mongo = await MongoMemoryReplSet.create({
      binary: { version: '7.0.14' },
      replSet: { count: 1 },
      instanceOpts: [{ dbName: 'life2_p06a_banking_test' }],
    });
    await mongoose.connect(mongo.getUri());
    await Promise.all([
      FinanceAccount.init(),
      FinanceAccountLink.init(),
      FinanceBankAuthorization.init(),
      FinanceBankConnection.init(),
    ]);
  },
  { timeout: 180_000 },
);

beforeEach(async () => {
  await Promise.all([
    FinanceAccount.deleteMany({}),
    FinanceAccountLink.deleteMany({}),
    FinanceBankAuthorization.deleteMany({}),
    FinanceBankConnection.deleteMany({}),
  ]);
  userId = new mongoose.Types.ObjectId();
  tenant = await tenantService.createSharedTenant('Synthetic Banking Workspace');
  await membershipRepository.create({
    userId,
    tenantId: tenant._id,
    role: 'owner',
  });
  await entitlementRepository.create({
    tenantId: tenant._id,
    moduleKey: 'finance',
  });
  now = new Date('2026-11-15T12:00:00.000Z');
  authorizedCodes = [];
  deletedSessions = [];
  authorizationRequests = [];
  sessionCounter = 0;
  sessionStatus = 'AUTHORIZED';
  service = createFinanceBankingService({
    configurationLoader: async () => config,
    availabilityLoader: async () => ({
      enabled: true,
      configured: true,
      provider: 'enable_banking',
      environment: 'SANDBOX',
    }),
    client: createProviderClient(),
    runTransaction: runFinanceTransaction,
    now: () => new Date(now),
  });
});

after(
  async () => {
    await mongoose.disconnect();
    await mongo?.stop();
  },
  { timeout: 30_000 },
);

test('authorization callback is state-bound, single-use, and exposes no provider identifiers', async () => {
  const { result, state } = await createAuthorization();
  assert.equal(result.authorizationUrl.startsWith('https://auth.enablebanking.com/'), true);
  assert.equal(Object.hasOwn(result, 'state'), false);

  await assert.rejects(
    () => callback(state, 'synthetic-code', { user: { _id: new mongoose.Types.ObjectId() } }),
    { code: 'ENABLE_BANKING_CALLBACK_USER_MISMATCH' },
  );
  assert.equal(authorizedCodes.length, 0);

  const authorized = await callback(state, 'synthetic-code');
  assert.equal(authorized.status, 'authorized');
  assert.equal(authorizedCodes.length, 1);
  assert.equal(
    JSON.stringify(authorized).includes('95e8926d-2f72-4027-aab3-'),
    false,
  );
  assert.equal(
    JSON.stringify(authorized).includes('synthetic-bank-account-identity'),
    false,
  );
  assert.equal(await FinanceBankConnection.countDocuments({ tenantId: tenant._id }), 1);
  assert.equal(await FinanceAccountLink.countDocuments({ tenantId: tenant._id }), 1);
  assert.equal(await FinanceAccount.countDocuments({ tenantId: tenant._id }), 0);
  assert.equal(
    (await FinanceAccountLink.findOne({ tenantId: tenant._id }).select('+providerAccountUid')).providerAccountUid.ciphertext.includes(accountUid),
    false,
  );
  await assert.rejects(
    () => callback(state, 'replayed-code'),
    { code: 'ENABLE_BANKING_CALLBACK_ALREADY_HANDLED' },
  );
  assert.deepEqual(authorizedCodes, ['synthetic-code']);
});

test('callback revalidates membership and Finance entitlement after consent begins', async () => {
  const { state } = await createAuthorization();
  const membership = await membershipRepository.findByTenantAndUser(
    tenant._id,
    userId,
  );
  await membershipRepository.updateStatus(membership._id, 'suspended');
  await assert.rejects(
    () => callback(state, 'synthetic-code'),
    { code: 'TENANT_ACCESS_DENIED' },
  );
  assert.equal(authorizedCodes.length, 0);
  assert.equal(
    (await FinanceBankAuthorization.findOne({ tenantId: tenant._id })).status,
    'failed',
  );
});

test('callback rejects a revoked Finance entitlement and concurrent replay', async () => {
  const revokedEntitlementAuthorization = await createAuthorization();
  const entitlement = await entitlementRepository.findByTenantAndModule(
    tenant._id,
    'finance',
  );
  await entitlementRepository.updateStatus(entitlement._id, 'revoked');
  await assert.rejects(
    () => callback(revokedEntitlementAuthorization.state, 'revoked-code'),
    { code: 'MODULE_ACCESS_DENIED' },
  );
  assert.equal(authorizedCodes.length, 0);

  await entitlementRepository.updateStatus(entitlement._id, 'active');
  const concurrentAuthorization = await createAuthorization();
  const results = await Promise.allSettled([
    callback(concurrentAuthorization.state, 'concurrent-code'),
    callback(concurrentAuthorization.state, 'concurrent-replay-code'),
  ]);
  assert.equal(results.filter(({ status }) => status === 'fulfilled').length, 1);
  const rejected = results.find(({ status }) => status === 'rejected');
  assert.equal(rejected.reason.code, 'ENABLE_BANKING_CALLBACK_ALREADY_HANDLED');
  assert.equal(authorizedCodes.length, 1);
  assert.equal(
    await FinanceBankConnection.countDocuments({ tenantId: tenant._id }),
    1,
  );
});

test('provider cancellation consumes the state without exchanging an authorization code', async () => {
  const { state } = await createAuthorization();
  const result = await service.callback(
    requestContext({ query: { state, error: 'access_denied' } }),
  );
  assert.deepEqual(result, { status: 'cancelled' });
  assert.equal(authorizedCodes.length, 0);
  assert.equal(await FinanceBankConnection.countDocuments({ tenantId: tenant._id }), 0);
  assert.equal(
    (await FinanceBankAuthorization.findOne({ tenantId: tenant._id })).status,
    'cancelled',
  );
});

test('authorization state expires after its fixed callback window', async () => {
  const { state } = await createAuthorization();
  now = new Date(now.getTime() + 10 * 60 * 1000 + 1);
  await assert.rejects(() => callback(state, 'late-code'), {
    code: 'ENABLE_BANKING_STATE_EXPIRED',
  });
  assert.equal(authorizedCodes.length, 0);
  assert.equal(await FinanceBankConnection.countDocuments({ tenantId: tenant._id }), 0);
  assert.equal(
    (await FinanceBankAuthorization.findOne({ tenantId: tenant._id })).status,
    'expired',
  );
});

test('account links require a tenant-owned matching Finance account and renew without duplication', async () => {
  const financeAccount = await createFinanceAccount();
  const firstAuthorization = await createAuthorization();
  const first = await callback(firstAuthorization.state, 'first-code');
  const firstConnection = await FinanceBankConnection.findById(
    first.connectionId,
  );
  const firstLink = await FinanceAccountLink.findOne({
    tenantId: tenant._id,
    connectionId: firstConnection._id,
  }).select('+providerAccountUidDigest');
  const connectionDetails = await service.getConnection(
    requestContext({ params: { connectionId: String(firstConnection._id) } }),
  );
  assert.equal(connectionDetails.accounts[0].cashAccountType, 'CACC');

  const tenantB = await tenantService.createSharedTenant('Other Synthetic Workspace');
  const memberContext = requestContext({
    life: { tenant: tenantB, membership: { role: 'owner' } },
    params: { connectionId: String(firstConnection._id) },
  });
  await assert.rejects(
    () => service.getConnection(memberContext),
    { code: 'ENABLE_BANKING_CONNECTION_NOT_FOUND' },
  );
  const foreignFinanceAccount = await FinanceAccount.create({
    tenantId: tenantB._id,
    name: 'Other Workspace Account',
    type: 'checking',
    currency: 'EUR',
    createdBy: userId,
    updatedBy: userId,
  });
  await assert.rejects(
    () =>
      service.linkAccount(
        requestContext({
          life: { tenant: tenantB, membership: { role: 'owner' } },
          params: {
            connectionId: String(firstConnection._id),
            accountLinkId: String(firstLink._id),
          },
          body: { financeAccountId: String(foreignFinanceAccount._id) },
        }),
      ),
    { code: 'ENABLE_BANKING_CONNECTION_NOT_FOUND' },
  );

  await assert.rejects(
    () =>
      service.linkAccount(
        requestContext({
          params: {
            connectionId: String(firstConnection._id),
            accountLinkId: String(firstLink._id),
          },
          body: { financeAccountId: String(new mongoose.Types.ObjectId()) },
        }),
      ),
    { code: 'FINANCE_ACCOUNT_NOT_FOUND' },
  );
  const usdAccount = await FinanceAccount.create({
    tenantId: tenant._id,
    name: 'Synthetic USD',
    type: 'checking',
    currency: 'USD',
    createdBy: userId,
    updatedBy: userId,
  });
  await assert.rejects(
    () =>
      service.linkAccount(
        requestContext({
          params: {
            connectionId: String(firstConnection._id),
            accountLinkId: String(firstLink._id),
          },
          body: { financeAccountId: String(usdAccount._id) },
        }),
      ),
    { code: 'ENABLE_BANKING_ACCOUNT_CURRENCY_MISMATCH' },
  );
  const linked = await service.linkAccount(
    requestContext({
      params: {
        connectionId: String(firstConnection._id),
        accountLinkId: String(firstLink._id),
      },
      body: { financeAccountId: String(financeAccount._id) },
    }),
  );
  assert.equal(linked.status, 'linked');
  assert.equal(linked.financeAccountId, String(financeAccount._id));
  const otherAuthorization = await createAuthorization();
  const otherConnection = await callback(otherAuthorization.state, 'other-code');
  const otherLink = await FinanceAccountLink.findOne({
    tenantId: tenant._id,
    connectionId: otherConnection.connectionId,
  });
  assert.equal(otherLink.status, 'unlinked');
  await assert.rejects(
    () =>
      service.linkAccount(
        requestContext({
          params: {
            connectionId: otherConnection.connectionId,
            accountLinkId: String(otherLink._id),
          },
          body: { financeAccountId: String(financeAccount._id) },
        }),
      ),
    { code: 'ENABLE_BANKING_FINANCE_ACCOUNT_ALREADY_LINKED' },
  );
  assert.equal(await FinanceAccount.countDocuments({ tenantId: tenant._id }), 2);

  await FinanceAccountLink.updateOne(
    { _id: firstLink._id, tenantId: tenant._id },
    { $set: { status: 'excluded' } },
  );
  const secondAuthorization = await createAuthorization({
    renewalConnectionId: String(firstConnection._id),
  });
  const second = await callback(secondAuthorization.state, 'second-code');
  assert.equal(second.status, 'authorized');
  assert.equal(deletedSessions.length, 1);
  assert.equal(
    (await FinanceBankConnection.findById(firstConnection._id)).status,
    'revoked',
  );
  const newLink = await FinanceAccountLink.findOne({
    tenantId: tenant._id,
    connectionId: second.connectionId,
  }).select('+providerAccountUidDigest');
  assert.equal(newLink.status, 'excluded');
  assert.equal(String(newLink.financeAccountId), String(financeAccount._id));
  assert.notEqual(newLink.providerAccountUidDigest, firstLink.providerAccountUidDigest);
  assert.equal(await FinanceAccount.countDocuments({ tenantId: tenant._id }), 2);
});

test('revocation is tenant-scoped, server-side, and removes active account links', async () => {
  const financeAccount = await createFinanceAccount();
  const { state } = await createAuthorization();
  const authorized = await callback(state, 'synthetic-code');
  const connection = await FinanceBankConnection.findById(
    authorized.connectionId,
  );
  const accountLink = await FinanceAccountLink.findOne({
    tenantId: tenant._id,
    connectionId: connection._id,
  });
  await service.linkAccount(
    requestContext({
      params: {
        connectionId: String(connection._id),
        accountLinkId: String(accountLink._id),
      },
      body: { financeAccountId: String(financeAccount._id) },
    }),
  );
  const revoked = await service.revokeConnection(
    requestContext({ params: { connectionId: String(connection._id) } }),
  );
  assert.equal(revoked.status, 'revoked');
  assert.equal(deletedSessions.length, 1);
  assert.equal(
    (await FinanceBankConnection.findById(connection._id)).status,
    'revoked',
  );
  assert.equal(
    (await FinanceAccountLink.findById(accountLink._id)).status,
    'revoked',
  );
});

test('external consent closure revokes account links and they can be unlinked', async () => {
  const financeAccount = await createFinanceAccount();
  const { state } = await createAuthorization();
  const authorized = await callback(state, 'synthetic-code');
  const connectionId = authorized.connectionId;
  const accountLink = await FinanceAccountLink.findOne({
    tenantId: tenant._id,
    connectionId,
  });
  await service.linkAccount(
    requestContext({
      params: {
        connectionId,
        accountLinkId: String(accountLink._id),
      },
      body: { financeAccountId: String(financeAccount._id) },
    }),
  );

  await assert.rejects(
    () =>
      service.getConsentStatus(
        requestContext({
          life: { tenant, membership: { role: 'member' } },
          params: { connectionId },
        }),
      ),
    { code: 'FINANCE_OWNER_REQUIRED' },
  );
  sessionStatus = 'CLOSED';
  const consent = await service.getConsentStatus(
    requestContext({ params: { connectionId } }),
  );
  assert.equal(consent.status, 'revoked');
  assert.equal(
    (await FinanceBankConnection.findById(connectionId)).status,
    'revoked',
  );
  const revokedLink = await FinanceAccountLink.findById(accountLink._id);
  assert.equal(revokedLink.status, 'revoked');
  assert.equal(String(revokedLink.financeAccountId), String(financeAccount._id));

  const unlinked = await service.unlinkAccount(
    requestContext({
      params: {
        connectionId,
        accountLinkId: String(accountLink._id),
      },
    }),
  );
  assert.equal(unlinked.status, 'unlinked');
  assert.equal(unlinked.financeAccountId, undefined);
});
