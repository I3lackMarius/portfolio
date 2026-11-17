import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import test, { after, before, beforeEach } from 'node:test';
import { HealthFood, HealthMeal, HealthNutritionTargets, HealthRecipe } from './models/nutritionModels.js';
import { nutritionService as nutrition } from './services/nutritionService.js';

let mongo;
const context = { tenantId: new mongoose.Types.ObjectId(), userId: new mongoose.Types.ObjectId() };
const otherUser = { ...context, userId: new mongoose.Types.ObjectId() };
const otherTenant = { ...context, tenantId: new mongoose.Types.ObjectId() };

before(async () => {
  mongo = await MongoMemoryServer.create({ binary: { version: '7.0.14' }, instance: { dbName: 'life2_nutrition_test' } });
  await mongoose.connect(mongo.getUri());
  await Promise.all([HealthFood.init(), HealthMeal.init(), HealthNutritionTargets.init(), HealthRecipe.init()]);
}, { timeout: 180_000 });
beforeEach(async () => {
  await Promise.all([HealthFood.deleteMany(), HealthMeal.deleteMany(), HealthNutritionTargets.deleteMany(), HealthRecipe.deleteMany()]);
});
after(async () => { await mongoose.disconnect(); await mongo?.stop(); }, { timeout: 30_000 });

test('nutrition snapshots survive catalog changes and explicit corrections are audited', async () => {
  const foodBody = {
    name: 'Synthetic ingredient', referenceQuantity: 100, unit: 'g',
    nutrients: { calories: 200, protein: 10, carbohydrates: 20, fat: 8, fiber: null },
  };
  const food = await nutrition.createFood(context, foodBody, 'nutrition-food-one');
  const mealBody = { date: '2025-03-08', type: 'lunch', items: [{ kind: 'food', id: food.id, quantity: 150 }] };
  const meal = await nutrition.createMeal(context, mealBody, 'nutrition-meal-one');
  assert.equal(meal.totals.calories.value, 300);
  assert.equal(meal.totals.protein.value, 15);
  assert.equal(meal.totals.carbohydrates.value, 30);
  assert.equal(meal.totals.fat.value, 12);
  assert.equal(meal.totals.fiber.value, null);
  assert.equal((await nutrition.listMeals(otherUser, { from: mealBody.date, to: mealBody.date })).items.length, 0);
  assert.equal((await nutrition.listMeals(otherTenant, { from: mealBody.date, to: mealBody.date })).items.length, 0);
  await assert.rejects(nutrition.updateMeal(otherUser, meal.id, { version: 1, notes: 'not mine' }), { statusCode: 404 });
  await assert.rejects(nutrition.deleteMeal(otherUser, meal.id, { version: 1, confirm: 'delete-meal' }), { statusCode: 404 });
  await assert.rejects(nutrition.updateMeal(otherTenant, meal.id, { version: 1, notes: 'not mine' }), { statusCode: 404 });
  assert.equal((await nutrition.createMeal(context, mealBody, 'nutrition-meal-one')).id, meal.id);
  await nutrition.updateFood(context, food.id, { version: 1, nutrients: { calories: 400 } });
  const changed = await nutrition.updateMeal(context, meal.id, {
    version: 1, items: [{ entryId: meal.items[0].entryId, kind: 'food', id: food.id, quantity: 200 }],
  });
  assert.equal(changed.totals.calories.value, 400);
  const corrected = await nutrition.updateMeal(context, meal.id, {
    version: 2, items: [{ entryId: meal.items[0].entryId, kind: 'food', id: food.id, quantity: 200 }],
    refreshNutrition: true,
  });
  assert.equal(corrected.totals.calories.value, 800);
  const history = await nutrition.mealHistory(context, meal.id);
  assert.equal(history.revisions.at(-1).reason, 'nutrition-refresh');
  assert.equal(history.revisions.at(-1).items[0].snapshot.nutrients.calories, 200);
  await assert.rejects(nutrition.mealHistory(otherUser, meal.id), { statusCode: 404 });
  await assert.rejects(nutrition.updateMeal(context, meal.id, { version: 2, notes: 'old' }), { statusCode: 409 });
  await assert.rejects(nutrition.updateFood(otherUser, food.id, { version: 1, name: 'wrong' }), { statusCode: 404 });
  await assert.rejects(nutrition.updateFood(otherTenant, food.id, { version: 1, name: 'wrong' }), { statusCode: 404 });
  assert.equal((await nutrition.daily(otherUser, mealBody.date)).meals.length, 0);
  assert.equal((await nutrition.daily(otherTenant, mealBody.date)).meals.length, 0);
});

