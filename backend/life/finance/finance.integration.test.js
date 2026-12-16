import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import test, { after, before, beforeEach } from 'node:test';
import { tenantService } from '../core/tenantService.js';
import { membershipRepository } from '../core/membershipRepository.js';
import { entitlementRepository } from '../core/entitlementRepository.js';
import { financeTransactionRepository } from './repositories/financeTransactionRepository.js';
import { makeXlsxFixture } from './import/xlsxFixture.js';

const origin = 'http://localhost:5173';
const password = 'Synthetic-Finance-Test-Password-2026';
let app;
let User;
let Session;
let LoginAttempt;
let Tenant;
let Membership;
let Entitlement;
let FinanceAccount;
let FinanceAudit;
let FinanceCategory;
let FinanceCategoryRule;
let FinanceCategoryRulePreview;
let FinanceTransaction;
let FinanceTransfer;
let FinanceImportBatch;
let FinanceImportRow;
let FinanceBudget;
let FinanceRecurringOccurrence;
let FinanceRecurringPlan;
let FinanceSavingsContribution;
let FinanceSavingsGoal;
let FinanceAsset;
let FinanceAssetValuation;
let FinanceLiability;
let FinanceLiabilityValuation;
let FinanceMortgagePayment;
let FinanceFxRate;
let FinanceInvestmentPortfolio;
let FinanceInvestmentOperation;
let FinanceInvestmentValuation;
let mongo;
let server;
let baseUrl;
let owner;
let member;
let outsider;
let noFinanceUser;
let tenant;
let noFinanceTenant;

const getCsrf = async () => {
  const response = await fetch(`${baseUrl}/api/auth/csrf`, {
    headers: { Origin: origin },
  });
  assert.equal(response.status, 200);
  const { csrfToken } = await response.json();
  const cookie = response.headers
    .getSetCookie()
    .find((value) => value.startsWith('portfolio_csrf='))
    .split(';', 1)[0];
  return { csrfToken, cookie };
};

const authenticate = async (email) => {
  const csrf = await getCsrf();
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: {
      Origin: origin,
      'Content-Type': 'application/json',
      Cookie: csrf.cookie,
      'X-CSRF-Token': csrf.csrfToken,
    },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(response.status, 200);
  const sessionCookie = response.headers
    .getSetCookie()
    .find((value) => value.startsWith('portfolio_session='))
    .split(';', 1)[0];
  return {
    cookie: `${sessionCookie}; ${csrf.cookie}`,
    csrfToken: csrf.csrfToken,
  };
};

const request = (
  auth,
  path,
  { method = 'GET', body, key, tenantId = tenant?._id } = {},
) => {
  const url = new URL(`${baseUrl}/api/life/v1/finance${path}`);
  if (tenantId) url.searchParams.set('tenantId', String(tenantId));
  return fetch(url, {
    method,
    headers: {
      Origin: origin,
      Cookie: auth.cookie,
      ...(method === 'GET'
        ? {}
        : {
            'Content-Type': 'application/json',
            'X-CSRF-Token': auth.csrfToken,
          }),
      ...(key ? { 'Idempotency-Key': key } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
};

const readJson = async (response) => response.json();

const createAccount = async (auth, input, key) =>
  request(auth, '/accounts', {
    method: 'POST',
    body: input,
    key,
  });

const createBrokerCashAccount = async (
  auth,
  { name, currency, openingDate, key },
) =>
  readJson(
    await createAccount(
      auth,
      {
        name,
        type: 'cash',
        currency,
        openingBalance: '0',
        openingDate,
      },
      key,
    ),
  );

const uploadImport = async (auth, { accountId, fileName, contents }) => {
  const form = new FormData();
  form.set('accountId', accountId);
  form.set('delimiter', 'auto');
  form.set('file', new Blob([contents], { type: 'text/csv' }), fileName);
  return fetch(`${baseUrl}/api/life/v1/finance/imports?tenantId=${tenant._id}`, {
    method: 'POST',
    headers: {
      Origin: origin,
      Cookie: auth.cookie,
      'X-CSRF-Token': auth.csrfToken,
    },
    body: form,
  });
};

before(
  async () => {
    mongo = await MongoMemoryReplSet.create({
      binary: { version: '7.0.14' },
      replSet: { count: 1 },
      instanceOpts: [{ dbName: 'life2_p05b_finance_test' }],
    });
    await mongoose.connect(mongo.getUri());

    [
      User,
      Session,
      LoginAttempt,
      Tenant,
      Membership,
      Entitlement,
      FinanceAccount,
      FinanceAudit,
      FinanceCategory,
      FinanceCategoryRule,
      FinanceCategoryRulePreview,
      FinanceTransaction,
      FinanceTransfer,
      FinanceImportBatch,
      FinanceImportRow,
      FinanceBudget,
      FinanceRecurringOccurrence,
      FinanceRecurringPlan,
      FinanceSavingsContribution,
      FinanceSavingsGoal,
      FinanceAsset,
      FinanceAssetValuation,
      FinanceLiability,
      FinanceLiabilityValuation,
      FinanceMortgagePayment,
      FinanceFxRate,
      FinanceInvestmentPortfolio,
      FinanceInvestmentOperation,
      FinanceInvestmentValuation,
    ] = await Promise.all([
      import('../../models/User.js').then((module) => module.default),
      import('../../models/Session.js').then((module) => module.default),
      import('../../models/LoginAttempt.js').then(
        (module) => module.default,
      ),
      import('../core/tenantRepository.js').then((module) => module.Tenant),
      import('../core/membershipRepository.js').then(
        (module) => module.Membership,
      ),
      import('../core/entitlementRepository.js').then(
        (module) => module.Entitlement,
      ),
      import('./models/financeAccountSchema.js').then(
        (module) => module.default,
      ),
      import('./models/financeAuditSchema.js').then(
        (module) => module.default,
      ),
      import('./models/financeCategorySchema.js').then(
        (module) => module.default,
      ),
      import('./models/financeCategoryRuleSchema.js').then(
        (module) => module.default,
      ),
      import('./models/financeCategoryRulePreviewSchema.js').then(
        (module) => module.default,
      ),
      import('./models/financeTransactionSchema.js').then(
        (module) => module.default,
      ),
      import('./models/financeTransferSchema.js').then(
        (module) => module.default,
      ),
      import('./models/financeImportBatchSchema.js').then(
        (module) => module.default,
      ),
      import('./models/financeImportRowSchema.js').then(
        (module) => module.default,
      ),
      import('./models/financeBudgetSchema.js').then(
        (module) => module.default,
      ),
      import('./models/financeRecurringOccurrenceSchema.js').then(
        (module) => module.default,
      ),
      import('./models/financeRecurringPlanSchema.js').then(
        (module) => module.default,
      ),
      import('./models/financeSavingsContributionSchema.js').then(
        (module) => module.default,
      ),
      import('./models/financeSavingsGoalSchema.js').then(
        (module) => module.default,
      ),
      import('./models/financeAssetSchema.js').then((module) => module.default),
      import('./models/financeAssetValuationSchema.js').then(
        (module) => module.default,
      ),
      import('./models/financeLiabilitySchema.js').then(
        (module) => module.default,
      ),
      import('./models/financeLiabilityValuationSchema.js').then(
        (module) => module.default,
      ),
      import('./models/financeMortgagePaymentSchema.js').then(
        (module) => module.default,
      ),
      import('./models/financeFxRateSchema.js').then(
        (module) => module.default,
      ),
      import('./models/financeInvestmentPortfolioSchema.js').then(
        (module) => module.default,
      ),
      import('./models/financeInvestmentOperationSchema.js').then(
        (module) => module.default,
      ),
      import('./models/financeInvestmentValuationSchema.js').then(
        (module) => module.default,
      ),
    ]);
    app = (await import('../../app.js')).default;
    await Promise.all(
      [
        User,
        Session,
        LoginAttempt,
        Tenant,
        Membership,
        Entitlement,
        FinanceAccount,
        FinanceAudit,
        FinanceCategory,
        FinanceCategoryRule,
        FinanceCategoryRulePreview,
        FinanceTransaction,
        FinanceTransfer,
        FinanceImportBatch,
        FinanceImportRow,
        FinanceBudget,
        FinanceRecurringOccurrence,
        FinanceRecurringPlan,
        FinanceSavingsContribution,
        FinanceSavingsGoal,
        FinanceAsset,
        FinanceAssetValuation,
        FinanceLiability,
        FinanceLiabilityValuation,
        FinanceMortgagePayment,
        FinanceFxRate,
        FinanceInvestmentPortfolio,
        FinanceInvestmentOperation,
        FinanceInvestmentValuation,
      ].map((model) => model.init()),
    );

    server = createServer(app);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  },
  { timeout: 180_000 },
);

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Session.deleteMany({}),
    LoginAttempt.deleteMany({}),
    Tenant.deleteMany({}),
    Membership.deleteMany({}),
    Entitlement.deleteMany({}),
    FinanceAccount.deleteMany({}),
    FinanceAudit.deleteMany({}),
    FinanceCategory.deleteMany({}),
    FinanceCategoryRule.deleteMany({}),
    FinanceCategoryRulePreview.deleteMany({}),
    FinanceTransaction.deleteMany({}),
    FinanceTransfer.deleteMany({}),
    FinanceImportBatch.deleteMany({}),
    FinanceImportRow.deleteMany({}),
    FinanceBudget.deleteMany({}),
    FinanceRecurringOccurrence.deleteMany({}),
    FinanceRecurringPlan.deleteMany({}),
    FinanceSavingsContribution.deleteMany({}),
    FinanceSavingsGoal.deleteMany({}),
    FinanceAsset.deleteMany({}),
    FinanceAssetValuation.deleteMany({}),
    FinanceLiability.deleteMany({}),
    FinanceLiabilityValuation.deleteMany({}),
    FinanceMortgagePayment.deleteMany({}),
    FinanceFxRate.deleteMany({}),
    FinanceInvestmentPortfolio.deleteMany({}),
    FinanceInvestmentOperation.deleteMany({}),
    FinanceInvestmentValuation.deleteMany({}),
  ]);
  owner = await User.create({
    name: 'Synthetic Finance Owner',
    email: 'finance-owner@example.test',
    password,
  });
  member = await User.create({
    name: 'Synthetic Finance Member',
    email: 'finance-member@example.test',
    password,
  });
  outsider = await User.create({
    name: 'Synthetic Admin Without Membership',
    email: 'finance-outsider@example.test',
    password,
    isAdmin: true,
  });
  noFinanceUser = await User.create({
    name: 'Synthetic Workspace Without Finance',
    email: 'no-finance@example.test',
    password,
  });

  tenant = await tenantService.createSharedTenant('Synthetic Finance Workspace');
  await membershipRepository.create({
    userId: owner._id,
    tenantId: tenant._id,
    role: 'owner',
  });
  await membershipRepository.create({
    userId: member._id,
    tenantId: tenant._id,
    role: 'member',
  });
  await entitlementRepository.create({
    tenantId: tenant._id,
    moduleKey: 'finance',
  });

  noFinanceTenant = await tenantService.createSharedTenant(
    'Synthetic Non-Finance Workspace',
  );
  await membershipRepository.create({
    userId: noFinanceUser._id,
    tenantId: noFinanceTenant._id,
    role: 'owner',
  });
});

