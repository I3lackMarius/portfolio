import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { assertJournalDate } from '../../journal/domain/journal.js';
import {
  NUTRIENTS, nutritionTotals, validateFood, validateMeal, validateNutritionTargets, validateRecipe,
} from '../domain/nutrition.js';
import { healthError } from '../healthErrors.js';
import { HealthFood, HealthMeal, HealthNutritionTargets, HealthRecipe } from '../models/nutritionModels.js';
import {
  createHealthEntity, healthChangesAndVersion, healthListPage, healthPage, healthScope,
  healthVersion, publicHealthEntity, readHealthEntity, updateHealthEntity,
} from './healthFoundationService.js';

const plain = (value) => value?.toObject ? value.toObject() : value;
const notFound = (kind) => `HEALTH_${kind}_NOT_FOUND`;
const foodSnapshot = (food) => ({
  name: food.name, referenceQuantity: food.referenceQuantity, unit: food.unit,
  nutrients: plain(food.nutrients), source: food.source, preparationState: food.preparationState,
});
const totals = (items) => {
  const result = nutritionTotals(items);
  if (NUTRIENTS.some((field) => result[field].value != null &&
      (!Number.isFinite(result[field].value) || result[field].value > Number.MAX_SAFE_INTEGER / 10000))) {
    throw new TypeError('Nutrition totals exceed the supported precision.');
  }
  return result;
};
const recipeResponse = (value) => {
  const recipe = publicHealthEntity(value);
  return { ...recipe, totals: totals(recipe.ingredients) };
};
const mealResponse = (value) => {
  const meal = publicHealthEntity(value);
  return { ...meal, totals: totals(meal.items) };
};
const recipeSnapshot = (recipe) => {
  const summary = totals(recipe.ingredients);
  return {
    name: recipe.name, referenceQuantity: recipe.servings, unit: 'portion',
    nutrients: Object.fromEntries(NUTRIENTS.map((field) => [field, summary[field].value])),
    complete: Object.fromEntries(NUTRIENTS.map((field) => [field, summary[field].complete])),
    coverage: Object.fromEntries(NUTRIENTS.map((field) => [field, { known: summary[field].known, count: summary[field].count }])),
    source: 'personal recipe', preparationState: '',
  };
};
const resolveIngredients = async (context, ingredients) => Promise.all(ingredients.map(async (item) => {
  const food = await readHealthEntity(HealthFood, context, item.foodId, notFound('FOOD'));
  return { ...item, snapshot: foodSnapshot(food) };
}));
const resolveItems = async (context, items, previous = [], refresh = false) => {
  const existing = new Map(previous.map((item) => [item.entryId, plain(item)]));
  const seen = new Set();
  return Promise.all(items.map(async (item) => {
    const entryId = item.entryId ?? randomUUID();
    if (seen.has(entryId)) throw new TypeError('Duplicate meal entry.');
    seen.add(entryId);
    const old = existing.get(entryId);
    if (item.entryId && (!old || old.kind !== item.kind || old.id !== item.id)) {
      throw new TypeError('Invalid meal entry reference.');
    }
    let snapshot = old?.snapshot;
    if (!snapshot || refresh) {
      if (item.kind === 'food') snapshot = foodSnapshot(await readHealthEntity(HealthFood, context, item.id, notFound('FOOD')));
      else snapshot = recipeSnapshot(await readHealthEntity(HealthRecipe, context, item.id, notFound('RECIPE')));
    }
    return { ...item, entryId, snapshot };
  }));
};
const list = async (model, context, query, extra, sort, mapper = publicHealthEntity) => {
  const { index, limit, skip } = healthPage(query);
  const items = await model.find({ ...healthScope(context), ...extra }).sort(sort).skip(skip).limit(limit + 1);
  return healthListPage(items, limit, index, mapper);
};
const readMealForUpdate = async (context, id) => {
  if (typeof id !== 'string' || !mongoose.isValidObjectId(id)) throw new TypeError('Invalid id.');
  const meal = await HealthMeal.findOne({ ...healthScope(context), _id: id, deletedAt: null }).select('+revisions');
  if (!meal) throw healthError(404, notFound('MEAL'));
  return meal;
};

