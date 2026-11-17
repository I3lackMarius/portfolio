import { assertJournalDate } from '../../journal/domain/journal.js';

export const NUTRIENTS = ['calories', 'protein', 'carbohydrates', 'fat', 'fiber'];
export const FOOD_UNITS = ['g', 'ml', 'portion'];
export const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack', 'other'];

const fields = (value, allowed) => {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some((key) => !allowed.includes(key))) throw new TypeError('Invalid nutrition fields.');
};
const text = (value, maximum, required = false) => {
  if (typeof value !== 'string' || value.length > maximum || (required && !value.trim())) {
    throw new TypeError('Invalid nutrition text.');
  }
  return value.trim();
};
const number = (value, minimum, maximum, integer = false) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum ||
      (integer && !Number.isSafeInteger(value)) || Math.abs(value * 10000 - Math.round(value * 10000)) > 1e-6) {
    throw new TypeError('Invalid nutrition quantity.');
  }
  return value;
};
const nutrientValues = (value) => {
  fields(value, NUTRIENTS);
  return Object.fromEntries(NUTRIENTS.map((field) => [
    field, value[field] == null ? null : number(value[field], 0, 100000),
  ]));
};

export const validateFood = (input, { partial = false } = {}) => {
  fields(input, ['name', 'category', 'referenceQuantity', 'unit', 'nutrients', 'source', 'preparationState', 'notes']);
  const result = {};
  for (const [field, maximum] of Object.entries({ name: 100, category: 100, source: 200, preparationState: 100, notes: 2000 })) {
    if (Object.hasOwn(input, field)) result[field] = text(input[field], maximum, field === 'name');
    else if (!partial && field === 'name') throw new TypeError('Food name is required.');
  }
  if (Object.hasOwn(input, 'referenceQuantity')) result.referenceQuantity = number(input.referenceQuantity, 0.0001, 100000);
  else if (!partial) throw new TypeError('Reference quantity is required.');
  if (Object.hasOwn(input, 'unit')) {
    if (!FOOD_UNITS.includes(input.unit)) throw new TypeError('Invalid food unit.');
    result.unit = input.unit;
  } else if (!partial) throw new TypeError('Food unit is required.');
  if (Object.hasOwn(input, 'nutrients')) result.nutrients = nutrientValues(input.nutrients);
  else if (!partial) result.nutrients = nutrientValues({});
  return result;
};

const ingredients = (value) => {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100) throw new TypeError('Invalid ingredients.');
  return value.map((item) => {
    fields(item, ['foodId', 'quantity']);
    return { foodId: text(item.foodId, 100, true), quantity: number(item.quantity, 0.0001, 100000) };
  });
};

export const validateRecipe = (input, { partial = false } = {}) => {
  fields(input, ['name', 'ingredients', 'servings', 'preparation', 'notes']);
  const result = {};
  for (const [field, maximum] of Object.entries({ name: 100, preparation: 5000, notes: 2000 })) {
    if (Object.hasOwn(input, field)) result[field] = text(input[field], maximum, field === 'name');
    else if (!partial && field === 'name') throw new TypeError('Recipe name is required.');
  }
  if (Object.hasOwn(input, 'ingredients')) result.ingredients = ingredients(input.ingredients);
  else if (!partial) throw new TypeError('Ingredients are required.');
  if (Object.hasOwn(input, 'servings')) result.servings = number(input.servings, 1, 1000, true);
  else if (!partial) throw new TypeError('Servings are required.');
  return result;
};

export const validateMeal = (input, { partial = false } = {}) => {
  fields(input, ['date', 'time', 'type', 'notes', 'items', 'refreshNutrition']);
  const result = {};
  if (Object.hasOwn(input, 'date')) result.date = assertJournalDate(input.date);
  else if (!partial) throw new TypeError('Meal date is required.');
  if (Object.hasOwn(input, 'time')) {
    if (input.time !== null && (typeof input.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time))) {
      throw new TypeError('Invalid meal time.');
    }
    result.time = input.time;
  }
  if (Object.hasOwn(input, 'type')) {
    if (!MEAL_TYPES.includes(input.type)) throw new TypeError('Invalid meal type.');
    result.type = input.type;
  } else if (!partial) throw new TypeError('Meal type is required.');
  if (Object.hasOwn(input, 'notes')) result.notes = text(input.notes, 2000);
  if (Object.hasOwn(input, 'refreshNutrition')) {
    if (typeof input.refreshNutrition !== 'boolean') throw new TypeError('Invalid nutrition confirmation.');
    result.refreshNutrition = input.refreshNutrition;
  }
  if (Object.hasOwn(input, 'items')) {
    if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 100) throw new TypeError('Invalid meal items.');
    result.items = input.items.map((item) => {
      fields(item, ['entryId', 'kind', 'id', 'quantity']);
      if (!['food', 'recipe'].includes(item.kind)) throw new TypeError('Invalid meal item.');
      return {
        ...(item.entryId == null ? {} : { entryId: text(item.entryId, 100, true) }),
        kind: item.kind, id: text(item.id, 100, true), quantity: number(item.quantity, 0.0001, 100000),
      };
    });
  } else if (!partial) throw new TypeError('Meal items are required.');
  return result;
};

export const validateNutritionTargets = (input) => {
  fields(input, NUTRIENTS);
  return nutrientValues(input);
};

export const nutritionTotals = (items) => Object.fromEntries(NUTRIENTS.map((field) => {
  let sum = 0;
  let known = 0;
  let count = 0;
  let complete = items.length > 0;
  for (const item of items) {
    const value = item.snapshot.nutrients[field];
    const coverage = item.snapshot.coverage?.[field] ?? { known: value == null ? 0 : 1, count: 1 };
    known += coverage.known;
    count += coverage.count;
    if (value == null) complete = false;
    else sum += value * item.quantity / item.snapshot.referenceQuantity;
    if (item.snapshot.complete?.[field] === false) complete = false;
  }
  return [field, { value: known ? Math.round((sum + Number.EPSILON) * 10000) / 10000 : null, complete, known, count }];
}));
