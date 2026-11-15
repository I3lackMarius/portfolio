import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { generateKeyPairSync, verify } from 'node:crypto';
import test from 'node:test';
import { createEnableBankingJwt } from './jwt.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const decode = (part) =>
  JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

test('Enable Banking JWT uses the documented RS256 header and claims', () => {
  const now = 1_800_000_000_000;
  const token = createEnableBankingJwt({
    applicationId: 'synthetic-app-id',
    privateKey,
    now: () => now,
    lifetimeSeconds: 240,
  });
  const [encodedHeader, encodedClaims, encodedSignature] = token.split('.');
  const header = decode(encodedHeader);
  const claims = decode(encodedClaims);
  assert.deepEqual(header, {
    typ: 'JWT',
    alg: 'RS256',
    kid: 'synthetic-app-id',
  });
  assert.deepEqual(claims, {
    iss: 'enablebanking.com',
    aud: 'api.enablebanking.com',
    iat: now / 1000,
    exp: now / 1000 + 240,
  });
  assert.equal(
    verify(
      'RSA-SHA256',
      Buffer.from(`${encodedHeader}.${encodedClaims}`),
      publicKey,
      Buffer.from(encodedSignature, 'base64url'),
    ),
    true,
  );
});

test('JWT expiration has a strict maximum lifetime of 24 hours', () => {
  assert.throws(
    () =>
      createEnableBankingJwt({
        applicationId: 'synthetic-app-id',
        privateKey,
        lifetimeSeconds: 86401,
      }),
    /Invalid Enable Banking JWT configuration/,
  );
  assert.throws(
    () =>
      createEnableBankingJwt({
        applicationId: 'synthetic-app-id',
        privateKey,
        lifetimeSeconds: 0,
      }),
    /Invalid Enable Banking JWT configuration/,
  );
});

test('JWT signing rejects malformed RSA key material', () => {
  assert.throws(
    () =>
      createEnableBankingJwt({
        applicationId: 'synthetic-app-id',
        privateKey: {},
      }),
  );
});
