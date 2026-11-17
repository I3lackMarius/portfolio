import assert from 'node:assert/strict';
import test from 'node:test';
import { nutritionTotals, validateFood, validateMeal } from './nutrition.js';

test('nutrition totals scale portions while distinguishing missing data and zero', () => {
  const first = validateFood({
    name: 'Synthetic food', referenceQuantity: 100, unit: 'g',
    nutrients: { calories: 200, protein: 10, carbohydrates: 20, fat: 8, fiber: 0 },
  });
  const result = nutritionTotals([{ snapshot: first, quantity: 150 }]);
  assert.equal(result.calories.value, 300);
  assert.equal(result.protein.value, 15);
  assert.equal(result.carbohydrates.value, 30);
  assert.equal(result.fat.value, 12);
  assert.equal(result.fiber.value, 0);
  assert.equal(result.fiber.complete, true);
  const unknown = validateFood({ name: 'Unknown', referenceQuantity: 100, unit: 'g' });
  const partial = nutritionTotals([{ snapshot: first, quantity: 150 }, { snapshot: unknown, quantity: 20 }]);
  assert.equal(partial.calories.value, 300);
  assert.equal(partial.calories.complete, false);
  assert.equal(nutritionTotals([{ snapshot: unknown, quantity: 10 }]).calories.value, null);
});

test('nutrition validation rejects invalid quantities, units and meal dates', () => {
  assert.throws(() => validateFood({ name: 'Food', referenceQuantity: 0, unit: 'g' }), TypeError);
  assert.throws(() => validateFood({ name: 'Food', referenceQuantity: 100, unit: 'kg' }), TypeError);
  assert.throws(() => validateMeal({
    date: '2025-02-30', type: 'lunch', items: [{ kind: 'food', id: 'test', quantity: 1 }],
  }), TypeError);
});
