import mongoose from 'mongoose';
import FinanceAsset from '../models/financeAssetSchema.js';
import FinanceAssetValuation from '../models/financeAssetValuationSchema.js';
import FinanceLiability from '../models/financeLiabilitySchema.js';
import FinanceLiabilityValuation from '../models/financeLiabilityValuationSchema.js';
import { requireTenantId } from '../financeErrors.js';

const withSession = (query, session) =>
  session ? query.session(session) : query;

const create = (Model, data, session) => {
  requireTenantId(data.tenantId);
  return Model.create([data], { session }).then(([record]) => record);
};

const findByTenantAndId = (Model, tenantId, id, { session } = {}) => {
  const tenant = requireTenantId(tenantId);
  if (!mongoose.isValidObjectId(id)) return Promise.resolve(null);
  return withSession(Model.findOne({ _id: id, tenantId: tenant }), session);
};

const findByIdempotencyKey = (Model, tenantId, keyHash) =>
  Model.findOne({
    tenantId: requireTenantId(tenantId),
    idempotencyKeyHash: keyHash,
  });

const listRecords = (Model, tenantId, { includeArchived = false } = {}) =>
  Model.find({
    tenantId: requireTenantId(tenantId),
    ...(includeArchived ? {} : { status: 'active' }),
  }).sort({ name: 1, _id: 1 });

const listValuations = (Model, tenantId, foreignKey, ids, asOf, session) => {
  if (!ids.length) return Promise.resolve([]);
  return withSession(
    Model.find({
      tenantId: requireTenantId(tenantId),
      [foreignKey]: { $in: ids },
      valuationDate: { $lte: asOf },
    }).sort({ valuationDate: 1, _id: 1 }),
    session,
  );
};

export const financeBalanceSheetRepository = {
  createAsset(data, session) {
    return create(FinanceAsset, data, session);
  },
  createAssetValuation(data, session) {
    return create(FinanceAssetValuation, data, session);
  },
  createLiability(data, session) {
    return create(FinanceLiability, data, session);
  },
  createLiabilityValuation(data, session) {
    return create(FinanceLiabilityValuation, data, session);
  },
  findAssetByTenantAndId(tenantId, id, options) {
    return findByTenantAndId(FinanceAsset, tenantId, id, options);
  },
  findAssetByIdempotencyKey(tenantId, keyHash) {
    return findByIdempotencyKey(FinanceAsset, tenantId, keyHash);
  },
  findAssetValuationByIdempotencyKey(tenantId, keyHash) {
    return findByIdempotencyKey(FinanceAssetValuation, tenantId, keyHash);
  },
  findLiabilityByTenantAndId(tenantId, id, options) {
    return findByTenantAndId(FinanceLiability, tenantId, id, options);
  },
  findLiabilityByIdempotencyKey(tenantId, keyHash) {
    return findByIdempotencyKey(FinanceLiability, tenantId, keyHash);
  },
  findLiabilityValuationByIdempotencyKey(tenantId, keyHash) {
    return findByIdempotencyKey(FinanceLiabilityValuation, tenantId, keyHash);
  },
  listAssets(tenantId, options) {
    return listRecords(FinanceAsset, tenantId, options);
  },
  listAssetValuations(tenantId, ids, asOf) {
    return listValuations(
      FinanceAssetValuation,
      tenantId,
      'assetId',
      ids,
      asOf,
    );
  },
  listLiabilities(tenantId, options) {
    return listRecords(FinanceLiability, tenantId, options);
  },
  listLiabilityValuations(tenantId, ids, asOf, { session } = {}) {
    return listValuations(
      FinanceLiabilityValuation,
      tenantId,
      'liabilityId',
      ids,
      asOf,
      session,
    );
  },
  bumpLiabilityRevision(tenantId, liabilityId, expectedRevision, session, userId) {
    const tenant = requireTenantId(tenantId);
    if (!mongoose.isValidObjectId(liabilityId)) return Promise.resolve(null);
    return withSession(
      FinanceLiability.findOneAndUpdate(
        {
          _id: liabilityId,
          tenantId: tenant,
          status: 'active',
          revision: expectedRevision,
        },
        { $inc: { revision: 1 }, $set: { updatedBy: userId } },
        { new: true, runValidators: true, session },
      ),
      session,
    );
  },
};
