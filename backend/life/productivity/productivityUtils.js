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

export const findReplay = async (model, context, key, fingerprintInput) => {
  const creationKeyHash = idempotencyKey(key);
  const fingerprint = requestHash(fingerprintInput);
  const filter = { ...scoped(context), creationKeyHash };
  const existing = await model.findOne(filter).select('+requestHash +creationKeyHash');
  if (existing && existing.requestHash !== fingerprint) throw productivityError(409, 'IDEMPOTENCY_KEY_REUSED');
  return { existing, creationKeyHash, fingerprint, filter };
};

export const createEntity = async (model, context, data, key, fingerprintInput = data) => {
  const { existing, creationKeyHash, fingerprint, filter } = await findReplay(model, context, key, fingerprintInput);
  if (existing) return existing;
  try {
    return await model.create({
      ...scoped(context), ...data, creationKeyHash, requestHash: fingerprint,
      events: [{ type: 'created', at: new Date() }],
    });
  } catch (error) {
    if (error?.code !== 11000) throw error;
    const duplicate = await model.findOne(filter).select('+requestHash +creationKeyHash');
    if (!duplicate) throw error;
    if (duplicate.requestHash !== fingerprint) throw productivityError(409, 'IDEMPOTENCY_KEY_REUSED');
    return duplicate;
  }
};

export const updateEntity = async (model, context, current, expectedVersion, changes, event) => {
  const updated = await model.findOneAndUpdate(
    { ...scoped(context), _id: current._id, version: expectedVersion },
    { $set: changes, $inc: { version: 1 }, $push: { events: event } },
    { new: true, runValidators: true },
  );
  if (!updated) throw productivityError(409, 'PRODUCTIVITY_VERSION_CONFLICT');
  return updated;
};
