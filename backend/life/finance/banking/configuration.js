import { Buffer } from 'node:buffer';
import { createPrivateKey } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import process from 'node:process';

const ENVIRONMENTS = new Set(['SANDBOX', 'PRODUCTION']);

const parseDataKeys = (raw) => {
  if (typeof raw !== 'string' || raw.length === 0) return null;

  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;

  const keys = new Map();
  for (const [version, encoded] of Object.entries(value)) {
    if (
      !/^[a-zA-Z0-9_-]{1,32}$/.test(version) ||
      typeof encoded !== 'string' ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
        encoded,
      )
    ) {
      return null;
    }
    const key = Buffer.from(encoded, 'base64');
    if (key.length !== 32) return null;
    keys.set(version, key);
  }
  return keys.size > 0 ? keys : null;
};

const normalisePem = (value) =>
  typeof value === 'string'
    ? value.replace(/\\n/g, '\n').trim()
    : '';

const resolvePrivateKey = async (env, readFileImpl) => {
  const inlineKey = normalisePem(env.ENABLE_BANKING_PRIVATE_KEY);
  const keyPath =
    typeof env.ENABLE_BANKING_PRIVATE_KEY_PATH === 'string'
      ? env.ENABLE_BANKING_PRIVATE_KEY_PATH.trim()
      : '';
  if (inlineKey && keyPath) return null;
  if (inlineKey) return inlineKey;
  if (!keyPath) return null;
  try {
    return normalisePem(await readFileImpl(keyPath, 'utf8'));
  } catch {
    return null;
  }
};

export const loadEnableBankingConfiguration = async ({
  env = process.env,
  readFileImpl = readFile,
} = {}) => {
  const enabled = env.ENABLE_BANKING_ENABLED === 'true';
  if (!enabled) {
    return {
      enabled: false,
      configured: false,
      reason:
        env.ENABLE_BANKING_ENABLED === undefined ||
        env.ENABLE_BANKING_ENABLED === 'false'
          ? 'disabled'
          : 'invalid_configuration',
    };
  }

  const environment = env.ENABLE_BANKING_ENVIRONMENT;
  const applicationId = env.ENABLE_BANKING_APP_ID?.trim();
  const redirectUrl = env.ENABLE_BANKING_REDIRECT_URL?.trim();
  const activeDataKeyVersion =
    env.ENABLE_BANKING_ACTIVE_DATA_KEY_VERSION?.trim();
  const dataKeys = parseDataKeys(env.ENABLE_BANKING_DATA_ENCRYPTION_KEYS);
  const pem = await resolvePrivateKey(env, readFileImpl);

  let privateKey;
  try {
    if (pem) {
      privateKey = createPrivateKey(pem);
      if (
        privateKey.asymmetricKeyType !== 'rsa' ||
        (privateKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048
      ) {
        privateKey = undefined;
      }
    }
  } catch {
    privateKey = undefined;
  }

  let parsedRedirect;
  try {
    parsedRedirect = new URL(redirectUrl);
  } catch {
    parsedRedirect = undefined;
  }
  const validRedirect =
    parsedRedirect &&
    ['https:', 'http:'].includes(parsedRedirect.protocol) &&
    (parsedRedirect.protocol === 'https:' ||
      ['localhost', '127.0.0.1'].includes(parsedRedirect.hostname)) &&
    !parsedRedirect.username &&
    !parsedRedirect.password &&
    !parsedRedirect.hash;

  const ready =
    typeof applicationId === 'string' &&
    applicationId.length > 0 &&
    ENVIRONMENTS.has(environment) &&
    Boolean(privateKey) &&
    Boolean(validRedirect) &&
    Boolean(dataKeys) &&
    dataKeys.has(activeDataKeyVersion);

  if (!ready) {
    return {
      enabled: true,
      configured: false,
      reason: 'invalid_configuration',
    };
  }

  return {
    enabled: true,
    configured: true,
    applicationId,
    environment,
    redirectUrl: parsedRedirect.href,
    privateKey,
    dataKeys,
    activeDataKeyVersion,
  };
};

export const getEnableBankingAvailability = async (options) => {
  const config = await loadEnableBankingConfiguration(options);
  return {
    enabled: config.enabled,
    configured: config.configured,
    ...(config.configured
      ? { environment: config.environment, provider: 'enable_banking' }
      : { reason: config.reason }),
  };
};

export const requireEnableBankingConfiguration = async (options) => {
  const config = await loadEnableBankingConfiguration(options);
  if (!config.enabled) {
    const error = new Error('ENABLE_BANKING_DISABLED');
    error.statusCode = 503;
    error.code = 'ENABLE_BANKING_DISABLED';
    throw error;
  }
  if (!config.configured) {
    const error = new Error('ENABLE_BANKING_NOT_CONFIGURED');
    error.statusCode = 503;
    error.code = 'ENABLE_BANKING_NOT_CONFIGURED';
    throw error;
  }
  return config;
};
