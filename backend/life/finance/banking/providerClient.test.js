import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import test from 'node:test';
import { createEnableBankingClient } from './providerClient.js';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const configuration = async () => ({
  applicationId: 'synthetic-app-id',
  privateKey,
});
const accountUid = '7c9eac7c-6e5f-45bf-91c3-0c560e30e6d9';
const sessionId = '95e8926d-2f72-4027-aab3-29e8c5c6e8ac';
const response = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
const aspsp = {
  name: 'Synthetic Bank',
  country: 'FI',
  psu_types: ['personal', 'business'],
  auth_methods: [
    {
      name: 'REDIRECT',
      psu_type: 'personal',
      approach: 'REDIRECT',
      hidden_method: false,
    },
  ],
  maximum_consent_validity: 7_776_000,
  beta: false,
  required_psu_headers: ['Psu-Ip-Address', 'Psu-User-Agent'],
};
const testAuthBody = {
  access: {
    balances: true,
    transactions: true,
    valid_until: '2026-12-01T12:00:00.000Z',
  },
  aspsp: { name: 'Synthetic Bank', country: 'FI' },
  state: 'synthetic-state-value-1234567890',
  redirect_url:
    'https://portfolio.example.test/api/life/v1/finance/banking/callback',
  psu_type: 'personal',
};

const createClient = (fetchImpl, options = {}) =>
  createEnableBankingClient({
    configuration,
    fetchImpl,
    now: () => Date.parse('2026-11-15T12:00:00.000Z'),
    sleep: async () => {},
    ...options,
  });

test('provider client uses fixed API host and requests AIS ASPSPs with filters', async () => {
  const calls = [];
  const client = createClient(async (url, options) => {
    calls.push({ url: new URL(url), options });
    return response({ aspsps: [aspsp] });
  });
  const result = await client.listAspsps({ country: 'FI', psuType: 'personal' });
  assert.equal(result.aspsps[0].name, 'Synthetic Bank');
  assert.equal(calls[0].url.origin, 'https://api.enablebanking.com');
  assert.equal(calls[0].url.pathname, '/aspsps');
  assert.equal(calls[0].url.searchParams.get('service'), 'AIS');
  assert.equal(calls[0].url.searchParams.get('country'), 'FI');
  assert.equal(calls[0].url.searchParams.get('psu_type'), 'personal');
  assert.equal(calls[0].options.redirect, 'manual');
  assert.match(calls[0].options.headers.Authorization, /^Bearer [^.]+\./);
});

