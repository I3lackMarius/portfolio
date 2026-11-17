import mongoose, { Schema } from 'mongoose';
import { FOOD_UNITS, MEAL_TYPES } from '../domain/nutrition.js';

const common = {
  tenantId: { type: Schema.Types.ObjectId, required: true },
  userId: { type: Schema.Types.ObjectId, required: true },
  creationKeyHash: { type: String, required: true, select: false },
  requestHash: { type: String, required: true, select: false },
  version: { type: Number, min: 1, default: 1 },
};
const nutrients = new Schema({
  calories: { type: Number, default: null },
  protein: { type: Number, default: null },
  carbohydrates: { type: Number, default: null },
  fat: { type: Number, default: null },
  fiber: { type: Number, default: null },
}, { _id: false });
const snapshot = new Schema({
  name: { type: String, required: true },
  unit: { type: String, enum: FOOD_UNITS, required: true },
  referenceQuantity: { type: Number, required: true },
  nutrients: { type: nutrients, required: true },
  complete: { type: Schema.Types.Mixed, default: null },
  coverage: { type: Schema.Types.Mixed, default: null },
  source: { type: String, default: '' },
  preparationState: { type: String, default: '' },
}, { _id: false });
const ingredient = new Schema({
  foodId: { type: String, required: true },
  quantity: { type: Number, required: true },
  snapshot: { type: snapshot, required: true },
}, { _id: false });
const item = new Schema({
  entryId: { type: String, required: true },
  kind: { type: String, enum: ['food', 'recipe'], required: true },
  id: { type: String, required: true },
  quantity: { type: Number, required: true },
  snapshot: { type: snapshot, required: true },
}, { _id: false });
const options = { timestamps: true, versionKey: false };
const foodSchema = new Schema({
  ...common, name: { type: String, required: true },
  category: { type: String, default: '' },
  referenceQuantity: { type: Number, required: true },
  unit: { type: String, enum: FOOD_UNITS, required: true },
  nutrients: { type: nutrients, required: true },
  source: { type: String, default: '' },
  preparationState: { type: String, default: '' },
  notes: { type: String, default: '' },
}, options);
const recipeSchema = new Schema({
  ...common, name: { type: String, required: true },
  ingredients: { type: [ingredient], required: true },
  servings: { type: Number, required: true },
  preparation: { type: String, default: '' },
  notes: { type: String, default: '' },
}, options);
const mealSchema = new Schema({
  ...common, date: { type: String, required: true },
  time: { type: String, default: null },
  type: { type: String, enum: MEAL_TYPES, required: true },
  notes: { type: String, default: '' },
  items: { type: [item], required: true },
  revisions: { type: [Schema.Types.Mixed], default: [], select: false },
  deletedAt: { type: Date, default: null },
}, options);
for (const schema of [foodSchema, recipeSchema, mealSchema]) {
  schema.index({ tenantId: 1, userId: 1, creationKeyHash: 1 }, { unique: true });
}
mealSchema.index({ tenantId: 1, userId: 1, date: -1 });
const targetSchema = new Schema({
  tenantId: { type: Schema.Types.ObjectId, required: true },
  userId: { type: Schema.Types.ObjectId, required: true },
  nutrients: { type: nutrients, required: true },
  version: { type: Number, default: 1 },
}, options);
targetSchema.index({ tenantId: 1, userId: 1 }, { unique: true });

export const HealthFood = mongoose.models.HealthFood || mongoose.model('HealthFood', foodSchema);
export const HealthRecipe = mongoose.models.HealthRecipe || mongoose.model('HealthRecipe', recipeSchema);
export const HealthMeal = mongoose.models.HealthMeal || mongoose.model('HealthMeal', mealSchema);
export const HealthNutritionTargets = mongoose.models.HealthNutritionTargets || mongoose.model('HealthNutritionTargets', targetSchema);
