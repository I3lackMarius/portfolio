import mongoose, { Schema } from 'mongoose';

const financeBankAuthorizationSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
    },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    provider: {
      type: String,
      enum: ['enable_banking'],
      default: 'enable_banking',
      required: true,
    },
    environment: {
      type: String,
      enum: ['SANDBOX', 'PRODUCTION'],
      required: true,
    },
    aspspName: { type: String, required: true, maxlength: 256 },
    aspspCountry: { type: String, required: true, match: /^[A-Z]{2}$/ },
    psuType: { type: String, enum: ['personal', 'business'], required: true },
    stateHash: {
      type: String,
      required: true,
      match: /^[a-f0-9]{64}$/,
      select: false,
    },
    renewalConnectionId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceBankConnection',
    },
    requestedValidUntil: { type: Date, required: true },
    status: {
      type: String,
      enum: [
        'pending',
        'processing',
        'authorized',
        'cancelled',
        'expired',
        'failed',
      ],
      default: 'pending',
      required: true,
    },
    callbackClaimedAt: { type: Date },
    completedAt: { type: Date },
    failureCode: { type: String, maxlength: 100 },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

financeBankAuthorizationSchema.index({ stateHash: 1 }, { unique: true });
financeBankAuthorizationSchema.index(
  { tenantId: 1, userId: 1, status: 1, createdAt: -1 },
);
financeBankAuthorizationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default
  mongoose.models.FinanceBankAuthorization ||
  mongoose.model('FinanceBankAuthorization', financeBankAuthorizationSchema);
