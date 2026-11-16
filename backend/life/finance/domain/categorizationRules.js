const MAX_CONDITIONS = 5;
const MAX_TEXT_LENGTH = 160;
const CONDITION_FIELDS = new Set([
  'description',
  'counterparty',
  'accountId',
  'origin',
]);

export const validateCategoryRule = (rule) => {
  if (!rule || typeof rule !== 'object' || Array.isArray(rule)) {
    throw new TypeError('A category rule must be an object.');
  }
  if (
    typeof rule.name !== 'string' ||
    rule.name.trim().length === 0 ||
    rule.name.trim().length > 80
  ) {
    throw new TypeError('A category rule requires a name of at most 80 characters.');
  }
  if (!Number.isSafeInteger(rule.priority) || rule.priority < 0 || rule.priority > 10_000) {
    throw new TypeError('Category rule priority must be an integer from 0 to 10000.');
  }
  if (!['income', 'expense'].includes(rule.kind)) {
    throw new TypeError('A category rule must target an income or expense category.');
  }
  if (
    typeof rule.categoryId !== 'string' ||
    rule.categoryId.trim().length === 0 ||
    rule.categoryId.length > 128
  ) {
    throw new TypeError('A category rule requires a destination category.');
  }
  if (
    !Array.isArray(rule.conditions) ||
    rule.conditions.length < 1 ||
    rule.conditions.length > MAX_CONDITIONS
  ) {
    throw new TypeError(`Category rules require 1 to ${MAX_CONDITIONS} conditions.`);
  }
  for (const condition of rule.conditions) {
    if (!condition || !CONDITION_FIELDS.has(condition.field)) {
      throw new TypeError('Category rule condition field is invalid.');
    }
    if (condition.field === 'description' || condition.field === 'counterparty') {
      const operators =
        condition.field === 'description' ? ['contains', 'exact'] : ['contains'];
      if (!operators.includes(condition.operator)) {
        throw new TypeError('Category rule text operator is invalid.');
      }
      if (
        typeof condition.value !== 'string' ||
        condition.value.trim().length === 0 ||
        condition.value.length > MAX_TEXT_LENGTH
      ) {
        throw new TypeError('Category rule condition text is invalid.');
      }
      continue;
    }
    if (condition.operator !== 'equals' || typeof condition.value !== 'string') {
      throw new TypeError('Category rule equality condition is invalid.');
    }
    if (condition.field === 'origin' && !['manual', 'import', 'bank_sync'].includes(condition.value)) {
      throw new TypeError('Category rule origin is invalid.');
    }
    if (
      condition.field === 'accountId' &&
      !/^[a-f\d]{24}$/i.test(condition.value)
    ) {
      throw new TypeError('Category rule account ID is invalid.');
    }
  }
  return {
    name: rule.name.trim(),
    kind: rule.kind,
    categoryId: rule.categoryId,
    priority: rule.priority,
    conditions: rule.conditions.map((condition) => ({
      field: condition.field,
      operator: condition.operator,
      value: condition.value.trim(),
    })),
    ...(rule.accountId ? { accountId: String(rule.accountId) } : {}),
    ...(rule.origin ? { origin: rule.origin } : {}),
    active: rule.active !== false,
  };
};

const conditionMatches = (condition, transaction) => {
  const actual = transaction[condition.field];
  if (actual === undefined || actual === null) return false;
  const value = String(actual);
  if (condition.operator === 'exact' || condition.operator === 'equals') {
    return value.localeCompare(condition.value, 'en', { sensitivity: 'accent' }) === 0;
  }
  return value.toLocaleLowerCase('en-US').includes(
    condition.value.toLocaleLowerCase('en-US'),
  );
};

const compareStableRules = (left, right) =>
  right.priority - left.priority ||
  new Date(left.createdAt ?? 0).getTime() - new Date(right.createdAt ?? 0).getTime() ||
  String(left._id ?? left.id).localeCompare(String(right._id ?? right.id));

export const findMatchingCategoryRule = (
  rules,
  transaction,
  { allowManual = false } = {},
) => {
  if (
    transaction.categoryId &&
    (transaction.categoryOrigin === 'manual' ||
      transaction.categoryOrigin === undefined ||
      transaction.categoryOrigin === null)
    && !(allowManual && transaction.categoryOrigin === 'manual')
  ) {
    return null;
  }
  return [...rules]
    .filter(
      (rule) =>
        rule.active !== false &&
        (!transaction.cashflowKind || rule.kind === transaction.cashflowKind) &&
        Math.sign(transaction.amountMinor) ===
          (rule.kind === 'income' ? 1 : -1) &&
        rule.conditions.every((condition) =>
          conditionMatches(condition, transaction),
        ),
    )
    .sort(compareStableRules)[0] ?? null;
};

export const applyCategoryRule = (rules, transaction, options) => {
  const rule = findMatchingCategoryRule(rules, transaction, options);
  if (!rule) return { transaction: { ...transaction }, rule: null };
  return {
    transaction: {
      ...transaction,
      categoryId: rule.categoryId,
      categoryOrigin: 'rule',
      cashflowKind: rule.kind,
      cashflowMinor: Math.abs(transaction.amountMinor),
    },
    rule,
  };
};

export const CATEGORY_RULE_LIMITS = Object.freeze({
  maxConditions: MAX_CONDITIONS,
  maxTextLength: MAX_TEXT_LENGTH,
  previewBatchSize: 250,
});
