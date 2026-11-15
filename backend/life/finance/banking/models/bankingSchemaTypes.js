import { Schema } from 'mongoose';

export const encryptedReferenceSchema = new Schema(
  {
    keyVersion: { type: String, required: true, maxlength: 32 },
    iv: { type: String, required: true, match: /^[A-Za-z0-9_-]{16}$/ },
    ciphertext: { type: String, required: true, maxlength: 4096 },
    authTag: { type: String, required: true, match: /^[A-Za-z0-9_-]{22}$/ },
  },
  { _id: false },
);

export const identityDigestSchema = new Schema(
  {
    keyVersion: { type: String, required: true, maxlength: 32 },
    digest: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  },
  { _id: false },
);
