import mongoose from 'mongoose';
import FinanceCategory from '../models/financeCategorySchema.js';
import { requireTenantId } from '../financeErrors.js';

const withSession = (query, session) =>
  session ? query.session(session) : query;

export const financeCategoryRepository = {
  create(data, session) {
    requireTenantId(data.tenantId);
    return FinanceCategory.create([data], { session }).then(
      ([category]) => category,
    );
  },

  findByTenantAndId(tenantId, categoryId, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    if (!mongoose.isValidObjectId(categoryId)) return Promise.resolve(null);
    return withSession(
      FinanceCategory.findOne({ _id: categoryId, tenantId: tenant }),
      session,
    );
  },

  findByTenantAndIdempotencyKey(tenantId, keyHash, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceCategory.findOne({
        tenantId: tenant,
        idempotencyKeyHash: keyHash,
      }),
      session,
    );
  },

  listByTenant(tenantId, { includeArchived = false, session } = {}) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceCategory.find({
        tenantId: tenant,
        ...(includeArchived ? {} : { status: 'active' }),
      }).sort({ kind: 1, name: 1 }),
      session,
    );
  },
};

export { FinanceCategory };
