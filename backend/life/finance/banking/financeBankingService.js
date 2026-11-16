import { createHash, randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import process from 'node:process';
import { financeError, requireOwner } from '../financeErrors.js';
import { entitlementService as defaultEntitlementService } from '../../core/entitlementService.js';
import { membershipService as defaultMembershipService } from '../../core/membershipService.js';
import { runFinanceTransaction } from '../services/transactionRunner.js';
import { financeAuditRepository } from '../repositories/financeAuditRepository.js';
import { financeInvestmentRepository } from '../repositories/financeInvestmentRepository.js';
import { EnableBankingProviderError, enableBankingClient } from './providerClient.js';
import {
  getEnableBankingAvailability,
  loadEnableBankingConfiguration,
} from './configuration.js';
import {
  decryptProviderReference,
  digestProviderIdentity,
  digestProviderIdentityWithKeyring,
  encryptProviderReference,
} from './cryptography.js';
import { financeBankingRepository as defaultRepository } from './bankingRepository.js';

const STATE_TTL_MS = 10 * 60 * 1000;
const DEFAULT_CONSENT_SECONDS = 90 * 24 * 60 * 60;
const MAX_CONSENT_SECONDS = 180 * 24 * 60 * 60;
const PROVIDER = 'enable_banking';
const AUTHORIZED_PROVIDER_STATUS = 'AUTHORIZED';

const ensureReadyConfiguration = async (configurationLoader) => {
  const config = await configurationLoader();
  if (!config.enabled) {
    throw financeError(503, 'ENABLE_BANKING_DISABLED');
  }
  if (!config.configured) {
    throw financeError(503, 'ENABLE_BANKING_NOT_CONFIGURED');
  }
  return config;
};

const mapProviderError = (error) => {
  if (!(error instanceof EnableBankingProviderError)) return error;
  if (error.code === 'ENABLE_BANKING_REQUEST_TIMEOUT') {
    return financeError(504, 'ENABLE_BANKING_UPSTREAM_TIMEOUT');
  }
  if (error.statusCode === 429) {
    return financeError(503, 'ENABLE_BANKING_RATE_LIMITED', {
      ...(error.retryAfterSeconds === undefined
        ? {}
        : { retryAfterSeconds: error.retryAfterSeconds }),
    });
  }
  if (error.statusCode === 401 || error.statusCode === 403) {
    return financeError(502, 'ENABLE_BANKING_APPLICATION_REJECTED');
  }
  return financeError(502, 'ENABLE_BANKING_UPSTREAM_FAILED', {
    ...(error.statusCode ? { providerStatus: error.statusCode } : {}),
  });
};

const sanitizedProviderErrorCode = (error) =>
  error instanceof EnableBankingProviderError &&
  /^ENABLE_BANKING_[A-Z0-9_]{1,80}$/.test(error.code)
    ? error.code
    : 'ENABLE_BANKING_UPSTREAM_FAILED';

const requireText = (value, { max = 256 } = {}) => {
  if (
    typeof value !== 'string' ||
    value.trim().length === 0 ||
    value.length > max
  ) {
    throw financeError(400, 'ENABLE_BANKING_REQUEST_INVALID');
  }
  return value.trim();
};

const requireCountry = (value) => {
  if (typeof value !== 'string' || !/^[A-Z]{2}$/.test(value)) {
    throw financeError(400, 'ENABLE_BANKING_REQUEST_INVALID');
  }
  return value;
};

const requireConnectionId = (value) => {
  if (!mongoose.isValidObjectId(value)) {
    throw financeError(400, 'ENABLE_BANKING_REQUEST_INVALID');
  }
  return new mongoose.Types.ObjectId(value);
};

const requireCallbackValue = (value, maxLength) => {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > maxLength
  ) {
    throw financeError(400, 'ENABLE_BANKING_CALLBACK_INVALID');
  }
  return value;
};

const validUntilDate = (value) => {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw financeError(502, 'ENABLE_BANKING_RESPONSE_INVALID');
  }
  return date;
};

const serializeConnection = (connection, accountCount = 0) => ({
  id: String(connection._id),
  provider: connection.provider,
  environment: connection.environment,
  aspsp: {
    name: connection.aspspName,
    country: connection.aspspCountry,
  },
  psuType: connection.psuType,
  status: connection.status,
  authorizedAt: connection.authorizedAt,
  consentExpiresAt: connection.consentExpiresAt,
  ...(connection.revokedAt ? { revokedAt: connection.revokedAt } : {}),
  ...(connection.closedAt ? { closedAt: connection.closedAt } : {}),
  ...(connection.renewedFromConnectionId
    ? { renewedFromConnectionId: String(connection.renewedFromConnectionId) }
    : {}),
  ...(connection.lastErrorCode
    ? { lastErrorCode: connection.lastErrorCode }
    : {}),
  accountCount,
  createdAt: connection.createdAt,
  updatedAt: connection.updatedAt,
});

