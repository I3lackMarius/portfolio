import mongoose from 'mongoose';
import FinanceAccount from '../models/financeAccountSchema.js';
import { requireTenantId } from '../financeErrors.js';

const withSession = (query, session) =>
  session ? query.session(session) : query;

export const financeAccountRepository = {
  create(data, session) {
    requireTenantId(data.tenantId);
    return FinanceAccount.create([data], { session }).then(([account]) => account);
  },

  findByTenantAndId(tenantId, accountId, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    if (!mongoose.isValidObjectId(accountId)) return Promise.resolve(null);
    return withSession(
      FinanceAccount.findOne({
        _id: accountId,
        tenantId: tenant,
      }),
      session,
    );
  },

  findByTenantAndIdempotencyKey(tenantId, keyHash, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceAccount.findOne({
        tenantId: tenant,
        idempotencyKeyHash: keyHash,
      }),
      session,
    );
  },

  listByTenant(tenantId, { includeArchived = false, session } = {}) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceAccount.find({
        tenantId: tenant,
        ...(includeArchived ? {} : { status: 'active' }),
      }).sort({ name: 1, _id: 1 }),
      session,
    );
  },

  updateByTenant(tenantId, accountId, update, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceAccount.findOneAndUpdate(
        { _id: accountId, tenantId: tenant },
        { $set: update },
        { new: true, runValidators: true, session },
      ),
      session,
    );
  },

  bumpLedgerRevision(
    tenantId,
    accountId,
    { session, requireActive = true, updatedBy } = {},
  ) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceAccount.findOneAndUpdate(
        {
          _id: accountId,
          tenantId: tenant,
          ...(requireActive ? { status: 'active' } : {}),
        },
        {
          $inc: { ledgerRevision: 1 },
          ...(updatedBy ? { $set: { updatedBy } } : {}),
        },
        { new: true, runValidators: true, session },
      ),
      session,
    );
  },

  countTransactionsForAccount(tenantId, accountId, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    const query = mongoose.model('FinanceTransaction').countDocuments({
      tenantId: tenant,
      accountId,
    });
    return withSession(query, session);
  },
};

export { FinanceAccount };
