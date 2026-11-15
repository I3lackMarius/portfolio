import { createEnableBankingJwt } from './jwt.js';
import {
  isRecordValue,
  validateAccountDetailsResponse,
  validateApplicationResponse,
  validateAspspResponse,
  validateAuthorizationResponse,
  validateAuthorizedSessionResponse,
  validateBalancesResponse,
  validateSessionResponse,
  validateTransactionsResponse,
} from './contracts.js';
import { requireEnableBankingConfiguration } from './configuration.js';

const API_ORIGIN = 'https://api.enablebanking.com';
const READ_RETRYABLE_STATUSES = new Set([408, 500, 502, 503, 504]);
const PSU_HEADER_NAMES = new Map([
  ['psu-ip-address', 'Psu-Ip-Address'],
  ['psu-user-agent', 'Psu-User-Agent'],
  ['psu-referer', 'Psu-Referer'],
  ['psu-accept', 'Psu-Accept'],
  ['psu-accept-charset', 'Psu-Accept-Charset'],
  ['psu-accept-encoding', 'Psu-Accept-Encoding'],
  ['psu-accept-language', 'Psu-Accept-Language'],
  ['psu-geo-location', 'Psu-Geo-Location'],
]);

export class EnableBankingProviderError extends Error {
  constructor({ code, statusCode, retryAfterSeconds, cause } = {}) {
    super(code ?? 'ENABLE_BANKING_UPSTREAM_FAILED', { cause });
    this.name = 'EnableBankingProviderError';
    this.code = code ?? 'ENABLE_BANKING_UPSTREAM_FAILED';
    this.statusCode = statusCode;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

const validatePsuHeaders = (headers, requiredHeaders = []) => {
  if (
    !Array.isArray(requiredHeaders) ||
    new Set(requiredHeaders).size !== requiredHeaders.length ||
    requiredHeaders.some(
      (name) =>
        typeof name !== 'string' ||
        !PSU_HEADER_NAMES.has(name.toLowerCase()),
    )
  ) {
    throw new TypeError('Invalid required PSU header set.');
  }
  if (headers === undefined) {
    if (requiredHeaders.length > 0) {
      throw new TypeError('All required PSU headers must be provided.');
    }
    return {};
  }
  if (!isRecordValue(headers)) {
    throw new TypeError('PSU headers must be an object.');
  }
  const normalized = new Map();
  for (const [name, value] of Object.entries(headers)) {
    const lowerName = name.toLowerCase();
    const canonicalName = PSU_HEADER_NAMES.get(lowerName);
    if (
      !canonicalName ||
      typeof value !== 'string' ||
      value.length === 0 ||
      value.length > 2048 ||
      /[\r\n]/.test(value) ||
      (lowerName === 'psu-geo-location' &&
        !/^-?\d{1,2}\.\d{1,6},-?\d{1,3}\.\d{1,6}$/.test(value))
    ) {
      throw new TypeError('Invalid PSU header set.');
    }
    normalized.set(lowerName, [canonicalName, value]);
  }
  const suppliedRequired = requiredHeaders.filter((name) =>
    normalized.has(name.toLowerCase()),
  );
  if (
    suppliedRequired.length !== requiredHeaders.length
  ) {
    throw new TypeError('All required PSU headers must be provided together.');
  }
  return Object.fromEntries([...normalized.values()]);
};

const parseRetryAfter = (value, now) => {
  if (typeof value !== 'string') return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(Math.ceil(seconds), 3600);
  }
  const date = Date.parse(value);
  if (!Number.isFinite(date)) return undefined;
  return Math.min(Math.max(Math.ceil((date - now()) / 1000), 0), 3600);
};

const isValidDate = (value) =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(`${value}T00:00:00.000Z`)) &&
  new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;

const validatePathId = (value, { uuid = false } = {}) => {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > 256 ||
    /[\r\n/]/.test(value) ||
    (uuid &&
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value))
  ) {
    throw new TypeError('Invalid provider resource identifier.');
  }
  return encodeURIComponent(value);
};

