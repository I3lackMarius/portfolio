import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import process from 'node:process';
import {
  entitlementService as defaultEntitlementService,
} from '../../core/entitlementService.js';
import {
  membershipService as defaultMembershipService,
} from '../../core/membershipService.js';
import { financeAccountRepository } from '../repositories/financeAccountRepository.js';
import { financeAuditRepository } from '../repositories/financeAuditRepository.js';
import { financeTransactionRepository } from '../repositories/financeTransactionRepository.js';
import { financeInvestmentRepository } from '../repositories/financeInvestmentRepository.js';
import { classifyTransactionMatch, createEventCandidateFingerprint } from '../domain/deduplication.js';
import { financeError, requireOwner } from '../financeErrors.js';
import { financeBankingRepository } from './bankingRepository.js';
import { financeBankingSyncRepository } from './bankingSyncRepository.js';
import {
  decryptProviderReference,
  digestProviderIdentity,
  digestProviderIdentityWithKeyring,
} from './cryptography.js';
import {
  EnableBankingProviderError,
  enableBankingClient,
} from './providerClient.js';
import { loadEnableBankingConfiguration } from './configuration.js';
import { normalizeBankBalances, normalizeBankTransaction } from './bankSyncNormalizer.js';
import { runFinanceTransaction } from '../services/transactionRunner.js';
import { categorizeFinanceMovement } from '../services/categoryRuleApplicator.js';

const PROVIDER = 'enable_banking';
const MAX_RANGE_DAYS = 366;
const MAX_PAGES = 8;
const MAX_ROWS = 500;
const MAX_LIST_LIMIT = 100;
const LEASE_DURATION_MS = 90_000;
const RUN_TIMEOUT_MS = 40_000;
const DEDUPLICATION_WINDOW_DAYS = 3;
const MAX_REVIEW_CANDIDATES = 50;

const sha256 = (value) =>
  createHash('sha256').update(value, 'utf8').digest('hex');
const isRecord = (value) =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const addDays = (date, days) => {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
};
const today = (date) => date.toISOString().slice(0, 10);
const dateDifference = (from, to) =>
  Math.round(
    (Date.parse(`${to}T00:00:00.000Z`) -
      Date.parse(`${from}T00:00:00.000Z`)) /
      86_400_000,
  );

const serializeRun = (run) => ({
  id: String(run._id),
  connectionId: String(run.connectionId),
  accountLinkId: String(run.accountLinkId),
  financeAccountId: String(run.financeAccountId),
  mode: run.mode,
  requestedFrom: run.requestedFrom,
  requestedTo: run.requestedTo,
  status: run.status,
  counts: run.counts?.toObject ? run.counts.toObject() : run.counts,
  historyCoverage: run.historyCoverage,
  ...(run.errorCode ? { errorCode: run.errorCode } : {}),
  startedAt: run.startedAt,
  completedAt: run.completedAt,
  createdAt: run.createdAt,
});

const serializeCandidate = (candidate, candidateTransactions = []) => ({
  id: String(candidate._id),
  connectionId: String(candidate.connectionId),
  accountLinkId: String(candidate.accountLinkId),
  financeAccountId: String(candidate.financeAccountId),
  syncRunId: String(candidate.syncRunId),
  kind: candidate.kind,
  status: candidate.status,
  ...(candidate.decision ? { decision: candidate.decision } : {}),
  ...(candidate.normalizedTransaction
    ? { transaction: candidate.normalizedTransaction }
    : {}),
  candidateTransactionIds: (candidate.candidateTransactionIds ?? []).map(String),
  candidateTransactions: candidateTransactions.map((transaction) => ({
    id: String(transaction._id),
    amountMinor: transaction.amountMinor,
    currency: transaction.currency,
    direction: transaction.direction,
    bookingDate: transaction.bookingDate,
    description: transaction.description,
    ...(transaction.counterparty
      ? { counterparty: transaction.counterparty }
      : {}),
    status: transaction.status,
  })),
  ...(candidate.resolutionTransactionId
    ? { resolutionTransactionId: String(candidate.resolutionTransactionId) }
    : {}),
  ...(candidate.reasonCode ? { reasonCode: candidate.reasonCode } : {}),
  observationCount: candidate.observationCount,
  firstSeenAt: candidate.firstSeenAt,
  lastSeenAt: candidate.lastSeenAt,
  ...(candidate.resolvedAt ? { resolvedAt: candidate.resolvedAt } : {}),
});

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
  return financeError(502, 'ENABLE_BANKING_UPSTREAM_FAILED');
};

const errorCode = (error) => {
  if (typeof error?.code === 'string' && /^[A-Z0-9_]{1,100}$/.test(error.code)) {
    return error.code;
  }
  return 'FINANCE_BANK_SYNC_FAILED';
};

const requireResourceId = (value) => {
  if (!mongoose.isValidObjectId(value)) {
    throw financeError(400, 'FINANCE_BANK_SYNC_REQUEST_INVALID');
  }
  return new mongoose.Types.ObjectId(value);
};

const requirePage = (query = {}) => {
  const limit = Number(query.limit ?? 50);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_LIST_LIMIT) {
    throw financeError(400, 'FINANCE_BANK_SYNC_PAGE_INVALID');
  }
  const cursor =
    query.cursor === undefined ? undefined : requireResourceId(query.cursor);
  return { limit, cursor };
};

const safeDifference = (left, right) => {
  const difference = BigInt(left) - BigInt(right);
  if (
    difference > BigInt(Number.MAX_SAFE_INTEGER) ||
    difference < BigInt(Number.MIN_SAFE_INTEGER)
  ) {
    return undefined;
  }
  return Number(difference);
};

const ensureConfiguration = async (loader) => {
  const config = await loader({ env: process.env });
  if (!config.enabled) throw financeError(503, 'ENABLE_BANKING_DISABLED');
  if (!config.configured) throw financeError(503, 'ENABLE_BANKING_NOT_CONFIGURED');
  return config;
};

const ensureHashring = (config) => {
  if (
    typeof config.activeDataKeyVersion !== 'string' ||
    !config.dataKeys?.has(config.activeDataKeyVersion)
  ) {
    throw financeError(503, 'ENABLE_BANKING_ENCRYPTION_KEY_UNAVAILABLE');
  }
};