export const nutritionService = {
  async listFoods(context, query) {
    return list(HealthFood, context, query, {}, { name: 1, _id: 1 });
  },
  async createFood(context, body, key) {
    return createHealthEntity(HealthFood, context, validateFood(body), key, body);
  },
  async updateFood(context, id, body) {
    const { expected, changes } = healthChangesAndVersion(body, validateFood);
    const current = await readHealthEntity(HealthFood, context, id, notFound('FOOD'));
    return publicHealthEntity(await updateHealthEntity(HealthFood, context, current, expected, changes));
  },
  async listRecipes(context, query) {
    return list(HealthRecipe, context, query, {}, { updatedAt: -1, _id: -1 }, recipeResponse);
  },
  async createRecipe(context, body, key) {
    const data = validateRecipe(body);
    data.ingredients = await resolveIngredients(context, data.ingredients);
    return recipeResponse(await createHealthEntity(HealthRecipe, context, data, key, body));
  },
  async updateRecipe(context, id, body) {
    const { expected, changes } = healthChangesAndVersion(body, validateRecipe);
    if (changes.ingredients) changes.ingredients = await resolveIngredients(context, changes.ingredients);
    const current = await readHealthEntity(HealthRecipe, context, id, notFound('RECIPE'));
    return recipeResponse(await updateHealthEntity(HealthRecipe, context, current, expected, changes));
  },
  async duplicateRecipe(context, id, body, key) {
    if (!body || Object.keys(body).some((field) => field !== 'name')) throw new TypeError('Invalid duplicate request.');
    const name = validateRecipe({ name: body.name }, { partial: true }).name;
    const original = await readHealthEntity(HealthRecipe, context, id, notFound('RECIPE'));
    const data = { name, ingredients: original.ingredients, servings: original.servings,
      preparation: original.preparation, notes: original.notes };
    return recipeResponse(await createHealthEntity(HealthRecipe, context, data, key, { id, ...body }));
  },
  async listMeals(context, query) {
    const { from, to, ...pagination } = query;
    const date = {};
    if (from) date.$gte = assertJournalDate(from);
    if (to) date.$lte = assertJournalDate(to);
    if (from && to && from > to) throw new TypeError('Invalid date range.');
    return list(HealthMeal, context, pagination, {
      deletedAt: null, ...(Object.keys(date).length ? { date } : {}),
    }, { date: -1, time: -1, _id: -1 }, mealResponse);
  },
  async exportMeals(context, query) {
    const { index, limit, skip } = healthPage(query);
    const meals = await HealthMeal.find(healthScope(context)).select('+revisions')
      .sort({ date: -1, _id: -1 }).skip(skip).limit(limit + 1);
    return healthListPage(meals, limit, index, mealResponse);
  },
  async createMeal(context, body, key) {
    const { refreshNutrition, ...data } = validateMeal(body);
    if (refreshNutrition) throw new TypeError('New meals cannot refresh history.');
    data.items = await resolveItems(context, data.items);
    totals(data.items);
    return mealResponse(await createHealthEntity(HealthMeal, context, data, key, body));
  },
  async updateMeal(context, id, body) {
    const { expected, changes } = healthChangesAndVersion(body, validateMeal);
    const current = await readMealForUpdate(context, id);
    const { refreshNutrition, ...data } = changes;
    if (refreshNutrition && !data.items) throw new TypeError('Items are required to refresh nutrition.');
    if (data.items) {
      data.items = await resolveItems(context, data.items, current.items, refreshNutrition);
      totals(data.items);
      data.revisions = [...current.revisions, {
        version: expected + 1, at: new Date(), items: current.items.map(plain),
        reason: refreshNutrition ? 'nutrition-refresh' : 'meal-items-changed',
      }];
    }
    return mealResponse(await updateHealthEntity(HealthMeal, context, current, expected, data));
  },
  async deleteMeal(context, id, body) {
    if (!body || Object.keys(body).some((field) => !['version', 'confirm'].includes(field)) ||
        body.confirm !== 'delete-meal') throw new TypeError('Confirmation required.');
    const expected = healthVersion(body.version);
    const current = await readMealForUpdate(context, id);
    return mealResponse(await updateHealthEntity(HealthMeal, context, current, expected, { deletedAt: new Date() }));
  },
  async mealHistory(context, id) {
    const meal = await readMealForUpdate(context, id);
    return { id: String(meal._id), revisions: meal.revisions };
  },
  async duplicateMeal(context, id, body, key) {
    if (!body || Object.keys(body).some((field) => !['date', 'type'].includes(field))) throw new TypeError('Invalid duplicate request.');
    const original = await readHealthEntity(HealthMeal, context, id, notFound('MEAL'), { deletedAt: null });
    const date = assertJournalDate(body.date);
    const type = validateMeal({ type: body.type ?? original.type }, { partial: true }).type;
    const data = {
      date, type, time: original.time, notes: original.notes,
      items: original.items.map((item) => ({ ...plain(item), entryId: randomUUID() })),
    };
    return mealResponse(await createHealthEntity(HealthMeal, context, data, key, { id, ...body }));
  },
  async daily(context, date) {
    assertJournalDate(date);
    const meals = await HealthMeal.find({ ...healthScope(context), date, deletedAt: null })
      .sort({ time: 1, _id: 1 }).limit(501);
    if (meals.length > 500) throw new TypeError('Too many meals for this day.');
    return { date, meals: meals.map(mealResponse), totals: totals(meals.flatMap((meal) => meal.items)) };
  },
  async statistics(context, query) {
    if (Object.keys(query).some((field) => !['tenantId', 'from', 'to'].includes(field))) throw new TypeError('Invalid nutrition period.');
    const from = assertJournalDate(query.from);
    const to = assertJournalDate(query.to);
    if (from > to || Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`) > 366 * 86400000) {
      throw new TypeError('Nutrition period must not exceed 366 days.');
    }
    const meals = await HealthMeal.find({ ...healthScope(context), date: { $gte: from, $lte: to }, deletedAt: null })
      .sort({ date: 1, _id: 1 }).limit(5001);
    if (meals.length > 5000) throw new TypeError('Too many meals for this period.');
    const groups = new Map();
    for (const meal of meals) {
      if (!groups.has(meal.date)) groups.set(meal.date, { items: [], mealCount: 0 });
      groups.get(meal.date).items.push(...meal.items);
      groups.get(meal.date).mealCount += 1;
    }
    return { from, to, days: [...groups].map(([date, group]) => ({ date, mealCount: group.mealCount, totals: totals(group.items) })) };
  },
  async getTargets(context) {
    const item = await HealthNutritionTargets.findOne(healthScope(context));
    return item ? publicHealthEntity(item) : { version: 0, nutrients: validateNutritionTargets({}) };
  },
  async updateTargets(context, body) {
    if (!body || Object.keys(body).some((field) => !['version', 'nutrients'].includes(field))) {
      throw new TypeError('Invalid nutrition targets.');
    }
    const version = healthVersion(body.version);
    const nutrients = validateNutritionTargets(body.nutrients);
    const filter = healthScope(context);
    if (version === 0) {
      try {
        return publicHealthEntity(await HealthNutritionTargets.create({ ...filter, nutrients }));
      } catch (error) {
        if (error?.code === 11000) throw healthError(409, 'HEALTH_VERSION_CONFLICT');
        throw error;
      }
    }
    const updated = await HealthNutritionTargets.findOneAndUpdate(
      { ...filter, version }, { $set: { nutrients }, $inc: { version: 1 } }, { new: true, runValidators: true },
    );
    if (!updated) throw healthError(409, 'HEALTH_VERSION_CONFLICT');
    return publicHealthEntity(updated);
  },
};