const validateAuthRequest = (value) => {
  const allowed = new Set([
    'access',
    'aspsp',
    'state',
    'redirect_url',
    'psu_type',
    'auth_method',
    'language',
  ]);
  if (
    !isRecordValue(value) ||
    Object.keys(value).some((key) => !allowed.has(key)) ||
    !isRecordValue(value.access) ||
    !isRecordValue(value.aspsp) ||
    typeof value.aspsp.name !== 'string' ||
    !/^[A-Z]{2}$/.test(value.aspsp.country) ||
    typeof value.state !== 'string' ||
    !/^[A-Za-z0-9_-]{20,200}$/.test(value.state) ||
    typeof value.redirect_url !== 'string' ||
    !['personal', 'business'].includes(value.psu_type)
  ) {
    throw new TypeError('Invalid Enable Banking authorization request.');
  }
};

export const createEnableBankingClient = ({
  configuration = requireEnableBankingConfiguration,
  fetchImpl = globalThis.fetch,
  now = () => Date.now(),
  sleep = (milliseconds) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds)),
  timeoutMs = 10_000,
  maxReadAttempts = 3,
} = {}) => {
  if (typeof fetchImpl !== 'function') {
    throw new TypeError('A Fetch-compatible transport is required.');
  }

  const request = async (
    method,
    path,
    {
      body,
      query,
      signal: callerSignal,
      psuHeaders,
      requiredPsuHeaders,
      validate,
      idempotentRead = false,
    } = {},
  ) => {
    const config = await configuration();
    const url = new URL(path, API_ORIGIN);
    if (url.origin !== API_ORIGIN) {
      throw new TypeError('Enable Banking requests must use the fixed API host.');
    }
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined && value !== null) {
        url.searchParams.set(key, String(value));
      }
    }

    const jwt = createEnableBankingJwt({
      applicationId: config.applicationId,
      privateKey: config.privateKey,
      now,
    });
    const headers = {
      Accept: 'application/json',
      Authorization: `Bearer ${jwt}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...validatePsuHeaders(psuHeaders, requiredPsuHeaders),
    };
    const attempts = idempotentRead ? maxReadAttempts : 1;
    let lastError;

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      const timeoutSignal = AbortSignal.timeout(timeoutMs);
      const signal = callerSignal
        ? AbortSignal.any([callerSignal, timeoutSignal])
        : timeoutSignal;
      let response;
      try {
        response = await fetchImpl(url, {
          method,
          headers,
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          redirect: 'manual',
          signal,
        });
      } catch (cause) {
        if (callerSignal?.aborted) {
          throw new EnableBankingProviderError({
            code: 'ENABLE_BANKING_REQUEST_ABORTED',
            cause,
          });
        }
        lastError = new EnableBankingProviderError({
          code: timeoutSignal.aborted
            ? 'ENABLE_BANKING_REQUEST_TIMEOUT'
            : 'ENABLE_BANKING_TRANSPORT_FAILED',
          statusCode: timeoutSignal.aborted ? 504 : undefined,
          cause,
        });
        if (idempotentRead && attempt < attempts) {
          await sleep(100 * 2 ** (attempt - 1));
          continue;
        }
        throw lastError;
      }

      if (response.status >= 300 && response.status < 400) {
        throw new EnableBankingProviderError({
          code: 'ENABLE_BANKING_REDIRECT_REJECTED',
          statusCode: response.status,
        });
      }
      if (!response.ok) {
        const code = `ENABLE_BANKING_HTTP_${response.status}`;
        const retryAfterSeconds =
          response.status === 429
            ? parseRetryAfter(response.headers.get('retry-after'), now)
            : undefined;
        const retryable =
          READ_RETRYABLE_STATUSES.has(response.status) ||
          response.status === 429;
        const retryDelayMs =
          retryAfterSeconds === undefined
            ? 100 * 2 ** (attempt - 1)
            : retryAfterSeconds * 1000;
        if (
          idempotentRead &&
          retryable &&
          attempt < attempts &&
          retryDelayMs <= 2000
        ) {
          await sleep(retryDelayMs);
          continue;
        }
        throw new EnableBankingProviderError({
          code,
          statusCode: response.status,
          ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
        });
      }

      const contentType = response.headers.get('content-type') ?? '';
      if (!contentType.toLowerCase().includes('application/json')) {
        throw new EnableBankingProviderError({
          code: 'ENABLE_BANKING_RESPONSE_INVALID',
          statusCode: response.status,
        });
      }
      let result;
      try {
        result = await response.json();
      } catch (cause) {
        throw new EnableBankingProviderError({
          code: 'ENABLE_BANKING_RESPONSE_INVALID',
          statusCode: response.status,
          cause,
        });
      }
      if (!validate(result)) {
        throw new EnableBankingProviderError({
          code: 'ENABLE_BANKING_RESPONSE_INVALID',
          statusCode: response.status,
        });
      }
      return result;
    }
    throw (
      lastError ??
      new EnableBankingProviderError({
        code: 'ENABLE_BANKING_TRANSPORT_FAILED',
      })
    );
  };

  return Object.freeze({
    getApplication({ signal } = {}) {
      return request('GET', '/application', {
        signal,
        validate: validateApplicationResponse,
        idempotentRead: true,
      });
    },

    listAspsps({ country, psuType, signal } = {}) {
      if (country !== undefined && !/^[A-Z]{2}$/.test(country)) {
        throw new TypeError('Country must be a two-letter ISO country code.');
      }
      if (
        psuType !== undefined &&
        !['personal', 'business'].includes(psuType)
      ) {
        throw new TypeError('Invalid PSU type.');
      }
      return request('GET', '/aspsps', {
        query: { country, psu_type: psuType, service: 'AIS' },
        signal,
        validate: validateAspspResponse,
        idempotentRead: true,
      });
    },

    startAuthorization(body, { signal } = {}) {
      validateAuthRequest(body);
      return request('POST', '/auth', {
        body,
        signal,
        validate: validateAuthorizationResponse,
      });
    },

    authorizeSession(code, { signal } = {}) {
      if (typeof code !== 'string' || code.length < 1 || code.length > 4096) {
        throw new TypeError('Invalid authorization code.');
      }
      return request('POST', '/sessions', {
        body: { code },
        signal,
        validate: validateAuthorizedSessionResponse,
      });
    },

    getSession(sessionId, { signal } = {}) {
      return request(
        'GET',
        `/sessions/${validatePathId(sessionId, { uuid: true })}`,
        { signal, validate: validateSessionResponse, idempotentRead: true },
      );
    },

    deleteSession(
      sessionId,
      { psuHeaders, requiredPsuHeaders, signal } = {},
    ) {
      return request(
        'DELETE',
        `/sessions/${validatePathId(sessionId, { uuid: true })}`,
        {
          psuHeaders,
          requiredPsuHeaders,
          signal,
          validate: (value) =>
            isRecordValue(value) && typeof value.message === 'string',
        },
      );
    },

    getAccountDetails(
      accountId,
      { psuHeaders, requiredPsuHeaders, signal } = {},
    ) {
      return request(
        'GET',
        `/accounts/${validatePathId(accountId, { uuid: true })}/details`,
        {
          psuHeaders,
          requiredPsuHeaders,
          signal,
          validate: validateAccountDetailsResponse,
          idempotentRead: true,
        },
      );
    },

    getAccountBalances(
      accountId,
      { psuHeaders, requiredPsuHeaders, signal } = {},
    ) {
      return request(
        'GET',
        `/accounts/${validatePathId(accountId, { uuid: true })}/balances`,
        {
          psuHeaders,
          requiredPsuHeaders,
          signal,
          validate: validateBalancesResponse,
          idempotentRead: true,
        },
      );
    },

    getAccountTransactions(
      accountId,
      {
        dateFrom,
        dateTo,
        continuationKey,
        transactionStatus,
        strategy,
        psuHeaders,
        requiredPsuHeaders,
        signal,
      } = {},
    ) {
      if (
        (dateFrom !== undefined && !isValidDate(dateFrom)) ||
        (dateTo !== undefined && !isValidDate(dateTo)) ||
        (dateFrom && dateTo && dateFrom > dateTo) ||
        (continuationKey !== undefined &&
          (typeof continuationKey !== 'string' ||
            continuationKey.length > 4096)) ||
        (transactionStatus !== undefined &&
          !['BOOK', 'PDNG'].includes(transactionStatus)) ||
        (strategy !== undefined && !['default', 'longest'].includes(strategy))
      ) {
        throw new TypeError('Invalid transaction query.');
      }
      return request(
        'GET',
        `/accounts/${validatePathId(accountId, { uuid: true })}/transactions`,
        {
          query: {
            date_from: dateFrom,
            date_to: dateTo,
            continuation_key: continuationKey,
            transaction_status: transactionStatus,
            strategy,
          },
          psuHeaders,
          requiredPsuHeaders,
          signal,
          validate: validateTransactionsResponse,
          idempotentRead: true,
        },
      );
    },
  });
};

export const enableBankingClient = createEnableBankingClient();
