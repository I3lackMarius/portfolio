import mongoose from 'mongoose';
import { assertSameIdempotentRequest } from '../idempotency.js';
import {
  FinanceError,
  assertAllowedKeys,
  financeError,
  requireObjectId,
  requireTenantId,
} from '../financeErrors.js';

export const requestContext = (req) => ({
  tenantId: requireTenantId(req.life?.tenant?._id),
  tenantIdString: String(req.life.tenant._id),
  userId: requireObjectId(req.user?._id, 'AUTHENTICATION_REQUIRED'),
  role: req.life?.membership?.role,
});

export const assertRequestKeys = (body, allowedKeys) =>
  assertAllowedKeys(body, allowedKeys);

export const requireText = (value, { min = 1, max, code = 'FINANCE_VALIDATION_FAILED' }) => {
  if (
    typeof value !== 'string' ||
    value.trim().length < min ||
    value.length > max
  ) {
    throw financeError(400, code);
  }
  return value.trim();
};

export const requireEnum = (value, values) => {
  if (!values.includes(value)) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED');
  }
  return value;
};

export const requireDateOnly = (value, fieldName = 'date') => {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(Date.parse(`${value}T00:00:00.000Z`)) ||
    new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) !== value
  ) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED', { field: fieldName });
  }
  return value;
};

export const replayOrConflict = (existing, requestHash) => {
  if (!existing) return null;
  try {
    return assertSameIdempotentRequest(existing, requestHash);
  } catch (error) {
    if (error instanceof FinanceError) throw error;
    throw error;
  }
};

export const isDuplicateKeyError = (error) => error?.code === 11000;

export const toObjectId = (value) => requireObjectId(value);

export const sameObjectId = (left, right) =>
  mongoose.isValidObjectId(left) &&
  mongoose.isValidObjectId(right) &&
  String(left) === String(right);

export const assertAllowedBody = (body, keys) => assertAllowedKeys(body, keys);

export const createAuditEntry = ({
  tenantId,
  actorUserId,
  entityType,
  entityId,
  action,
  changes = [],
}) => ({
  tenantId,
  actorUserId,
  entityType,
  entityId: String(entityId),
  action,
  changes,
});

export const requireIdempotencyHash = (req, hashIdempotencyKey) =>
  hashIdempotencyKey(req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key']);
