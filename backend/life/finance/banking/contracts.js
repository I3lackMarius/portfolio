const isRecord = (value) =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const isText = (value, max = 1024) =>
  typeof value === 'string' && value.length > 0 && value.length <= max;

const isCurrency = (value) => /^[A-Z]{3}$/.test(value);
const isUuid = (value) =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
const CASH_ACCOUNT_TYPES = new Set([
  'CACC',
  'CASH',
  'CARD',
  'LOAN',
  'SVGS',
  'OTHR',
]);

const isDate = (value) =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(`${value}T00:00:00.000Z`)) &&
  new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;

const isDateTime = (value) =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(
    value,
  ) &&
  Number.isFinite(Date.parse(value));

export const validateApplicationResponse = (value) =>
  isRecord(value) &&
  ['SANDBOX', 'PRODUCTION'].includes(value.environment) &&
  typeof value.active === 'boolean' &&
  Array.isArray(value.redirect_urls) &&
  value.redirect_urls.every((url) => isText(url, 2048)) &&
  Array.isArray(value.services) &&
  value.services.every((service) => isText(service, 32));

export const validateAspspResponse = (value) =>
  isRecord(value) &&
  Array.isArray(value.aspsps) &&
  value.aspsps.every(
    (aspsp) =>
      isRecord(aspsp) &&
      isText(aspsp.name, 256) &&
      /^[A-Z]{2}$/.test(aspsp.country) &&
      Array.isArray(aspsp.psu_types) &&
      aspsp.psu_types.every((type) =>
        ['personal', 'business'].includes(type),
      ) &&
      Array.isArray(aspsp.auth_methods) &&
      aspsp.auth_methods.every(
        (method) =>
          isRecord(method) &&
          ['personal', 'business'].includes(method.psu_type) &&
          ['REDIRECT', 'DECOUPLED', 'EMBEDDED'].includes(method.approach) &&
          typeof method.hidden_method === 'boolean' &&
          (method.name === undefined || isText(method.name, 128)) &&
          (method.credentials === undefined ||
            (Array.isArray(method.credentials) &&
              method.credentials.every((credential) =>
                isRecord(credential),
              ))),
      ) &&
      Number.isSafeInteger(aspsp.maximum_consent_validity) &&
      aspsp.maximum_consent_validity >= 0 &&
      typeof aspsp.beta === 'boolean' &&
      (aspsp.required_psu_headers === undefined ||
        (Array.isArray(aspsp.required_psu_headers) &&
          aspsp.required_psu_headers.every((header) => isText(header, 64)))
      ),
  );

export const validateAuthorizationResponse = (value) => {
  if (!isRecord(value) || !isText(value.url, 4096)) return false;
  try {
    const url = new URL(value.url);
    return (
      url.protocol === 'https:' &&
      url.hostname === 'auth.enablebanking.com' &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
};

const validateAccount = (account) =>
  isRecord(account) &&
  isCurrency(account.currency) &&
  (account.uid === undefined || isUuid(account.uid)) &&
  CASH_ACCOUNT_TYPES.has(account.cash_account_type) &&
  isText(account.identification_hash, 4096) &&
  Array.isArray(account.identification_hashes) &&
  account.identification_hashes.every((hash) => isText(hash, 4096));

export const validateAuthorizedSessionResponse = (value) =>
  isRecord(value) &&
  isUuid(value.session_id) &&
  Array.isArray(value.accounts) &&
  value.accounts.every(validateAccount) &&
  isRecord(value.aspsp) &&
  isText(value.aspsp.name, 256) &&
  /^[A-Z]{2}$/.test(value.aspsp.country) &&
  ['personal', 'business'].includes(value.psu_type) &&
  isRecord(value.access) &&
  isDateTime(value.access.valid_until);

export const validateSessionResponse = (value) =>
  isRecord(value) &&
  typeof value.status === 'string' &&
  /^[A-Z_]{1,32}$/.test(value.status) &&
  isRecord(value.access) &&
  isDateTime(value.access.valid_until) &&
  Array.isArray(value.accounts);

export const validateAccountDetailsResponse = (value) =>
  isRecord(value) &&
  isCurrency(value.currency) &&
  (value.uid === undefined || isUuid(value.uid)) &&
  CASH_ACCOUNT_TYPES.has(value.cash_account_type) &&
  isText(value.identification_hash, 4096) &&
  Array.isArray(value.identification_hashes) &&
  value.identification_hashes.every((hash) => isText(hash, 4096));

export const validateBalancesResponse = (value) =>
  isRecord(value) &&
  Array.isArray(value.balances) &&
  value.balances.every(
    (balance) =>
      isRecord(balance) &&
      isText(balance.name, 256) &&
      isRecord(balance.balance_amount) &&
      isCurrency(balance.balance_amount.currency) &&
      typeof balance.balance_amount.amount === 'string' &&
      /^-?\d+(?:\.\d+)?$/.test(balance.balance_amount.amount) &&
      isText(balance.balance_type, 64) &&
      (balance.reference_date === undefined ||
        isDate(balance.reference_date)),
  );

const validateTransaction = (transaction) =>
  isRecord(transaction) &&
  isRecord(transaction.transaction_amount) &&
  isCurrency(transaction.transaction_amount.currency) &&
  typeof transaction.transaction_amount.amount === 'string' &&
  /^-?\d+(?:\.\d+)?$/.test(transaction.transaction_amount.amount) &&
  ['CRDT', 'DBIT'].includes(transaction.credit_debit_indicator) &&
  isText(transaction.status, 32) &&
  ['booking_date', 'value_date', 'transaction_date'].every(
    (key) => transaction[key] === undefined || isDate(transaction[key]),
  ) &&
  (transaction.entry_reference === undefined ||
    transaction.entry_reference === null ||
    isText(transaction.entry_reference, 1024)) &&
  (transaction.transaction_id === undefined ||
    transaction.transaction_id === null ||
    isText(transaction.transaction_id, 1024)) &&
  (transaction.remittance_information === undefined ||
    (Array.isArray(transaction.remittance_information) &&
      transaction.remittance_information.every((line) =>
        isText(line, 2048),
      )));

export const validateTransactionsResponse = (value) =>
  isRecord(value) &&
  Array.isArray(value.transactions) &&
  value.transactions.every(validateTransaction) &&
  (value.continuation_key === undefined ||
    value.continuation_key === null ||
    isText(value.continuation_key, 4096));

export const isRecordValue = isRecord;
