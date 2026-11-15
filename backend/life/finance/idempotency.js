import { createHash } from 'node:crypto';
import { financeError } from './financeErrors.js';

const hash = (value) =>
  createHash('sha256').update(value, 'utf8').digest('hex');

const stableValue = (value) => {
  if (Array.isArray(value)) return value.map(stableValue);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, stableValue(value[key])]),
  );
};

export const hashRequest = (value) =>
  hash(JSON.stringify(stableValue(value)));

export const hashIdempotencyKey = (value) => {
  if (
    typeof value !== 'string' ||
    value.trim() !== value ||
    !/^[A-Za-z0-9._:-]{8,128}$/.test(value)
  ) {
    throw financeError(400, 'IDEMPOTENCY_KEY_REQUIRED');
  }
  return hash(value);
};

export const assertSameIdempotentRequest = (existing, requestHash) => {
  if (existing.requestHash !== requestHash) {
    throw financeError(409, 'IDEMPOTENCY_KEY_REUSED');
  }
  return existing;
};
