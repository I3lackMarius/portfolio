import mongoose from 'mongoose';

export class FinanceError extends Error {
  constructor(statusCode, code, details) {
    super(code);
    this.name = 'FinanceError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const financeError = (statusCode, code, details) =>
  new FinanceError(statusCode, code, details);

export const requireTenantId = (tenantId) => {
  if (!mongoose.isValidObjectId(tenantId)) {
    throw financeError(400, 'TENANT_CONTEXT_REQUIRED');
  }
  return new mongoose.Types.ObjectId(tenantId);
};

export const requireObjectId = (value, code = 'FINANCE_VALIDATION_FAILED') => {
  if (!mongoose.isValidObjectId(value)) {
    throw financeError(400, code);
  }
  return new mongoose.Types.ObjectId(value);
};

export const requireOwner = (role) => {
  if (role !== 'owner') {
    throw financeError(403, 'FINANCE_OWNER_REQUIRED');
  }
};

export const assertAllowedKeys = (value, allowedKeys) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED');
  }
  const allowed = new Set(allowedKeys);
  if (Object.keys(value).some((key) => !allowed.has(key))) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED');
  }
};

export const mapFinanceError = (error) => {
  if (error instanceof FinanceError) return error;
  if (error?.code === 11000) {
    return financeError(409, 'FINANCE_CONFLICT');
  }
  if (error?.name === 'CastError') {
    return financeError(400, 'FINANCE_VALIDATION_FAILED');
  }
  if (
    error instanceof TypeError ||
    error instanceof RangeError ||
    error?.name === 'ValidationError'
  ) {
    return financeError(400, 'FINANCE_VALIDATION_FAILED');
  }
  return error;
};
