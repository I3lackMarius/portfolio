import mongoose from 'mongoose';
import FinanceTransfer from '../models/financeTransferSchema.js';
import { requireTenantId } from '../financeErrors.js';

const withSession = (query, session) =>
  session ? query.session(session) : query;

export const financeTransferRepository = {
  create(data, session) {
    requireTenantId(data.tenantId);
    return FinanceTransfer.create([data], { session }).then(
      ([transfer]) => transfer,
    );
  },

  findByTenantAndId(tenantId, transferId, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    if (!mongoose.isValidObjectId(transferId)) return Promise.resolve(null);
    return withSession(
      FinanceTransfer.findOne({
        _id: transferId,
        tenantId: tenant,
      }),
      session,
    );
  },

  findByTenantAndIdempotencyKey(tenantId, keyHash, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceTransfer.findOne({
        tenantId: tenant,
        idempotencyKeyHash: keyHash,
      }),
      session,
    );
  },

  findByTenantAndReversalIdempotencyKey(tenantId, keyHash, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceTransfer.findOne({
        tenantId: tenant,
        reversalIdempotencyKeyHash: keyHash,
      }),
      session,
    );
  },

  listByTenant(tenantId, { from, to, limit = 100 } = {}) {
    const tenant = requireTenantId(tenantId);
    return FinanceTransfer.find({
      tenantId: tenant,
      ...(from || to
        ? {
            bookingDate: {
              ...(from ? { $gte: from } : {}),
              ...(to ? { $lte: to } : {}),
            },
          }
        : {}),
    })
      .sort({ bookingDate: -1, _id: -1 })
      .limit(limit);
  },
};

export { FinanceTransfer };
