import mongoose, { Schema } from 'mongoose';
import {
  encryptedReferenceSchema,
  identityDigestSchema,
} from './bankingSchemaTypes.js';

const financeAccountLinkSchema = new Schema(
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
    connectionId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceBankConnection',
      required: true,
    },
    financeAccountId: {
      type: Schema.Types.ObjectId,
      ref: 'FinanceAccount',
    },
    providerAccountUid: {
      type: encryptedReferenceSchema,
      required: true,
      select: false,
    },
    providerAccountUidDigest: {
      type: String,
      required: true,
      match: /^[a-f0-9]{64}$/,
      select: false,
    },
    primaryIdentityDigests: {
      type: [identityDigestSchema],
      default: [],
      select: false,
    },
    identityDigests: {
      type: [identityDigestSchema],
      default: [],
      select: false,
    },
    currency: { type: String, required: true, match: /^[A-Z]{3}$/ },
    cashAccountType: {
      type: String,
      enum: ['CACC', 'CASH', 'CARD', 'LOAN', 'SVGS', 'OTHR'],
    },
    status: {
      type: String,
      enum: ['unlinked', 'linked', 'excluded', 'superseded', 'revoked'],
      default: 'unlinked',
      required: true,
    },
  },
  { timestamps: true },
);

financeAccountLinkSchema.pre('validate', function validateFinanceAccountLink() {
  if (this.status === 'linked' && !this.financeAccountId) {
    this.invalidate('financeAccountId', 'Linked accounts require a Finance account.');
  }
});

financeAccountLinkSchema.index(
  { tenantId: 1, connectionId: 1, providerAccountUidDigest: 1 },
  { unique: true },
);
financeAccountLinkSchema.index({ tenantId: 1, connectionId: 1, status: 1 });
financeAccountLinkSchema.index({ tenantId: 1, financeAccountId: 1, status: 1 });
financeAccountLinkSchema.index(
  { tenantId: 1, financeAccountId: 1 },
  { unique: true, partialFilterExpression: { status: 'linked' } },
);
financeAccountLinkSchema.index({ tenantId: 1, 'identityDigests.digest': 1 });

export default
  mongoose.models.FinanceAccountLink ||
  mongoose.model('FinanceAccountLink', financeAccountLinkSchema);
