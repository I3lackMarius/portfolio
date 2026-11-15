import mongoose from 'mongoose';
import FinanceImportBatch from '../models/financeImportBatchSchema.js';
import FinanceImportRow from '../models/financeImportRowSchema.js';
import { requireTenantId } from '../financeErrors.js';

const withSession = (query, session) =>
  session ? query.session(session) : query;

export const financeImportRepository = {
  createBatch(data, session) {
    requireTenantId(data.tenantId);
    return FinanceImportBatch.create([data], { session }).then(
      ([batch]) => batch,
    );
  },

  createRows(data, session) {
    if (data.length === 0) return Promise.resolve([]);
    requireTenantId(data[0].tenantId);
    return FinanceImportRow.insertMany(data, { session, ordered: true });
  },

  findBatchByTenantAndId(tenantId, batchId, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    if (!mongoose.isValidObjectId(batchId)) return Promise.resolve(null);
    return withSession(
      FinanceImportBatch.findOne({ _id: batchId, tenantId: tenant }),
      session,
    );
  },

  findRowsByTenantAndBatch(tenantId, batchId, filter = {}, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceImportRow.find({
        tenantId: tenant,
        batchId,
        ...(filter.worksheet ? { worksheet: filter.worksheet } : {}),
        ...(filter.status ? { status: filter.status } : {}),
        ...(filter.rowIds ? { _id: { $in: filter.rowIds } } : {}),
      }).sort({ worksheet: 1, sourceRowNumber: 1, _id: 1 }),
      session,
    );
  },

  findRowByTenantBatchAndId(tenantId, batchId, rowId, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    if (!mongoose.isValidObjectId(rowId)) return Promise.resolve(null);
    return withSession(
      FinanceImportRow.findOne({
        _id: rowId,
        tenantId: tenant,
        batchId,
      }),
      session,
    );
  },

  updateBatch(tenantId, batchId, update, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceImportBatch.findOneAndUpdate(
        { _id: batchId, tenantId: tenant },
        { $set: update },
        { new: true, runValidators: true, session },
      ),
      session,
    );
  },

  updateRowsExpiry(tenantId, batchId, value, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    return FinanceImportRow.updateMany(
      { tenantId: tenant, batchId },
      { $set: { expiresAt: value } },
      { session },
    );
  },

  listBatches(tenantId, { limit = 50, cursor, session } = {}) {
    const tenant = requireTenantId(tenantId);
    const filter = { tenantId: tenant };
    if (cursor && mongoose.isValidObjectId(cursor)) {
      filter._id = { $lt: cursor };
    }
    return withSession(
      FinanceImportBatch.find(filter)
        .sort({ _id: -1 })
        .limit(limit + 1),
      session,
    );
  },
};

export { FinanceImportBatch, FinanceImportRow };
