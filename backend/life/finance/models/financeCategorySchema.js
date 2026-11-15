import mongoose, { Schema } from 'mongoose';

const financeCategorySchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    normalizedName: { type: String, required: true, lowercase: true },
    kind: { type: String, enum: ['income', 'expense'], required: true },
    status: {
      type: String,
      enum: ['active', 'archived'],
      default: 'active',
      required: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    idempotencyKeyHash: { type: String },
    requestHash: { type: String },
    archivedAt: { type: Date },
    archivedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

financeCategorySchema.pre('validate', function normalizeCategory() {
  if (typeof this.name === 'string') {
    this.name = this.name.trim();
    this.normalizedName = this.name.toLocaleLowerCase('en-US');
  }
  if (!this.name || this.name.length > 60) {
    this.invalidate('name', 'Category name must contain 1 to 60 characters.');
  }
  if (this.status === 'archived' && !this.archivedAt) {
    this.archivedAt = new Date();
  }
  if (this.status === 'active') {
    this.archivedAt = undefined;
    this.archivedBy = undefined;
  }
});

financeCategorySchema.index(
  { tenantId: 1, kind: 1, normalizedName: 1 },
  { unique: true },
);
financeCategorySchema.index({ tenantId: 1, status: 1, kind: 1, name: 1 });
financeCategorySchema.index(
  { tenantId: 1, idempotencyKeyHash: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKeyHash: { $type: 'string' } },
  },
);

export default
  mongoose.models.FinanceCategory ||
  mongoose.model('FinanceCategory', financeCategorySchema);
