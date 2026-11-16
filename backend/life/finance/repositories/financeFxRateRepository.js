import FinanceFxRate from '../models/financeFxRateSchema.js';
import { requireTenantId } from '../financeErrors.js';

const withSession = (query, session) =>
  session ? query.session(session) : query;

export const financeFxRateRepository = {
  create(data, session) {
    return FinanceFxRate.create([data], { session }).then(([rate]) => rate);
  },

  findByIdempotencyKey(tenantId, keyHash, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceFxRate.findOne({
        tenantId: tenant,
        idempotencyKeyHash: keyHash,
      }),
      session,
    );
  },

  listByTenant(tenantId, { asOf, currencies } = {}) {
    const tenant = requireTenantId(tenantId);
    return FinanceFxRate.find({
      tenantId: tenant,
      ...(asOf ? { effectiveDate: { $lte: asOf } } : {}),
      ...(currencies
        ? {
            $or: [
              { baseCurrency: { $in: currencies } },
              { quoteCurrency: { $in: currencies } },
            ],
          }
        : {}),
    })
      .sort({ effectiveDate: -1, baseCurrency: 1, quoteCurrency: 1, _id: -1 });
  },
};

export { FinanceFxRate };
