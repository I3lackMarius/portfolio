import mongoose, { Schema } from 'mongoose';
import { encryptedReferenceSchema } from './bankingSchemaTypes.js';

const financeBankConnectionSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    provider: {
      type: String,
      enum: ['enable_banking'],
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
    status: {
      type: String,
      enum: [
        'authorized',
        'expired',
        'revoked',
        'superseded',
        'revocation_pending',
        'error',
      ],
      required: true,
    },
    providerSession: {
      type: encryptedReferenceSchema,
      required: true,
      select: false,
    },
    providerSessionDigest: {
      type: String,
      required: true,
      match: /^[a-f0-9]{64}$/,
      select: false,
    },
    authorizedAt: { type: Date, required: true },
    consentExpiresAt: { type: Date, required: true },
    revokedAt: { type: Date },
    closedAt: { type: Date },
    renewedFromConnectionId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceBankConnection',
    },
    lastErrorCode: { type: String, maxlength: 100 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

financeBankConnectionSchema.index(
  { tenantId: 1, providerSessionDigest: 1 },
  { unique: true },
);
financeBankConnectionSchema.index({ tenantId: 1, status: 1, createdAt: -1 });
financeBankConnectionSchema.index({ tenantId: 1, aspspCountry: 1, aspspName: 1 });
financeBankConnectionSchema.index({ consentExpiresAt: 1 });

export default
  mongoose.models.FinanceBankConnection ||
  mongoose.model('FinanceBankConnection', financeBankConnectionSchema);
