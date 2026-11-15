import { Buffer } from 'node:buffer';
import { sign } from 'node:crypto';

const base64Url = (value) =>
  Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');

export const createEnableBankingJwt = ({
  applicationId,
  privateKey,
  now = () => Date.now(),
  lifetimeSeconds = 300,
}) => {
  if (
    typeof applicationId !== 'string' ||
    applicationId.length === 0 ||
    !privateKey ||
    !Number.isInteger(lifetimeSeconds) ||
    lifetimeSeconds < 1 ||
    lifetimeSeconds > 86400
  ) {
    throw new TypeError('Invalid Enable Banking JWT configuration.');
  }
  const issuedAt = Math.floor(now() / 1000);
  const header = {
    typ: 'JWT',
    alg: 'RS256',
    kid: applicationId,
  };
  const claims = {
    iss: 'enablebanking.com',
    aud: 'api.enablebanking.com',
    iat: issuedAt,
    exp: issuedAt + lifetimeSeconds,
  };
  const signingInput = `${base64Url(header)}.${base64Url(claims)}`;
  const signature = sign('RSA-SHA256', Buffer.from(signingInput), privateKey);
  return `${signingInput}.${signature.toString('base64url')}`;
};
