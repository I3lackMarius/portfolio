import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import { productivityError } from './productivityErrors.js';

const hash = (value) => createHash('sha256').update(value).digest('hex');

export const requestHash = (value) => hash(JSON.stringify(value));

export const idempotencyKey = (key) => {
  if (typeof key !== 'string' || !/^[A-Za-z0-9._:-]{8,128}$/.test(key)) {
    throw productivityError(400, 'IDEMPOTENCY_KEY_REQUIRED');
  }
  return hash(key);
};

export const assertProductivityId = (value) => {
  if (typeof value !== 'string' || !mongoose.isValidObjectId(value)) {
    throw productivityError(400, 'PRODUCTIVITY_ID_INVALID');
  }
  return value;
};

export const assertProductivityVersion = (value) => {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw productivityError(400, 'PRODUCTIVITY_VERSION_REQUIRED');
  }
  return value;
};

export const scoped = ({ tenantId, userId }) => ({ tenantId, userId });