const serializeAccountLink = (accountLink) => ({
  id: String(accountLink._id),
  ...(accountLink.financeAccountId
    ? { financeAccountId: String(accountLink.financeAccountId) }
    : {}),
  currency: accountLink.currency,
  ...(accountLink.cashAccountType
    ? { cashAccountType: accountLink.cashAccountType }
    : {}),
  status: accountLink.status,
  createdAt: accountLink.createdAt,
  updatedAt: accountLink.updatedAt,
});

const identityValues = (account) => {
  const values = [
    account.identification_hash,
    ...(Array.isArray(account.identification_hashes)
      ? account.identification_hashes
      : []),
  ].filter(
    (value, index, list) =>
      typeof value === 'string' &&
      value.length > 0 &&
      value.length <= 4096 &&
      list.indexOf(value) === index,
  );
  return values.slice(0, 16);
};

const uniqueDigests = (digests) => {
  const seen = new Set();
  return digests.filter(({ keyVersion, digest }) => {
    const key = `${keyVersion}:${digest}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

export const createFinanceBankingService = ({
  configurationLoader = loadEnableBankingConfiguration,
  availabilityLoader = getEnableBankingAvailability,
  client = enableBankingClient,
  repository = defaultRepository,
  membershipService = defaultMembershipService,
  entitlementService = defaultEntitlementService,
  runTransaction = runFinanceTransaction,
  now = () => new Date(),
} = {}) => {
  const requireCurrentOwnerAccess = async (userId, tenantId) => {
    const context =
      await membershipService.resolveActiveMembershipAndTenant(
        userId,
        tenantId,
      );
    if (!context) throw financeError(403, 'TENANT_ACCESS_DENIED');
    const access = await entitlementService.resolveEntitlementAccess(
      userId,
      tenantId,
      'finance',
    );
    if (!access.allowed) throw financeError(403, 'MODULE_ACCESS_DENIED');
    requireOwner(context.membership.role);
    return context;
  };

  const markAuthorizationFailed = (authorization, code) =>
    repository.updateAuthorization({
      id: authorization._id,
      tenantId: authorization.tenantId,
      status: 'failed',
      failureCode: code,
      now: now(),
    });

  const storeUnrevokedSessionForCleanup = async ({
    config,
    providerSession,
    authorization,
    authorizedAt,
    consentExpiresAt,
    userId,
    error,
  }) => {
    const sessionId = providerSession?.session_id;
    if (!sessionId) return false;
    try {
      await client.deleteSession(sessionId);
      return true;
    } catch (cleanupError) {
      if (cleanupError instanceof EnableBankingProviderError) {
        if (cleanupError.statusCode === 404) return true;
      } else {
        throw cleanupError;
      }
    }

    await repository.createConnection({
      tenantId: authorization.tenantId,
      provider: PROVIDER,
      environment: config.environment,
      aspspName: authorization.aspspName,
      aspspCountry: authorization.aspspCountry,
      psuType: authorization.psuType,
      status: 'revocation_pending',
      providerSession: encryptProviderReference(sessionId, config),
      providerSessionDigest: digestProviderIdentity(sessionId, config).digest,
      authorizedAt,
      consentExpiresAt,
      createdBy: userId,
      lastErrorCode: sanitizedProviderErrorCode(error),
    });
    return false;
  };

  const markFailureAndCleanup = async ({
    authorization,
    config,
    providerSession,
    session,
    error,
    userId,
  }) => {
    const authorizedAt = now();
    const consentExpiresAt = session?.access?.valid_until
      ? validUntilDate(session.access.valid_until)
      : authorization.requestedValidUntil;
    if (providerSession) {
      await storeUnrevokedSessionForCleanup({
        config,
        providerSession,
        authorization,
        authorizedAt,
        consentExpiresAt,
        userId,
        error,
      });
    }
    await markAuthorizationFailed(
      authorization,
      sanitizedProviderErrorCode(error),
    );
  };

  const createAccountLinkRecords = async ({
    accounts,
    authorizedAccountUids,
    config,
    connection,
    tenantId,
    session,
  }) => {
    const savedLinks = [];
    for (const account of accounts) {
      if (
        !account.uid ||
        !authorizedAccountUids.has(account.uid) ||
        !/^[A-Z]{3}$/.test(account.currency)
      ) {
        continue;
      }
      const hashes = identityValues(account);
      const identityDigests = uniqueDigests(
        hashes.flatMap((hash) =>
          digestProviderIdentityWithKeyring(hash, config),
        ),
      );
      const primaryIdentityDigests = account.identification_hash
        ? digestProviderIdentityWithKeyring(
            account.identification_hash,
            config,
          )
        : [];
      let financeAccountId;
      let priorMapping;
      if (
        primaryIdentityDigests.length > 0 &&
        account.currency !== 'XXX'
      ) {
        const prior = await repository.findPriorAccountLinksByIdentityDigests({
          tenantId,
          provider: PROVIDER,
          digests: primaryIdentityDigests.map(({ digest }) => digest),
          excludeConnectionId: connection._id,
          session,
        });
        priorMapping = prior[0];
        const accountIds = [
          ...new Set(
            prior
              .map((link) => link.financeAccountId && String(link.financeAccountId))
              .filter(Boolean),
          ),
        ];
        if (accountIds.length === 1) {
          const candidate =
            await repository.findFinanceAccountByTenantAndId(
              tenantId,
              accountIds[0],
              { session },
            );
          if (
            candidate?.status === 'active' &&
            candidate.currency === account.currency
          ) {
            const existing = await repository.findLinkedAccountLinkByTenantAndFinanceAccount({
              tenantId,
              financeAccountId: candidate._id,
              excludeConnectionId: connection._id,
              session,
            });
            if (!existing) financeAccountId = candidate._id;
          }
        }
      }
      const uidDigest = digestProviderIdentity(account.uid, config);
      const saved = await repository.createAccountLink(
        {
          tenantId,
          provider: PROVIDER,
          connectionId: connection._id,
          ...(financeAccountId
            ? {
                financeAccountId,
                status:
                  priorMapping?.status === 'excluded' ? 'excluded' : 'linked',
              }
            : {
                status:
                  priorMapping?.status === 'excluded' ? 'excluded' : 'unlinked',
              }),
          providerAccountUid: encryptProviderReference(account.uid, config),
          providerAccountUidDigest: uidDigest.digest,
          primaryIdentityDigests,
          identityDigests,
          currency: account.currency,
          cashAccountType: account.cash_account_type,
        },
        session,
      );
      savedLinks.push(saved);
    }
    return savedLinks;
  };

  const cleanupSupersededConnection = async (connection, config) => {
    let status = 'revoked';
    let lastErrorCode;
    try {
      const sessionId = decryptProviderReference(
        connection.providerSession,
        config,
      );
      await client.deleteSession(sessionId);
    } catch (error) {
      if (
        error instanceof EnableBankingProviderError &&
        error.statusCode === 404
      ) {
        status = 'revoked';
      } else if (error instanceof EnableBankingProviderError) {
        status = 'revocation_pending';
        lastErrorCode = sanitizedProviderErrorCode(error);
      } else {
        throw error;
      }
    }
    await repository.updateConnection({
      id: connection._id,
      tenantId: connection.tenantId,
      changes: {
        status,
        ...(status === 'revoked' ? { revokedAt: now() } : {}),
        ...(lastErrorCode ? { lastErrorCode } : { lastErrorCode: undefined }),
      },
    });
  };

  const updateConnectionConsentState = (
    tenantId,
    connectionId,
    changes,
  ) =>
    runTransaction(async (session) => {
      const updated = await repository.updateConnection(
        { id: connectionId, tenantId, changes },
        session,
      );
      if (['expired', 'revoked'].includes(changes.status)) {
        await repository.updateAccountLinksByTenantAndConnection(
          { tenantId, connectionId, status: 'revoked' },
          session,
        );
      }
      return updated;
    });

  const configuration = async () =>
    availabilityLoader({ env: process.env });

  const listAspsps = async (req) => {
    const { env } = process;
    const config = await ensureReadyConfiguration(() =>
      configurationLoader({ env }),
    );
    const country =
      req.query?.country === undefined
        ? undefined
        : requireCountry(req.query.country);
    const psuType =
      req.query?.psuType === undefined
        ? undefined
        : req.query.psuType;
    if (
      psuType !== undefined &&
      !['personal', 'business'].includes(psuType)
    ) {
      throw financeError(400, 'ENABLE_BANKING_REQUEST_INVALID');
    }
    try {
      const result = await client.listAspsps({ country, psuType });
      return {
        environment: config.environment,
        aspsps: result.aspsps.map((item) => ({
          name: item.name,
          country: item.country,
          psuTypes: item.psu_types,
          authMethods: item.auth_methods,
          maximumConsentValidity: item.maximum_consent_validity,
          beta: item.beta,
          ...(item.required_psu_headers
            ? { requiredPsuHeaders: item.required_psu_headers }
            : {}),
          ...(item.sandbox ? { sandbox: item.sandbox } : {}),
          ...(typeof item.logo === 'string' &&
          (() => {
            try {
              const logo = new URL(item.logo);
              return (
                logo.protocol === 'https:' &&
                (logo.hostname === 'enablebanking.com' ||
                  logo.hostname.endsWith('.enablebanking.com'))
              );
            } catch {
              return false;
            }
          })()
            ? { logo: item.logo }
            : {}),
        })),
      };
    } catch (error) {
      throw mapProviderError(error);
    }
  };

  const startAuthorization = async (req) => {
    const tenantId = req.life.tenant._id;
    const userId = req.user._id;
    requireOwner(req.life.membership.role);
    const body = req.body;
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).some(
        (key) =>
          ![
            'aspspName',
            'country',
            'psuType',
            'consentValiditySeconds',
            'authMethod',
            'renewalConnectionId',
          ].includes(key),
      )
    ) {
      throw financeError(400, 'ENABLE_BANKING_REQUEST_INVALID');
    }

    const config = await ensureReadyConfiguration(() =>
      configurationLoader({ env: process.env }),
    );
    const aspspName = requireText(body.aspspName);
    const country = requireCountry(body.country);
    const psuType = body.psuType;
    if (!['personal', 'business'].includes(psuType)) {
      throw financeError(400, 'ENABLE_BANKING_REQUEST_INVALID');
    }

    let renewalConnection;
    const renewalConnectionId = body.renewalConnectionId
      ? requireConnectionId(body.renewalConnectionId)
      : undefined;
    if (renewalConnectionId) {
      renewalConnection = await repository.findConnectionByTenantAndId(
        tenantId,
        renewalConnectionId,
      );
      if (
        !renewalConnection ||
        renewalConnection.provider !== PROVIDER ||
        renewalConnection.aspspName !== aspspName ||
        renewalConnection.aspspCountry !== country
      ) {
        throw financeError(404, 'ENABLE_BANKING_CONNECTION_NOT_FOUND');
      }
    }

    let application;
    let aspsp;
    try {
      [application] = await Promise.all([
        client.getApplication(),
        client.listAspsps({ country, psuType }).then(({ aspsps }) => {
          aspsp = aspsps.find(
            (item) =>
              item.name === aspspName &&
              item.country === country &&
              item.psu_types.includes(psuType),
          );
        }),
      ]);
    } catch (error) {
      throw mapProviderError(error);
    }
    if (
      !application.active ||
      application.environment !== config.environment ||
      !application.services.includes('AIS') ||
      !application.redirect_urls.includes(config.redirectUrl)
    ) {
      throw financeError(503, 'ENABLE_BANKING_APPLICATION_NOT_READY');
    }
    if (!aspsp || aspsp.maximum_consent_validity < 1) {
      throw financeError(400, 'ENABLE_BANKING_ASPSP_UNAVAILABLE');
    }

    const requestedSeconds =
      body.consentValiditySeconds === undefined
        ? Math.min(DEFAULT_CONSENT_SECONDS, aspsp.maximum_consent_validity)
        : body.consentValiditySeconds;
    if (
      !Number.isSafeInteger(requestedSeconds) ||
      requestedSeconds < 60 ||
      requestedSeconds > MAX_CONSENT_SECONDS ||
      requestedSeconds > aspsp.maximum_consent_validity
    ) {
      throw financeError(400, 'ENABLE_BANKING_CONSENT_DURATION_INVALID');
    }

    const authMethod =
      body.authMethod === undefined
        ? undefined
        : requireText(body.authMethod, { max: 128 });
    if (
      authMethod &&
      !aspsp.auth_methods.some(
        (method) =>
          method.name === authMethod &&
          method.psu_type === psuType &&
          method.hidden_method !== true,
      )
    ) {
      throw financeError(400, 'ENABLE_BANKING_AUTH_METHOD_INVALID');
    }

    const requestedValidUntil = new Date(
      now().getTime() + requestedSeconds * 1000,
    );
    const state = randomBytes(32).toString('base64url');
    const authorization = await repository.createAuthorization({
      tenantId,
      userId,
      provider: PROVIDER,
      environment: config.environment,
      aspspName,
      aspspCountry: country,
      psuType,
      stateHash: createHash('sha256').update(state).digest('hex'),
      ...(renewalConnection
        ? { renewalConnectionId: renewalConnection._id }
        : {}),
      requestedValidUntil,
      status: 'pending',
      expiresAt: new Date(now().getTime() + STATE_TTL_MS),
    });

    try {
      const result = await client.startAuthorization({
        access: {
          balances: true,
          transactions: true,
          transactions_extended_history: false,
          valid_until: requestedValidUntil.toISOString(),
        },
        aspsp: { name: aspsp.name, country: aspsp.country },
        state,
        redirect_url: config.redirectUrl,
        psu_type: psuType,
        ...(authMethod ? { auth_method: authMethod } : {}),
      });
      return {
        authorizationUrl: result.url,
        expiresAt: authorization.expiresAt,
      };
    } catch (error) {
      await repository.updateAuthorization({
        id: authorization._id,
        tenantId,
        status: 'failed',
        failureCode: sanitizedProviderErrorCode(error),
        now: now(),
      });
      throw mapProviderError(error);
    }
  };

  const callback = async (req) => {
    const callbackInput =
      req.method === 'POST' ? req.body : req.query;
    if (
      !callbackInput ||
      typeof callbackInput !== 'object' ||
      Array.isArray(callbackInput) ||
      Object.keys(callbackInput).some(
        (key) => !['state', 'code', 'error'].includes(key),
      )
    ) {
      throw financeError(400, 'ENABLE_BANKING_CALLBACK_INVALID');
    }
    const state = requireCallbackValue(callbackInput.state, 200);
    if (!/^[A-Za-z0-9_-]{20,200}$/.test(state)) {
      throw financeError(400, 'ENABLE_BANKING_CALLBACK_INVALID');
    }
    const code = callbackInput.code;
    const providerError = callbackInput.error;
    if (
      (code !== undefined &&
        (typeof code !== 'string' || code.length === 0 || code.length > 4096)) ||
      (providerError !== undefined &&
        (typeof providerError !== 'string' ||
          providerError.length === 0 ||
          providerError.length > 128)) ||
      (code !== undefined && providerError !== undefined)
    ) {
      throw financeError(400, 'ENABLE_BANKING_CALLBACK_INVALID');
    }

    const stateHash = createHash('sha256').update(state).digest('hex');
    const authorization =
      await repository.findAuthorizationByStateHash(stateHash);
    if (!authorization) {
      throw financeError(400, 'ENABLE_BANKING_STATE_INVALID');
    }
    if (String(authorization.userId) !== String(req.user?._id)) {
      throw financeError(403, 'ENABLE_BANKING_CALLBACK_USER_MISMATCH');
    }
    if (authorization.status !== 'pending') {
      throw financeError(409, 'ENABLE_BANKING_CALLBACK_ALREADY_HANDLED');
    }
    const currentTime = now();
    if (authorization.expiresAt.getTime() <= currentTime.getTime()) {
      await repository.updateAuthorization({
        id: authorization._id,
        tenantId: authorization.tenantId,
        status: 'expired',
        failureCode: 'ENABLE_BANKING_STATE_EXPIRED',
        now: currentTime,
      });
      throw financeError(410, 'ENABLE_BANKING_STATE_EXPIRED');
    }

    try {
      await requireCurrentOwnerAccess(req.user._id, authorization.tenantId);
    } catch (error) {
      await repository.updateAuthorization({
        id: authorization._id,
        tenantId: authorization.tenantId,
        status: 'failed',
        failureCode: 'ENABLE_BANKING_AUTHORIZATION_CONTEXT_REVOKED',
        now: currentTime,
      });
      throw error;
    }

    const claimed = await repository.claimAuthorization({
      id: authorization._id,
      tenantId: authorization.tenantId,
      userId: req.user._id,
      now: currentTime,
    });
    if (!claimed) {
      throw financeError(409, 'ENABLE_BANKING_CALLBACK_ALREADY_HANDLED');
    }
    if (providerError !== undefined) {
      await repository.updateAuthorization({
        id: claimed._id,
        tenantId: claimed.tenantId,
        status: 'cancelled',
        failureCode: 'ENABLE_BANKING_CONSENT_CANCELLED',
        now: now(),
      });
      return { status: 'cancelled' };
    }
    if (code === undefined) {
      await markAuthorizationFailed(
        claimed,
        'ENABLE_BANKING_CALLBACK_CODE_MISSING',
      );
      throw financeError(400, 'ENABLE_BANKING_CALLBACK_INVALID');
    }

    let config;
    try {
      config = await ensureReadyConfiguration(() =>
        configurationLoader({ env: process.env }),
      );
      if (config.environment !== claimed.environment) {
        throw financeError(503, 'ENABLE_BANKING_CONFIGURATION_CHANGED');
      }
    } catch (error) {
      await markAuthorizationFailed(
        claimed,
        'ENABLE_BANKING_CONFIGURATION_CHANGED',
      );
      throw error;
    }

    let providerSession;
    let session;
    try {
      providerSession = await client.authorizeSession(code);
      session = await client.getSession(providerSession.session_id);
    } catch (error) {
      await markFailureAndCleanup({
        authorization: claimed,
        config,
        providerSession,
        session,
        error,
        userId: req.user._id,
      });
      throw mapProviderError(error);
    }

    const consentExpiresAt = validUntilDate(session.access.valid_until);
    if (
      session.status !== AUTHORIZED_PROVIDER_STATUS ||
      consentExpiresAt.getTime() <= now().getTime() ||
      consentExpiresAt.getTime() > claimed.requestedValidUntil.getTime()
    ) {
      const error = financeError(502, 'ENABLE_BANKING_SESSION_NOT_AUTHORIZED');
      await markFailureAndCleanup({
        authorization: claimed,
        config,
        providerSession,
        session,
        error,
        userId: req.user._id,
      });
      throw error;
    }

    const authorizedAccountUids = new Set(session.accounts);
    const priorConnection = claimed.renewalConnectionId
      ? await repository.findConnectionByTenantAndId(
          claimed.tenantId,
          claimed.renewalConnectionId,
        )
      : undefined;
    if (
      claimed.renewalConnectionId &&
      (!priorConnection ||
        priorConnection.aspspName !== claimed.aspspName ||
        priorConnection.aspspCountry !== claimed.aspspCountry)
    ) {
      const error = financeError(409, 'ENABLE_BANKING_RENEWAL_TARGET_CHANGED');
      await markFailureAndCleanup({
        authorization: claimed,
        config,
        providerSession,
        session,
        error,
        userId: req.user._id,
      });
      throw error;
    }

    const authorizedAt = now();
    let connection;
    try {
      connection = await runTransaction(async (transactionSession) => {
        const created = await repository.createConnection(
          {
            tenantId: claimed.tenantId,
            provider: PROVIDER,
            environment: claimed.environment,
            aspspName: claimed.aspspName,
            aspspCountry: claimed.aspspCountry,
            psuType: claimed.psuType,
            status: 'authorized',
            providerSession: encryptProviderReference(
              providerSession.session_id,
              config,
            ),
            providerSessionDigest: digestProviderIdentity(
              providerSession.session_id,
              config,
            ).digest,
            authorizedAt,
            consentExpiresAt,
            ...(claimed.renewalConnectionId
              ? { renewedFromConnectionId: claimed.renewalConnectionId }
              : {}),
            createdBy: req.user._id,
          },
          transactionSession,
        );
        if (priorConnection) {
          await repository.updateConnection(
            {
              id: priorConnection._id,
              tenantId: claimed.tenantId,
              changes: {
                status: 'superseded',
                closedAt: authorizedAt,
                lastErrorCode: undefined,
              },
            },
            transactionSession,
          );
          await repository.updateAccountLinksByTenantAndConnection(
            {
              tenantId: claimed.tenantId,
              connectionId: priorConnection._id,
              status: 'superseded',
            },
            transactionSession,
          );
        }
        await createAccountLinkRecords({
          accounts: providerSession.accounts,
          authorizedAccountUids,
          config,
          connection: created,
          tenantId: claimed.tenantId,
          session: transactionSession,
        });
        const completed = await repository.completeAuthorization(
          {
            id: claimed._id,
            tenantId: claimed.tenantId,
            now: authorizedAt,
          },
          transactionSession,
        );
        if (completed.modifiedCount !== 1) {
          throw financeError(409, 'ENABLE_BANKING_CALLBACK_ALREADY_HANDLED');
        }
        return created;
      });
    } catch (error) {
      await storeUnrevokedSessionForCleanup({
        config,
        providerSession,
        authorization: claimed,
        authorizedAt,
        consentExpiresAt,
        userId: req.user._id,
        error,
      });
      await markAuthorizationFailed(
        claimed,
        'ENABLE_BANKING_CONNECTION_PERSIST_FAILED',
      );
      throw error instanceof EnableBankingProviderError
        ? mapProviderError(error)
        : error;
    }

    let previousRevocationPending = false;
    if (priorConnection) {
      await cleanupSupersededConnection(priorConnection, config);
      const currentPrior = await repository.findConnectionByTenantAndId(
        claimed.tenantId,
        priorConnection._id,
      );
      previousRevocationPending =
        currentPrior?.status === 'revocation_pending';
    }
    return {
      status: 'authorized',
      connectionId: String(connection._id),
      consentExpiresAt,
      ...(previousRevocationPending
        ? { previousRevocation: 'pending' }
        : {}),
    };
  };

  const listConnections = async (req) => {
    const tenantId = req.life.tenant._id;
    const connections = await repository.listConnectionsByTenant(tenantId);
    return Promise.all(
      connections.map(async (connection) =>
        serializeConnection(
          connection,
          await repository.countAccountLinksByTenantAndConnection(
            tenantId,
            connection._id,
          ),
        ),
      ),
    );
  };

  const getConnection = async (req) => {
    const tenantId = req.life.tenant._id;
    const connectionId = requireConnectionId(req.params?.connectionId);
    const connection = await repository.findConnectionByTenantAndId(
      tenantId,
      connectionId,
    );
    if (!connection) {
      throw financeError(404, 'ENABLE_BANKING_CONNECTION_NOT_FOUND');
    }
    const accountLinks =
      await repository.listAccountLinksByTenantAndConnection(
        tenantId,
        connectionId,
      );
    return {
      connection: serializeConnection(connection, accountLinks.length),
      accounts: accountLinks.map(serializeAccountLink),
    };
  };

  const getConsentStatus = async (req) => {
    const tenantId = req.life.tenant._id;
    requireOwner(req.life.membership.role);
    const connectionId = requireConnectionId(req.params?.connectionId);
    const connection = await repository.findConnectionByTenantAndId(
      tenantId,
      connectionId,
    );
    if (!connection) {
      throw financeError(404, 'ENABLE_BANKING_CONNECTION_NOT_FOUND');
    }
    if (
      connection.status === 'revoked' ||
      connection.status === 'superseded' ||
      connection.status === 'revocation_pending'
    ) {
      return {
        status:
          connection.status === 'superseded'
            ? 'revoked'
            : connection.status,
        consentExpiresAt: connection.consentExpiresAt,
      };
    }
    if (connection.consentExpiresAt.getTime() <= now().getTime()) {
      await updateConnectionConsentState(tenantId, connectionId, {
        status: 'expired',
        closedAt: now(),
      });
      return {
        status: 'expired',
        consentExpiresAt: connection.consentExpiresAt,
      };
    }
    const config = await ensureReadyConfiguration(() =>
      configurationLoader({ env: process.env }),
    );
    let session;
    try {
      session = await client.getSession(
        decryptProviderReference(connection.providerSession, config),
      );
    } catch (error) {
      if (
        error instanceof EnableBankingProviderError &&
        error.statusCode === 404
      ) {
        await updateConnectionConsentState(tenantId, connectionId, {
          status: 'expired',
          closedAt: now(),
        });
        return {
          status: 'expired',
          consentExpiresAt: connection.consentExpiresAt,
        };
      }
      throw mapProviderError(error);
    }
    const validUntil = validUntilDate(session.access.valid_until);
    let status;
    if (
      session.status === AUTHORIZED_PROVIDER_STATUS &&
      validUntil.getTime() > now().getTime()
    ) {
      status = 'authorized';
    } else if (
      session.status === 'EXPIRED' ||
      validUntil.getTime() <= now().getTime()
    ) {
      status = 'expired';
    } else if (['REVOKED', 'CLOSED'].includes(session.status)) {
      status = 'revoked';
    } else {
      status = 'error';
    }
    await updateConnectionConsentState(tenantId, connectionId, {
      status,
      ...(status === 'revoked' || status === 'expired'
        ? {
            ...(status === 'revoked' ? { revokedAt: now() } : {}),
            closedAt: now(),
          }
        : {}),
      ...(status === 'error'
        ? { lastErrorCode: 'ENABLE_BANKING_SESSION_STATUS_UNKNOWN' }
        : { lastErrorCode: undefined }),
    });
    return { status, consentExpiresAt: validUntil };
  };

  const linkAccount = async (req) => {
    const tenantId = req.life.tenant._id;
    requireOwner(req.life.membership.role);
    if (
      !req.body ||
      typeof req.body !== 'object' ||
      Array.isArray(req.body) ||
      Object.keys(req.body).length !== 1 ||
      !Object.hasOwn(req.body, 'financeAccountId')
    ) {
      throw financeError(400, 'ENABLE_BANKING_ACCOUNT_LINK_INVALID');
    }
    const connectionId = requireConnectionId(req.params?.connectionId);
    const accountLinkId = requireConnectionId(req.params?.accountLinkId);
    const financeAccountId = requireConnectionId(req.body.financeAccountId);
    const result = await runTransaction(async (session) => {
      const connection = await repository.findConnectionByTenantAndId(
        tenantId,
        connectionId,
        { session },
      );
      if (!connection) {
        throw financeError(404, 'ENABLE_BANKING_CONNECTION_NOT_FOUND');
      }
      if (
        connection.status !== 'authorized' ||
        connection.consentExpiresAt.getTime() <= now().getTime()
      ) {
        throw financeError(409, 'ENABLE_BANKING_CONNECTION_NOT_ACTIVE');
      }
      const accountLink = await repository.findAccountLinkByTenantAndId(
        tenantId,
        connectionId,
        accountLinkId,
        { session },
      );
      if (
        !accountLink ||
        !['unlinked', 'linked', 'excluded'].includes(accountLink.status)
      ) {
        throw financeError(404, 'ENABLE_BANKING_ACCOUNT_LINK_NOT_FOUND');
      }
      const account = await repository.findFinanceAccountByTenantAndId(
        tenantId,
        financeAccountId,
        { session },
      );
      if (!account || account.status !== 'active') {
        throw financeError(404, 'FINANCE_ACCOUNT_NOT_FOUND');
      }
      if (
        await financeInvestmentRepository.findPortfolioByCashAccountId(
          tenantId,
          account._id,
          { session },
        )
      ) {
        throw financeError(409, 'FINANCE_INVESTMENT_CASH_ACCOUNT_LOCKED');
      }
      if (account.currency !== accountLink.currency) {
        throw financeError(409, 'ENABLE_BANKING_ACCOUNT_CURRENCY_MISMATCH');
      }
      if (
        accountLink.status === 'linked' &&
        String(accountLink.financeAccountId) === String(financeAccountId)
      ) {
        return accountLink;
      }
      const existing = await repository.findOtherLinkedAccountLink({
        tenantId,
        financeAccountId,
        excludeAccountLinkId: accountLinkId,
        session,
      });
      if (existing) {
        throw financeError(409, 'ENABLE_BANKING_FINANCE_ACCOUNT_ALREADY_LINKED');
      }
      const updated = await repository.updateAccountLink(
        {
          tenantId,
          connectionId,
          accountLinkId,
          changes: { financeAccountId, status: 'linked' },
        },
        session,
      );
      await financeAuditRepository.create(
        {
          tenantId,
          actorUserId: req.user._id,
          entityType: 'bankAccountLink',
          entityId: String(accountLinkId),
          action: 'updated',
          changes: [
            {
              field: 'financeAccountId',
              ...(accountLink.financeAccountId
                ? { before: String(accountLink.financeAccountId) }
                : {}),
              after: String(financeAccountId),
            },
            { field: 'status', before: accountLink.status, after: 'linked' },
          ],
        },
        session,
      );
      return updated;
    });
    if (!result) {
      throw financeError(404, 'ENABLE_BANKING_ACCOUNT_LINK_NOT_FOUND');
    }
    return serializeAccountLink(result);
  };

  const unlinkAccount = async (req) => {
    const tenantId = req.life.tenant._id;
    requireOwner(req.life.membership.role);
    const connectionId = requireConnectionId(req.params?.connectionId);
    const accountLinkId = requireConnectionId(req.params?.accountLinkId);
    const result = await runTransaction(async (session) => {
      const accountLink = await repository.findAccountLinkByTenantAndId(
        tenantId,
        connectionId,
        accountLinkId,
        { session },
      );
      if (
        !accountLink ||
        !['unlinked', 'linked', 'excluded', 'revoked', 'superseded'].includes(
          accountLink.status,
        )
      ) {
        throw financeError(404, 'ENABLE_BANKING_ACCOUNT_LINK_NOT_FOUND');
      }
      if (accountLink.status === 'unlinked') return accountLink;
      const updated = await repository.updateAccountLink(
        {
          tenantId,
          connectionId,
          accountLinkId,
          changes: { financeAccountId: undefined, status: 'unlinked' },
        },
        session,
      );
      await financeAuditRepository.create(
        {
          tenantId,
          actorUserId: req.user._id,
          entityType: 'bankAccountLink',
          entityId: String(accountLinkId),
          action: 'updated',
          changes: [
            ...(accountLink.financeAccountId
              ? [
                  {
                    field: 'financeAccountId',
                    before: String(accountLink.financeAccountId),
                  },
                ]
              : []),
            { field: 'status', before: accountLink.status, after: 'unlinked' },
          ],
        },
        session,
      );
      return updated;
    });
    if (!result) {
      throw financeError(404, 'ENABLE_BANKING_ACCOUNT_LINK_NOT_FOUND');
    }
    return serializeAccountLink(result);
  };

  const revokeConnection = async (req) => {
    const tenantId = req.life.tenant._id;
    requireOwner(req.life.membership.role);
    const connectionId = requireConnectionId(req.params?.connectionId);
    const connection = await repository.findConnectionByTenantAndId(
      tenantId,
      connectionId,
    );
    if (!connection) {
      throw financeError(404, 'ENABLE_BANKING_CONNECTION_NOT_FOUND');
    }
    if (['revoked', 'expired', 'superseded'].includes(connection.status)) {
      return {
        connection: serializeConnection(connection),
        status: connection.status,
      };
    }
    const config = await ensureReadyConfiguration(() =>
      configurationLoader({ env: process.env }),
    );
    const sessionId = decryptProviderReference(
      connection.providerSession,
      config,
    );
    try {
      await client.deleteSession(sessionId);
    } catch (error) {
      if (
        !(
          error instanceof EnableBankingProviderError &&
          error.statusCode === 404
        )
      ) {
        await repository.updateConnection({
          id: connectionId,
          tenantId,
          changes: {
            status: 'revocation_pending',
            lastErrorCode: sanitizedProviderErrorCode(error),
          },
        });
        throw mapProviderError(error);
      }
    }
    const revokedAt = now();
    const updated = await runTransaction(async (session) => {
      const next = await repository.updateConnection(
        {
          id: connectionId,
          tenantId,
          changes: {
            status: 'revoked',
            revokedAt,
            closedAt: revokedAt,
            lastErrorCode: undefined,
          },
        },
        session,
      );
      await repository.updateAccountLinksByTenantAndConnection(
        { tenantId, connectionId, status: 'revoked' },
        session,
      );
      return next;
    });
    return { connection: serializeConnection(updated), status: 'revoked' };
  };

  return Object.freeze({
    configuration: () => configuration(),
    listAspsps,
    startAuthorization,
    callback,
    listConnections,
    getConnection,
    getConsentStatus,
    linkAccount,
    unlinkAccount,
    revokeConnection,
  });
};

export const financeBankingService = createFinanceBankingService();
