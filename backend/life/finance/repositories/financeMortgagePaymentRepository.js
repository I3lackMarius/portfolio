import mongoose from 'mongoose';
import FinanceMortgagePayment from '../models/financeMortgagePaymentSchema.js';
import { requireTenantId } from '../financeErrors.js';

const withSession = (query, session) =>
  session ? query.session(session) : query;

export const financeMortgagePaymentRepository = {
  create(data, session) {
    return FinanceMortgagePayment.create([data], { session }).then(
      ([payment]) => payment,
    );
  },

  findByTenantAndId(tenantId, paymentId, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    if (!mongoose.isValidObjectId(paymentId)) return Promise.resolve(null);
    return withSession(
      FinanceMortgagePayment.findOne({ _id: paymentId, tenantId: tenant }),
      session,
    );
  },

  findByTransactionId(tenantId, transactionId, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    if (!mongoose.isValidObjectId(transactionId)) return Promise.resolve(null);
    return withSession(
      FinanceMortgagePayment.findOne({
        tenantId: tenant,
        transactionId,
      }),
      session,
    );
  },

  findByIdempotencyKey(tenantId, keyHash, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceMortgagePayment.findOne({
        tenantId: tenant,
        idempotencyKeyHash: keyHash,
      }),
      session,
    );
  },

  listByLiability(tenantId, liabilityId, asOf, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    if (!mongoose.isValidObjectId(liabilityId)) return Promise.resolve([]);
    return withSession(
      FinanceMortgagePayment.find({
        tenantId: tenant,
        liabilityId,
        paymentDate: { $lte: asOf },
      }).sort({ paymentDate: 1, createdAt: 1, _id: 1 }),
      session,
    );
  },
};

export { FinanceMortgagePayment };
