import { createHash } from 'node:crypto';
import { assertFinanceIdentifier } from './accounts.js';
import { assertDateOnly, daysBetweenDateOnly } from './dateOnly.js';
import { assertCurrencyCode } from './money.js';

const hash = (value) =>
  createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex');
const isFingerprint = (value) =>
  typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

const normalizeText = (value) =>
  value
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('en-US');

const assertProviderKey = (value) => {
  if (
    typeof value !== 'string' ||
    !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(value)
  ) {
    throw new TypeError('Source key must be a lowercase provider or importer key');
  }
  return value;
};

export const createExactFingerprint = ({
  tenantId: tenantIdValue,
  accountId: accountIdValue,
  sourceKey: sourceKeyValue,
  providerTransactionId,
  providerIdIsStable = false,
  fileDigest,
  rowNumber,
}) => {
  const tenantId = assertFinanceIdentifier(tenantIdValue, 'Fingerprint tenantId');
  const accountId = assertFinanceIdentifier(accountIdValue, 'Fingerprint accountId');
  const sourceKey = assertProviderKey(sourceKeyValue);
  const hasProviderId =
    typeof providerTransactionId === 'string' &&
    providerTransactionId.trim().length > 0;
  const hasFileRow =
    typeof fileDigest === 'string' || rowNumber !== undefined;

  if (hasProviderId === hasFileRow) {
    throw new TypeError('Provide exactly one exact source identity');
  }

  let identity;
  if (hasProviderId) {
    if (providerIdIsStable !== true) {
      throw new TypeError('Provider transaction id must be declared stable');
    }
    identity = {
      kind: 'provider-transaction-id',
      value: providerTransactionId.trim(),
    };
  } else {
    if (typeof fileDigest !== 'string' || !/^[a-fA-F0-9]{64}$/.test(fileDigest)) {
      throw new TypeError('Import file digest must be a SHA-256 hex value');
    }
    if (!Number.isSafeInteger(rowNumber) || rowNumber < 1) {
      throw new TypeError('Import row number must be a positive safe integer');
    }
    identity = {
      kind: 'import-file-row',
      fileDigest: fileDigest.toLowerCase(),
      rowNumber,
    };
  }

  return hash({
    version: 1,
    tenantId,
    accountId,
    sourceKey,
    identity,
  });
};

export const createEventCandidateFingerprint = ({
  tenantId: tenantIdValue,
  accountId: accountIdValue,
  bookingDate: bookingDateValue,
  amountMinor,
  currency,
  description,
  counterparty = '',
}) => {
  const tenantId = assertFinanceIdentifier(tenantIdValue, 'Candidate tenantId');
  const accountId = assertFinanceIdentifier(accountIdValue, 'Candidate accountId');
  const bookingDate = assertDateOnly(
    bookingDateValue,
    'Candidate bookingDate',
  );
  if (!Number.isSafeInteger(amountMinor) || amountMinor === 0) {
    throw new TypeError('Candidate amountMinor must be a non-zero safe integer');
  }
  assertCurrencyCode(currency);
  if (typeof description !== 'string' || description.trim().length === 0) {
    throw new TypeError('Candidate description must be non-empty');
  }
  if (typeof counterparty !== 'string') {
    throw new TypeError('Candidate counterparty must be a string');
  }

  const signature = hash({
    version: 1,
    tenantId,
    accountId,
    amountMinor,
    currency,
    description: normalizeText(description),
    counterparty: normalizeText(counterparty),
  });
  return { signature, bookingDate };
};

export const classifyTransactionMatch = (
  existing,
  incoming,
  { maxDateDifferenceDays = 3 } = {},
) => {
  if (
    !Number.isSafeInteger(maxDateDifferenceDays) ||
    maxDateDifferenceDays < 0
  ) {
    throw new TypeError('Candidate date window must be a non-negative integer');
  }
  if (
    existing?.id &&
    incoming?.id &&
    existing.id === incoming.id &&
    typeof existing.tenantId === 'string' &&
    existing.tenantId === incoming.tenantId &&
    typeof existing.accountId === 'string' &&
    existing.accountId === incoming.accountId
  ) {
    return 'same_record';
  }
  if (
    isFingerprint(existing?.exactFingerprint) &&
    existing.exactFingerprint === incoming?.exactFingerprint
  ) {
    return 'exact';
  }

  if (
    isFingerprint(existing?.eventCandidateFingerprint?.signature) &&
    existing.eventCandidateFingerprint.signature ===
      incoming?.eventCandidateFingerprint?.signature &&
    daysBetweenDateOnly(
      existing.eventCandidateFingerprint.bookingDate,
      incoming.eventCandidateFingerprint.bookingDate,
    ) <= maxDateDifferenceDays
  ) {
    return 'review_candidate';
  }
  return 'none';
};
