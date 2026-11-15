import { Buffer } from 'node:buffer';
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
} from 'node:crypto';

const DERIVATION_SALT = Buffer.from('life2-enable-banking-v1', 'utf8');

const deriveKey = (masterKey, purpose, version) =>
  Buffer.from(
    hkdfSync(
      'sha256',
      masterKey,
      DERIVATION_SALT,
      Buffer.from(`life2/enable-banking/${purpose}/${version}`, 'utf8'),
      32,
    ),
  );

export const encryptProviderReference = (value, config) => {
  if (typeof value !== 'string' || value.length === 0) {
    throw new TypeError('Provider references must be non-empty strings.');
  }
  const keyVersion = config.activeDataKeyVersion;
  const masterKey = config.dataKeys.get(keyVersion);
  if (!masterKey) throw new Error('ENABLE_BANKING_ENCRYPTION_KEY_UNAVAILABLE');

  const iv = randomBytes(12);
  const cipher = createCipheriv(
    'aes-256-gcm',
    deriveKey(masterKey, 'reference-encryption', keyVersion),
    iv,
  );
  const ciphertext = Buffer.concat([
    cipher.update(value, 'utf8'),
    cipher.final(),
  ]);
  return {
    keyVersion,
    iv: iv.toString('base64url'),
    ciphertext: ciphertext.toString('base64url'),
    authTag: cipher.getAuthTag().toString('base64url'),
  };
};

export const decryptProviderReference = (encrypted, config) => {
  const masterKey = config.dataKeys.get(encrypted?.keyVersion);
  if (!masterKey) throw new Error('ENABLE_BANKING_ENCRYPTION_KEY_UNAVAILABLE');
  const decipher = createDecipheriv(
    'aes-256-gcm',
    deriveKey(masterKey, 'reference-encryption', encrypted.keyVersion),
    Buffer.from(encrypted.iv, 'base64url'),
  );
  decipher.setAuthTag(Buffer.from(encrypted.authTag, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(encrypted.ciphertext, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
};

export const digestProviderIdentity = (value, config, keyVersion) => {
  if (typeof value !== 'string' || value.length === 0) {
    throw new TypeError('Provider identity values must be non-empty strings.');
  }
  const version = keyVersion ?? config.activeDataKeyVersion;
  const masterKey = config.dataKeys.get(version);
  if (!masterKey) throw new Error('ENABLE_BANKING_ENCRYPTION_KEY_UNAVAILABLE');
  return {
    keyVersion: version,
    digest: createHmac(
      'sha256',
      deriveKey(masterKey, 'identity-digest', version),
    )
      .update(value, 'utf8')
      .digest('hex'),
  };
};

export const digestProviderIdentityWithKeyring = (value, config) =>
  [...config.dataKeys.keys()].map((keyVersion) =>
    digestProviderIdentity(value, config, keyVersion),
  );