after(
  async () => {
    if (server?.listening) {
      await new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
    await mongoose.disconnect();
    await mongo?.stop();
  },
  { timeout: 30_000 },
);

const financeDateOffset = (days) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

test('new Finance serverless adapters dispatch the same requests as Express', async () => {
  const auth = await authenticate(owner.email);
  const id = '0123456789abcdef01234567';
  const routes = [
    { path: '/fx-rates', adapter: '../../../api/life/v1/finance/fx-rates.js' },
    { path: `/investments/${id}/unlinked-movements`, adapter: '../../../api/life/v1/finance/investments/[portfolioId]/unlinked-movements.js' },
    { path: `/investments/${id}/contribution-plan`, adapter: '../../../api/life/v1/finance/investments/[portfolioId]/contribution-plan.js' },
    { path: `/investments/${id}/operations/${id}/correct`, adapter: '../../../api/life/v1/finance/investments/[portfolioId]/operations/[operationId]/correct.js', method: 'POST', body: {} },
    { path: `/liabilities/${id}/mortgage-payments`, adapter: '../../../api/life/v1/finance/liabilities/[liabilityId]/mortgage-payments.js' },
  ];
  for (const route of routes) {
    const expressResponse = await request(auth, route.path, {
      method: route.method, body: route.body, key: 'p11-adapter-test',
    });
    const handler = (await import(route.adapter)).default;
    const adapterServer = createServer(handler);
    await new Promise((resolve, reject) => {
      adapterServer.once('error', reject);
      adapterServer.listen(0, '127.0.0.1', resolve);
    });
    try {
      const url = new URL(`http://127.0.0.1:${adapterServer.address().port}/api/life/v1/finance${route.path}`);
      url.searchParams.set('tenantId', String(tenant._id));
      const adapterResponse = await fetch(url, {
        method: route.method ?? 'GET',
        headers: {
          Origin: origin, Cookie: auth.cookie, 'X-CSRF-Token': auth.csrfToken,
          'Content-Type': 'application/json', 'Idempotency-Key': 'p11-adapter-test',
        },
        ...(route.body ? { body: JSON.stringify(route.body) } : {}),
      });
      assert.equal(adapterResponse.status, expressResponse.status, route.path);
      assert.deepEqual(await adapterResponse.json(), await expressResponse.json(), route.path);
    } finally {
      await new Promise((resolve, reject) =>
        adapterServer.close((error) => error ? reject(error) : resolve()));
    }
  }
});

test('balance sheet keeps valuation history, currencies, tenant access and net worth exact', async () => {
  const ownerAuth = await authenticate(owner.email);
  const memberAuth = await authenticate(member.email);
  const outsiderAuth = await authenticate(outsider.email);
  const firstValuationDate = financeDateOffset(-30);
  const secondValuationDate = financeDateOffset(-2);
  const historicalAsOf = financeDateOffset(-10);
  const accountResponse = await createAccount(
    ownerAuth,
    {
      name: 'Net worth cash',
      type: 'checking',
      currency: 'EUR',
      openingBalance: '500.00',
      openingDate: financeDateOffset(-40),
    },
    'balance-sheet-account-001',
  );
  assert.equal(accountResponse.status, 201);
  const cashAccount = await readJson(accountResponse);
  const assetResponse = await request(ownerAuth, '/assets', {
    method: 'POST',
    body: {
      name: 'Synthetic apartment',
      kind: 'property',
      currency: 'EUR',
      value: '1000.00',
      valuationDate: firstValuationDate,
    },
    key: 'balance-sheet-asset-001',
  });
  assert.equal(assetResponse.status, 201);
  const asset = await readJson(assetResponse);
  const replayResponse = await request(ownerAuth, '/assets', {
    method: 'POST',
    body: {
      name: 'Synthetic apartment',
      kind: 'property',
      currency: 'EUR',
      value: '1000.00',
      valuationDate: firstValuationDate,
    },
    key: 'balance-sheet-asset-001',
  });
  assert.equal(replayResponse.status, 201);
  assert.equal((await readJson(replayResponse)).id, asset.id);

  const updatedAssetValuation = await request(
    ownerAuth,
    `/assets/${asset.id}/valuations`,
    {
      method: 'POST',
      body: { value: '1200.00', valuationDate: secondValuationDate },
      key: 'balance-sheet-asset-value-002',
    },
  );
  assert.equal(updatedAssetValuation.status, 201);

  const liabilityResponse = await request(ownerAuth, '/liabilities', {
    method: 'POST',
    body: {
      name: 'Synthetic mortgage',
      kind: 'mortgage',
      currency: 'EUR',
      balance: '300.00',
      valuationDate: firstValuationDate,
    },
    key: 'balance-sheet-liability-001',
  });
  assert.equal(liabilityResponse.status, 201);
  const liability = await readJson(liabilityResponse);
  const updatedLiability = await request(
    ownerAuth,
    `/liabilities/${liability.id}/valuations`,
    {
      method: 'POST',
      body: { balance: '250.00', valuationDate: secondValuationDate },
      key: 'balance-sheet-liability-value-002',
    },
  );
  assert.equal(updatedLiability.status, 201);

  const usdAsset = await request(ownerAuth, '/assets', {
    method: 'POST',
    body: {
      name: 'Synthetic collectible',
      kind: 'valuable',
      currency: 'USD',
      value: '50.00',
      valuationDate: secondValuationDate,
    },
    key: 'balance-sheet-usd-asset-001',
  });
  assert.equal(usdAsset.status, 201);

  const historicalResponse = await request(
    ownerAuth,
    `/net-worth?asOf=${historicalAsOf}`,
  );
  assert.equal(
    historicalResponse.status,
    200,
    JSON.stringify(await historicalResponse.clone().json()),
  );
  const historical = await readJson(historicalResponse);
  const historicalEur = historical.currencies.find(
    ({ currency }) => currency === 'EUR',
  );
  assert.equal(historicalEur.status, 'available');
  assert.equal(historicalEur.cashMinor, 50000);
  assert.equal(historicalEur.assetsMinor, 100000);
  assert.equal(historicalEur.liabilitiesMinor, 30000);
  assert.equal(historicalEur.knownNetWorthMinor, 120000);
  assert.equal(
    historical.currencies.some(({ currency }) => currency === 'USD'),
    false,
  );

  const current = await readJson(await request(ownerAuth, '/net-worth'));
  const currentEur = current.currencies.find(
    ({ currency }) => currency === 'EUR',
  );
  const currentUsd = current.currencies.find(
    ({ currency }) => currency === 'USD',
  );
  assert.equal(currentEur.knownNetWorthMinor, 145000);
  assert.equal(currentUsd.knownNetWorthMinor, 5000);
  assert.equal(currentUsd.cashMinor, 0);

  const unavailableAccount = await createAccount(
    ownerAuth,
    {
      name: 'Balance not yet reconciled',
      type: 'savings',
      currency: 'EUR',
    },
    'balance-sheet-unavailable-account-001',
  );
  assert.equal(unavailableAccount.status, 201);
  const partial = await readJson(await request(ownerAuth, '/net-worth'));
  const partialEur = partial.currencies.find(
    ({ currency }) => currency === 'EUR',
  );
  assert.equal(partialEur.status, 'partial');
  assert.equal(partialEur.unavailableAccounts, 1);
  assert.equal(partialEur.knownNetWorthMinor, 145000);

  const archivedCash = await request(
    ownerAuth,
    `/accounts/${cashAccount.id}`,
    { method: 'PATCH', body: { status: 'archived' } },
  );
  assert.equal(archivedCash.status, 200);
  const afterCashArchiveHistorical = await readJson(
    await request(ownerAuth, `/net-worth?asOf=${historicalAsOf}`),
  );
  assert.equal(
    afterCashArchiveHistorical.currencies.find(
      ({ currency }) => currency === 'EUR',
    ).knownNetWorthMinor,
    120000,
  );
  const afterCashArchiveCurrent = await readJson(
    await request(ownerAuth, '/net-worth'),
  );
  assert.equal(
    afterCashArchiveCurrent.currencies.find(
      ({ currency }) => currency === 'EUR',
    ).cashMinor,
    0,
  );

  const assetHistory = await readJson(
    await request(ownerAuth, `/assets?asOf=${financeDateOffset(0)}`),
  );
  assert.equal(
    assetHistory.assets.find(({ id }) => id === asset.id).valuations.length,
    2,
  );
  const memberRead = await request(memberAuth, '/net-worth');
  assert.equal(memberRead.status, 200);
  const memberWrite = await request(memberAuth, '/assets', {
    method: 'POST',
    body: {
      name: 'Forbidden asset',
      kind: 'other',
      currency: 'EUR',
      value: '1.00',
    },
    key: 'balance-sheet-member-write-001',
  });
  assert.equal(memberWrite.status, 403);
  assert.equal((await request(outsiderAuth, '/net-worth')).status, 403);

  const futureDate = financeDateOffset(1);
  const futureValuation = await request(
    ownerAuth,
    `/assets/${asset.id}/valuations`,
    {
      method: 'POST',
      body: { value: '1250.00', valuationDate: futureDate },
      key: 'balance-sheet-asset-future-valuation',
    },
  );
  assert.equal(futureValuation.status, 400);

  const duplicateDate = await request(
    ownerAuth,
    `/assets/${asset.id}/valuations`,
    {
      method: 'POST',
      body: { value: '1250.00', valuationDate: secondValuationDate },
      key: 'balance-sheet-asset-value-duplicate-date',
    },
  );
  assert.equal(duplicateDate.status, 409);

  const archived = await request(ownerAuth, `/assets/${asset.id}`, {
    method: 'PATCH',
    body: { status: 'archived' },
  });
  assert.equal(archived.status, 200);
  const afterArchive = await readJson(await request(ownerAuth, '/net-worth'));
  assert.equal(
    afterArchive.currencies.find(({ currency }) => currency === 'EUR')
      .assetsMinor,
    0,
  );

  assert.equal(
    await FinanceAsset.countDocuments({ _id: asset.id, tenantId: tenant._id }),
    1,
  );
  assert.equal(
    await FinanceAssetValuation.countDocuments({
      tenantId: tenant._id,
      assetId: asset.id,
    }),
    2,
  );
  assert.equal(
    await FinanceLiability.countDocuments({
      _id: liability.id,
      tenantId: tenant._id,
    }),
    1,
  );
  assert.equal(
    await FinanceLiabilityValuation.countDocuments({
      tenantId: tenant._id,
      liabilityId: liability.id,
    }),
    2,
  );
});

test('mortgage payments reconcile to existing ledger entries and dated FX converts owned property shares', async () => {
  const auth = await authenticate(owner.email);
  const memberAuth = await authenticate(member.email);
  const paymentDate = financeDateOffset(-1);
  const asOf = financeDateOffset(0);
  const account = await readJson(
    await createAccount(
      auth,
      {
        name: 'Synthetic mortgage account',
        type: 'checking',
        currency: 'EUR',
        openingBalance: '5000.00',
        openingDate: financeDateOffset(-30),
      },
      'r2-mortgage-account-001',
    ),
  );
  const liabilityResponse = await request(auth, '/liabilities', {
    method: 'POST',
    body: {
      name: 'Synthetic home mortgage',
      kind: 'mortgage',
      currency: 'EUR',
      balance: '60000.00',
      valuationDate: financeDateOffset(-30),
      mortgageTerms: {
        annualInterestRatePercent: '4.5',
        monthlyPayment: '1000.00',
        termMonths: '240',
        startDate: financeDateOffset(-30),
      },
    },
    key: 'r2-mortgage-create-001',
  });
  assert.equal(liabilityResponse.status, 201);
  const liability = await readJson(liabilityResponse);
  assert.equal(liability.mortgageTerms.annualInterestRateBasisPoints, 450);

  const transactionResponse = await request(auth, '/transactions', {
    method: 'POST',
    body: {
      accountId: account.id,
      amount: '1000.00',
      kind: 'expense',
      description: 'Synthetic mortgage payment',
      bookingDate: paymentDate,
    },
    key: 'r2-mortgage-ledger-entry-001',
  });
  assert.equal(transactionResponse.status, 201);
  const transaction = await readJson(transactionResponse);
  const paymentPayload = {
    transactionId: transaction.id,
    principal: '790.00',
    interest: '200.00',
    fees: '10.00',
  };
  const paymentResponse = await request(
    auth,
    `/liabilities/${liability.id}/mortgage-payments`,
    {
      method: 'POST',
      body: paymentPayload,
      key: 'r2-mortgage-payment-001',
    },
  );
  assert.equal(paymentResponse.status, 201, JSON.stringify(await paymentResponse.clone().json()));
  const payment = await readJson(paymentResponse);
  assert.equal(payment.balanceBeforeMinor, 6_000_000);
  assert.equal(payment.balanceAfterMinor, 5_921_000);

  const replay = await request(
    auth,
    `/liabilities/${liability.id}/mortgage-payments`,
    {
      method: 'POST',
      body: paymentPayload,
      key: 'r2-mortgage-payment-001',
    },
  );
  assert.equal((await readJson(replay)).id, payment.id);
  assert.equal(
    (
      await request(auth, `/transactions/${transaction.id}/reverse`, {
        method: 'POST',
        body: { bookingDate: asOf },
        key: 'r2-mortgage-reversal-001',
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await request(
        memberAuth,
        `/liabilities/${liability.id}/mortgage-payments`,
        {
          method: 'POST',
          body: paymentPayload,
          key: 'r2-mortgage-member-payment-001',
        },
      )
    ).status,
    403,
  );
  const historicalLiabilities = await readJson(
    await request(auth, `/liabilities?asOf=${paymentDate}`),
  );
  assert.equal(
    historicalLiabilities.liabilities.find(({ id }) => id === liability.id)
      .valuation.balanceMinor,
    5_921_000,
  );
  const beforePaymentLiabilities = await readJson(
    await request(auth, `/liabilities?asOf=${financeDateOffset(-2)}`),
  );
  assert.equal(
    beforePaymentLiabilities.liabilities.find(({ id }) => id === liability.id)
      .valuation.balanceMinor,
    6_000_000,
  );
  const linkedTransaction = await FinanceTransaction.findById(transaction.id).lean();
  assert.equal(linkedTransaction.amountMinor, -100_000);
  assert.equal(linkedTransaction.cashflowMinor, 21_000);
  assert.equal(linkedTransaction.mortgagePaymentId.toString(), payment.id);
  const cashflow = await readJson(
    await request(auth, `/summary?asOf=${asOf}`),
  );
  assert.equal(
    cashflow.cashflow.find(({ currency }) => currency === 'EUR').expenseMinor,
    21_000,
  );
  const netWorthBeforeFx = await readJson(
    await request(auth, `/net-worth?asOf=${asOf}`),
  );
  assert.equal(
    netWorthBeforeFx.currencies.find(({ currency }) => currency === 'EUR')
      .knownNetWorthMinor,
    -5_521_000,
  );
  const liabilitiesWithSchedule = await readJson(
    await request(auth, `/liabilities?asOf=${asOf}`),
  );
  const schedule = liabilitiesWithSchedule.liabilities.find(
    ({ id }) => id === liability.id,
  ).amortization;
  assert.equal(schedule.status, 'projected_payoff');
  assert.equal(schedule.schedule[0].interestMinor, 22_204);

  const propertyResponse = await request(auth, '/assets', {
    method: 'POST',
    body: {
      name: 'Synthetic shared property',
      kind: 'property',
      currency: 'USD',
      value: '2200.00',
      valuationDate: financeDateOffset(-3),
      ownershipPercent: '50',
    },
    key: 'r2-shared-property-001',
  });
  assert.equal(propertyResponse.status, 201);
  const property = await readJson(propertyResponse);
  assert.equal(property.ownershipBasisPoints, 5_000);
  assert.equal(property.valuation.ownedValueMinor, 110_000);
  const fxResponse = await request(auth, '/fx-rates', {
    method: 'POST',
    body: {
      baseCurrency: 'EUR',
      quoteCurrency: 'USD',
      rate: '1.1',
      effectiveDate: asOf,
      note: 'Synthetic dated rate',
    },
    key: 'r2-fx-rate-001',
  });
  assert.equal(fxResponse.status, 201);
  const conversion = await readJson(
    await request(auth, `/net-worth?asOf=${asOf}&reportingCurrency=EUR`),
  );
  assert.equal(conversion.converted.currency, 'EUR');
  assert.equal(conversion.converted.status, 'available');
  assert.equal(conversion.converted.knownNetWorthMinor, -5_421_000);
  const noHistoricalRate = await readJson(
    await request(
      auth,
      `/net-worth?asOf=${financeDateOffset(-2)}&reportingCurrency=EUR`,
    ),
  );
  assert.deepEqual(noHistoricalRate.converted.missingCurrencies, ['USD']);
  assert.equal(noHistoricalRate.converted.status, 'partial');

  const paymentCount = await FinanceMortgagePayment.countDocuments({
    tenantId: tenant._id,
    transactionId: transaction.id,
  });
  assert.equal(paymentCount, 1);
  const audits = await FinanceAudit.find({
    tenantId: tenant._id,
    entityType: 'mortgagePayment',
    entityId: payment.id,
  }).lean();
  assert.equal(audits.length, 1);
  assert.equal(
    await FinanceFxRate.countDocuments({ tenantId: tenant._id }),
    1,
  );
});

test('investment portfolios enforce exact trades, idempotency, ownership and net-worth integration', async () => {
  const ownerAuth = await authenticate(owner.email);
  const memberAuth = await authenticate(member.email);
  const outsiderAuth = await authenticate(outsider.email);
  const date = financeDateOffset(0);
  const fundingAccount = await readJson(
    await createAccount(
      ownerAuth,
      {
        name: 'Synthetic portfolio funding',
        type: 'checking',
        currency: 'EUR',
        openingBalance: '100.00',
        openingDate: date,
      },
      'investment-funding-account-001',
    ),
  );
  const brokerCashAccount = await createBrokerCashAccount(ownerAuth, {
    name: 'Synthetic broker cash',
    currency: 'EUR',
    openingDate: date,
    key: 'investment-broker-cash-001',
  });
  const createdPortfolio = await request(ownerAuth, '/investments', {
    method: 'POST',
    body: {
      name: 'Synthetic Index Portfolio',
      currency: 'EUR',
      cashAccountId: brokerCashAccount.id,
    },
    key: 'investment-portfolio-create-001',
  });
  assert.equal(createdPortfolio.status, 201);
  const portfolio = await readJson(createdPortfolio);
  const portfolioReplay = await request(ownerAuth, '/investments', {
    method: 'POST',
    body: {
      name: 'Synthetic Index Portfolio',
      currency: 'EUR',
      cashAccountId: brokerCashAccount.id,
    },
    key: 'investment-portfolio-create-001',
  });
  assert.equal((await readJson(portfolioReplay)).id, portfolio.id);
  assert.equal(
    (
      await request(memberAuth, '/investments', {
        method: 'POST',
        body: { name: 'Forbidden portfolio', currency: 'EUR' },
        key: 'investment-portfolio-member-create-001',
      })
    ).status,
    403,
  );
  assert.equal((await request(outsiderAuth, '/investments')).status, 403);

  const contributionInput = {
    kind: 'contribution',
    operationDate: date,
    amount: '100.00',
  };
  const manualContribution = await request(
    ownerAuth,
    `/investments/${portfolio.id}/operations`,
    {
      method: 'POST',
      body: contributionInput,
      key: 'investment-manual-contribution-001',
    },
  );
  assert.equal(manualContribution.status, 409);
  assert.equal(
    (await readJson(manualContribution)).code,
    'FINANCE_INVESTMENT_TRANSFER_REQUIRED',
  );
  const portfolioTransferInput = {
    sourceAccountId: fundingAccount.id,
    destinationAccountId: brokerCashAccount.id,
    sourceAmount: '100.00',
    destinationAmount: '100.00',
    bookingDate: date,
  };
  const contributionResponse = await request(ownerAuth, '/transfers', {
    method: 'POST',
    body: portfolioTransferInput,
    key: 'investment-contribution-transfer-001',
  });
  assert.equal(contributionResponse.status, 201);
  const contributionReplay = await request(ownerAuth, '/transfers', {
    method: 'POST',
    body: portfolioTransferInput,
    key: 'investment-contribution-transfer-001',
  });
  assert.equal(contributionReplay.status, 201);
  const contributionTransfer = await readJson(contributionResponse);
  const replayedTransfer = await readJson(contributionReplay);
  assert.equal(replayedTransfer.id, contributionTransfer.id);
  const contribution = await FinanceInvestmentOperation.findOne({
    tenantId: tenant._id,
    portfolioId: portfolio.id,
    kind: 'contribution',
  });
  assert.equal(contribution.cashDeltaMinor, 10000);
  const unlinkedBrokerMovement = await request(ownerAuth, '/transactions', {
    method: 'POST',
    body: {
      accountId: brokerCashAccount.id,
      amount: '1.00',
      kind: 'expense',
      description: 'Unlinked broker movement',
      bookingDate: date,
    },
    key: 'investment-unlinked-broker-movement-001',
  });
  assert.equal(unlinkedBrokerMovement.status, 409);
  assert.equal(
    (await readJson(unlinkedBrokerMovement)).code,
    'FINANCE_INVESTMENT_LEDGER_OPERATION_REQUIRED',
  );
  const archiveBrokerAccount = await request(
    ownerAuth,
    `/accounts/${brokerCashAccount.id}`,
    { method: 'PATCH', body: { status: 'archived' } },
  );
  assert.equal(archiveBrokerAccount.status, 409);
  assert.equal(
    (await readJson(archiveBrokerAccount)).code,
    'FINANCE_INVESTMENT_CASH_ACCOUNT_LOCKED',
  );
  const reusedKey = await request(ownerAuth, '/transfers', {
    method: 'POST',
    body: {
      ...portfolioTransferInput,
      sourceAmount: '99.00',
      destinationAmount: '99.00',
    },
    key: 'investment-contribution-transfer-001',
  });
  assert.equal(reusedKey.status, 409);

  const buyInput = {
    kind: 'buy',
    operationDate: date,
    symbol: 'SYN',
    instrumentName: 'Synthetic Index Fund',
    quantity: '3',
    unitPrice: '10.00',
    fees: '1.00',
  };
  const buyResponse = await request(
    ownerAuth,
    `/investments/${portfolio.id}/operations`,
    {
      method: 'POST',
      body: buyInput,
      key: 'investment-buy-001',
    },
  );
  assert.equal(buyResponse.status, 201);
  assert.equal((await readJson(buyResponse)).cashDeltaMinor, -3100);

  const overspend = await request(
    ownerAuth,
    `/investments/${portfolio.id}/operations`,
    {
      method: 'POST',
      body: {
        ...buyInput,
        quantity: '7',
        unitPrice: '10.00',
      },
      key: 'investment-overspend-001',
    },
  );
  assert.equal(overspend.status, 409);
  assert.equal(
    (await readJson(overspend)).code,
    'FINANCE_INVESTMENT_CASH_NEGATIVE',
  );

  const sellInput = {
    kind: 'sell',
    operationDate: date,
    symbol: 'SYN',
    instrumentName: 'Synthetic Index Fund',
    quantity: '1',
    unitPrice: '12.00',
    fees: '0.50',
  };
  const sellResponse = await request(
    ownerAuth,
    `/investments/${portfolio.id}/operations`,
    {
      method: 'POST',
      body: sellInput,
      key: 'investment-sell-001',
    },
  );
  assert.equal(sellResponse.status, 201);
  assert.equal((await readJson(sellResponse)).cashDeltaMinor, 1150);
  const uncoveredSale = await request(
    ownerAuth,
    `/investments/${portfolio.id}/operations`,
    {
      method: 'POST',
      body: { ...sellInput, quantity: '3' },
      key: 'investment-uncovered-sale-001',
    },
  );
  assert.equal(uncoveredSale.status, 409);
  assert.equal(
    (await readJson(uncoveredSale)).code,
    'FINANCE_INVESTMENT_HOLDING_NEGATIVE',
  );

  const valuationResponse = await request(
    ownerAuth,
    `/investments/${portfolio.id}/valuations`,
    {
      method: 'POST',
      body: { value: '24.00', valuationDate: date },
      key: 'investment-valuation-001',
    },
  );
  assert.equal(valuationResponse.status, 201);
  const duplicateValuation = await request(
    ownerAuth,
    `/investments/${portfolio.id}/valuations`,
    {
      method: 'POST',
      body: { value: '25.00', valuationDate: date },
      key: 'investment-valuation-duplicate-001',
    },
  );
  assert.equal(duplicateValuation.status, 409);
  assert.equal(
    (await readJson(duplicateValuation)).code,
    'FINANCE_VALUATION_DATE_ALREADY_EXISTS',
  );

  const listResponse = await request(
    memberAuth,
    `/investments?asOf=${date}&includeArchived=true`,
  );
  assert.equal(listResponse.status, 200);
  const listed = await readJson(listResponse);
  assert.equal(listed.portfolios.length, 1);
  const summary = listed.portfolios[0];
  assert.equal(summary.cashBalanceMinor, 8050);
  assert.equal(summary.securitiesValueMinor, 2400);
  assert.equal(summary.totalValueMinor, 10450);
  assert.equal(summary.profitLossMinor, 450);
  assert.deepEqual(summary.positions, [
    {
      symbol: 'SYN',
      instrumentName: 'Synthetic Index Fund',
      quantityAtoms: 200000000,
      costBasisMinor: 2067,
      averageCostMinorPerUnit: 1034,
      realizedProfitLossMinor: 117,
    },
  ]);

  const staleFundingAccount = await readJson(
    await createAccount(
      ownerAuth,
      {
        name: 'Synthetic USD funding',
        type: 'checking',
        currency: 'USD',
        openingBalance: '20.00',
        openingDate: date,
      },
      'investment-stale-funding-account-001',
    ),
  );
  const staleBrokerCashAccount = await createBrokerCashAccount(ownerAuth, {
    name: 'Synthetic USD broker cash',
    currency: 'USD',
    openingDate: date,
    key: 'investment-stale-broker-cash-001',
  });
  const stalePortfolioResponse = await request(ownerAuth, '/investments', {
    method: 'POST',
    body: {
      name: 'Stale valuation portfolio',
      currency: 'USD',
      cashAccountId: staleBrokerCashAccount.id,
    },
    key: 'investment-stale-portfolio-001',
  });
  assert.equal(stalePortfolioResponse.status, 201);
  const stalePortfolio = await readJson(stalePortfolioResponse);
  const staleContribution = await request(ownerAuth, '/transfers', {
    method: 'POST',
    body: {
      sourceAccountId: staleFundingAccount.id,
      destinationAccountId: staleBrokerCashAccount.id,
      sourceAmount: '20.00',
      destinationAmount: '20.00',
      bookingDate: date,
    },
    key: 'investment-stale-contribution-transfer-001',
  });
  assert.equal(staleContribution.status, 201);
  const staleBuy = await request(
    ownerAuth,
    `/investments/${stalePortfolio.id}/operations`,
    {
      method: 'POST',
      body: {
        kind: 'buy',
        operationDate: date,
        symbol: 'OLD',
        instrumentName: 'Outdated Fund Valuation',
        quantity: '1',
        unitPrice: '10.00',
      },
      key: 'investment-stale-buy-001',
    },
  );
  assert.equal(staleBuy.status, 201);
  const oldValuation = await request(
    ownerAuth,
    `/investments/${stalePortfolio.id}/valuations`,
    {
      method: 'POST',
      body: { value: '10.00', valuationDate: financeDateOffset(-1) },
      key: 'investment-stale-valuation-001',
    },
  );
  assert.equal(oldValuation.status, 201);
  const portfolioList = await readJson(
    await request(ownerAuth, `/investments?asOf=${date}&includeArchived=true`),
  );
  const staleSummary = portfolioList.portfolios.find(
    ({ id }) => id === stalePortfolio.id,
  );
  assert.equal(staleSummary.valueStatus, 'stale');
  assert.equal(staleSummary.totalValueMinor, undefined);
  assert.equal(staleSummary.cashBalanceMinor, 1000);

  const operationsResponse = await request(
    memberAuth,
    `/investments/${portfolio.id}/operations?limit=2`,
  );
  assert.equal(operationsResponse.status, 200);
  const firstPage = await readJson(operationsResponse);
  assert.equal(firstPage.operations.length, 2);
  assert.ok(firstPage.nextCursor);
  const secondPageResponse = await request(
    memberAuth,
    `/investments/${portfolio.id}/operations?limit=2&cursor=${encodeURIComponent(firstPage.nextCursor)}`,
  );
  assert.equal(secondPageResponse.status, 200);
  assert.equal((await readJson(secondPageResponse)).operations.length, 1);

  const netWorth = await readJson(
    await request(ownerAuth, `/net-worth?asOf=${date}`),
  );
  const euro = netWorth.currencies.find(({ currency }) => currency === 'EUR');
  assert.equal(euro.investmentCashMinor, 8050);
  assert.equal(euro.securitiesValueMinor, 2400);
  assert.equal(euro.knownNetWorthMinor, 10450);
  assert.equal(euro.status, 'available');
  const dollar = netWorth.currencies.find(({ currency }) => currency === 'USD');
  assert.equal(dollar.status, 'partial');
  assert.equal(dollar.investmentCashMinor, 1000);
  assert.equal(dollar.unvaluedPortfolios, 1);

  const nonEmptyArchive = await request(
    ownerAuth,
    `/investments/${portfolio.id}`,
    { method: 'PATCH', body: { status: 'archived' } },
  );
  assert.equal(nonEmptyArchive.status, 409);
  assert.equal(
    (await readJson(nonEmptyArchive)).code,
    'FINANCE_INVESTMENT_PORTFOLIO_NOT_EMPTY',
  );
  const archiveCashAccount = await createBrokerCashAccount(ownerAuth, {
    name: 'Empty archive broker cash',
    currency: 'EUR',
    openingDate: date,
    key: 'investment-archive-cash-001',
  });
  const archivePortfolio = await readJson(
    await request(ownerAuth, '/investments', {
      method: 'POST',
      body: {
        name: 'Empty archive portfolio',
        currency: 'EUR',
        cashAccountId: archiveCashAccount.id,
      },
      key: 'investment-archive-portfolio-001',
    }),
  );
  const archivedPortfolioResponse = await request(
    ownerAuth,
    `/investments/${archivePortfolio.id}`,
    { method: 'PATCH', body: { status: 'archived' } },
  );
  assert.equal(archivedPortfolioResponse.status, 200);
  assert.equal((await readJson(archivedPortfolioResponse)).status, 'archived');
  const activePortfolios = await readJson(
    await request(ownerAuth, '/investments'),
  );
  assert.equal(
    activePortfolios.portfolios.some(({ id }) => id === archivePortfolio.id),
    false,
  );
  const archivedWrite = await request(
    ownerAuth,
    `/investments/${archivePortfolio.id}/operations`,
    {
      method: 'POST',
      body: {
        kind: 'dividend',
        operationDate: date,
        amount: '1.00',
      },
      key: 'investment-archived-write-001',
    },
  );
  assert.equal(archivedWrite.status, 409);
  assert.equal(
    (await readJson(archivedWrite)).code,
    'FINANCE_PORTFOLIO_ARCHIVED',
  );
  const restoredPortfolio = await request(
    ownerAuth,
    `/investments/${archivePortfolio.id}`,
    { method: 'PATCH', body: { status: 'active' } },
  );
  assert.equal(restoredPortfolio.status, 200);
  assert.equal((await readJson(restoredPortfolio)).status, 'active');

  const wrongTenant = await request(ownerAuth, '/investments', {
    tenantId: noFinanceTenant._id,
  });
  assert.equal(wrongTenant.status, 403);
  assert.equal(
    await FinanceInvestmentOperation.countDocuments({
      tenantId: tenant._id,
      portfolioId: portfolio.id,
    }),
    3,
  );
  assert.equal(
    await FinanceAudit.countDocuments({
      tenantId: tenant._id,
      entityType: { $in: ['investmentPortfolio', 'investmentOperation', 'investmentValuation'] },
    }),
    12,
  );
});

test('investment opening positions, PAC plans and corrections stay auditable without rewriting ledger history', async () => {
  const auth = await authenticate(owner.email);
  const date = financeDateOffset(-3);
  const beforeCorrection = financeDateOffset(-1);
  const fundingAccount = await readJson(
    await createAccount(
      auth,
      {
        name: 'Correction test funding',
        type: 'checking',
        currency: 'EUR',
        openingBalance: '100.00',
        openingDate: date,
      },
      'investment-correction-funding-001',
    ),
  );
  const cashAccount = await createBrokerCashAccount(auth, {
    name: 'Correction test broker cash',
    currency: 'EUR',
    openingDate: date,
    key: 'investment-correction-cash-001',
  });
  const portfolio = await readJson(
    await request(auth, '/investments', {
      method: 'POST',
      body: {
        name: 'Correction test portfolio',
        currency: 'EUR',
        cashAccountId: cashAccount.id,
      },
      key: 'investment-correction-portfolio-001',
    }),
  );
  const transfer = await request(auth, '/transfers', {
    method: 'POST',
    body: {
      sourceAccountId: fundingAccount.id,
      destinationAccountId: cashAccount.id,
      sourceAmount: '100.00',
      destinationAmount: '100.00',
      bookingDate: date,
    },
    key: 'investment-correction-transfer-001',
  });
  assert.equal(transfer.status, 201);

  const opening = await request(
    auth,
    `/investments/${portfolio.id}/operations`,
    {
      method: 'POST',
      body: {
        kind: 'opening_position',
        operationDate: date,
        symbol: 'BASE',
        instrumentName: 'Synthetic opening fund',
        quantity: '2',
        costBasis: '50.00',
      },
      key: 'investment-opening-position-001',
    },
  );
  assert.equal(opening.status, 201);
  assert.equal((await readJson(opening)).cashDeltaMinor, 0);

  const buy = await request(
    auth,
    `/investments/${portfolio.id}/operations`,
    {
      method: 'POST',
      body: {
        kind: 'buy',
        operationDate: date,
        symbol: 'SYN',
        instrumentName: 'Synthetic correction fund',
        quantity: '2',
        unitPrice: '10.00',
      },
      key: 'investment-correctable-buy-001',
    },
  );
  assert.equal(buy.status, 201);
  const original = await readJson(buy);
  assert.ok(original.ledgerTransactionId);
  const beforeCorrectionTransactions = await FinanceTransaction.countDocuments({
    tenantId: tenant._id,
  });

  const planResponse = await request(
    auth,
    `/investments/${portfolio.id}/contribution-plan`,
    {
      method: 'PUT',
      body: {
        monthlyAmount: '50.00',
        startDate: date,
        status: 'active',
        revision: 0,
      },
    },
  );
  assert.equal(planResponse.status, 200);
  const plan = (await readJson(planResponse)).plan;
  assert.equal(plan.monthlyAmountMinor, 5000);
  assert.equal(plan.revision, 0);

  const planData = await readJson(
    await request(
      auth,
      `/investments/${portfolio.id}/contribution-plan?asOf=${beforeCorrection}`,
    ),
  );
  const currentPeriod = planData.periods.find(
    ({ month }) => month === date.slice(0, 7),
  );
  assert.deepEqual(
    {
      plannedMinor: currentPeriod.plannedMinor,
      actualMinor: currentPeriod.actualMinor,
    },
    { plannedMinor: 5000, actualMinor: 10000 },
  );
  assert.equal(
    await FinanceTransaction.countDocuments({ tenantId: tenant._id }),
    beforeCorrectionTransactions,
  );
  const updatedPlan = await request(
    auth,
    `/investments/${portfolio.id}/contribution-plan`,
    {
      method: 'PUT',
      body: {
        monthlyAmount: '60.00',
        startDate: date,
        status: 'paused',
        revision: 0,
      },
    },
  );
  assert.equal(updatedPlan.status, 200);
  assert.equal((await readJson(updatedPlan)).plan.revision, 1);
  const stalePlanUpdate = await request(
    auth,
    `/investments/${portfolio.id}/contribution-plan`,
    {
      method: 'PUT',
      body: {
        monthlyAmount: '60.00',
        startDate: date,
        status: 'paused',
        revision: 0,
      },
    },
  );
  assert.equal(stalePlanUpdate.status, 409);

  const correctionInput = {
    kind: 'buy',
    operationDate: date,
    symbol: 'SYN',
    instrumentName: 'Synthetic correction fund',
    quantity: '2',
    unitPrice: '8.00',
  };
  const correction = await request(
    auth,
    `/investments/${portfolio.id}/operations/${original.id}/correct`,
    {
      method: 'POST',
      body: correctionInput,
      key: 'investment-correction-001',
    },
  );
  assert.equal(correction.status, 201);
  const corrected = await readJson(correction);
  assert.equal(corrected.correctsOperationId, original.id);
  assert.equal(corrected.cashDeltaMinor, -1600);
  const correctionReplay = await request(
    auth,
    `/investments/${portfolio.id}/operations/${original.id}/correct`,
    {
      method: 'POST',
      body: correctionInput,
      key: 'investment-correction-001',
    },
  );
  assert.equal((await readJson(correctionReplay)).id, corrected.id);

  const historical = await readJson(
    await request(auth, `/investments?asOf=${beforeCorrection}`),
  );
  const historicalPortfolio = historical.portfolios.find(
    ({ id }) => id === portfolio.id,
  );
  assert.equal(historicalPortfolio.cashBalanceMinor, 8000);
  const current = await readJson(await request(auth, '/investments'));
  const currentPortfolio = current.portfolios.find(
    ({ id }) => id === portfolio.id,
  );
  assert.equal(currentPortfolio.cashBalanceMinor, 8400);
  assert.deepEqual(
    currentPortfolio.positions.find(({ symbol }) => symbol === 'SYN'),
    {
      symbol: 'SYN',
      instrumentName: 'Synthetic correction fund',
      quantityAtoms: 200000000,
      costBasisMinor: 1600,
      averageCostMinorPerUnit: 800,
      realizedProfitLossMinor: 0,
    },
  );
  assert.equal(
    await FinanceTransaction.countDocuments({
      tenantId: tenant._id,
      accountId: cashAccount.id,
      status: 'reversed',
      investmentOperationId: original.id,
    }),
    1,
  );
  assert.equal(
    await FinanceAudit.countDocuments({
      tenantId: tenant._id,
      entityType: 'investmentOperation',
      entityId: corrected.id,
      action: 'created',
    }),
    1,
  );

  const brokerWithdrawal = await request(auth, '/transfers', {
    method: 'POST',
    body: {
      sourceAccountId: cashAccount.id,
      destinationAccountId: fundingAccount.id,
      sourceAmount: '10.00',
      destinationAmount: '10.00',
      bookingDate: financeDateOffset(0),
    },
    key: 'investment-linked-withdrawal-001',
  });
  assert.equal(brokerWithdrawal.status, 201);
  const createdTransfer = await readJson(brokerWithdrawal);
  const transferReversal = await request(
    auth,
    `/transfers/${createdTransfer.id}/reverse`,
    {
      method: 'POST',
      body: { bookingDate: financeDateOffset(0) },
      key: 'investment-linked-withdrawal-reversal-001',
    },
  );
  assert.equal(transferReversal.status, 201);
  const afterTransferReversal = await readJson(
    await request(auth, '/investments'),
  );
  assert.equal(
    afterTransferReversal.portfolios.find(({ id }) => id === portfolio.id)
      .cashBalanceMinor,
    8400,
  );

  const openingDate = financeDateOffset(-3);
  const dividendDate = financeDateOffset(-2);
  const feeDate = financeDateOffset(-1);
  const existingMovementCashAccount = await readJson(
    await createAccount(
      auth,
      {
        name: 'Existing movement broker cash',
        type: 'checking',
        currency: 'EUR',
        openingBalance: '0.00',
        openingDate,
      },
      'investment-existing-movements-account-001',
    ),
  );
  const dividendMovement = await readJson(
    await request(auth, '/transactions', {
      method: 'POST',
      body: {
        accountId: existingMovementCashAccount.id,
        amount: '10.00',
        kind: 'income',
        description: 'Existing synthetic dividend',
        bookingDate: dividendDate,
      },
      key: 'investment-existing-dividend-movement-001',
    }),
  );
  const feeMovement = await readJson(
    await request(auth, '/transactions', {
      method: 'POST',
      body: {
        accountId: existingMovementCashAccount.id,
        amount: '10.00',
        kind: 'expense',
        description: 'Existing synthetic broker fee',
        bookingDate: feeDate,
      },
      key: 'investment-existing-fee-movement-001',
    }),
  );
  const existingMovementPortfolioResponse = await request(auth, '/investments', {
    method: 'POST',
    body: {
      name: 'Existing movement portfolio',
      currency: 'EUR',
      cashAccountId: existingMovementCashAccount.id,
    },
    key: 'investment-existing-movements-portfolio-001',
  });
  assert.equal(existingMovementPortfolioResponse.status, 201);
  const existingMovementPortfolio = await readJson(
    existingMovementPortfolioResponse,
  );
  const existingMovements = await request(
    auth,
    `/investments/${existingMovementPortfolio.id}/unlinked-movements`,
  );
  assert.equal(existingMovements.status, 200);
  assert.deepEqual(
    (await readJson(existingMovements)).transactions.map(({ id }) => id).sort(),
    [dividendMovement.id, feeMovement.id].sort(),
  );
  const ledgerCountBeforeLink = await FinanceTransaction.countDocuments({
    tenantId: tenant._id,
    accountId: existingMovementCashAccount.id,
  });

  const linkedDividendOperation = await request(
    auth,
    `/investments/${existingMovementPortfolio.id}/operations`,
    {
      method: 'POST',
      body: {
        kind: 'dividend',
        amount: '10.00',
        operationDate: dividendDate,
        ledgerTransactionId: dividendMovement.id,
      },
      key: 'investment-existing-dividend-operation-001',
    },
  );
  assert.equal(linkedDividendOperation.status, 201);
  assert.equal(
    (await readJson(linkedDividendOperation)).ledgerTransactionId,
    dividendMovement.id,
  );
  const duplicateLink = await request(
    auth,
    `/investments/${existingMovementPortfolio.id}/operations`,
    {
      method: 'POST',
      body: {
        kind: 'dividend',
        amount: '10.00',
        operationDate: dividendDate,
        ledgerTransactionId: dividendMovement.id,
      },
      key: 'investment-existing-dividend-operation-duplicate-001',
    },
  );
  assert.equal(duplicateLink.status, 409);

  const linkedFeeOperation = await request(
    auth,
    `/investments/${existingMovementPortfolio.id}/operations`,
    {
      method: 'POST',
      body: {
        kind: 'fee',
        amount: '10.00',
        operationDate: feeDate,
        ledgerTransactionId: feeMovement.id,
      },
      key: 'investment-existing-fee-operation-001',
    },
  );
  assert.equal(linkedFeeOperation.status, 201);
  assert.equal((await readJson(linkedFeeOperation)).ledgerTransactionId, feeMovement.id);
  assert.equal(
    await FinanceTransaction.countDocuments({
      tenantId: tenant._id,
      accountId: existingMovementCashAccount.id,
    }),
    ledgerCountBeforeLink,
  );
  assert.ok(
    await FinanceTransaction.findOne({
      tenantId: tenant._id,
      _id: dividendMovement.id,
      investmentOperationId: { $exists: true },
    }),
  );
  assert.ok(
    await FinanceTransaction.findOne({
      tenantId: tenant._id,
      _id: feeMovement.id,
      investmentOperationId: { $exists: true },
    }),
  );
  const finalMovements = await readJson(
    await request(
      auth,
      `/investments/${existingMovementPortfolio.id}/unlinked-movements`,
    ),
  );
  assert.equal(finalMovements.transactions.length, 0);
  const investmentsAfterExistingMovementLink = await readJson(
    await request(auth, '/investments'),
  );
  assert.equal(
    investmentsAfterExistingMovementLink.portfolios.find(
      ({ id }) => id === existingMovementPortfolio.id,
    )
      .cashBalanceMinor,
    0,
  );
});

test('Finance requires active tenant membership and entitlement; members are read-only', async () => {
  const memberAuth = await authenticate(member.email);
  const ownerAuth = await authenticate(owner.email);
  const outsiderAuth = await authenticate(outsider.email);
  const noFinanceAuth = await authenticate(noFinanceUser.email);

  assert.equal(
    (await request(outsiderAuth, '/accounts')).status,
    403,
  );
  assert.equal(
    (await request(noFinanceAuth, '/accounts', {
      tenantId: noFinanceTenant._id,
    })).status,
    403,
  );
  const memberList = await request(memberAuth, '/accounts');
  assert.equal(memberList.status, 200);
  assert.deepEqual(await readJson(memberList), []);

  const forbiddenWrite = await createAccount(
    memberAuth,
    { name: 'Should not exist', type: 'checking', currency: 'EUR' },
    'member-account-creation-001',
  );
  assert.equal(forbiddenWrite.status, 403);
  assert.equal((await readJson(forbiddenWrite)).code, 'FINANCE_OWNER_REQUIRED');

  const ownerList = await request(ownerAuth, '/accounts');
  assert.equal(ownerList.status, 200);
  const wrongTenant = await request(ownerAuth, '/accounts', {
    tenantId: noFinanceTenant._id,
  });
  assert.equal(wrongTenant.status, 403);
});

test('budget, recurring, cash-flow and savings planning APIs preserve the ledger', async () => {
  const ownerAuth = await authenticate(owner.email);
  const memberAuth = await authenticate(member.email);
  const outsiderAuth = await authenticate(outsider.email);
  const accountResponse = await createAccount(
    ownerAuth,
    {
      name: 'Planning account',
      type: 'checking',
      currency: 'EUR',
      openingBalance: '1000.00',
      openingDate: '2026-11-01',
    },
    'planning-account-create-001',
  );
  const account = await readJson(accountResponse);
  assert.equal(accountResponse.status, 201);

  const expenseResponse = await request(ownerAuth, '/transactions', {
    method: 'POST',
    body: {
      accountId: account.id,
      amount: '35.00',
      kind: 'expense',
      description: 'Planning test expense',
      bookingDate: '2026-11-12',
      categoryId: 'system:food',
    },
    key: 'planning-expense-create-001',
  });
  assert.equal(expenseResponse.status, 201);

  const incomeResponse = await request(ownerAuth, '/transactions', {
    method: 'POST',
    body: {
      accountId: account.id,
      amount: '250.00',
      kind: 'income',
      description: 'Planning test income',
      bookingDate: '2026-11-10',
      categoryId: 'system:salary',
    },
    key: 'planning-income-create-001',
  });
  assert.equal(incomeResponse.status, 201);
  const income = await readJson(incomeResponse);

  const budgetResponse = await request(ownerAuth, '/budgets', {
    method: 'POST',
    body: {
      name: 'November plan',
      period: '2026-11',
      amount: '100.00',
      currency: 'EUR',
      allocations: [{ categoryId: 'system:food', amount: '80.00' }],
      accountId: account.id,
    },
    key: 'planning-budget-create-001',
  });
  assert.equal(budgetResponse.status, 201);
  const budget = await readJson(budgetResponse);
  const budgetReplay = await request(ownerAuth, '/budgets', {
    method: 'POST',
    body: {
      name: 'November plan',
      period: '2026-11',
      amount: '100.00',
      currency: 'EUR',
      allocations: [{ categoryId: 'system:food', amount: '80.00' }],
      accountId: account.id,
    },
    key: 'planning-budget-create-001',
  });
  assert.equal((await readJson(budgetReplay)).id, budget.id);
  const duplicateBudget = await request(ownerAuth, '/budgets', {
    method: 'POST',
    body: {
      name: 'Other November plan',
      period: '2026-11',
      amount: '100.00',
      currency: 'EUR',
    },
    key: 'planning-budget-create-duplicate',
  });
  assert.equal(duplicateBudget.status, 409);
  assert.equal((await readJson(duplicateBudget)).code, 'FINANCE_BUDGET_ALREADY_EXISTS');
  const copiedBudgetResponse = await request(
    ownerAuth,
    `/budgets/${budget.id}/copy`,
    {
      method: 'POST',
      body: { period: '2026-12' },
      key: 'planning-budget-copy-001',
    },
  );
  assert.equal(copiedBudgetResponse.status, 201);
  const copiedBudget = await readJson(copiedBudgetResponse);
  assert.equal(copiedBudget.period, '2026-12');
  assert.equal(copiedBudget.plannedMinor, 10000);
  assert.deepEqual(copiedBudget.allocations, budget.allocations);

  const memberBudgets = await request(
    memberAuth,
    '/budgets?month=2026-11&asOf=2026-11-15',
  );
  assert.equal(memberBudgets.status, 200);
  const budgetWriteByMember = await request(memberAuth, '/budgets', {
    method: 'POST',
    body: {
      name: 'Forbidden budget',
      period: '2026-11',
      amount: '10.00',
      currency: 'EUR',
    },
    key: 'planning-member-budget-001',
  });
  assert.equal(budgetWriteByMember.status, 403);
  assert.equal(
    (await readJson(budgetWriteByMember)).code,
    'FINANCE_OWNER_REQUIRED',
  );
  const budgetListResponse = await request(
    ownerAuth,
    '/budgets?month=2026-11&asOf=2026-11-15',
  );
  const budgetList = await readJson(budgetListResponse);
  assert.equal(budgetListResponse.status, 200);
  assert.equal(budgetList.budgets[0].usage.spentMinor, 3500);
  assert.equal(
    budgetList.budgets[0].usage.categories[0].spentMinor,
    3500,
  );
  assert.equal(budget.id, budgetList.budgets[0].id);

  const recurringResponse = await request(ownerAuth, '/recurring', {
    method: 'POST',
    body: {
      name: 'Monthly pay',
      kind: 'income',
      amount: '250.00',
      currency: 'EUR',
      frequency: 'monthly',
      startDate: '2026-11-10',
      categoryId: 'system:salary',
    },
    key: 'planning-recurring-create-001',
  });
  assert.equal(recurringResponse.status, 201);
  const recurring = await readJson(recurringResponse);
  const recurringReplay = await request(ownerAuth, '/recurring', {
    method: 'POST',
    body: {
      name: 'Monthly pay',
      kind: 'income',
      amount: '250.00',
      currency: 'EUR',
      frequency: 'monthly',
      startDate: '2026-11-10',
      categoryId: 'system:salary',
    },
    key: 'planning-recurring-create-001',
  });
  assert.equal((await readJson(recurringReplay)).id, recurring.id);
  const recordOccurrence = await request(
    ownerAuth,
    `/recurring/${recurring.id}/occurrences/2026-11-10/record`,
    {
      method: 'POST',
      body: { transactionId: income.id },
      key: 'planning-occurrence-record-001',
    },
  );
  assert.equal(recordOccurrence.status, 201);
  const recorded = await readJson(recordOccurrence);
  assert.equal(recorded.status, 'recorded');
  const occurrenceReplay = await request(
    ownerAuth,
    `/recurring/${recurring.id}/occurrences/2026-11-10/record`,
    {
      method: 'POST',
      body: { transactionId: income.id },
      key: 'planning-occurrence-record-001',
    },
  );
  assert.equal((await readJson(occurrenceReplay)).id, recorded.id);
  const recurringListResponse = await request(
    ownerAuth,
    '/recurring?month=2026-11&asOf=2026-11-15',
  );
  const recurringList = await readJson(recurringListResponse);
  assert.equal(recurringListResponse.status, 200);
  assert.equal(recurringList.occurrences[0].status, 'recorded');

  const cashflowResponse = await request(
    ownerAuth,
    '/cashflow?month=2026-11&asOf=2026-11-15',
  );
  const cashflow = await readJson(cashflowResponse);
  assert.equal(cashflowResponse.status, 200);
  assert.equal(cashflow.currencies[0].actual.incomeMinor, 25000);
  assert.equal(cashflow.currencies[0].actual.expenseMinor, 3500);
  assert.equal(cashflow.currencies[0].forecast.incomeMinor, 0);

  const goalResponse = await request(ownerAuth, '/savings-goals', {
    method: 'POST',
    body: { name: 'Emergency fund', target: '100.00', currency: 'EUR' },
    key: 'planning-goal-create-001',
  });
  assert.equal(goalResponse.status, 201);
  const goal = await readJson(goalResponse);
  const contributionDate = new Date().toISOString().slice(0, 10);
  const futureContributionDate = new Date(Date.now() + 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const futureContribution = await request(
    ownerAuth,
    `/savings-goals/${goal.id}/contributions`,
    {
      method: 'POST',
      body: { amount: '1.00', date: futureContributionDate },
      key: 'planning-goal-contribution-future',
    },
  );
  assert.equal(futureContribution.status, 400);
  const goalReplay = await request(ownerAuth, '/savings-goals', {
    method: 'POST',
    body: { name: 'Emergency fund', target: '100.00', currency: 'EUR' },
    key: 'planning-goal-create-001',
  });
  assert.equal((await readJson(goalReplay)).id, goal.id);
  const ledgerCountBeforeContribution = await FinanceTransaction.countDocuments({
    tenantId: tenant._id,
  });
  const contributionResponse = await request(
    ownerAuth,
    `/savings-goals/${goal.id}/contributions`,
    {
      method: 'POST',
      body: { amount: '10.00', date: contributionDate, note: 'Virtual allocation' },
      key: 'planning-goal-contribution-001',
    },
  );
  assert.equal(contributionResponse.status, 201);
  const contribution = await readJson(contributionResponse);
  const contributionReplay = await request(
    ownerAuth,
    `/savings-goals/${goal.id}/contributions`,
    {
      method: 'POST',
      body: { amount: '10.00', date: contributionDate, note: 'Virtual allocation' },
      key: 'planning-goal-contribution-001',
    },
  );
  assert.equal((await readJson(contributionReplay)).id, contribution.id);
  const ledgerCountAfterContribution = await FinanceTransaction.countDocuments({
    tenantId: tenant._id,
  });
  assert.equal(ledgerCountAfterContribution, ledgerCountBeforeContribution);
  const prematureCompletion = await request(
    ownerAuth,
    `/savings-goals/${goal.id}`,
    { method: 'PATCH', body: { status: 'completed' } },
  );
  assert.equal(prematureCompletion.status, 400);
  assert.equal(
    (await readJson(prematureCompletion)).code,
    'FINANCE_SAVINGS_GOAL_NOT_REACHED',
  );
  const finalContribution = await request(
    ownerAuth,
    `/savings-goals/${goal.id}/contributions`,
    {
      method: 'POST',
      body: { amount: '90.00', date: contributionDate },
      key: 'planning-goal-contribution-002',
    },
  );
  assert.equal(finalContribution.status, 201);
  const completedGoal = await request(
    ownerAuth,
    `/savings-goals/${goal.id}`,
    { method: 'PATCH', body: { status: 'completed' } },
  );
  assert.equal(completedGoal.status, 200);
  assert.equal((await readJson(completedGoal)).status, 'completed');
  const goalsResponse = await request(ownerAuth, '/savings-goals');
  const goals = await readJson(goalsResponse);
  assert.equal(goalsResponse.status, 200);
  assert.equal(goals.goals[0].accumulatedMinor, 10000);

  const noMembership = await request(outsiderAuth, '/budgets');
  assert.equal(noMembership.status, 403);
  assert.equal(
    await FinanceRecurringOccurrence.countDocuments({ tenantId: tenant._id }),
    1,
  );
  assert.equal(await FinanceSavingsContribution.countDocuments({ tenantId: tenant._id }), 2);
  assert.equal(
    await FinanceTransaction.countDocuments({ tenantId: tenant._id }),
    ledgerCountBeforeContribution,
  );
});

test('analytics APIs reuse tenant Finance data, keep simulations isolated, and export safe CSV', async () => {
  const ownerAuth = await authenticate(owner.email);
  const memberAuth = await authenticate(member.email);
  const outsiderAuth = await authenticate(outsider.email);
  const asOf = financeDateOffset(0);
  const from = `${asOf.slice(0, 7)}-01`;
  const month = asOf.slice(0, 7);
  const accountResponse = await createAccount(
    ownerAuth,
    {
      name: 'Analytics synthetic account',
      type: 'checking',
      currency: 'EUR',
      openingBalance: '2000.00',
      openingDate: from,
    },
    'analytics-account-create-001',
  );
  const account = await readJson(accountResponse);
  assert.equal(accountResponse.status, 201);

  for (const [kind, amount, description, categoryId] of [
    ['income', '2000.00', 'Analytics salary', 'system:salary'],
    ['expense', '300.00', 'Analytics groceries', 'system:food'],
  ]) {
    const response = await request(ownerAuth, '/transactions', {
      method: 'POST',
      body: {
        accountId: account.id,
        amount,
        kind,
        description,
        bookingDate: asOf,
        categoryId,
      },
      key: `analytics-${kind}-001`,
    });
    assert.equal(response.status, 201);
  }
  const budgetResponse = await request(ownerAuth, '/budgets', {
    method: 'POST',
    body: {
      name: 'Analytics budget',
      period: month,
      amount: '400.00',
      currency: 'EUR',
      allocations: [{ categoryId: 'system:food', amount: '400.00' }],
    },
    key: 'analytics-budget-create-001',
  });
  assert.equal(budgetResponse.status, 201);

  const periodQuery = `?period=custom&from=${from}&to=${asOf}&asOf=${asOf}`;
  const summaryResponse = await request(
    ownerAuth,
    `/analytics/summary${periodQuery}`,
  );
  const analytics = await readJson(summaryResponse);
  assert.equal(summaryResponse.status, 200);
  const euro = analytics.currencies.find(({ currency }) => currency === 'EUR');
  assert.equal(euro.actual.incomeMinor, 200_000);
  assert.equal(euro.actual.expenseMinor, 30_000);
  assert.equal(euro.operatingSurplusMinor, 170_000);
  assert.equal(
    analytics.budgets.find(({ currency }) => currency === 'EUR').spentMinor,
    30_000,
  );
  assert.equal(
    analytics.kpis.find(({ id }) => id === 'liquidity:EUR').value,
    370_000,
  );
  assert.equal(
    analytics.kpis.find(({ id }) => id === 'savings_rate:EUR').value,
    85,
  );
  assert.equal(
    analytics.kpis.find(({ id }) => id === 'financial_runway').status,
    'unavailable',
  );
  assert.ok(Array.isArray(analytics.insights));

  const cashflowResponse = await request(
    ownerAuth,
    `/analytics/cashflow${periodQuery}`,
  );
  const cashflow = await readJson(cashflowResponse);
  assert.equal(cashflowResponse.status, 200);
  assert.equal(
    cashflow.currencies.find(({ currency }) => currency === 'EUR').actual
      .incomeMinor,
    200_000,
  );
  const expensesResponse = await request(
    ownerAuth,
    `/analytics/expenses${periodQuery}`,
  );
  const expenses = await readJson(expensesResponse);
  assert.equal(expensesResponse.status, 200);
  assert.equal(
    expenses.categories.find(({ categoryId }) => categoryId === 'system:food')
      .amountMinor,
    30_000,
  );
  const trendsResponse = await request(
    ownerAuth,
    `/analytics/trends${periodQuery}`,
  );
  assert.equal(trendsResponse.status, 200);
  assert.equal((await readJson(trendsResponse)).rows[0].expenseMinor, 30_000);
  const netWorthAnalyticsResponse = await request(
    ownerAuth,
    `/analytics/net-worth?asOf=${asOf}`,
  );
  assert.equal(netWorthAnalyticsResponse.status, 200);
  assert.ok(Array.isArray((await readJson(netWorthAnalyticsResponse)).currencies));
  const investmentAnalyticsResponse = await request(
    ownerAuth,
    `/analytics/investments?asOf=${asOf}`,
  );
  assert.equal(investmentAnalyticsResponse.status, 200);
  assert.ok(
    Array.isArray((await readJson(investmentAnalyticsResponse)).portfolios),
  );
  const insightsResponse = await request(
    ownerAuth,
    `/analytics/insights${periodQuery}`,
  );
  assert.equal(insightsResponse.status, 200);
  assert.ok(Array.isArray((await readJson(insightsResponse)).limitations));

  const monthlyReportResponse = await request(
    ownerAuth,
    `/analytics/reports?type=monthly&month=${month}&asOf=${asOf}`,
  );
  const monthlyReport = await readJson(monthlyReportResponse);
  assert.equal(monthlyReportResponse.status, 200);
  assert.equal(
    monthlyReport.categories.find(({ categoryId }) => categoryId === 'system:food')
      .amountMinor,
    30_000,
  );
  const monthlyCsvResponse = await request(
    ownerAuth,
    `/analytics/reports/export?type=monthly&month=${month}&asOf=${asOf}`,
  );
  assert.equal(monthlyCsvResponse.status, 200);
  const monthlyCsv = await monthlyCsvResponse.text();
  assert.match(monthlyCsv, /"category"/);
  assert.match(monthlyCsv, /"Food"/);
  const annualReportResponse = await request(
    ownerAuth,
    `/analytics/reports?type=annual&year=${asOf.slice(0, 4)}&asOf=${asOf}`,
  );
  assert.equal(annualReportResponse.status, 200);
  const netWorthReportResponse = await request(
    ownerAuth,
    `/analytics/reports?type=net-worth&asOf=${asOf}`,
  );
  assert.equal(netWorthReportResponse.status, 200);

  const memberSummary = await request(
    memberAuth,
    `/analytics/summary${periodQuery}`,
  );
  assert.equal(memberSummary.status, 200);
  const deniedSummary = await request(
    outsiderAuth,
    `/analytics/summary${periodQuery}`,
  );
  assert.equal(deniedSummary.status, 403);

  const beforeForecast = await request(ownerAuth, `/summary?asOf=${asOf}`);
  const forecast = await request(ownerAuth, '/analytics/forecast', {
    method: 'POST',
    body: {
      currency: 'EUR',
      horizonMonths: 12,
      initialCashMinor: 0,
      initialInvestmentMinor: 500_000,
      monthlyIncomeMinor: 50_000,
      monthlyFixedExpenseMinor: 0,
      monthlyVariableExpenseMinor: 0,
      monthlyInvestmentContributionMinor: 50_000,
      monthlyDebtPaymentMinor: 0,
      monthlyDebtPrincipalMinor: 0,
      annualReturnBasisPoints: 0,
    },
  });
  assert.equal(forecast.status, 200);
  assert.equal((await readJson(forecast)).final.investmentValueMinor, 1_100_000);
  const scenarios = await request(ownerAuth, '/analytics/scenarios', {
    method: 'POST',
    body: {
      currency: 'EUR',
      scenarios: [
        {
          id: 'base',
          assumptions: {
            horizonMonths: 12,
            initialCashMinor: 0,
            monthlyIncomeMinor: 50_000,
            monthlyFixedExpenseMinor: 0,
            monthlyVariableExpenseMinor: 0,
            monthlyInvestmentContributionMinor: 50_000,
            monthlyDebtPaymentMinor: 0,
            monthlyDebtPrincipalMinor: 0,
            annualReturnBasisPoints: 0,
          },
        },
      ],
    },
  });
  assert.equal(scenarios.status, 200);
  assert.equal((await readJson(scenarios)).scenarios[0].projection.horizonMonths, 12);
  const afterForecast = await request(ownerAuth, `/summary?asOf=${asOf}`);
  assert.deepEqual(
    (await readJson(afterForecast)).balancesByCurrency,
    (await readJson(beforeForecast)).balancesByCurrency,
  );

  const invalidForecast = await request(ownerAuth, '/analytics/forecast', {
    method: 'POST',
    body: {
      currency: 'EUR',
      horizonMonths: 121,
      initialCashMinor: 0,
      monthlyIncomeMinor: 0,
      monthlyFixedExpenseMinor: 0,
      monthlyVariableExpenseMinor: 0,
      monthlyInvestmentContributionMinor: 0,
      monthlyDebtPaymentMinor: 0,
      monthlyDebtPrincipalMinor: 0,
      annualReturnBasisPoints: 0,
    },
  });
  assert.equal(invalidForecast.status, 400);

  const investmentCashAccount = await createBrokerCashAccount(ownerAuth, {
    name: 'Analytics synthetic broker cash',
    currency: 'EUR',
    openingDate: from,
    key: 'analytics-investment-cash-001',
  });
  const portfolioResponse = await request(ownerAuth, '/investments', {
    method: 'POST',
    body: {
      name: '=HYPERLINK("https://example.test")',
      currency: 'EUR',
      cashAccountId: investmentCashAccount.id,
    },
    key: 'analytics-csv-portfolio-001',
  });
  assert.equal(portfolioResponse.status, 201);
  const csvResponse = await request(
    ownerAuth,
    '/analytics/reports/export?type=investments',
  );
  assert.equal(csvResponse.status, 200);
  assert.match(csvResponse.headers.get('content-type'), /text\/csv/);
  assert.match(await csvResponse.text(), /"'=HYPERLINK/);
});

test('P07 cash, budget, balance sheet and investment values reconcile without double counting', async () => {
  const auth = await authenticate(owner.email);
  const asOf = financeDateOffset(0);
  const month = asOf.slice(0, 7);
  const from = `${month}-01`;
  const firstAccount = await readJson(
    await createAccount(
      auth,
      {
        name: 'Acceptance checking',
        type: 'checking',
        currency: 'EUR',
        openingBalance: '2000.00',
        openingDate: from,
      },
      'p07-acceptance-account-001',
    ),
  );
  const secondAccount = await readJson(
    await createAccount(
      auth,
      {
        name: 'Acceptance reserve',
        type: 'savings',
        currency: 'EUR',
        openingBalance: '500.00',
        openingDate: from,
      },
      'p07-acceptance-account-002',
    ),
  );

  for (const [kind, amount, description, categoryId] of [
    ['income', '2000.00', 'Acceptance income', 'system:salary'],
    ['expense', '700.00', 'Acceptance consumption', 'system:food'],
  ]) {
    const response = await request(auth, '/transactions', {
      method: 'POST',
      body: {
        accountId: firstAccount.id,
        amount,
        kind,
        description,
        bookingDate: asOf,
        categoryId,
      },
      key: `p07-acceptance-${kind}-001`,
    });
    assert.equal(response.status, 201);
  }
  const transfer = await request(auth, '/transfers', {
    method: 'POST',
    body: {
      sourceAccountId: firstAccount.id,
      destinationAccountId: secondAccount.id,
      sourceAmount: '200.00',
      destinationAmount: '200.00',
      bookingDate: asOf,
    },
    key: 'p07-acceptance-transfer-001',
  });
  assert.equal(transfer.status, 201);

  const budget = await request(auth, '/budgets', {
    method: 'POST',
    body: {
      name: 'Acceptance food budget',
      period: month,
      amount: '900.00',
      currency: 'EUR',
      allocations: [{ categoryId: 'system:food', amount: '900.00' }],
    },
    key: 'p07-acceptance-budget-001',
  });
  assert.equal(budget.status, 201);

  const property = await request(auth, '/assets', {
    method: 'POST',
    body: {
      name: 'Acceptance property',
      kind: 'property',
      currency: 'EUR',
      value: '100000.00',
      valuationDate: asOf,
    },
    key: 'p07-acceptance-property-001',
  });
  assert.equal(property.status, 201);
  const mortgage = await request(auth, '/liabilities', {
    method: 'POST',
    body: {
      name: 'Acceptance mortgage',
      kind: 'mortgage',
      currency: 'EUR',
      balance: '60000.00',
      valuationDate: asOf,
    },
    key: 'p07-acceptance-mortgage-001',
  });
  assert.equal(mortgage.status, 201);

  const initialSummary = await readJson(
    await request(auth, `/summary?asOf=${asOf}`),
  );
  const initialCash = initialSummary.balancesByCurrency.find(
    ({ currency }) => currency === 'EUR',
  ).amountMinor;
  assert.equal(initialCash, 380_000);
  const initialBudget = await readJson(
    await request(auth, `/budgets?month=${month}&asOf=${asOf}`),
  );
  assert.equal(initialBudget.budgets[0].usage.spentMinor, 70_000);
  assert.equal(initialBudget.budgets[0].usage.remainingMinor, 20_000);
  const initialNetWorth = await readJson(
    await request(auth, `/net-worth?asOf=${asOf}`),
  );
  assert.equal(
    initialNetWorth.currencies.find(({ currency }) => currency === 'EUR')
      .knownNetWorthMinor,
    4_380_000,
  );
  const cashflowQuery =
    `/analytics/summary?period=custom&from=${from}&to=${asOf}&asOf=${asOf}`;
  const initialAnalytics = await readJson(
    await request(auth, cashflowQuery),
  );
  const initialEuroAnalytics = initialAnalytics.currencies.find(
    ({ currency }) => currency === 'EUR',
  );
  assert.equal(initialEuroAnalytics.actual.incomeMinor, 200_000);
  assert.equal(initialEuroAnalytics.actual.expenseMinor, 70_000);
  assert.equal(initialEuroAnalytics.operatingSurplusMinor, 130_000);

  const brokerCashAccount = await createBrokerCashAccount(auth, {
    name: 'Acceptance broker cash',
    currency: 'EUR',
    openingDate: asOf,
    key: 'p07-acceptance-broker-cash-001',
  });
  const portfolio = await readJson(
    await request(auth, '/investments', {
      method: 'POST',
      body: {
        name: 'Acceptance brokerage',
        currency: 'EUR',
        cashAccountId: brokerCashAccount.id,
      },
      key: 'p07-acceptance-portfolio-001',
    }),
  );
  const brokerTransfer = await request(auth, '/transfers', {
    method: 'POST',
    body: {
      sourceAccountId: firstAccount.id,
      destinationAccountId: brokerCashAccount.id,
      sourceAmount: '1000.00',
      destinationAmount: '1000.00',
      bookingDate: asOf,
    },
    key: 'p07-acceptance-contribution-transfer-001',
  });
  assert.equal(brokerTransfer.status, 201);
  const purchase = await request(
    auth,
    `/investments/${portfolio.id}/operations`,
    {
      method: 'POST',
      body: {
        kind: 'buy',
        operationDate: asOf,
        symbol: 'SYN',
        instrumentName: 'Synthetic holding',
        quantity: '10',
        unitPrice: '100.00',
      },
      key: 'p07-acceptance-buy-001',
    },
  );
  assert.equal(purchase.status, 201);
  const valuation = await request(
    auth,
    `/investments/${portfolio.id}/valuations`,
    {
      method: 'POST',
      body: { value: '1100.00', valuationDate: asOf },
      key: 'p07-acceptance-valuation-001',
    },
  );
  assert.equal(valuation.status, 201);

  const finalSummary = await readJson(
    await request(auth, `/summary?asOf=${asOf}`),
  );
  const finalCash = finalSummary.balancesByCurrency.find(
    ({ currency }) => currency === 'EUR',
  ).amountMinor;
  assert.equal(finalCash, 280_000);
  assert.equal(finalCash - 250_000, 30_000);
  const finalPortfolio = await readJson(
    await request(auth, `/investments?asOf=${asOf}`),
  );
  const investment = finalPortfolio.portfolios.find(
    ({ id }) => id === portfolio.id,
  );
  assert.equal(investment.cashBalanceMinor, 0);
  assert.equal(investment.securitiesValueMinor, 110_000);
  assert.equal(investment.profitLossMinor, 10_000);
  assert.deepEqual(investment.positions, [
    {
      symbol: 'SYN',
      instrumentName: 'Synthetic holding',
      quantityAtoms: 1_000_000_000,
      costBasisMinor: 100_000,
      averageCostMinorPerUnit: 10_000,
      realizedProfitLossMinor: 0,
    },
  ]);
  const finalNetWorth = await readJson(
    await request(auth, `/net-worth?asOf=${asOf}`),
  );
  const euroNetWorth = finalNetWorth.currencies.find(
    ({ currency }) => currency === 'EUR',
  );
  assert.equal(euroNetWorth.cashMinor, 280_000);
  assert.equal(euroNetWorth.investmentCashMinor, 0);
  assert.equal(euroNetWorth.securitiesValueMinor, 110_000);
  assert.equal(euroNetWorth.knownNetWorthMinor, 4_390_000);
  const finalAnalytics = await readJson(
    await request(auth, cashflowQuery),
  );
  const finalEuroAnalytics = finalAnalytics.currencies.find(
    ({ currency }) => currency === 'EUR',
  );
  assert.equal(finalEuroAnalytics.actual.expenseMinor, 70_000);
  assert.equal(finalEuroAnalytics.operatingSurplusMinor, 130_000);
  assert.equal(
    await FinanceTransaction.countDocuments({
      tenantId: tenant._id,
      accountId: brokerCashAccount.id,
      investmentOperationId: { $exists: true },
    }),
    2,
  );
});

test('banking routes remain authenticated, tenant-scoped and disabled without explicit configuration', async () => {
  const ownerAuth = await authenticate(owner.email);
  const memberAuth = await authenticate(member.email);

  const unauthenticatedCallback = await fetch(
    `${baseUrl}/api/life/v1/finance/banking/callback?state=${'A'.repeat(43)}`,
    { headers: { Origin: origin } },
  );
  assert.equal(unauthenticatedCallback.status, 401);

  const availability = await request(ownerAuth, '/banking/configuration');
  assert.equal(availability.status, 200);
  assert.deepEqual(await readJson(availability), {
    enabled: false,
    configured: false,
    reason: 'disabled',
  });

  const unavailableCatalog = await request(ownerAuth, '/banking/aspsps');
  assert.equal(unavailableCatalog.status, 503);
  assert.equal(
    (await readJson(unavailableCatalog)).code,
    'ENABLE_BANKING_DISABLED',
  );

  const memberAuthorization = await request(
    memberAuth,
    '/banking/authorizations',
    {
      method: 'POST',
      body: {
        aspspName: 'Synthetic Bank',
        country: 'FI',
        psuType: 'personal',
      },
    },
  );
  assert.equal(memberAuthorization.status, 403);
  assert.equal(
    (await readJson(memberAuthorization)).code,
    'FINANCE_OWNER_REQUIRED',
  );

  const callbackWithoutTenantQuery = await request(
    ownerAuth,
    `/banking/callback?state=${'A'.repeat(43)}`,
    { tenantId: null },
  );
  assert.equal(callbackWithoutTenantQuery.status, 400);
  assert.equal(
    (await readJson(callbackWithoutTenantQuery)).code,
    'ENABLE_BANKING_STATE_INVALID',
  );
});

test('account balances stay unavailable without an opening balance and keep currencies separate', async () => {
  const auth = await authenticate(owner.email);
  const eurResponse = await createAccount(
    auth,
    {
      name: 'Everyday EUR',
      type: 'checking',
      currency: 'EUR',
      openingBalance: '1000.00',
      openingDate: '2026-11-01',
    },
    'eur-account-create-0001',
  );
  const eur = await readJson(eurResponse);
  assert.equal(eurResponse.status, 201);
  assert.equal(eur.openingBalanceMinor, 100000);

  const usdResponse = await createAccount(
    auth,
    {
      name: 'Savings USD',
      type: 'savings',
      currency: 'USD',
      openingBalance: '250.00',
      openingDate: '2026-11-01',
    },
    'usd-account-create-0001',
  );
  const usd = await readJson(usdResponse);
  assert.equal(usdResponse.status, 201);
  assert.equal(usd.openingBalanceMinor, 25000);
  const unavailableUsdResponse = await createAccount(
    auth,
    { name: 'Unseeded USD Card', type: 'payment_card', currency: 'USD' },
    'usd-unavailable-account-01',
  );
  const unavailableUsd = await readJson(unavailableUsdResponse);
  assert.equal(unavailableUsdResponse.status, 201);
  assert.equal('openingBalanceMinor' in unavailableUsd, false);

  const summaryResponse = await request(
    auth,
    '/summary?asOf=2026-11-15',
  );
  assert.equal(summaryResponse.status, 200);
  const summary = await readJson(summaryResponse);
  assert.deepEqual(
    summary.balancesByCurrency.map(({ currency, status, amountMinor }) => ({
      currency,
      status,
      amountMinor,
    })),
    [
      { currency: 'EUR', status: 'available', amountMinor: 100000 },
      { currency: 'USD', status: 'partial', amountMinor: 25000 },
    ],
  );
  assert.equal(
    summary.accounts.find((account) => account.accountId === unavailableUsd.id)
      .balance.reason,
    'opening_balance_required',
  );
});

test('manual ledger entries, corrections and reversals are exact, audited and idempotent', async () => {
  const auth = await authenticate(owner.email);
  const accountResponse = await createAccount(
    auth,
    {
      name: 'Main account',
      type: 'checking',
      currency: 'EUR',
      openingBalance: '1000.00',
      openingDate: '2026-11-01',
    },
    'ledger-account-create-001',
  );
  const account = await readJson(accountResponse);

  const incomeInput = {
    accountId: account.id,
    amount: '250.50',
    kind: 'income',
    description: 'Monthly pay',
    bookingDate: '2026-11-10',
    categoryId: 'system:salary',
  };
  const incomeResponse = await request(auth, '/transactions', {
    method: 'POST',
    body: incomeInput,
    key: 'ledger-income-create-001',
  });
  assert.equal(incomeResponse.status, 201);
  const income = await readJson(incomeResponse);
  assert.equal(income.amountMinor, 25050);

  const replay = await request(auth, '/transactions', {
    method: 'POST',
    body: incomeInput,
    key: 'ledger-income-create-001',
  });
  assert.equal((await readJson(replay)).id, income.id);
  const reusedKey = await request(auth, '/transactions', {
    method: 'POST',
    body: { ...incomeInput, amount: '250.51' },
    key: 'ledger-income-create-001',
  });
  assert.equal(reusedKey.status, 409);
  assert.equal((await readJson(reusedKey)).code, 'IDEMPOTENCY_KEY_REUSED');

  const expenseResponse = await request(auth, '/transactions', {
    method: 'POST',
    body: {
      accountId: account.id,
      amount: '35.25',
      kind: 'expense',
      description: 'Groceries',
      bookingDate: '2026-11-12',
      categoryId: 'system:food',
    },
    key: 'ledger-expense-create-001',
  });
  assert.equal(expenseResponse.status, 201);
  const expense = await readJson(expenseResponse);
  assert.equal(expense.amountMinor, -3525);

  const invalidPrecision = await request(auth, '/transactions', {
    method: 'POST',
    body: {
      accountId: account.id,
      amount: '12.345',
      kind: 'expense',
      description: 'Invalid precision',
      bookingDate: '2026-11-12',
    },
    key: 'ledger-invalid-precision-001',
  });
  assert.equal(invalidPrecision.status, 400);

  const correctionResponse = await request(
    auth,
    `/transactions/${expense.id}/correct`,
    {
      method: 'POST',
      body: {
        amount: '32.25',
        kind: 'expense',
        description: 'Corrected groceries',
        bookingDate: '2026-11-13',
        categoryId: 'system:food',
      },
      key: 'ledger-correction-0001',
    },
  );
  assert.equal(correctionResponse.status, 201);
  const correction = await readJson(correctionResponse);
  assert.equal(correction.reversal.amountMinor, 3525);
  assert.equal(correction.corrected.amountMinor, -3225);
  const correctionReplay = await request(
    auth,
    `/transactions/${expense.id}/correct`,
    {
      method: 'POST',
      body: {
        amount: '32.25',
        kind: 'expense',
        description: 'Corrected groceries',
        bookingDate: '2026-11-13',
        categoryId: 'system:food',
      },
      key: 'ledger-correction-0001',
    },
  );
  assert.equal((await readJson(correctionReplay)).corrected.id, correction.corrected.id);

  const summaryResponse = await request(
    auth,
    '/summary?asOf=2026-11-15',
  );
  const summary = await readJson(summaryResponse);
  assert.equal(summary.accounts[0].balance.amountMinor, 121825);
  assert.equal(summary.cashflow[0].incomeMinor, 25050);
  assert.equal(summary.cashflow[0].expenseMinor, 3225);

  const reverseResponse = await request(
    auth,
    `/transactions/${income.id}/reverse`,
    {
      method: 'POST',
      body: { bookingDate: '2026-11-15' },
      key: 'ledger-reversal-0001',
    },
  );
  assert.equal(reverseResponse.status, 201);
  const reversal = await readJson(reverseResponse);
  assert.equal(reversal.reversal.amountMinor, -25050);
  const reverseReplay = await request(
    auth,
    `/transactions/${income.id}/reverse`,
    {
      method: 'POST',
      body: { bookingDate: '2026-11-15' },
      key: 'ledger-reversal-0001',
    },
  );
  assert.equal(
    (await readJson(reverseReplay)).reversal.id,
    reversal.reversal.id,
  );

  const auditCount = await FinanceAudit.countDocuments({ tenantId: tenant._id });
  assert.ok(auditCount >= 7);
});

test('transfers write both legs atomically, prevent mixed-currency totals and reverse once', async () => {
  const auth = await authenticate(owner.email);
  const source = await readJson(
    await createAccount(
      auth,
      {
        name: 'Source EUR',
        type: 'checking',
        currency: 'EUR',
        openingBalance: '500.00',
        openingDate: '2026-11-01',
      },
      'transfer-source-account-01',
    ),
  );
  const destination = await readJson(
    await createAccount(
      auth,
      {
        name: 'Destination EUR',
        type: 'savings',
        currency: 'EUR',
        openingBalance: '50.00',
        openingDate: '2026-11-01',
      },
      'transfer-destination-account-01',
    ),
  );
  const transferInput = {
    sourceAccountId: source.id,
    destinationAccountId: destination.id,
    sourceAmount: '100.00',
    destinationAmount: '100.00',
    feeAmount: '1.50',
    feeTreatment: 'separate',
    bookingDate: '2026-11-15',
  };

  const [first, concurrentReplay] = await Promise.all([
    request(auth, '/transfers', {
      method: 'POST',
      body: transferInput,
      key: 'transfer-idempotency-key-001',
    }),
    request(auth, '/transfers', {
      method: 'POST',
      body: transferInput,
      key: 'transfer-idempotency-key-001',
    }),
  ]);
  assert.equal(first.status, 201);
  assert.equal(concurrentReplay.status, 201);
  const created = await readJson(first);
  const replay = await readJson(concurrentReplay);
  assert.equal(created.id, replay.id);
  assert.equal(
    await FinanceTransaction.countDocuments({
      tenantId: tenant._id,
      transferId: created.id,
    }),
    3,
  );

  const invalidSameCurrency = await request(auth, '/transfers', {
    method: 'POST',
    body: { ...transferInput, destinationAmount: '99.00' },
    key: 'transfer-invalid-same-currency-001',
  });
  assert.equal(invalidSameCurrency.status, 400);
  assert.equal(
    (await readJson(invalidSameCurrency)).code,
    'FINANCE_SAME_CURRENCY_TRANSFER_MISMATCH',
  );

  const response = await request(
    auth,
    `/transfers/${created.id}/reverse`,
    {
      method: 'POST',
      body: { bookingDate: '2026-11-16' },
      key: 'transfer-reversal-idempotency-001',
    },
  );
  assert.equal(response.status, 201);
  const reversed = await readJson(response);
  assert.equal(reversed.transfer.status, 'reversed');
  assert.equal(reversed.reversals.length, 3);

  const replayResponse = await request(
    auth,
    `/transfers/${created.id}/reverse`,
    {
      method: 'POST',
      body: { bookingDate: '2026-11-16' },
      key: 'transfer-reversal-idempotency-001',
    },
  );
  assert.equal(replayResponse.status, 201);
  assert.equal(
    (await readJson(replayResponse)).reversals.length,
    3,
  );

  const transfer = await FinanceTransfer.findById(created.id).lean();
  assert.equal(transfer.status, 'reversed');
  assert.equal(
    await FinanceTransaction.countDocuments({
      tenantId: tenant._id,
      transferId: created.id,
      status: 'booked',
    }),
    3,
  );
});

test('a failed transfer leg rolls back its transfer and first ledger leg', async () => {
  const auth = await authenticate(owner.email);
  const source = await readJson(
    await createAccount(
      auth,
      {
        name: 'Rollback source',
        type: 'checking',
        currency: 'EUR',
        openingBalance: '100.00',
        openingDate: '2026-11-01',
      },
      'rollback-source-account-1',
    ),
  );
  const destination = await readJson(
    await createAccount(
      auth,
      {
        name: 'Rollback destination',
        type: 'savings',
        currency: 'EUR',
        openingBalance: '0.00',
        openingDate: '2026-11-01',
      },
      'rollback-destination-account',
    ),
  );
  const originalCreate = financeTransactionRepository.create;
  let createCount = 0;
  financeTransactionRepository.create = (...args) => {
    createCount += 1;
    if (createCount === 2) {
      throw new Error('Synthetic second-leg failure');
    }
    return originalCreate(...args);
  };

  try {
    const response = await request(auth, '/transfers', {
      method: 'POST',
      body: {
        sourceAccountId: source.id,
        destinationAccountId: destination.id,
        sourceAmount: '20.00',
        destinationAmount: '20.00',
        bookingDate: '2026-11-15',
      },
      key: 'rollback-transfer-idempotency',
    });
    assert.equal(response.status, 500);
  } finally {
    financeTransactionRepository.create = originalCreate;
  }

  assert.equal(await FinanceTransfer.countDocuments({ tenantId: tenant._id }), 0);
  assert.equal(
    await FinanceTransaction.countDocuments({ tenantId: tenant._id }),
    0,
  );
  assert.equal(await FinanceAudit.countDocuments({ tenantId: tenant._id }), 2);
});

test('CSV import requires explicit mapping, detects exact duplicates, and confirms atomically', async () => {
  const auth = await authenticate(owner.email);
  const account = await readJson(
    await createAccount(
      auth,
      {
        name: 'Import account',
        type: 'checking',
        currency: 'EUR',
        openingBalance: '100.00',
        openingDate: '2026-11-01',
      },
      'import-account-create-0001',
    ),
  );
  const importRule = await request(auth, '/category-rules', {
    method: 'POST',
    body: {
      name: 'Cafe import classification',
      priority: 20,
      categoryId: 'system:food',
      conditions: [
        { field: 'description', operator: 'contains', value: 'Caffè' },
      ],
    },
    key: 'import-category-rule-001',
  });
  assert.equal(importRule.status, 201);
  const contents =
    'Data,Descrizione,Importo\r\n02/11/2026,Stipendio,1234.56\r\n03/11/2026,Caffè,-12.34';
  const uploadResponse = await uploadImport(auth, {
    accountId: account.id,
    fileName: 'statement.csv',
    contents,
  });

  assert.equal(uploadResponse.status, 201);
  const uploaded = await readJson(uploadResponse);
  assert.equal(uploaded.worksheets[0].name, 'CSV');

  const mapping = {
    headerRow: 1,
    dateColumn: 0,
    descriptionColumn: 1,
    amountMode: 'signed',
    amountColumn: 2,
    dateFormat: 'dmy',
    decimalSeparator: '.',
  };
  const previewResponse = await request(
    auth,
    `/imports/${uploaded.batch.id}/preview`,
    {
      method: 'POST',
      body: { worksheet: 'CSV', mapping },
    },
  );
  assert.equal(previewResponse.status, 200);
  const preview = await readJson(previewResponse);
  assert.equal(preview.batch.counts.ready, 2);
  const rowsToImport = preview.rows.filter(({ status }) => status === 'ready');
  assert.equal(rowsToImport.length, 2);

  const decisionsResponse = await request(
    auth,
    `/imports/${uploaded.batch.id}/decisions`,
    {
      method: 'PUT',
      body: {
        expectedVersion: preview.batch.version,
        decisions: rowsToImport.map(({ id }) => ({
          rowId: id,
          decision: 'import',
        })),
      },
    },
  );
  assert.equal(decisionsResponse.status, 200);
  const decisions = await readJson(decisionsResponse);

  const confirmResponse = await request(
    auth,
    `/imports/${uploaded.batch.id}/confirm`,
    {
      method: 'POST',
      body: {
        expectedVersion: decisions.batch.version,
        rowIds: rowsToImport.map(({ id }) => id),
      },
    },
  );
  assert.equal(confirmResponse.status, 200);
  const confirmed = await readJson(confirmResponse);
  assert.equal(confirmed.importedCount, 2);
  assert.equal(confirmed.batch.status, 'confirmed');

  const importedTransactions = await FinanceTransaction.find({
    tenantId: tenant._id,
    origin: 'import',
  }).sort({ bookingDate: 1 });
  assert.deepEqual(
    importedTransactions.map(({ amountMinor, direction, cashflowKind }) => ({
      amountMinor,
      direction,
      cashflowKind,
    })),
    [
      { amountMinor: 123456, direction: 'increase', cashflowKind: 'income' },
      { amountMinor: -1234, direction: 'decrease', cashflowKind: 'expense' },
    ],
  );
  assert.deepEqual(
    importedTransactions.map((transaction) => ({
      importBatchId: transaction.sourceReference?.importBatchId,
      exactFingerprint: Boolean(transaction.exactFingerprint),
    })),
    [
      { importBatchId: uploaded.batch.id, exactFingerprint: true },
      { importBatchId: uploaded.batch.id, exactFingerprint: true },
    ],
  );
  const importedCafe = importedTransactions.find(
    (transaction) => transaction.description === 'Caffè',
  );
  assert.equal(importedCafe.categoryId, 'system:food');
  assert.equal(importedCafe.categoryOrigin, 'rule');

  const duplicateUpload = await uploadImport(auth, {
    accountId: account.id,
    fileName: 'statement.csv',
    contents,
  });
  const duplicateBatch = await readJson(duplicateUpload);
  const duplicatePreviewResponse = await request(
    auth,
    `/imports/${duplicateBatch.batch.id}/preview`,
    {
      method: 'POST',
      body: { worksheet: 'CSV', mapping },
    },
  );
  const duplicatePreview = await readJson(duplicatePreviewResponse);
  assert.equal(duplicatePreview.batch.counts.exactDuplicates, 2);
  assert.ok(
    duplicatePreview.rows
      .filter(({ sourceRowNumber }) => sourceRowNumber > 1)
      .every(({ status }) => status === 'exact_duplicate'),
  );

  const candidateUpload = await uploadImport(auth, {
    accountId: account.id,
    fileName: 'nearby-statement.csv',
    contents: 'Data,Descrizione,Importo\r\n04/11/2026,Stipendio,1234.56',
  });
  const candidateBatch = await readJson(candidateUpload);
  const candidatePreviewResponse = await request(
    auth,
    `/imports/${candidateBatch.batch.id}/preview`,
    {
      method: 'POST',
      body: { worksheet: 'CSV', mapping },
    },
  );
  const candidatePreview = await readJson(candidatePreviewResponse);
  assert.equal(candidatePreview.batch.counts.reviewCandidates, 1);
  assert.equal(candidatePreview.rows[0].status, 'review_candidate');
  const candidateDecision = await request(
    auth,
    `/imports/${candidateBatch.batch.id}/decisions`,
    {
      method: 'PUT',
      body: {
        expectedVersion: candidatePreview.batch.version,
        decisions: [{ rowId: candidatePreview.rows[0].id, decision: 'skip' }],
      },
    },
  );
  assert.equal(candidateDecision.status, 200);
  assert.equal((await readJson(candidateDecision)).batch.counts.skipped, 1);
});

  test('categorization rules apply deterministically and retroactive confirmation is previewed, audited and version-checked', async () => {
    const ownerAuth = await authenticate(owner.email);
    const memberAuth = await authenticate(member.email);
    const date = financeDateOffset(0);
    const account = await readJson(
      await createAccount(
        ownerAuth,
        {
          name: 'Rule test account',
          type: 'checking',
          currency: 'EUR',
          openingBalance: '1000.00',
          openingDate: date,
        },
        'category-rule-account-001',
      ),
    );
    const unclassified = await readJson(
      await request(ownerAuth, '/transactions', {
        method: 'POST',
        body: {
          accountId: account.id,
          amount: '10.00',
          kind: 'expense',
          description: 'Corner market',
          bookingDate: date,
        },
        key: 'category-rule-unclassified-001',
      }),
    );
    const manualResponse = await request(ownerAuth, '/transactions', {
        method: 'POST',
        body: {
          accountId: account.id,
          amount: '5.00',
          kind: 'expense',
          description: 'Corner market manual override',
          bookingDate: date,
          categoryId: 'system:housing',
        },
        key: 'category-rule-manual-001',
      });
    assert.equal(
      manualResponse.status,
      201,
      JSON.stringify(await manualResponse.clone().json()),
    );
    const manual = await readJson(manualResponse);
    const budget = await request(ownerAuth, '/budgets', {
      method: 'POST',
      body: {
        name: 'Food plan',
        period: date.slice(0, 7),
        amount: '100.00',
        currency: 'EUR',
        allocations: [{ categoryId: 'system:food', amount: '100.00' }],
      },
      key: 'category-rule-budget-001',
    });
    assert.equal(budget.status, 201);

    const ruleResponse = await request(ownerAuth, '/category-rules', {
      method: 'POST',
      body: {
        name: 'Market description',
        active: true,
        priority: 10,
        categoryId: 'system:food',
        conditions: [
          { field: 'description', operator: 'contains', value: 'market' },
        ],
      },
      key: 'category-rule-create-001',
    });
    assert.equal(ruleResponse.status, 201, JSON.stringify(await ruleResponse.clone().json()));
    const rule = await readJson(ruleResponse);
    assert.equal((await readJson(await request(memberAuth, '/category-rules'))).rules.length, 1);
    assert.equal(
      (
        await request(memberAuth, '/category-rules', {
          method: 'POST',
          body: {
            name: 'Member rule',
            priority: 1,
            categoryId: 'system:food',
            conditions: [
              { field: 'description', operator: 'contains', value: 'market' },
            ],
          },
          key: 'category-rule-member-001',
        })
      ).status,
      403,
    );

    const automatic = await readJson(
      await request(ownerAuth, '/transactions', {
        method: 'POST',
        body: {
          accountId: account.id,
          amount: '1.00',
          kind: 'expense',
          description: 'New market payment',
          bookingDate: date,
        },
        key: 'category-rule-auto-001',
      }),
    );
    assert.equal(automatic.categoryId, 'system:food');
    assert.equal(automatic.categoryOrigin, 'rule');
    assert.equal(
      (await FinanceTransaction.findById(manual.id)).categoryOrigin,
      'manual',
    );

    const summaryBefore = await readJson(await request(ownerAuth, '/summary'));
    const beforePreview = await FinanceTransaction.findById(unclassified.id).lean();
    assert.equal(beforePreview.categoryId, undefined);
    const previewResponse = await request(ownerAuth, '/category-rules/retroactive/preview', {
      method: 'POST',
      body: { from: date, to: date, ruleIds: [rule.id] },
    });
    assert.equal(
      previewResponse.status,
      201,
      JSON.stringify(await previewResponse.clone().json()),
    );
    const preview = await readJson(previewResponse);
    assert.equal(preview.count, 1);
    assert.equal(preview.changes[0].previousCategoryId, null);
    assert.equal(preview.changes[0].proposedCategoryId, 'system:food');
    assert.equal(
      (await FinanceTransaction.findById(unclassified.id)).categoryId,
      undefined,
      'preview must not mutate ledger rows',
    );

    const budgetBefore = await readJson(
      await request(ownerAuth, `/budgets?month=${date.slice(0, 7)}`),
    );
    const spentBefore = budgetBefore.budgets[0].usage.categories.find(
      ({ categoryId }) => categoryId === 'system:food',
    )?.spentMinor ?? 0;
    assert.equal(spentBefore, 100);
    const confirmResponse = await request(
      ownerAuth,
      '/category-rules/retroactive/confirm',
      {
        method: 'POST',
        body: { previewId: preview.id },
        key: 'category-rule-confirm-001',
      },
    );
    assert.equal(confirmResponse.status, 200);
    assert.equal((await readJson(confirmResponse)).updated, 1);
    const confirmationReplay = await request(
      ownerAuth,
      '/category-rules/retroactive/confirm',
      {
        method: 'POST',
        body: { previewId: preview.id },
        key: 'category-rule-confirm-001',
      },
    );
    assert.equal(confirmationReplay.status, 200);
    assert.equal((await readJson(confirmationReplay)).updated, 1);
    const after = await FinanceTransaction.findById(unclassified.id).lean();
    assert.equal(after.categoryId, 'system:food');
    assert.equal(after.categoryOrigin, 'rule');
    assert.equal(
      (await FinanceTransaction.findById(manual.id)).categoryId,
      'system:housing',
    );
    const summaryAfter = await readJson(await request(ownerAuth, '/summary'));
    assert.deepEqual(summaryAfter.accounts, summaryBefore.accounts);
    assert.deepEqual(
      summaryAfter.balancesByCurrency,
      summaryBefore.balancesByCurrency,
    );
    assert.deepEqual(
      summaryAfter.cashflow.map(({ currency, incomeMinor, expenseMinor, netMinor }) => ({
        currency,
        incomeMinor,
        expenseMinor,
        netMinor,
      })),
      summaryBefore.cashflow.map(({ currency, incomeMinor, expenseMinor, netMinor }) => ({
        currency,
        incomeMinor,
        expenseMinor,
        netMinor,
      })),
    );
    const budgetAfter = await readJson(
      await request(ownerAuth, `/budgets?month=${date.slice(0, 7)}`),
    );
    assert.equal(
      budgetAfter.budgets[0].usage.categories.find(
        ({ categoryId }) => categoryId === 'system:food',
      ).spentMinor,
      1100,
    );
    assert.equal(
      await FinanceAudit.countDocuments({
        tenantId: tenant._id,
        entityType: 'transaction',
        entityId: String(unclassified.id),
        action: 'recategorized',
      }),
      1,
    );

    const deactivate = await request(ownerAuth, `/category-rules/${rule.id}`, {
      method: 'PATCH',
      body: { active: false },
    });
    assert.equal(deactivate.status, 200);
    const staleMovement = await readJson(
      await request(ownerAuth, '/transactions', {
        method: 'POST',
        body: {
          accountId: account.id,
          amount: '2.00',
          kind: 'expense',
          description: 'Market change',
          bookingDate: date,
        },
        key: 'category-rule-stale-movement-001',
      }),
    );
    const reactivate = await request(ownerAuth, `/category-rules/${rule.id}`, {
      method: 'PATCH',
      body: { active: true },
    });
    assert.equal(reactivate.status, 200);
    const stalePreview = await readJson(
      await request(ownerAuth, '/category-rules/retroactive/preview', {
        method: 'POST',
        body: { from: date, to: date, ruleIds: [rule.id] },
      }),
    );
    await FinanceTransaction.updateOne(
      { _id: staleMovement.id, tenantId: tenant._id },
      { $set: { description: 'Concurrent edit' }, $inc: { __v: 1 } },
    );
    const staleConfirmation = await request(
      ownerAuth,
      '/category-rules/retroactive/confirm',
      {
        method: 'POST',
        body: { previewId: stalePreview.id },
        key: 'category-rule-stale-confirm-001',
      },
    );
    assert.equal(staleConfirmation.status, 409);
    const stillUnclassified = await FinanceTransaction.findById(staleMovement.id).lean();
    assert.equal(stillUnclassified.categoryId, undefined);

    const foreignPreview = await request(
      ownerAuth,
      '/category-rules/retroactive/preview',
      {
        method: 'POST',
        tenantId: noFinanceTenant._id,
        body: { from: date, to: date, ruleIds: [rule.id] },
      },
    );
    assert.equal(foreignPreview.status, 403);
  });


test('XLSX import persists atomically, deduplicates after correction, and respects the opening-date boundary', async () => {
  const auth = await authenticate(owner.email);
  const account = await readJson(
    await createAccount(
      auth,
      {
        name: 'XLSX import account',
        type: 'checking',
        currency: 'EUR',
        openingBalance: '100.00',
        openingDate: '2026-11-01',
      },
      'xlsx-import-account-0001',
    ),
  );
  const workbook = makeXlsxFixture({
    sheetNames: ['Transactions', 'Notes'],
    rows: [
      ['Date', 'Description', 'Amount'],
      ['2026-10-31', 'Before opening balance', '-50.00'],
      ['2026-11-02', 'Spreadsheet purchase', '-4.25'],
    ],
  });
  const response = await uploadImport(auth, {
    accountId: account.id,
    fileName: 'workbook.xlsx',
    contents: workbook,
  });
  assert.equal(response.status, 201);
  const uploaded = await readJson(response);
  assert.equal(uploaded.worksheets.length, 2);

  const previewResponse = await request(
    auth,
    `/imports/${uploaded.batch.id}/preview`,
    {
      method: 'POST',
      body: {
        worksheet: 'Transactions',
        mapping: {
          headerRow: 1,
          dateColumn: 0,
          descriptionColumn: 1,
          amountMode: 'signed',
          amountColumn: 2,
          dateFormat: 'iso',
          decimalSeparator: '.',
        },
      },
    },
  );
  const preview = await readJson(previewResponse);
  assert.equal(preview.batch.counts.ready, 2);
  assert.deepEqual(
    preview.rows.map(({ transaction }) => transaction.amountMinor),
    [-5000, -425],
  );

  const decisionsResponse = await request(
    auth,
    `/imports/${uploaded.batch.id}/decisions`,
    {
      method: 'PUT',
      body: {
        expectedVersion: preview.batch.version,
        decisions: preview.rows.map(({ id }) => ({
          rowId: id,
          decision: 'import',
        })),
      },
    },
  );
  assert.equal(decisionsResponse.status, 200);
  const decisions = await readJson(decisionsResponse);
  const confirmationBody = {
    expectedVersion: decisions.batch.version,
    rowIds: preview.rows.map(({ id }) => id),
  };
  const confirmations = await Promise.all([
    request(auth, `/imports/${uploaded.batch.id}/confirm`, {
      method: 'POST',
      body: confirmationBody,
    }),
    request(auth, `/imports/${uploaded.batch.id}/confirm`, {
      method: 'POST',
      body: confirmationBody,
    }),
  ]);
  assert.deepEqual(
    confirmations.map(({ status }) => status).sort(),
    [200, 409],
  );
  const confirmed = await readJson(
    confirmations.find(({ status }) => status === 200),
  );
  assert.equal(confirmed.importedCount, 2);

  const importedTransactions = await FinanceTransaction.find({
    tenantId: tenant._id,
    accountId: account.id,
    origin: 'import',
  }).sort({ bookingDate: 1 });
  assert.equal(importedTransactions.length, 2);
  assert.ok(
    importedTransactions.every(({ exactFingerprint }) => exactFingerprint),
  );

  const summaryResponse = await request(auth, '/summary?asOf=2026-11-15');
  const summary = await readJson(summaryResponse);
  assert.equal(
    summary.accounts.find(({ accountId }) => accountId === account.id).balance
      .amountMinor,
    9575,
  );

  const ledgerEdit = await FinanceTransaction.updateOne(
    { _id: importedTransactions[1]._id, tenantId: tenant._id },
    {
      $set: {
        description: 'Corrected spreadsheet purchase',
        bookingDate: '2026-11-03',
      },
    },
  );
  assert.equal(ledgerEdit.modifiedCount, 1);

  const duplicateResponse = await uploadImport(auth, {
    accountId: account.id,
    fileName: 'workbook.xlsx',
    contents: workbook,
  });
  const duplicateBatch = await readJson(duplicateResponse);
  const duplicatePreviewResponse = await request(
    auth,
    `/imports/${duplicateBatch.batch.id}/preview`,
    {
      method: 'POST',
      body: {
        worksheet: 'Transactions',
        mapping: {
          headerRow: 1,
          dateColumn: 0,
          descriptionColumn: 1,
          amountMode: 'signed',
          amountColumn: 2,
          dateFormat: 'iso',
          decimalSeparator: '.',
        },
      },
    },
  );
  const duplicatePreview = await readJson(duplicatePreviewResponse);
  assert.equal(duplicatePreview.batch.counts.exactDuplicates, 2);
});

test('failed import confirmation rolls back every ledger row and the account revision', async () => {
  const auth = await authenticate(owner.email);
  const account = await readJson(
    await createAccount(
      auth,
      {
        name: 'Atomic import account',
        type: 'checking',
        currency: 'EUR',
      },
      'import-atomic-account-0001',
    ),
  );
  const accountBefore = await FinanceAccount.findById(account.id).lean();
  const uploadResponse = await uploadImport(auth, {
    accountId: account.id,
    fileName: 'atomic.csv',
    contents:
      'Date,Description,Amount\n02/11/2026,One,1.00\n03/11/2026,Two,2.00',
  });
  const uploaded = await readJson(uploadResponse);
  const previewResponse = await request(
    auth,
    `/imports/${uploaded.batch.id}/preview`,
    {
      method: 'POST',
      body: {
        worksheet: 'CSV',
        mapping: {
          headerRow: 1,
          dateColumn: 0,
          descriptionColumn: 1,
          amountMode: 'signed',
          amountColumn: 2,
          dateFormat: 'dmy',
          decimalSeparator: '.',
        },
      },
    },
  );
  const preview = await readJson(previewResponse);
  const rows = preview.rows.filter(({ status }) => status === 'ready');
  const decisionsResponse = await request(
    auth,
    `/imports/${uploaded.batch.id}/decisions`,
    {
      method: 'PUT',
      body: {
        expectedVersion: preview.batch.version,
        decisions: rows.map(({ id }) => ({ rowId: id, decision: 'import' })),
      },
    },
  );
  const decisions = await readJson(decisionsResponse);
  const originalCreate = financeTransactionRepository.create;
  let createCount = 0;
  financeTransactionRepository.create = (...args) => {
    createCount += 1;
    if (createCount === 2) throw new Error('Synthetic import write failure');
    return originalCreate(...args);
  };

  try {
    const response = await request(
      auth,
      `/imports/${uploaded.batch.id}/confirm`,
      {
        method: 'POST',
        body: {
          expectedVersion: decisions.batch.version,
          rowIds: rows.map(({ id }) => id),
        },
      },
    );
    assert.equal(response.status, 500);
  } finally {
    financeTransactionRepository.create = originalCreate;
  }

  assert.equal(
    await FinanceTransaction.countDocuments({
      tenantId: tenant._id,
      origin: 'import',
    }),
    0,
  );
  const accountAfter = await FinanceAccount.findById(account.id).lean();
  assert.equal(accountAfter.ledgerRevision, accountBefore.ledgerRevision);
  const batchAfter = await FinanceImportBatch.findById(uploaded.batch.id).lean();
  assert.equal(batchAfter.status, 'previewed');
});