test('documented AIS operations validate responses and never retry POST requests', async () => {
  const paths = [];
  const client = createClient(async (url, options) => {
    paths.push([new URL(url).pathname, options.method]);
    if (options.method === 'DELETE') return response({ message: 'OK' });
    switch (new URL(url).pathname) {
      case '/application':
        return response({
          environment: 'SANDBOX',
          active: true,
          redirect_urls: [testAuthBody.redirect_url],
          services: ['AIS'],
        });
      case '/auth':
        return response({
          url: 'https://auth.enablebanking.com/ais/start?sessionid=synthetic',
        });
      case '/sessions':
        return response({
          session_id: sessionId,
          accounts: [
            {
              uid: accountUid,
              currency: 'EUR',
              cash_account_type: 'CACC',
              identification_hash: 'synthetic-identification-hash',
              identification_hashes: ['synthetic-identification-hash'],
            },
          ],
          aspsp: { name: 'Synthetic Bank', country: 'FI' },
          psu_type: 'personal',
          access: {
            valid_until: '2026-12-01T12:00:00.000Z',
            balances: true,
            transactions: true,
          },
        });
      case `/sessions/${sessionId}`:
        return response({
          status: 'AUTHORIZED',
          access: { valid_until: '2026-12-01T12:00:00.000Z' },
          accounts: [accountUid],
        });
      case `/accounts/${accountUid}/details`:
        return response({
          uid: accountUid,
          currency: 'EUR',
          cash_account_type: 'CACC',
          identification_hash: 'synthetic-identification-hash',
          identification_hashes: ['synthetic-identification-hash'],
        });
      case `/accounts/${accountUid}/balances`:
        return response({
          balances: [
            {
              name: 'Closing booked',
              balance_amount: { currency: 'EUR', amount: '123.45' },
              balance_type: 'CLBD',
              reference_date: '2026-11-15',
            },
          ],
        });
      case `/accounts/${accountUid}/transactions`:
        return response({
          transactions: [
            {
              transaction_amount: { currency: 'EUR', amount: '12.34' },
              credit_debit_indicator: 'DBIT',
              status: 'BOOK',
              booking_date: '2026-11-14',
              entry_reference: 'synthetic-entry-reference',
              transaction_id: 'synthetic-details-id',
              remittance_information: ['Synthetic purchase'],
            },
          ],
          continuation_key: 'next-page-key',
        });
      default:
        throw new Error('Unexpected mocked provider request.');
    }
  });

  assert.equal((await client.getApplication()).environment, 'SANDBOX');
  assert.equal(
    (await client.startAuthorization(testAuthBody)).url,
    'https://auth.enablebanking.com/ais/start?sessionid=synthetic',
  );
  assert.equal((await client.authorizeSession('synthetic-code')).session_id, sessionId);
  assert.equal((await client.getSession(sessionId)).status, 'AUTHORIZED');
  assert.equal((await client.deleteSession(sessionId)).message, 'OK');
  assert.equal((await client.getAccountDetails(accountUid)).currency, 'EUR');
  assert.equal((await client.getAccountBalances(accountUid)).balances.length, 1);
  const page = await client.getAccountTransactions(accountUid, {
    dateFrom: '2026-11-01',
    dateTo: '2026-11-15',
    strategy: 'longest',
  });
  assert.equal(page.transactions[0].entry_reference, 'synthetic-entry-reference');
  assert.equal(page.continuation_key, 'next-page-key');
  assert.deepEqual(paths.map(([path]) => path), [
    '/application',
    '/auth',
    '/sessions',
    `/sessions/${sessionId}`,
    `/sessions/${sessionId}`,
    `/accounts/${accountUid}/details`,
    `/accounts/${accountUid}/balances`,
    `/accounts/${accountUid}/transactions`,
  ]);
});

test('transaction continuation keys are sent unchanged and returned for the next page', async () => {
  const urls = [];
  const client = createClient(async (url) => {
    urls.push(new URL(url));
    return response({ transactions: [], continuation_key: 'page-2' });
  });
  const first = await client.getAccountTransactions(accountUid, {
    dateFrom: '2026-11-01',
    dateTo: '2026-11-15',
    strategy: 'longest',
  });
  const second = await client.getAccountTransactions(accountUid, {
    dateFrom: '2026-11-01',
    dateTo: '2026-11-15',
    strategy: 'longest',
    continuationKey: first.continuation_key,
  });
  assert.equal(second.continuation_key, 'page-2');
  assert.equal(urls[0].searchParams.has('continuation_key'), false);
  assert.equal(urls[1].searchParams.get('continuation_key'), 'page-2');
  assert.equal(urls[1].searchParams.get('date_from'), '2026-11-01');
  assert.equal(urls[1].searchParams.get('strategy'), 'longest');
});

test('malformed provider JSON and untrusted authorization URLs fail closed', async () => {
  const client = createClient(async (url) => {
    if (new URL(url).pathname === '/auth') {
      return response({ url: 'https://attacker.example/collect' });
    }
    return response({ transactions: [{}] });
  });
  await assert.rejects(() => client.getAccountTransactions(accountUid), {
    code: 'ENABLE_BANKING_RESPONSE_INVALID',
  });
  await assert.rejects(
    () => client.startAuthorization(testAuthBody),
    { code: 'ENABLE_BANKING_RESPONSE_INVALID' },
  );
  assert.throws(
    () => client.getAccountTransactions('https://attacker.example'),
    TypeError,
  );
});

