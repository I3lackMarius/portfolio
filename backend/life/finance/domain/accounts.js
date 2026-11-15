import { assertCurrencyCode } from './money.js';

export const FINANCE_ACCOUNT_TYPES = Object.freeze([
  'checking',
  'savings',
  'payment_card',
  'cash',
]);

export const FINANCE_ACCOUNT_STATUSES = Object.freeze([
  'active',
  'archived',
]);

export const FINANCE_ACCOUNT_ORIGINS = Object.freeze([
  'manual',
  'import',
  'bank_sync',
]);

export const assertFinanceIdentifier = (value, fieldName) => {
  if (
    typeof value !== 'string' ||
    value.trim().length === 0 ||
    value.length > 128
  ) {
    throw new TypeError(`${fieldName} must be a non-empty identifier`);
  }
  return value;
};

const assertProviderKey = (provider) => {
  if (
    typeof provider !== 'string' ||
    !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(provider)
  ) {
    throw new TypeError('Provider must be a lowercase provider key');
  }
  return provider;
};

export const validateAccountDefinition = (account) => {
  if (!account || typeof account !== 'object' || Array.isArray(account)) {
    throw new TypeError('Account must be an object');
  }

  const id = assertFinanceIdentifier(account.id, 'Account id');
  const tenantId = assertFinanceIdentifier(account.tenantId, 'Account tenantId');
  const name = typeof account.name === 'string' ? account.name.trim() : '';
  if (name.length === 0 || name.length > 120) {
    throw new TypeError('Account name must contain between 1 and 120 characters');
  }
  if (!FINANCE_ACCOUNT_TYPES.includes(account.type)) {
    throw new TypeError('Account type is not supported');
  }
  if (!FINANCE_ACCOUNT_STATUSES.includes(account.status)) {
    throw new TypeError('Account status is not supported');
  }
  if (!FINANCE_ACCOUNT_ORIGINS.includes(account.origin)) {
    throw new TypeError('Account origin is not supported');
  }

  assertCurrencyCode(account.currency);
  const provider =
    account.provider === undefined || account.provider === null
      ? undefined
      : assertProviderKey(account.provider);
  if (account.origin !== 'manual' && !provider) {
    throw new TypeError('Imported or synchronized accounts require a provider');
  }
  if (
    account.providerLinkId !== undefined &&
    account.providerLinkId !== null
  ) {
    assertFinanceIdentifier(account.providerLinkId, 'Account providerLinkId');
    if (!provider) {
      throw new TypeError('A provider link requires a provider');
    }
  }

  const providerAccountId =
    account.providerAccountId === undefined ||
    account.providerAccountId === null
      ? undefined
      : assertFinanceIdentifier(
          account.providerAccountId,
          'Account providerAccountId',
        );
  if (providerAccountId && !provider) {
    throw new TypeError('A provider account id requires a provider');
  }

  let maskedReference;
  if (account.maskedReference !== undefined && account.maskedReference !== null) {
    maskedReference = account.maskedReference;
    if (
      typeof maskedReference !== 'string' ||
      !/^[*xX\u2022]{3,}\s?[a-zA-Z0-9]{0,8}$/.test(maskedReference)
    ) {
      throw new TypeError('Account reference must be masked');
    }
  }

  return {
    id,
    tenantId,
    name,
    type: account.type,
    currency: account.currency,
    status: account.status,
    origin: account.origin,
    ...(provider ? { provider } : {}),
    ...(account.providerLinkId ? { providerLinkId: account.providerLinkId } : {}),
    ...(providerAccountId ? { providerAccountId } : {}),
    ...(maskedReference ? { maskedReference } : {}),
  };
};
