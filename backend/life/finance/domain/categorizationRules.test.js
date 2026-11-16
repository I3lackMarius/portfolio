import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCategoryRule,
  findMatchingCategoryRule,
  validateCategoryRule,
} from './categorizationRules.js';

const makeRule = (overrides = {}) =>
  validateCategoryRule({
    name: 'Groceries',
    kind: 'expense',
    categoryId: 'category-groceries',
    priority: 10,
    conditions: [
      { field: 'description', operator: 'contains', value: 'market' },
    ],
    ...overrides,
  });

test('category rules validate deterministic condition shapes and bounds', () => {
  assert.throws(() =>
    makeRule({
      conditions: [{ field: 'description', operator: 'regex', value: '.*' }],
    }),
  );
  assert.throws(() =>
    makeRule({
      conditions: Array.from({ length: 6 }, () => ({
        field: 'description',
        operator: 'contains',
        value: 'market',
      })),
    }),
  );
  assert.throws(() =>
    makeRule({
      conditions: [{ field: 'accountId', operator: 'equals', value: 'foreign' }],
    }),
  );
});

test('highest priority wins, with a stable chronological tie break', () => {
  const older = { ...makeRule(), _id: 'a', createdAt: new Date('2026-01-01') };
  const newer = { ...makeRule({ categoryId: 'new-category' }), _id: 'b', createdAt: new Date('2026-01-02') };
  const priority = { ...makeRule({ categoryId: 'priority-category', priority: 11 }), _id: 'c' };
  const transaction = {
    amountMinor: -100,
    cashflowKind: 'expense',
    description: 'Corner Market',
  };
  assert.equal(findMatchingCategoryRule([newer, priority, older], transaction)._id, 'c');
  assert.equal(findMatchingCategoryRule([newer, older], transaction)._id, 'a');
});

test('manual and unknown historical categories are not overwritten', () => {
  const rule = makeRule();
  for (const categoryOrigin of ['manual', undefined]) {
    const result = applyCategoryRule([rule], {
      amountMinor: -100,
      cashflowKind: 'expense',
      description: 'Market',
      categoryId: 'existing-category',
      categoryOrigin,
    });
    assert.equal(result.rule, null);
    assert.equal(result.transaction.categoryId, 'existing-category');
  }
});

test('matched rule classifies only compatible signed movements', () => {
  const rule = makeRule();
  const transaction = {
    amountMinor: -123,
    description: 'Local Market',
    cashflowKind: 'expense',
    cashflowMinor: 0,
  };
  const result = applyCategoryRule([rule], transaction);
  assert.equal(result.transaction.categoryId, rule.categoryId);
  assert.equal(result.transaction.categoryOrigin, 'rule');
  assert.equal(result.transaction.cashflowMinor, 123);
  assert.equal(result.transaction.amountMinor, -123);
  assert.equal(
    applyCategoryRule([rule], { ...transaction, amountMinor: 123 }).rule,
    null,
  );
});

test('all rule conditions must match before a movement is classified', () => {
  const rule = makeRule({
    conditions: [
      { field: 'description', operator: 'contains', value: 'market' },
      { field: 'origin', operator: 'equals', value: 'import' },
    ],
  });
  const transaction = {
    amountMinor: -100,
    description: 'Corner Market',
    origin: 'import',
  };
  assert.equal(applyCategoryRule([rule], transaction).rule, rule);
  assert.equal(
    applyCategoryRule([rule], { ...transaction, origin: 'manual' }).rule,
    null,
  );
});
