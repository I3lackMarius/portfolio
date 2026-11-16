import { getDefaultFinanceCategory } from '../domain/categories.js';
import { applyCategoryRule } from '../domain/categorizationRules.js';
import FinanceCategory from '../models/financeCategorySchema.js';
import { financeCategoryRuleRepository } from '../repositories/financeCategoryRuleRepository.js';
import { requireTenantId } from '../financeErrors.js';

export const categorizeFinanceMovement = async (
  tenantId,
  movement,
  { session, allowManual = false } = {},
) => {
  const tenant = requireTenantId(tenantId);
  const rules = await financeCategoryRuleRepository.findActiveByTenant(tenant, {
    session,
  });
  if (!rules.length) return { movement, rule: null };
  const customIds = [
    ...new Set(
      rules
        .map((rule) => String(rule.categoryId))
        .filter((categoryId) => !getDefaultFinanceCategory(categoryId)),
    ),
  ];
  const activeCustomIds = customIds.length
    ? new Set(
        (
          await FinanceCategory.find({
            tenantId: tenant,
            _id: { $in: customIds },
            status: 'active',
          })
            .select('_id')
            .session(session ?? null)
            .lean()
        ).map((category) => String(category._id)),
      )
    : new Set();
  const usableRules = rules.filter(
    (rule) =>
      getDefaultFinanceCategory(String(rule.categoryId)) ||
      activeCustomIds.has(String(rule.categoryId)),
  );
  const result = applyCategoryRule(usableRules, movement, { allowManual });
  return { movement: result.transaction, rule: result.rule };
};
