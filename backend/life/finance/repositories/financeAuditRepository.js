import FinanceAudit from '../models/financeAuditSchema.js';
import { requireTenantId } from '../financeErrors.js';

export const financeAuditRepository = {
  create(data, session) {
    requireTenantId(data.tenantId);
    return FinanceAudit.create([data], { session }).then(([entry]) => entry);
  },

  findByTenantAndEntity(tenantId, entityType, entityId, limit = 50) {
    const tenant = requireTenantId(tenantId);
    return FinanceAudit.find({
      tenantId: tenant,
      entityType,
      entityId: String(entityId),
    })
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit)
      .lean();
  },
};

export { FinanceAudit };
