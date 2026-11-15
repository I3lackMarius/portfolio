import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import test from 'node:test';
import {
  decryptProviderReference,
  digestProviderIdentity,
  digestProviderIdentityWithKeyring,
  encryptProviderReference,
} from './cryptography.js';

const testConfig = {
  activeDataKeyVersion: 'new',
  dataKeys: new Map([
    ['old', Buffer.alloc(32, 1)],
    ['new', Buffer.alloc(32, 2)],
  ]),
};

test('provider references are encrypted at rest and decrypt only with their key version', () => {
  const reference = 'synthetic-session-reference';
  const encrypted = encryptProviderReference(reference, testConfig);
  assert.equal(encrypted.keyVersion, 'new');
  assert.equal(JSON.stringify(encrypted).includes(reference), false);
  assert.equal(decryptProviderReference(encrypted, testConfig), reference);
  assert.throws(
    () =>
      decryptProviderReference(encrypted, {
        ...testConfig,
        dataKeys: new Map([['old', testConfig.dataKeys.get('old')]]),
      }),
    /ENABLE_BANKING_ENCRYPTION_KEY_UNAVAILABLE/,
  );
});

test('AES-GCM rejects tampered ciphertext', () => {
  const encrypted = encryptProviderReference('opaque-account-uid', testConfig);
  const ciphertext =
    encrypted.ciphertext[0] === 'A'
      ? `B${encrypted.ciphertext.slice(1)}`
      : `A${encrypted.ciphertext.slice(1)}`;
  assert.throws(() =>
    decryptProviderReference(
      { ...encrypted, ciphertext },
      testConfig,
    ),
  );
});

test('identity digests are deterministic, versioned, and distinct from ciphertext', () => {
  const value = 'synthetic-identification-hash';
  const current = digestProviderIdentity(value, testConfig);
  assert.deepEqual(current, digestProviderIdentity(value, testConfig));
  assert.notEqual(
    current.digest,
    digestProviderIdentity(value, testConfig, 'old').digest,
  );
  assert.deepEqual(
    digestProviderIdentityWithKeyring(value, testConfig).map(
      ({ keyVersion }) => keyVersion,
    ),
    ['old', 'new'],
  );
});
