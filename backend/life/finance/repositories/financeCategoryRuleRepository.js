import mongoose from 'mongoose';
import FinanceCategoryRule from '../models/financeCategoryRuleSchema.js';
import FinanceCategoryRulePreview from '../models/financeCategoryRulePreviewSchema.js';
import { requireTenantId } from '../financeErrors.js';

const withSession = (query, session) =>
  session ? query.session(session) : query;

export const financeCategoryRuleRepository = {
  create(data, session) {
    requireTenantId(data.tenantId);
    return FinanceCategoryRule.create([data], { session }).then(([rule]) => rule);
  },

  listByTenant(tenantId, { activeOnly = false, session } = {}) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceCategoryRule.find({
        tenantId: tenant,
        ...(activeOnly ? { active: true } : {}),
      }).sort({ priority: -1, createdAt: 1, _id: 1 }),
      session,
    );
  },

  findActiveByTenant(tenantId, { session } = {}) {
    return this.listByTenant(tenantId, { activeOnly: true, session });
  },

  findByTenantAndId(tenantId, ruleId, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    if (!mongoose.isValidObjectId(ruleId)) return Promise.resolve(null);
    return withSession(
      FinanceCategoryRule.findOne({ _id: ruleId, tenantId: tenant }),
      session,
    );
  },

  findByTenantAndIdempotencyKey(tenantId, keyHash, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceCategoryRule.findOne({
        tenantId: tenant,
        idempotencyKeyHash: keyHash,
      }),
      session,
    );
  },

  findSelectedActiveByTenant(tenantId, ruleIds, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    return withSession(
      FinanceCategoryRule.find({
        tenantId: tenant,
        active: true,
        ...(ruleIds ? { _id: { $in: ruleIds } } : {}),
      }).sort({ priority: -1, createdAt: 1, _id: 1 }),
      session,
    );
  },

  createPreview(data, session) {
    requireTenantId(data.tenantId);
    return FinanceCategoryRulePreview.create([data], { session }).then(
      ([preview]) => preview,
    );
  },

  findPreviewByTenantAndId(tenantId, previewId, { session } = {}) {
    const tenant = requireTenantId(tenantId);
    if (!mongoose.isValidObjectId(previewId)) return Promise.resolve(null);
    return withSession(
      FinanceCategoryRulePreview.findOne({
        _id: previewId,
        tenantId: tenant,
        expiresAt: { $gt: new Date() },
      }),
      session,
    );
  },
};

export { FinanceCategoryRule, FinanceCategoryRulePreview };
