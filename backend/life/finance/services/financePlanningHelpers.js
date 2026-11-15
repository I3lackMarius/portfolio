import { getDefaultFinanceCategory } from '../domain/categories.js';
import { parseFinanceMonth } from '../domain/budgetPlanning.js';
import {
  assertCurrencyCode,
  parseDecimalMoney,
} from '../domain/money.js';
import { financeAccountRepository } from '../repositories/financeAccountRepository.js';
import { financeCategoryRepository } from '../repositories/financeCategoryRepository.js';
import { financeError } from '../financeErrors.js';
import { requireDateOnly, requireEnum, requireText } from './serviceHelpers.js';

export const requirePlanningCurrency = (value) => {
  try {
    return assertCurrencyCode(value);
  } catch {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED', {
      field: 'currency',
    });
  }
};

export const requirePositiveAmount = (value, currency, field) => {
  let money;
  try {
    money = parseDecimalMoney(value, currency);
  } catch {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED', { field });
  }
  if (money.amountMinor <= 0) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED', { field });
  }
  return money.amountMinor;
};

export const validatePlanningCategory = async (
  tenantId,
  categoryId,
  kind,
) => {
  const normalizedId = requireText(categoryId, { max: 128 });
  const systemCategory = getDefaultFinanceCategory(normalizedId);
  if (systemCategory) {
    if (systemCategory.kind !== kind) {
      throw financeError(400, 'FINANCE_CATEGORY_KIND_MISMATCH');
    }
    return normalizedId;
  }
  const category = await financeCategoryRepository.findByTenantAndId(
    tenantId,
    normalizedId,
  );
  if (
    !category ||
    category.status !== 'active' ||
    category.kind !== kind
  ) {
    throw financeError(400, 'FINANCE_CATEGORY_INVALID');
  }
  return String(category._id);
};

export const validatePlanningAccount = async (
  tenantId,
  accountId,
  currency,
) => {
  if (accountId === undefined || accountId === null || accountId === '') {
    return undefined;
  }
  const account = await financeAccountRepository.findByTenantAndId(
    tenantId,
    accountId,
  );
  if (!account || account.status !== 'active') {
    throw financeError(400, 'FINANCE_ACCOUNT_INVALID');
  }
  if (account.currency !== currency) {
    throw financeError(400, 'FINANCE_ACCOUNT_CURRENCY_MISMATCH');
  }
  return account._id;
};

export const requirePlanningDate = (value, fieldName) => {
  try {
    return requireDateOnly(value, fieldName);
  } catch {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED', {
      field: fieldName,
    });
  }
};

export const requirePlanningMonth = (value) => {
  try {
    return parseFinanceMonth(value);
  } catch {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED', {
      field: 'period',
    });
  }
};

export const requirePlanningEnum = (value, values) => {
  try {
    return requireEnum(value, values);
  } catch {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED');
  }
};