export const createFinanceBankSyncService = ({
  configurationLoader = loadEnableBankingConfiguration,
  client = enableBankingClient,
  bankingRepository = financeBankingRepository,
  syncRepository = financeBankingSyncRepository,
  accountRepository = financeAccountRepository,
  transactionRepository = financeTransactionRepository,
  auditRepository = financeAuditRepository,
  membershipService = defaultMembershipService,
  entitlementService = defaultEntitlementService,
  runTransaction = runFinanceTransaction,
  now = () => new Date(),
} = {}) => {
  const requireCurrentFinanceAccess = async (userId, tenantId) => {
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
    return context;
  };

  const requireCurrentOwner = async (userId, tenantId) => {
    const context = await requireCurrentFinanceAccess(userId, tenantId);
    requireOwner(context.membership.role);
  };

  const requireConnectionAndLink = async (
    tenantId,
    connectionId,
    accountLinkId,
    { session } = {},
  ) => {
    const connection = await bankingRepository.findConnectionByTenantAndId(
      tenantId,
      connectionId,
      { session },
    );
    if (!connection) throw financeError(404, 'ENABLE_BANKING_CONNECTION_NOT_FOUND');
    const accountLink = await bankingRepository.findAccountLinkByTenantAndId(
      tenantId,
      connectionId,
      accountLinkId,
      { session },
    );
    if (!accountLink) {
      throw financeError(404, 'ENABLE_BANKING_ACCOUNT_LINK_NOT_FOUND');
    }
    return { connection, accountLink };
  };

  const validateRequestShape = (body) => {
    if (
      !isRecord(body) ||
      Object.keys(body).some((key) => !['mode', 'from', 'to'].includes(key)) ||
      !['initial', 'incremental', 'range'].includes(body.mode)
    ) {
      throw financeError(400, 'FINANCE_BANK_SYNC_REQUEST_INVALID');
    }
  };

  const parseRequest = async (body, tenantId, accountLinkId) => {
    const end = body.to === undefined ? today(now()) : body.to;
    if (
      typeof end !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(end) ||
      !Number.isFinite(Date.parse(`${end}T00:00:00.000Z`)) ||
      new Date(`${end}T00:00:00.000Z`).toISOString().slice(0, 10) !== end
    ) {
      throw financeError(400, 'FINANCE_BANK_SYNC_DATE_INVALID');
    }
    let start = body.from;
    if (body.mode === 'incremental' && start === undefined) {
      const lastRun = await syncRepository.findLatestCompletedRun(
        tenantId,
        accountLinkId,
      );
      if (!lastRun) throw financeError(409, 'FINANCE_BANK_SYNC_INITIAL_REQUIRED');
      start = addDays(lastRun.requestedTo, -DEDUPLICATION_WINDOW_DAYS);
    }
    if (
      typeof start !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(start) ||
      !Number.isFinite(Date.parse(`${start}T00:00:00.000Z`)) ||
      new Date(`${start}T00:00:00.000Z`).toISOString().slice(0, 10) !== start
    ) {
      throw financeError(400, 'FINANCE_BANK_SYNC_DATE_INVALID');
    }
    const rangeDays = dateDifference(start, end);
    if (rangeDays < 0 || rangeDays > MAX_RANGE_DAYS) {
      throw financeError(400, 'FINANCE_BANK_SYNC_RANGE_INVALID');
    }
    if (body.mode !== 'incremental' && body.from === undefined) {
      throw financeError(400, 'FINANCE_BANK_SYNC_DATE_INVALID');
    }
    return { mode: body.mode, from: start, to: end };
  };

  const requireIdempotencyKey = (req) => {
    const key = req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'];
    if (
      typeof key !== 'string' ||
      key.trim().length < 16 ||
      key.length > 128 ||
      /[\r\n]/.test(key)
    ) {
      throw financeError(400, 'FINANCE_BANK_SYNC_IDEMPOTENCY_REQUIRED');
    }
    return sha256(key.trim());
  };

  const entryIdentities = (entryReference, config) =>
    entryReference
      ? digestProviderIdentityWithKeyring(entryReference, config)
      : [];
  const identityForTransaction = (entryReference, config) => {
    const identities = entryIdentities(entryReference, config);
    return identities;
  };

  const candidateIdentity = (item, occurrence, config) => {
    const identity = item.entryReference
      ? `entry:${item.entryReference}`
      : item.transactionId
        ? `transaction:${item.transactionId}`
        : `payload:${item.payloadDigest}:${occurrence}`;
    return digestProviderIdentityWithKeyring(identity, config);
  };

  const transactionIdDigests = (transactionId, config) =>
    transactionId
      ? digestProviderIdentityWithKeyring(transactionId, config)
      : [];

  const resolveAccount = async ({
    tenantId,
    connectionId,
    accountLinkId,
    session,
  }) => {
    const { connection, accountLink } = await requireConnectionAndLink(
      tenantId,
      connectionId,
      accountLinkId,
      { session },
    );
    if (
      connection.provider !== PROVIDER ||
      connection.status !== 'authorized' ||
      connection.consentExpiresAt.getTime() <= now().getTime()
    ) {
      throw financeError(409, 'ENABLE_BANKING_CONNECTION_NOT_ACTIVE');
    }
    if (accountLink.status !== 'linked' || !accountLink.financeAccountId) {
      throw financeError(409, 'ENABLE_BANKING_ACCOUNT_NOT_LINKED');
    }
    const account = await accountRepository.findByTenantAndId(
      tenantId,
      accountLink.financeAccountId,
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
    return { connection, accountLink, account };
  };

  const recordCandidate = async ({
    tenantId,
    connectionId,
    accountLinkId,
    accountId,
    runId,
    item,
    kind,
    reasonCode,
    candidates,
    occurrence,
    config,
    session,
    observedAt,
  }) => {
    const keyDigests = candidateIdentity(item, occurrence, config);
    let existing;
    if (item.entryReference) {
      existing = await syncRepository.findCandidateByEntryReferenceDigests(
        tenantId,
        accountLinkId,
        entryIdentities(item.entryReference, config),
        { session },
      );
    }
    if (!existing && item.transactionId) {
      const idDigests = transactionIdDigests(item.transactionId, config);
      existing = await syncRepository.findPendingByTransactionIdDigests(
        tenantId,
        accountLinkId,
        idDigests,
        { session },
      ).then((items) => items[0]);
    }
    if (!existing) {
      for (const digest of keyDigests) {
        existing = await syncRepository.findCandidateByKey(
          tenantId,
          accountLinkId,
          digest.keyVersion,
          digest.digest,
          { session },
        );
        if (existing) break;
      }
    }
    const activeDigest =
      keyDigests.find(
        ({ keyVersion }) => keyVersion === config.activeDataKeyVersion,
      ) ?? keyDigests[0];
    const insert = {
      tenantId,
      connectionId,
      accountLinkId,
      financeAccountId: accountId,
      syncRunId: runId,
      status: 'pending',
      candidateKeyVersion: activeDigest.keyVersion,
      candidateKeyDigest: activeDigest.digest,
      occurrence,
      firstSeenAt: observedAt,
    };
    const updates = {
      kind,
      payloadDigest: item.payloadDigest,
      ...(item.entryReference
        ? {
            entryReferenceDigests: entryIdentities(
              item.entryReference,
              config,
            ),
          }
        : {}),
      ...(item.transactionId
        ? {
            temporaryTransactionIdDigests: transactionIdDigests(
              item.transactionId,
              config,
            ),
          }
        : {}),
      ...(item.transaction ? { normalizedTransaction: item.transaction } : {}),
      candidateTransactionIds: candidates,
      ...(reasonCode ? { reasonCode } : {}),
    };
    const key = existing
      ? {
          candidateKeyVersion: existing.candidateKeyVersion,
          candidateKeyDigest: existing.candidateKeyDigest,
        }
      : {
          candidateKeyVersion: activeDigest.keyVersion,
          candidateKeyDigest: activeDigest.digest,
        };
    return syncRepository.observeCandidate({
      tenantId,
      accountLinkId,
      ...key,
      insert,
      updates,
      observedAt,
      session,
    });
  };

  const findCrossSourceCandidates = async (tenantId, account, item, session) => {
    if (!item.transaction) return [];
    const fingerprint = createEventCandidateFingerprint({
      tenantId: String(tenantId),
      accountId: String(account._id),
      bookingDate: item.transaction.bookingDate,
      amountMinor: item.transaction.amountMinor,
      currency: item.transaction.currency,
      description: item.transaction.description,
      counterparty: item.transaction.counterparty ?? '',
    });
    const existing = await transactionRepository.findForBankSyncDeduplication({
      tenantId,
      accountId: account._id,
      fromDate: addDays(item.transaction.bookingDate, -3),
      toDate: addDays(item.transaction.bookingDate, 3),
      session,
      limit: 500,
    });
    if (existing.length > 500) {
      throw financeError(413, 'FINANCE_BANK_SYNC_DEDUP_LIMIT');
    }
    return existing
      .filter((transaction) => {
        const storedFingerprint = transaction.eventCandidateFingerprint;
        const existingFingerprint = storedFingerprint?.signature
          ? storedFingerprint
          : createEventCandidateFingerprint({
            tenantId: String(tenantId),
            accountId: String(account._id),
            bookingDate: transaction.bookingDate,
            amountMinor: transaction.amountMinor,
            currency: transaction.currency,
            description: transaction.description,
            counterparty: transaction.counterparty ?? '',
          });
        const classified = classifyTransactionMatch(
            { eventCandidateFingerprint: existingFingerprint },
            { eventCandidateFingerprint: fingerprint },
          );
        const sameValueWithinWindow =
          transaction.amountMinor === item.transaction.amountMinor &&
          transaction.currency === item.transaction.currency &&
          Math.abs(
            dateDifference(
              transaction.bookingDate,
              item.transaction.bookingDate,
            ),
          ) <= DEDUPLICATION_WINDOW_DAYS;
        return (
          classified === 'review_candidate' ||
          sameValueWithinWindow
        );
      })
      .slice(0, MAX_REVIEW_CANDIDATES)
      .map((transaction) => transaction._id);
  };

  const importBankTransaction = async ({
    tenantId,
    userId,
    account,
    runId,
    item,
    config,
    storedIdentities,
    session,
  }) => {
    const identities =
      storedIdentities ?? identityForTransaction(item.entryReference, config);
    const fingerprint = createEventCandidateFingerprint({
      tenantId: String(tenantId),
      accountId: String(account._id),
      bookingDate: item.transaction.bookingDate,
      amountMinor: item.transaction.amountMinor,
      currency: item.transaction.currency,
      description: item.transaction.description,
      counterparty: item.transaction.counterparty ?? '',
    });
    const classified = await categorizeFinanceMovement(
      tenantId,
      {
        ...item.transaction,
        accountId: String(account._id),
        origin: 'bank_sync',
        cashflowKind: null,
        cashflowMinor: 0,
      },
      { session },
    );
    return transactionRepository.create(
      {
        tenantId,
        accountId: account._id,
        amountMinor: item.transaction.amountMinor,
        currency: item.transaction.currency,
        direction: item.transaction.direction,
        bookingDate: item.transaction.bookingDate,
        ...(item.transaction.valueDate
          ? { valueDate: item.transaction.valueDate }
          : {}),
        description: item.transaction.description,
        ...(item.transaction.counterparty
          ? { counterparty: item.transaction.counterparty }
          : {}),
        ...(classified.movement.categoryId
          ? { categoryId: classified.movement.categoryId }
          : {}),
        ...(classified.movement.categoryOrigin
          ? { categoryOrigin: classified.movement.categoryOrigin }
          : {}),
        cashflowKind: classified.movement.cashflowKind ?? null,
        cashflowMinor: classified.movement.cashflowMinor ?? 0,
        status: 'booked',
        origin: 'bank_sync',
        provider: PROVIDER,
        sourceReference: { syncRunId: String(runId) },
        providerTransactionDate:
          item.transaction.providerTransactionDate ??
          item.transaction.bookingDate,
        bankIdentity: {
          provider: PROVIDER,
          environment: config.environment,
          entryReferenceDigests: identities,
        },
        eventCandidateFingerprint: fingerprint,
        createdBy: userId,
        updatedBy: userId,
      },
      session,
    );
  };

  const failRun = async (tenantId, run, error, fencingToken) => {
    const failedAt = now();
    await runTransaction(async (session) => {
      await syncRepository.updateRun(
        tenantId,
        run._id,
        {
          status: 'failed',
          errorCode: errorCode(error),
          completedAt: failedAt,
        },
        { session },
      );
      await syncRepository.releaseLease(
        tenantId,
        run.accountLinkId,
        run._id,
        fencingToken,
        failedAt,
        session,
      );
    });
  };

  const runSync = async (req) => {
    const tenantId = req.life.tenant._id;
    const userId = req.user._id;
    await requireCurrentOwner(userId, tenantId);
    const connectionId = requireResourceId(req.params?.connectionId);
    const accountLinkId = requireResourceId(req.params?.accountLinkId);
    const idempotencyKeyHash = requireIdempotencyKey(req);
    validateRequestShape(req.body);
    const requestHash = sha256(
      JSON.stringify({
        accountLinkId: String(accountLinkId),
        mode: req.body.mode,
        from: {
          supplied: Object.hasOwn(req.body, 'from'),
          value: req.body.from ?? null,
        },
        to: {
          supplied: Object.hasOwn(req.body, 'to'),
          value: req.body.to ?? null,
        },
      }),
    );
    const existingRun = await syncRepository.findRunByIdempotencyKey(
      tenantId,
      accountLinkId,
      idempotencyKeyHash,
    );
    if (existingRun) {
      if (existingRun.requestHash !== requestHash) {
        throw financeError(409, 'FINANCE_BANK_SYNC_IDEMPOTENCY_CONFLICT');
      }
      if (existingRun.status === 'completed') return serializeRun(existingRun);
      throw financeError(409, 'FINANCE_BANK_SYNC_ALREADY_PROCESSED');
    }
    const range = await parseRequest(req.body, tenantId, accountLinkId);
    const { account } = await resolveAccount({
      tenantId,
      connectionId,
      accountLinkId,
    });

    const startedAt = now();
    let run;
    let lease;
    try {
      ({ run, lease } = await runTransaction(async (session) => {
        await requireCurrentOwner(userId, tenantId);
        const current = await resolveAccount({
          tenantId,
          connectionId,
          accountLinkId,
          session,
        });
        const createdRun = await syncRepository.createRun(
          {
            tenantId,
            connectionId,
            accountLinkId,
            financeAccountId: current.account._id,
            mode: range.mode,
            requestedFrom: range.from,
            requestedTo: range.to,
            status: 'running',
            idempotencyKeyHash,
            requestHash,
            counts: {},
            historyCoverage: 'requested-range-only',
            startedAt,
            createdBy: userId,
          },
          session,
        );
        const acquiredLease = await syncRepository.acquireLease(
          tenantId,
          accountLinkId,
          createdRun._id,
          startedAt,
          LEASE_DURATION_MS,
          { session },
        );
        const fencedRun = await syncRepository.updateRun(
          tenantId,
          createdRun._id,
          { fencingToken: acquiredLease.fencingToken },
          { session },
        );
        return { run: fencedRun, lease: acquiredLease };
      }));
    } catch (error) {
      if (error?.code === 11000) {
        throw financeError(409, 'FINANCE_BANK_SYNC_ALREADY_RUNNING');
      }
      throw error;
    }
    if (!lease) throw financeError(409, 'FINANCE_BANK_SYNC_ALREADY_RUNNING');

    let config;
    const controller = new AbortController();
    const deadline = startedAt.getTime() + RUN_TIMEOUT_MS;
    const timeoutHandle = setTimeout(
      () => controller.abort(),
      RUN_TIMEOUT_MS,
    );
    timeoutHandle.unref?.();
    const counts = {
      pages: 0,
      received: 0,
      imported: 0,
      duplicates: 0,
      reviewCandidates: 0,
      pending: 0,
      invalid: 0,
      snapshots: 0,
    };
    let normalizedItems = [];
    let normalizedBalances = [];
    try {
      config = await ensureConfiguration(configurationLoader);
      ensureHashring(config);
      const { connection, accountLink } = await resolveAccount({
        tenantId,
        connectionId,
        accountLinkId,
      });
      if (connection.environment !== config.environment) {
        throw financeError(503, 'ENABLE_BANKING_CONFIGURATION_CHANGED');
      }
      const providerAccountUid = decryptProviderReference(
        accountLink.providerAccountUid,
        config,
      );
      const providerSessionId = decryptProviderReference(
        connection.providerSession,
        config,
      );
      const checkBudget = async () => {
        if (controller.signal.aborted || now().getTime() >= deadline) {
          controller.abort();
          throw financeError(504, 'FINANCE_BANK_SYNC_TIME_LIMIT');
        }
        const renewed = await syncRepository.renewLease(
          tenantId,
          accountLinkId,
          run._id,
          lease.fencingToken,
          now(),
          LEASE_DURATION_MS,
        );
        if (!renewed) throw financeError(409, 'FINANCE_BANK_SYNC_LEASE_LOST');
      };
      await checkBudget();
      const providerSession = await client.getSession(providerSessionId, {
        signal: controller.signal,
      });
      if (
        providerSession.status !== 'AUTHORIZED' ||
        Date.parse(providerSession.access.valid_until) <= now().getTime() ||
        !providerSession.accounts.includes(providerAccountUid)
      ) {
        throw financeError(409, 'ENABLE_BANKING_CONNECTION_NOT_ACTIVE');
      }
      const [balanceResponse, firstPage] = await Promise.all([
        client.getAccountBalances(providerAccountUid, {
          signal: controller.signal,
        }),
        client.getAccountTransactions(providerAccountUid, {
          dateFrom: range.from,
          dateTo: range.to,
          signal: controller.signal,
        }),
      ]);
      const balanceResult = normalizeBankBalances(
        balanceResponse.balances,
        account.currency,
      );
      normalizedBalances = balanceResult.balances;
      counts.invalid += balanceResult.invalidCount;
      let page = firstPage;
      const continuationKeys = new Set();
      let hasMore = true;
      while (hasMore) {
        await checkBudget();
        counts.pages += 1;
        const transactions = page.transactions;
        counts.received += transactions.length;
        if (counts.received > MAX_ROWS) {
          throw financeError(413, 'FINANCE_BANK_SYNC_ROW_LIMIT');
        }
        normalizedItems.push(
          ...transactions.map((transaction) =>
            normalizeBankTransaction(transaction, account.currency),
          ),
        );
        const nextKey = page.continuation_key;
        if (!nextKey) {
          hasMore = false;
          continue;
        }
        if (continuationKeys.has(nextKey)) {
          throw financeError(502, 'FINANCE_BANK_SYNC_CONTINUATION_CYCLE');
        }
        continuationKeys.add(nextKey);
        if (counts.pages >= MAX_PAGES) {
          throw financeError(413, 'FINANCE_BANK_SYNC_PAGE_LIMIT');
        }
        page = await client.getAccountTransactions(providerAccountUid, {
          dateFrom: range.from,
          dateTo: range.to,
          continuationKey: nextKey,
          signal: controller.signal,
        });
      }
      await checkBudget();
      clearTimeout(timeoutHandle);

      const observedAt = now();
      const commitResult = await runTransaction(async (session) => {
        const commitCounts = {
          ...counts,
          imported: 0,
          duplicates: 0,
          reviewCandidates: 0,
          pending: 0,
          invalid: counts.invalid,
          snapshots: normalizedBalances.length,
        };
        const commitOccurrences = new Map();
        const commitSeenStableEntries = new Set();
        await requireCurrentOwner(userId, tenantId);
        const current = await resolveAccount({
          tenantId,
          connectionId,
          accountLinkId,
          session,
        });
        const leaseCheckAt = now();
        const isCurrentLease = await syncRepository.hasCurrentLease(
          tenantId,
          accountLinkId,
          run._id,
          lease.fencingToken,
          leaseCheckAt,
          session,
        );
        if (!isCurrentLease) {
          throw financeError(409, 'FINANCE_BANK_SYNC_LEASE_LOST');
        }
        const snapshots = normalizedBalances.map((balance) => ({
          tenantId,
          connectionId,
          accountLinkId,
          financeAccountId: current.account._id,
          syncRunId: run._id,
          ...balance,
          capturedAt: observedAt,
        }));
        await syncRepository.createSnapshots(snapshots, session);
        commitCounts.snapshots = snapshots.length;

        for (const item of normalizedItems) {
          const identityDigests = identityForTransaction(
            item.entryReference,
            config,
          );
          const occurrence = commitOccurrences.get(item.payloadDigest) ?? 0;
          commitOccurrences.set(item.payloadDigest, occurrence + 1);
          if (item.entryReference) {
            const active = digestProviderIdentity(
              item.entryReference,
              config,
              config.activeDataKeyVersion,
            );
            const stableKey = `${active.keyVersion}:${active.digest}`;
            if (commitSeenStableEntries.has(stableKey)) {
              commitCounts.duplicates += 1;
              continue;
            }
            commitSeenStableEntries.add(stableKey);
            const existing = await transactionRepository.findByTenantAccountBankIdentity(
              {
                tenantId,
                accountId: current.account._id,
                provider: PROVIDER,
                environment: config.environment,
                identityDigests,
                session,
              },
            );
            if (existing) {
              commitCounts.duplicates += 1;
              continue;
            }
          }

          if (
            item.kind === 'booked' &&
            item.entryReference &&
            item.transaction
          ) {
            const matches = await findCrossSourceCandidates(
              tenantId,
              current.account,
              item,
              session,
            );
            if (matches.length === 0) {
              await importBankTransaction({
                tenantId,
                userId,
                account: current.account,
                runId: run._id,
                item,
                config,
                session,
              });
              commitCounts.imported += 1;
              continue;
            }
            await recordCandidate({
              tenantId,
              connectionId,
              accountLinkId,
              accountId: current.account._id,
              runId: run._id,
              item,
              kind: 'possible_duplicate',
              reasonCode: 'POSSIBLE_CROSS_SOURCE_DUPLICATE',
              candidates: matches,
              occurrence,
              config,
              session,
              observedAt,
            });
            commitCounts.reviewCandidates += 1;
            continue;
          }

          const kind =
            item.kind === 'booked'
              ? 'identity_conflict'
              : item.kind === 'pending'
                ? 'pending'
                : item.kind;
          await recordCandidate({
            tenantId,
            connectionId,
            accountLinkId,
            accountId: current.account._id,
            runId: run._id,
            item,
            kind,
            reasonCode:
              item.kind === 'booked'
                ? 'STABLE_ENTRY_REFERENCE_MISSING'
                : item.reasonCode ?? `PROVIDER_STATUS_${item.status || 'MISSING'}`,
            candidates: [],
            occurrence,
            config,
            session,
            observedAt,
          });
          if (item.kind === 'pending') commitCounts.pending += 1;
          else commitCounts.reviewCandidates += 1;
          if (item.kind === 'invalid' || item.kind === 'unknown_status') {
            commitCounts.invalid += 1;
          }
        }

        if (commitCounts.imported > 0) {
          await accountRepository.bumpLedgerRevision(
            tenantId,
            current.account._id,
            { session, updatedBy: userId },
          );
        }
        const completedAt = now();
        await auditRepository.create(
          {
            tenantId,
            actorUserId: userId,
            entityType: 'bankSync',
            entityId: String(run._id),
            action: 'synced',
            changes: [
              {
                field: 'counts',
                after: commitCounts,
              },
              {
                field: 'range',
                after: { from: range.from, to: range.to },
              },
            ],
          },
          session,
        );
        const updated = await syncRepository.updateRun(
          tenantId,
          run._id,
          { status: 'completed', counts: commitCounts, completedAt },
          { session },
        );
        await syncRepository.releaseLease(
          tenantId,
          accountLinkId,
          run._id,
          lease.fencingToken,
          completedAt,
          session,
        );
        return { run: updated, counts: commitCounts };
      });
      Object.assign(counts, commitResult.counts);
      return serializeRun(commitResult.run);
    } catch (error) {
      clearTimeout(timeoutHandle);
      await failRun(tenantId, run, error, lease.fencingToken);
      throw mapProviderError(error);
    }
  };

  const setExcluded = async (req) => {
    const tenantId = req.life.tenant._id;
    const userId = req.user._id;
    await requireCurrentOwner(userId, tenantId);
    const connectionId = requireResourceId(req.params?.connectionId);
    const accountLinkId = requireResourceId(req.params?.accountLinkId);
    if (!isRecord(req.body) || Object.keys(req.body).length !== 1) {
      throw financeError(400, 'ENABLE_BANKING_ACCOUNT_LINK_INVALID');
    }
    if (typeof req.body.excluded !== 'boolean') {
      throw financeError(400, 'ENABLE_BANKING_ACCOUNT_LINK_INVALID');
    }
    const updated = await runTransaction(async (session) => {
      await requireCurrentOwner(userId, tenantId);
      const { connection, accountLink } = await requireConnectionAndLink(
        tenantId,
        connectionId,
        accountLinkId,
        { session },
      );
      if (
        connection.status !== 'authorized' ||
        connection.consentExpiresAt.getTime() <= now().getTime()
      ) {
        throw financeError(409, 'ENABLE_BANKING_CONNECTION_NOT_ACTIVE');
      }
      const targetStatus = req.body.excluded
        ? 'excluded'
        : accountLink.financeAccountId
          ? 'linked'
          : 'unlinked';
      if (targetStatus === 'linked') {
        const account = await accountRepository.findByTenantAndId(
          tenantId,
          accountLink.financeAccountId,
          { session },
        );
        if (!account || account.status !== 'active') {
          throw financeError(409, 'FINANCE_ACCOUNT_NOT_FOUND');
        }
        const other = await bankingRepository.findOtherLinkedAccountLink({
          tenantId,
          financeAccountId: accountLink.financeAccountId,
          excludeAccountLinkId: accountLinkId,
          session,
        });
        if (other) {
          throw financeError(409, 'ENABLE_BANKING_FINANCE_ACCOUNT_ALREADY_LINKED');
        }
      }
      const result = await bankingRepository.updateAccountLink(
        {
          tenantId,
          connectionId,
          accountLinkId,
          changes: { status: targetStatus },
        },
        session,
      );
      await auditRepository.create(
        {
          tenantId,
          actorUserId: userId,
          entityType: 'bankAccountLink',
          entityId: String(accountLinkId),
          action: 'updated',
          changes: [
            {
              field: 'status',
              before: accountLink.status,
              after: targetStatus,
            },
          ],
        },
        session,
      );
      return result;
    });
    return {
      id: String(updated._id),
      ...(updated.financeAccountId
        ? { financeAccountId: String(updated.financeAccountId) }
        : {}),
      currency: updated.currency,
      status: updated.status,
      updatedAt: updated.updatedAt,
    };
  };

  const listRuns = async (req) => {
    const tenantId = req.life.tenant._id;
    await requireCurrentFinanceAccess(req.user._id, tenantId);
    const connectionId = requireResourceId(req.params?.connectionId);
    const accountLinkId = requireResourceId(req.params?.accountLinkId);
    const { limit, cursor } = requirePage(req.query);
    const { connection, accountLink } = await requireConnectionAndLink(
      tenantId,
      connectionId,
      accountLinkId,
    );
    if (!connection || !accountLink) {
      throw financeError(404, 'ENABLE_BANKING_ACCOUNT_LINK_NOT_FOUND');
    }
    const items = await syncRepository.listRuns(
      tenantId,
      connectionId,
      accountLinkId,
      { limit, cursor },
    );
    const hasMore = items.length > limit;
    const visible = hasMore ? items.slice(0, limit) : items;
    return {
      items: visible.map(serializeRun),
      ...(hasMore ? { nextCursor: String(visible.at(-1)._id) } : {}),
    };
  };

  const listCandidates = async (req) => {
    const tenantId = req.life.tenant._id;
    await requireCurrentFinanceAccess(req.user._id, tenantId);
    const connectionId = requireResourceId(req.query?.connectionId);
    const accountLinkId =
      req.query?.accountLinkId === undefined
        ? undefined
        : requireResourceId(req.query.accountLinkId);
    const { limit, cursor } = requirePage(req.query);
    const status = req.query?.status ?? 'pending';
    if (!['pending', 'resolved', 'all'].includes(status)) {
      throw financeError(400, 'FINANCE_BANK_SYNC_PAGE_INVALID');
    }
    const items = await syncRepository.listCandidates(tenantId, {
      connectionId,
      accountLinkId,
      status: status === 'all' ? undefined : status,
      limit,
      cursor,
    });
    const hasMore = items.length > limit;
    const visible = hasMore ? items.slice(0, limit) : items;
    const accountGroups = new Map();
    for (const candidate of visible) {
      const accountId = String(candidate.financeAccountId);
      if (!accountGroups.has(accountId)) accountGroups.set(accountId, new Set());
      for (const transactionId of candidate.candidateTransactionIds ?? []) {
        accountGroups.get(accountId).add(String(transactionId));
      }
    }
    const transactionGroups = await Promise.all(
      [...accountGroups].map(async ([accountId, transactionIds]) => [
        accountId,
        await transactionRepository.findForBankReview({
          tenantId,
          accountId,
          transactionIds: [...transactionIds],
        }),
      ]),
    );
    const transactionsByAccount = new Map(
      transactionGroups.map(([accountId, transactions]) => [
        accountId,
        new Map(transactions.map((transaction) => [String(transaction._id), transaction])),
      ]),
    );
    return {
      items: visible.map((candidate) => {
        const transactions =
          transactionsByAccount.get(String(candidate.financeAccountId));
        return serializeCandidate(
          candidate,
          (candidate.candidateTransactionIds ?? [])
            .map((id) => transactions?.get(String(id)))
            .filter(Boolean),
        );
      }),
      ...(hasMore ? { nextCursor: String(visible.at(-1)._id) } : {}),
    };
  };

  const resolveCandidate = async (req) => {
    const tenantId = req.life.tenant._id;
    const userId = req.user._id;
    await requireCurrentOwner(userId, tenantId);
    const candidateId = requireResourceId(req.params?.candidateId);
    if (
      !isRecord(req.body) ||
      Object.keys(req.body).some(
        (key) => !['decision', 'candidateTransactionId'].includes(key),
      ) ||
      !['link', 'import_distinct', 'ignore', 'booked'].includes(req.body.decision)
    ) {
      throw financeError(400, 'FINANCE_BANK_REVIEW_DECISION_INVALID');
    }
    const candidateTransactionId =
      req.body.candidateTransactionId === undefined
        ? undefined
        : requireResourceId(req.body.candidateTransactionId);
    const config =
      ['link', 'import_distinct', 'booked'].includes(req.body.decision)
        ? await ensureConfiguration(configurationLoader)
        : undefined;
    if (config) ensureHashring(config);
    const resolved = await runTransaction(async (session) => {
      await requireCurrentOwner(userId, tenantId);
      const candidate = await syncRepository.findCandidateByTenantAndId(
        tenantId,
        candidateId,
        { session },
      );
      if (!candidate || candidate.status !== 'pending') {
        throw financeError(404, 'FINANCE_BANK_REVIEW_CANDIDATE_NOT_FOUND');
      }
      let resolutionTransactionId;
      let account;
      if (req.body.decision === 'link') {
        if (
          !candidateTransactionId ||
          candidate.kind !== 'possible_duplicate' ||
          candidate.normalizedTransaction?.status !== 'BOOK' ||
          !candidate.entryReferenceDigests?.length ||
          !candidate.candidateTransactionIds.some(
            (id) => String(id) === String(candidateTransactionId),
          )
        ) {
          throw financeError(400, 'FINANCE_BANK_REVIEW_DECISION_INVALID');
        }
        const current = await resolveAccount({
          tenantId,
          connectionId: candidate.connectionId,
          accountLinkId: candidate.accountLinkId,
          session,
        });
        if (current.connection.environment !== config.environment) {
          throw financeError(409, 'ENABLE_BANKING_CONNECTION_NOT_ACTIVE');
        }
        const usableIdentities = candidate.entryReferenceDigests.filter(
          ({ keyVersion }) => config.dataKeys.has(keyVersion),
        );
        if (usableIdentities.length === 0) {
          throw financeError(503, 'ENABLE_BANKING_ENCRYPTION_KEY_UNAVAILABLE');
        }
        const existingTransaction =
          await transactionRepository.findByTenantAndId(
            tenantId,
            candidateTransactionId,
            { session },
          );
        if (
          !existingTransaction ||
          String(existingTransaction.accountId) !== String(current.account._id)
        ) {
          throw financeError(409, 'FINANCE_BANK_REVIEW_CONFLICT');
        }
        const currentFingerprint =
          existingTransaction.eventCandidateFingerprint?.signature
            ? existingTransaction.eventCandidateFingerprint
            : createEventCandidateFingerprint({
                tenantId: String(tenantId),
                accountId: String(current.account._id),
                bookingDate: existingTransaction.bookingDate,
                amountMinor: existingTransaction.amountMinor,
                currency: existingTransaction.currency,
                description: existingTransaction.description,
                counterparty: existingTransaction.counterparty ?? '',
              });
        const normalized = candidate.normalizedTransaction;
              const incomingFingerprint = createEventCandidateFingerprint({
                tenantId: String(tenantId),
                accountId: String(current.account._id),
                bookingDate: normalized.bookingDate,
                amountMinor: normalized.amountMinor,
                currency: normalized.currency,
                description: normalized.description,
                counterparty: normalized.counterparty ?? '',
              });
        const exactCandidate =
                currentFingerprint.signature === incomingFingerprint.signature &&
          Math.abs(
            dateDifference(
                    currentFingerprint.bookingDate,
                    incomingFingerprint.bookingDate,
            ),
          ) <= DEDUPLICATION_WINDOW_DAYS;
        const sameValueWithinWindow =
          existingTransaction.amountMinor === normalized.amountMinor &&
          existingTransaction.currency === normalized.currency &&
          Math.abs(
            dateDifference(
              existingTransaction.bookingDate,
              normalized.bookingDate,
            ),
          ) <= DEDUPLICATION_WINDOW_DAYS;
        if (!exactCandidate && !sameValueWithinWindow) {
          throw financeError(409, 'FINANCE_BANK_REVIEW_CONFLICT');
        }
        const duplicate =
          await transactionRepository.findByTenantAccountBankIdentity({
            tenantId,
            accountId: current.account._id,
            provider: PROVIDER,
            environment: current.connection.environment,
            identityDigests: usableIdentities,
            session,
          });
        if (duplicate) {
          throw financeError(409, 'FINANCE_BANK_REVIEW_ALREADY_IMPORTED');
        }
        const linked =
          await transactionRepository.updateBankIdentityForTenantAccount({
            tenantId,
            accountId: current.account._id,
            transactionId: candidateTransactionId,
            provider: PROVIDER,
            environment: current.connection.environment,
            identityDigests: usableIdentities,
            session,
          });
        if (!linked) {
          throw financeError(409, 'FINANCE_BANK_REVIEW_CONFLICT');
        }
        resolutionTransactionId = linked._id;
        await auditRepository.create(
          {
            tenantId,
            actorUserId: userId,
            entityType: 'transaction',
            entityId: String(linked._id),
            action: 'updated',
            changes: [
              {
                field: 'bankIdentityLinked',
                after: true,
              },
            ],
          },
          session,
        );
      } else if (
        ['import_distinct', 'booked'].includes(req.body.decision)
      ) {
        if (
          !candidate.normalizedTransaction ||
          candidate.normalizedTransaction.status !== 'BOOK' ||
          candidate.normalizedTransaction.amountMinor === 0 ||
          !candidate.entryReferenceDigests?.length
        ) {
          throw financeError(409, 'FINANCE_BANK_REVIEW_NOT_IMPORTABLE');
        }
        const current = await resolveAccount({
          tenantId,
          connectionId: candidate.connectionId,
          accountLinkId: candidate.accountLinkId,
          session,
        });
        if (
          current.connection.environment !== config.environment ||
          String(current.account._id) !== String(candidate.financeAccountId)
        ) {
          throw financeError(409, 'ENABLE_BANKING_ACCOUNT_NOT_LINKED');
        }
        account = current.account;
        const usableIdentities = candidate.entryReferenceDigests.filter(
          ({ keyVersion }) => config.dataKeys.has(keyVersion),
        );
        if (usableIdentities.length === 0) {
          throw financeError(503, 'ENABLE_BANKING_ENCRYPTION_KEY_UNAVAILABLE');
        }
        const duplicate =
          await transactionRepository.findByTenantAccountBankIdentity({
            tenantId,
            accountId: account._id,
            provider: PROVIDER,
            environment: current.connection.environment,
            identityDigests: usableIdentities,
            session,
          });
        if (duplicate) {
          throw financeError(409, 'FINANCE_BANK_REVIEW_ALREADY_IMPORTED');
        }
        const transaction = await importBankTransaction({
          tenantId,
          userId,
          account,
          runId: candidate.syncRunId,
          item: {
            entryReference: undefined,
            transaction: candidate.normalizedTransaction,
          },
          config,
          storedIdentities: usableIdentities,
          session,
        });
        resolutionTransactionId = transaction._id;
        await accountRepository.bumpLedgerRevision(
          tenantId,
          account._id,
          { session, updatedBy: userId },
        );
      } else if (candidateTransactionId) {
        throw financeError(400, 'FINANCE_BANK_REVIEW_DECISION_INVALID');
      }

      const updated = await syncRepository.updateCandidate(
        tenantId,
        candidateId,
        {
          status: 'resolved',
          decision: req.body.decision,
          ...(resolutionTransactionId ? { resolutionTransactionId } : {}),
          resolvedAt: now(),
        },
        { session },
      );
      if (!updated) throw financeError(409, 'FINANCE_BANK_REVIEW_CONFLICT');
      await auditRepository.create(
        {
          tenantId,
          actorUserId: userId,
          entityType: 'bankSync',
          entityId: String(candidate.syncRunId),
          action: 'reviewed',
          changes: [
            {
              field: 'candidate',
              before: 'pending',
              after: req.body.decision,
            },
          ],
        },
        session,
      );
      return updated;
    });
    return serializeCandidate(resolved);
  };

  const listBalances = async (req) => {
    const tenantId = req.life.tenant._id;
    await requireCurrentFinanceAccess(req.user._id, tenantId);
    const accountId = requireResourceId(req.params?.financeAccountId);
    const account = await accountRepository.findByTenantAndId(
      tenantId,
      accountId,
    );
    if (!account) throw financeError(404, 'FINANCE_ACCOUNT_NOT_FOUND');
    const snapshots = await syncRepository.latestSnapshotsByAccount(
      tenantId,
      accountId,
    );
    const asOf = today(now());
    const calculateLedger = async (targetDate) => {
      if (account.openingBalanceMinor === undefined) return null;
      if (account.openingDate > targetDate) return null;
      let amount = BigInt(account.openingBalanceMinor);
      const cursor = transactionRepository.findBookedForAccountAfter(
        tenantId,
        accountId,
        account.openingDate,
        targetDate,
      );
      try {
        for await (const transaction of cursor) {
          amount += BigInt(transaction.amountMinor);
        }
      } finally {
        await cursor.close();
      }
      if (
        amount > BigInt(Number.MAX_SAFE_INTEGER) ||
        amount < BigInt(Number.MIN_SAFE_INTEGER)
      ) {
        throw financeError(422, 'FINANCE_TOTAL_OUT_OF_RANGE');
      }
      return Number(amount);
    };
    const ledger = await calculateLedger(asOf);
    const closingBookedBalance = snapshots.find(
      (snapshot) =>
        snapshot.balanceType === 'CLBD' &&
        snapshot.currency === account.currency &&
        snapshot.referenceDate,
    );
    const comparisonLedger = closingBookedBalance
      ? await calculateLedger(closingBookedBalance.referenceDate)
      : null;
    const difference =
      comparisonLedger === null || !closingBookedBalance
        ? undefined
        : safeDifference(
            comparisonLedger,
            closingBookedBalance.amountMinor,
          );
    const ledgerUnavailableReason =
      account.openingBalanceMinor === undefined
        ? 'opening_balance_required'
        : 'before_opening_date';
    const comparisonUnavailableReason =
      !closingBookedBalance
        ? 'dated_closing_booked_balance_required'
        : comparisonLedger === null
          ? ledgerUnavailableReason
          : 'comparison_out_of_range';
    return {
      accountId: String(accountId),
      currency: account.currency,
      ledger:
        ledger === null
          ? { status: 'unavailable', reason: ledgerUnavailableReason }
          : { status: 'available', amountMinor: ledger },
      snapshots: snapshots.map((snapshot) => ({
        balanceType: snapshot.balanceType,
        amountMinor: snapshot.amountMinor,
        currency: snapshot.currency,
        ...(snapshot.referenceDate
          ? { referenceDate: snapshot.referenceDate }
          : {}),
        capturedAt: snapshot.capturedAt,
        syncRunId: String(snapshot.syncRunId),
      })),
      comparison:
        comparisonLedger === null ||
        !closingBookedBalance ||
        difference === undefined
          ? {
              status: 'unavailable',
              reason: comparisonUnavailableReason,
            }
          : {
              status: 'comparison_only',
              balanceType: 'CLBD',
              referenceDate: closingBookedBalance.referenceDate,
              ledgerAmountMinor: comparisonLedger,
              bankAmountMinor: closingBookedBalance.amountMinor,
              differenceMinor: difference,
              note: 'A difference is not a reconciliation decision.',
            },
    };
  };

  return Object.freeze({
    runSync,
    setExcluded,
    listRuns,
    listCandidates,
    resolveCandidate,
    listBalances,
  });
};

export const financeBankSyncService = createFinanceBankSyncService();
