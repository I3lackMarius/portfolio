import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { generateKeyPairSync } from 'node:crypto';
import test from 'node:test';
import {
  getEnableBankingAvailability,
  loadEnableBankingConfiguration,
  requireEnableBankingConfiguration,
} from './configuration.js';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const encryptionKey = Buffer.alloc(32, 7).toString('base64');

const validEnvironment = {
  ENABLE_BANKING_ENABLED: 'true',
  ENABLE_BANKING_APP_ID: 'synthetic-enable-banking-app',
  ENABLE_BANKING_PRIVATE_KEY: pem.replace(/\n/g, '\\n'),
  ENABLE_BANKING_REDIRECT_URL:
    'https://portfolio.example.test/api/life/v1/finance/banking/callback',
  ENABLE_BANKING_ENVIRONMENT: 'SANDBOX',
  ENABLE_BANKING_DATA_ENCRYPTION_KEYS: JSON.stringify({
    v1: encryptionKey,
  }),
  ENABLE_BANKING_ACTIVE_DATA_KEY_VERSION: 'v1',
};

test('banking configuration is explicitly disabled by default', async () => {
  const config = await loadEnableBankingConfiguration({ env: {} });
  assert.deepEqual(config, {
    enabled: false,
    configured: false,
    reason: 'disabled',
  });
  assert.deepEqual(
    await getEnableBankingAvailability({ env: {} }),
    { enabled: false, configured: false, reason: 'disabled' },
  );
  await assert.rejects(
    () => requireEnableBankingConfiguration({ env: {} }),
    { code: 'ENABLE_BANKING_DISABLED', statusCode: 503 },
  );
});

test('valid Sandbox configuration parses newline-escaped PEM and keyring', async () => {
  const config = await loadEnableBankingConfiguration({
    env: validEnvironment,
  });
  assert.equal(config.configured, true);
  assert.equal(config.environment, 'SANDBOX');
  assert.equal(config.redirectUrl, validEnvironment.ENABLE_BANKING_REDIRECT_URL);
  assert.equal(config.privateKey.asymmetricKeyType, 'rsa');
  assert.equal(config.dataKeys.get('v1').length, 32);
  assert.equal('ENABLE_BANKING_PRIVATE_KEY' in config, false);
});

test('incomplete or invalid configuration is unavailable without throwing', async () => {
  for (const env of [
    { ...validEnvironment, ENABLE_BANKING_APP_ID: '' },
    { ...validEnvironment, ENABLE_BANKING_ENVIRONMENT: 'LIVE' },
    {
      ...validEnvironment,
      ENABLE_BANKING_REDIRECT_URL: 'http://attacker.example/callback',
    },
    {
      ...validEnvironment,
      ENABLE_BANKING_DATA_ENCRYPTION_KEYS: '{"v1":"not-a-key"}',
    },
    {
      ...validEnvironment,
      ENABLE_BANKING_ACTIVE_DATA_KEY_VERSION: 'missing',
    },
    { ...validEnvironment, ENABLE_BANKING_PRIVATE_KEY: 'not a private key' },
  ]) {
    const config = await loadEnableBankingConfiguration({ env });
    assert.deepEqual(config, {
      enabled: true,
      configured: false,
      reason: 'invalid_configuration',
    });
  }
});

test('an external key path is read only when explicitly configured', async () => {
  let requestedPath;
  const config = await loadEnableBankingConfiguration({
    env: {
      ...validEnvironment,
      ENABLE_BANKING_PRIVATE_KEY: '',
      ENABLE_BANKING_PRIVATE_KEY_PATH: 'C:\\synthetic\\key.pem',
    },
    readFileImpl: async (path, encoding) => {
      requestedPath = path;
      assert.equal(encoding, 'utf8');
      return pem;
    },
  });
  assert.equal(config.configured, true);
  assert.equal(requestedPath, 'C:\\synthetic\\key.pem');
});

test('private key values and paths cannot be supplied together', async () => {
  const config = await loadEnableBankingConfiguration({
    env: {
      ...validEnvironment,
      ENABLE_BANKING_PRIVATE_KEY_PATH: 'C:\\synthetic\\other.pem',
    },
    readFileImpl: async () => {
      throw new Error('The explicitly conflicting path must not be read.');
    },
  });
  assert.equal(config.configured, false);
});