test('recipes and duplicate meals count nutrients once and preserve partial coverage', async () => {
  const known = await nutrition.createFood(context, {
    name: 'Known', referenceQuantity: 100, unit: 'g', nutrients: { calories: 200, protein: 10 },
  }, 'nutrition-known-food');
  const unknown = await nutrition.createFood(context, {
    name: 'Unknown', referenceQuantity: 100, unit: 'ml',
  }, 'nutrition-unknown-food');
  const recipe = await nutrition.createRecipe(context, {
    name: 'Recipe', servings: 2, ingredients: [{ foodId: known.id, quantity: 150 }, { foodId: unknown.id, quantity: 100 }],
  }, 'nutrition-recipe-one');
  assert.equal(recipe.totals.calories.value, 300);
  assert.equal(recipe.totals.calories.complete, false);
  const duplicate = await nutrition.duplicateRecipe(context, recipe.id, { name: 'Copy' }, 'nutrition-recipe-copy');
  assert.equal(duplicate.totals.calories.value, 300);
  const meal = await nutrition.createMeal(context, {
    date: '2025-03-09', type: 'dinner', items: [{ kind: 'recipe', id: recipe.id, quantity: 1 }],
  }, 'nutrition-recipe-meal');
  assert.equal(meal.totals.calories.value, 150);
  assert.equal(meal.totals.calories.complete, false);
  assert.equal(meal.totals.calories.known, 1);
  assert.equal(meal.totals.calories.count, 2);
  const copy = await nutrition.duplicateMeal(context, meal.id, { date: '2025-03-10' }, 'nutrition-meal-copy');
  assert.equal(copy.totals.calories.value, 150);
  assert.equal((await nutrition.daily(context, '2025-03-09')).totals.calories.value, 150);
  const statistics = await nutrition.statistics(context, { from: '2025-03-09', to: '2025-03-10' });
  assert.equal(statistics.days.length, 2);
  assert.equal(statistics.days[0].totals.calories.complete, false);
  assert.equal((await nutrition.statistics(otherUser, { from: '2025-03-09', to: '2025-03-10' })).days.length, 0);
  await nutrition.deleteMeal(context, meal.id, { version: 1, confirm: 'delete-meal' });
  assert.equal((await nutrition.daily(context, '2025-03-09')).totals.calories.value, null);
  const exported = await nutrition.exportMeals(context, {});
  assert.equal(exported.items.some((item) => item.id === meal.id && item.deletedAt), true);
  assert.equal((await nutrition.exportMeals(otherUser, {})).items.length, 0);
});

test('competing meal changes cannot overwrite the winning version', async () => {
  const food = await nutrition.createFood(context, {
    name: 'Synthetic drink', referenceQuantity: 100, unit: 'ml', nutrients: { calories: 33.3333 },
  }, 'nutrition-drink-food');
  const meal = await nutrition.createMeal(context, {
    date: '2025-03-11', type: 'snack', items: [{ kind: 'food', id: food.id, quantity: 75 }],
  }, 'nutrition-concurrent-meal');
  assert.equal(meal.totals.calories.value, 25);
  const outcomes = await Promise.allSettled([
    nutrition.updateMeal(context, meal.id, { version: 1, notes: 'first' }),
    nutrition.updateMeal(context, meal.id, { version: 1, notes: 'second' }),
  ]);
  assert.equal(outcomes.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(outcomes.filter((result) => result.status === 'rejected' && result.reason.statusCode === 409).length, 1);
});

test('nutrition targets are optional and versioned per user and tenant', async () => {
  assert.equal((await nutrition.getTargets(context)).nutrients.calories, null);
  const targets = await nutrition.updateTargets(context, { version: 0, nutrients: { calories: 2000, protein: 100 } });
  assert.equal(targets.nutrients.calories, 2000);
  assert.equal((await nutrition.getTargets(otherTenant)).nutrients.calories, null);
  await assert.rejects(nutrition.updateTargets(context, { version: 0, nutrients: {} }), { statusCode: 409 });
  assert.equal((await nutrition.updateTargets(context, { version: 1, nutrients: { calories: null } })).version, 2);
});
