import {
  assertFinanceIdentifier,
  validateAccountDefinition,
} from './accounts.js';
import { assertDateOnly } from './dateOnly.js';
import {
  assertCurrencyCode,
  directionFromMoney,
} from './money.js';

export const FINANCE_TRANSACTION_STATUSES = Object.freeze([
  'pending',
  'booked',
  'reversed',
]);

export const FINANCE_TRANSACTION_ORIGINS = Object.freeze([
  'manual',
  'import',
  'bank_sync',
]);

const assertProviderKey = (provider) => {
  if (
    typeof provider !== 'string' ||
    !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(provider)
  ) {
    throw new TypeError('Provider must be a lowercase provider key');
  }
  return provider;
};

const assertOptionalText = (value, fieldName, maxLength) => {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > maxLength) {
    throw new TypeError(`${fieldName} must contain between 1 and ${maxLength} characters`);
  }
  return value.trim();
};

const assertSourceReference = (origin, sourceReference) => {
  if (origin === 'manual') {
    if (sourceReference !== undefined && sourceReference !== null) {
      throw new TypeError('Manual transactions cannot have an import reference');
    }
    return undefined;
  }

  if (!sourceReference || typeof sourceReference !== 'object') {
    throw new TypeError('Imported transactions require a source reference');
  }
  if (origin === 'import') {
    return {
      importBatchId: assertFinanceIdentifier(
        sourceReference.importBatchId,
        'Transaction importBatchId',
      ),
      importRowId: assertFinanceIdentifier(
        sourceReference.importRowId,
        'Transaction importRowId',
      ),
    };
  }

  return {
    syncRunId: assertFinanceIdentifier(
      sourceReference.syncRunId,
      'Transaction syncRunId',
    ),
  };
};

const assertExternalIds = (externalIds) => {
  if (externalIds === undefined || externalIds === null) return undefined;
  if (!externalIds || typeof externalIds !== 'object' || Array.isArray(externalIds)) {
    throw new TypeError('Transaction externalIds must be an object');
  }

  const result = {};
  for (const key of ['providerTransactionId', 'pendingTransactionId']) {
    if (externalIds[key] !== undefined && externalIds[key] !== null) {
      result[key] = assertFinanceIdentifier(
        externalIds[key],
        `Transaction ${key}`,
      );
    }
  }
  return result;
};

export const validateCanonicalTransaction = (transaction, accountValue) => {
  if (!transaction || typeof transaction !== 'object' || Array.isArray(transaction)) {
    throw new TypeError('Transaction must be an object');
  }
  const account = validateAccountDefinition(accountValue);
  const id = assertFinanceIdentifier(transaction.id, 'Transaction id');
  const tenantId = assertFinanceIdentifier(
    transaction.tenantId,
    'Transaction tenantId',
  );
  const accountId = assertFinanceIdentifier(
    transaction.accountId,
    'Transaction accountId',
  );
  if (tenantId !== account.tenantId || accountId !== account.id) {
    throw new RangeError('Transaction and account must belong to the same tenant');
  }

  if (!Number.isSafeInteger(transaction.amountMinor) || transaction.amountMinor === 0) {
    throw new TypeError('Transaction amountMinor must be a non-zero safe integer');
  }
  assertCurrencyCode(transaction.currency);
  if (transaction.currency !== account.currency) {
    throw new RangeError('Transaction currency must match its account currency');
  }
  const direction = directionFromMoney({
    amountMinor: transaction.amountMinor,
    currency: transaction.currency,
  });
  if (transaction.direction !== undefined && transaction.direction !== direction) {
    throw new RangeError('Transaction direction must match the signed amount');
  }

  const bookingDate = assertDateOnly(
    transaction.bookingDate,
    'Transaction bookingDate',
  );
  const valueDate =
    transaction.valueDate === undefined || transaction.valueDate === null
      ? undefined
      : assertDateOnly(transaction.valueDate, 'Transaction valueDate');
  if (!FINANCE_TRANSACTION_STATUSES.includes(transaction.status)) {
    throw new TypeError('Transaction status is not supported');
  }
  if (!FINANCE_TRANSACTION_ORIGINS.includes(transaction.origin)) {
    throw new TypeError('Transaction origin is not supported');
  }

  const description = assertOptionalText(
    transaction.description,
    'Transaction description',
    500,
  );
  if (!description) {
    throw new TypeError('Transaction description is required');
  }
  const counterparty = assertOptionalText(
    transaction.counterparty,
    'Transaction counterparty',
    160,
  );
  const categoryId =
    transaction.categoryId === undefined || transaction.categoryId === null
      ? undefined
      : assertFinanceIdentifier(transaction.categoryId, 'Transaction categoryId');
  const provider =
    transaction.origin === 'manual'
      ? undefined
      : assertProviderKey(transaction.provider);
  const sourceReference = assertSourceReference(
    transaction.origin,
    transaction.sourceReference,
  );
  const externalIds = assertExternalIds(transaction.externalIds);

  const reversalOfTransactionId =
    transaction.reversalOfTransactionId === undefined ||
    transaction.reversalOfTransactionId === null
      ? undefined
      : assertFinanceIdentifier(
          transaction.reversalOfTransactionId,
          'Transaction reversalOfTransactionId',
        );
  const reversedByTransactionId =
    transaction.reversedByTransactionId === undefined ||
    transaction.reversedByTransactionId === null
      ? undefined
      : assertFinanceIdentifier(
          transaction.reversedByTransactionId,
          'Transaction reversedByTransactionId',
        );
  if (transaction.status === 'reversed' && !reversedByTransactionId) {
    throw new TypeError('Reversed transactions require a linked reversal');
  }
  if (transaction.status !== 'reversed' && reversedByTransactionId) {
    throw new TypeError('Only reversed transactions can link a reversal');
  }
  if (reversalOfTransactionId && transaction.status !== 'booked') {
    throw new TypeError('A reversal entry must be booked');
  }

  return {
    id,
    tenantId,
    accountId,
    amountMinor: transaction.amountMinor,
    currency: transaction.currency,
    direction,
    bookingDate,
    ...(valueDate ? { valueDate } : {}),
    status: transaction.status,
    description,
    origin: transaction.origin,
    ...(counterparty ? { counterparty } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(provider ? { provider } : {}),
    ...(sourceReference ? { sourceReference } : {}),
    ...(externalIds ? { externalIds } : {}),
    ...(reversalOfTransactionId ? { reversalOfTransactionId } : {}),
    ...(reversedByTransactionId ? { reversedByTransactionId } : {}),
  };
};
