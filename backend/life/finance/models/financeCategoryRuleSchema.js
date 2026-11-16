import mongoose, { Schema } from 'mongoose';

const conditionSchema = new Schema(
  {
    field: {
      type: String,
      enum: ['description', 'counterparty', 'accountId', 'origin'],
      required: true,
    },
    operator: { type: String, enum: ['contains', 'exact', 'equals'], required: true },
    value: { type: String, required: true, trim: true, maxlength: 160 },
  },
  { _id: false },
);

const financeCategoryRuleSchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    active: { type: Boolean, default: true, required: true },
    priority: { type: Number, min: 0, max: 10_000, required: true },
    conditions: { type: [conditionSchema], required: true, validate: [(items) => items.length > 0 && items.length <= 5, 'Invalid rule condition count.'] },
    categoryId: { type: String, required: true, maxlength: 128 },
    kind: { type: String, enum: ['income', 'expense'], required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    idempotencyKeyHash: { type: String },
    requestHash: { type: String },
  },
  { timestamps: true, optimisticConcurrency: true },
);

financeCategoryRuleSchema.index({ tenantId: 1, active: 1, priority: -1, createdAt: 1, _id: 1 });
financeCategoryRuleSchema.index({ tenantId: 1, name: 1 }, { unique: true });
financeCategoryRuleSchema.index(
  { tenantId: 1, idempotencyKeyHash: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKeyHash: { $type: 'string' } },
  },
);

export default
  mongoose.models.FinanceCategoryRule ||
  mongoose.model('FinanceCategoryRule', financeCategoryRuleSchema);