test('read-only GET calls retry transient server failures, but POST calls do not', async () => {
  let getAttempts = 0;
  const client = createClient(async (url) => {
    if (new URL(url).pathname === '/application') {
      getAttempts += 1;
      return getAttempts === 1
        ? response({ error: 'temporary' }, 503)
        : response({
            environment: 'SANDBOX',
            active: true,
            redirect_urls: [testAuthBody.redirect_url],
            services: ['AIS'],
          });
    }
    return response({ error: 'temporary' }, 503);
  });
  assert.equal((await client.getApplication()).active, true);
  assert.equal(getAttempts, 2);

  let postAttempts = 0;
  const noPostRetryClient = createClient(async () => {
    postAttempts += 1;
    return response({ error: 'temporary' }, 503);
  });
  await assert.rejects(
    () => noPostRetryClient.startAuthorization(testAuthBody),
    { code: 'ENABLE_BANKING_HTTP_503' },
  );
  assert.equal(postAttempts, 1);
});

test('401, 403, 429 and server errors are structured without response details', async () => {
  for (const [status, code] of [
    [401, 'ENABLE_BANKING_HTTP_401'],
    [403, 'ENABLE_BANKING_HTTP_403'],
    [429, 'ENABLE_BANKING_HTTP_429'],
    [500, 'ENABLE_BANKING_HTTP_500'],
  ]) {
    const client = createClient(async () =>
      response({ error: 'synthetic-private-provider-detail' }, status, {
        'retry-after': '17',
      }),
    );
    await assert.rejects(
      () => client.getApplication(),
      (error) => {
        assert.equal(error.code, code);
        assert.equal(error.statusCode, status);
        assert.equal(error.message.includes('synthetic-private'), false);
        if (status === 429) assert.equal(error.retryAfterSeconds, 17);
        return true;
      },
    );
  }
});

test('timeouts are bounded and required PSU headers must be complete', async () => {
  const timedClient = createClient(
    async (_url, { signal }) =>
      new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), {
          once: true,
        });
      }),
    { timeoutMs: 5, maxReadAttempts: 1 },
  );
  await assert.rejects(() => timedClient.getApplication(), {
    code: 'ENABLE_BANKING_REQUEST_TIMEOUT',
  });

  const client = createClient(async (_url, options) => {
    assert.equal(options.headers['Psu-Ip-Address'], '192.0.2.10');
    assert.equal(options.headers['Psu-User-Agent'], 'Synthetic Browser');
    return response({ balances: [] });
  });
  await assert.rejects(
    () =>
      client.getAccountBalances(accountUid, {
        psuHeaders: { 'Psu-Ip-Address': '192.0.2.10' },
        requiredPsuHeaders: ['Psu-Ip-Address', 'Psu-User-Agent'],
      }),
    /All required PSU headers/,
  );
  await assert.rejects(
    () =>
      client.getAccountBalances(accountUid, {
        psuHeaders: { 'Psu-Geo-Location': '1,2' },
      }),
    /Invalid PSU header set/,
  );
  await assert.rejects(
    () =>
      client.getAccountBalances(accountUid, {
        requiredPsuHeaders: ['Psu-Ip-Address'],
      }),
    /All required PSU headers/,
  );
  await client.getAccountBalances(accountUid, {
    psuHeaders: {
      'Psu-Ip-Address': '192.0.2.10',
      'Psu-User-Agent': 'Synthetic Browser',
    },
    requiredPsuHeaders: ['Psu-Ip-Address', 'Psu-User-Agent'],
  });
});

test('caller AbortSignal cancels a provider read without retrying it', async () => {
  const controller = new globalThis.AbortController();
  let started;
  const fetchStarted = new Promise((resolve) => {
    started = resolve;
  });
  let attempts = 0;
  const client = createClient(
    async (_url, { signal }) => {
      attempts += 1;
      started();
      return new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), {
          once: true,
        });
      });
    },
  );
  const result = client.getApplication({ signal: controller.signal });
  await fetchStarted;
  controller.abort();
  await assert.rejects(() => result, {
    code: 'ENABLE_BANKING_REQUEST_ABORTED',
  });
  assert.equal(attempts, 1);
});
