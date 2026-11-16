import {
  classifyTransactionMatch,
  createEventCandidateFingerprint,
  createExactFingerprint,
} from '../domain/deduplication.js';
import { validateCanonicalTransaction } from '../domain/transactions.js';
import {
  assertAllowedKeys,
  financeError,
  requireObjectId,
  requireOwner,
} from '../financeErrors.js';
import { financeAccountRepository } from '../repositories/financeAccountRepository.js';
import { financeAuditRepository } from '../repositories/financeAuditRepository.js';
import { financeImportRepository } from '../repositories/financeImportRepository.js';
import { financeTransactionRepository } from '../repositories/financeTransactionRepository.js';
import { financeInvestmentRepository } from '../repositories/financeInvestmentRepository.js';
import { IMPORT_LIMITS } from '../import/limits.js';
import { detectAndParseImportFile } from '../import/fileDetection.js';
import { normalizeImportRows, validateImportMapping } from '../import/normalizer.js';
import { createAuditEntry, requestContext } from './serviceHelpers.js';
import { runFinanceTransaction } from './transactionRunner.js';
import { categorizeFinanceMovement } from './categoryRuleApplicator.js';

const STAGING_EXPIRY = IMPORT_LIMITS.stagingRetentionMs;
const COMMITTED_EXPIRY = IMPORT_LIMITS.committedRetentionMs;
const CANCELLED_EXPIRY = IMPORT_LIMITS.cancelledRetentionMs;

const safeFileName = (value) => {
  const name =
    typeof value === 'string'
      ? value
          .split(/[\\/]/)
          .at(-1)
          .split('')
          .filter((character) => {
            const code = character.charCodeAt(0);
            return code >= 32 && code !== 127;
          })
          .join('')
      : '';
  return (name || 'statement').slice(0, 128);
};

const expiresAt = (duration) => new Date(Date.now() + duration);

const hasRowContent = (row) =>
  row.cells.some(
    (cell) => cell !== null && cell !== undefined && String(cell).trim() !== '',
  );

const serializeBatch = (batch) => ({
  id: String(batch._id),
  accountId: String(batch.accountId),
  fileName: batch.fileName,
  format: batch.format,
  adapter: batch.adapter,
  status: batch.status,
  version: batch.version,
  selectedWorksheet: batch.selectedWorksheet,
  worksheets: batch.worksheets,
  delimiter: batch.delimiter,
  mapping: batch.mapping,
  counts: batch.counts,
  expiresAt: batch.expiresAt,
  createdAt: batch.createdAt,
  updatedAt: batch.updatedAt,
});

const serializeRow = (row) => ({
  id: String(row._id),
  worksheet: row.worksheet,
  sourceRowNumber: row.sourceRowNumber,
  cells: row.cells,
  ...(row.header ? { header: row.header } : {}),
  ...(row.transaction ? { transaction: row.transaction } : {}),
  status: row.status,
  ...(row.errorCode ? { errorCode: row.errorCode } : {}),
  ...(row.candidateTransactionIds?.length
    ? {
        candidateTransactionIds: row.candidateTransactionIds.map(String),
      }
    : {}),
  ...(row.decision ? { decision: row.decision } : {}),
});

const requireBatch = async (tenantId, batchId, { session } = {}) => {
  const batch = await financeImportRepository.findBatchByTenantAndId(
    tenantId,
    batchId,
    { session },
  );
  if (!batch) throw financeError(404, 'FINANCE_IMPORT_BATCH_NOT_FOUND');
  if (batch.status === 'cancelled' || batch.status === 'confirmed') {
    throw financeError(409, 'FINANCE_IMPORT_BATCH_CLOSED');
  }
  return batch;
};

const parseVersion = (value) => {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw financeError(400, 'FINANCE_IMPORT_VERSION_INVALID');
  }
  return value;
};

const parsePage = (query = {}) => {
  const limit = Number(query.limit ?? IMPORT_LIMITS.previewPageSize);
  const offset = Number(query.offset ?? 0);
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > IMPORT_LIMITS.maxPreviewPageSize ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > IMPORT_LIMITS.maxRows
  ) {
    throw financeError(400, 'FINANCE_IMPORT_PAGE_INVALID');
  }
  return { limit, offset };
};

const shiftDate = (date, days) =>
  new Date(Date.parse(`${date}T00:00:00.000Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);

const sourceKeyForSheet = (batch, worksheet) => {
  const index = batch.worksheets.findIndex(({ name }) => name === worksheet);
  if (index < 0) throw financeError(400, 'FINANCE_IMPORT_WORKSHEET_NOT_FOUND');
  return `${batch.adapter}.sheet-${index + 1}`;
};

const countsForRows = (rows, previous = {}) => ({
  total: rows.filter((row) => row.status !== 'uploaded').length,
  ready: rows.filter((row) => row.status === 'ready').length,
  invalid: rows.filter((row) => row.status === 'invalid').length,
  exactDuplicates: rows.filter((row) => row.status === 'exact_duplicate').length,
  reviewCandidates: rows.filter((row) => row.status === 'review_candidate').length,
  confirmed: previous.confirmed ?? 0,
  skipped: rows.filter((row) => row.decision === 'skip').length,
});

const loadPage = async (tenantId, batch, query) => {
  const { limit, offset } = parsePage(query);
  const allRows = await financeImportRepository.findRowsByTenantAndBatch(
    tenantId,
    batch._id,
  );
  const rows =
    batch.selectedWorksheet && batch.mapping
      ? allRows.filter(
          (row) =>
            row.worksheet === batch.selectedWorksheet &&
            row.sourceRowNumber > batch.mapping.headerRow &&
            hasRowContent(row),
        )
      : allRows;
  return {
    rows: rows.slice(offset, offset + limit).map(serializeRow),
    totalRows: rows.length,
    limit,
    offset,
  };
};

export const financeImportService = {
  async list(req) {
    const { tenantId } = requestContext(req);
    const limit = Number(req.query?.limit ?? 50);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      throw financeError(400, 'FINANCE_IMPORT_PAGE_INVALID');
    }
    const batches = await financeImportRepository.listBatches(tenantId, {
      limit,
      cursor: req.query?.cursor,
    });
    const hasMore = batches.length > limit;
    const page = hasMore ? batches.slice(0, limit) : batches;
    return {
      batches: page.map(serializeBatch),
      ...(hasMore && page.length
        ? { nextCursor: String(page.at(-1)._id) }
        : {}),
    };
  },

  async upload(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    if (!req.file?.buffer) throw financeError(400, 'FINANCE_IMPORT_FILE_REQUIRED');
    assertAllowedKeys(req.body, ['accountId', 'delimiter']);

    const accountId = requireObjectId(req.body?.accountId);
    const account = await financeAccountRepository.findByTenantAndId(
      tenantId,
      accountId,
    );
    if (!account || account.status !== 'active') {
      throw financeError(404, 'FINANCE_ACTIVE_ACCOUNT_NOT_FOUND');
    }
    if (
      await financeInvestmentRepository.findPortfolioByCashAccountId(
        tenantId,
        account._id,
      )
    ) {
      throw financeError(409, 'FINANCE_INVESTMENT_LEDGER_OPERATION_REQUIRED');
    }

    const delimiter =
      req.body?.delimiter === undefined || req.body.delimiter === 'auto'
        ? undefined
        : req.body.delimiter;
    const parsed = await detectAndParseImportFile(
      req.file.buffer,
      req.file.originalname,
      { delimiter },
    );
    const now = new Date();
    const batch = await runFinanceTransaction(async (session) => {
      const created = await financeImportRepository.createBatch(
        {
          tenantId,
          accountId,
          uploadedBy: userId,
          fileName: safeFileName(req.file.originalname),
          fileDigest: parsed.digest,
          format: parsed.format,
          adapter: parsed.adapter,
          status: 'uploaded',
          version: 1,
          worksheets: parsed.sheets.map(({ name, rows }) => ({
            name,
            rowCount: rows.length,
          })),
          counts: { total: 0 },
          expiresAt: new Date(now.getTime() + STAGING_EXPIRY),
        },
        session,
      );
      const stagedRows = parsed.sheets.flatMap(({ name, rows }) =>
        rows.map(({ sourceRowNumber, cells }) => ({
          tenantId,
          batchId: created._id,
          worksheet: name,
          sourceRowNumber,
          cells,
          status: 'uploaded',
          expiresAt: new Date(now.getTime() + STAGING_EXPIRY),
        })),
      );
      await financeImportRepository.createRows(stagedRows, session);
      created.counts = { ...created.counts, total: stagedRows.length };
      return created.save({ session });
    });

    return {
      batch: serializeBatch(batch),
      worksheets: parsed.sheets.map(({ name, rows }) => ({
        name,
        rowCount: rows.length,
        sample: rows.slice(0, IMPORT_LIMITS.maxHeaderRow).map(({ sourceRowNumber, cells }) => ({
          sourceRowNumber,
          cells,
        })),
      })),
    };
  },

  async get(req) {
    const { tenantId } = requestContext(req);
    const batch = await financeImportRepository.findBatchByTenantAndId(
      tenantId,
      req.params?.batchId,
    );
    if (!batch) throw financeError(404, 'FINANCE_IMPORT_BATCH_NOT_FOUND');
    return {
      batch: serializeBatch(batch),
      ...(await loadPage(tenantId, batch, req.query)),
    };
  },

  async preview(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const batchId = requireObjectId(req.params?.batchId);
    const worksheet =
      typeof req.body?.worksheet === 'string' ? req.body.worksheet : '';
    const mapping = validateImportMapping(req.body?.mapping);

    const result = await runFinanceTransaction(async (session) => {
      const batch = await requireBatch(tenantId, batchId, { session });
      if (!['uploaded', 'previewed'].includes(batch.status)) {
        throw financeError(409, 'FINANCE_IMPORT_BATCH_CANNOT_PREVIEW');
      }
      const stagingExpiry = expiresAt(STAGING_EXPIRY);
      await financeImportRepository.updateRowsExpiry(
        tenantId,
        batchId,
        stagingExpiry,
        { session },
      );
      const account = await financeAccountRepository.findByTenantAndId(
        tenantId,
        batch.accountId,
        { session },
      );
      if (!account || account.status !== 'active') {
        throw financeError(404, 'FINANCE_ACTIVE_ACCOUNT_NOT_FOUND');
      }
      if (
        await financeInvestmentRepository.findPortfolioByCashAccountId(
          tenantId,
          account._id,
          { session },
        )
      ) {
        throw financeError(409, 'FINANCE_INVESTMENT_LEDGER_OPERATION_REQUIRED');
      }
      const rows = await financeImportRepository.findRowsByTenantAndBatch(
        tenantId,
        batchId,
        { worksheet },
        { session },
      );
      if (rows.length === 0) {
        throw financeError(400, 'FINANCE_IMPORT_WORKSHEET_NOT_FOUND');
      }
      for (const row of rows) {
        row.header = undefined;
        row.transaction = undefined;
        row.status = 'uploaded';
        row.errorCode = undefined;
        row.decision = undefined;
        row.candidateTransactionIds = [];
        row.exactFingerprint = undefined;
        row.candidateFingerprint = undefined;
      }
      const normalized = normalizeImportRows(
        rows.map(({ sourceRowNumber, cells }) => ({ sourceRowNumber, cells })),
        mapping,
        account.currency,
      );
      const dataRows = rows.filter(
        (row) =>
          row.sourceRowNumber > mapping.headerRow && hasRowContent(row),
      );
      const normalizedBySourceRow = new Map(
        normalized.rows.map((row) => [row.sourceRowNumber, row]),
      );

      for (const row of dataRows) {
        const rowResult = normalizedBySourceRow.get(row.sourceRowNumber);
        if (!rowResult) continue;
        row.header = normalized.header;
        row.transaction = rowResult.transaction;
        row.status = rowResult.status;
        row.errorCode = rowResult.errorCode;
        row.decision = undefined;
        row.candidateTransactionIds = [];
        row.exactFingerprint = undefined;
        row.candidateFingerprint = undefined;

        if (rowResult.transaction) {
          const exactFingerprint = createExactFingerprint({
            tenantId: String(tenantId),
            accountId: String(batch.accountId),
            sourceKey: sourceKeyForSheet(batch, worksheet),
            fileDigest: batch.fileDigest,
            rowNumber: row.sourceRowNumber,
          });
          row.exactFingerprint = exactFingerprint;
          const exact = await financeTransactionRepository.findByTenantAccountFingerprint(
            tenantId,
            batch.accountId,
            exactFingerprint,
            { session },
          );
          if (exact) {
            row.status = 'exact_duplicate';
          } else {
            const eventCandidateFingerprint = createEventCandidateFingerprint({
              tenantId: String(tenantId),
              accountId: String(batch.accountId),
              ...rowResult.transaction,
            });
            row.candidateFingerprint = eventCandidateFingerprint.signature;
            const candidates =
              await financeTransactionRepository.findCandidatesByTenantAccount(
                tenantId,
                batch.accountId,
                eventCandidateFingerprint.signature,
                shiftDate(rowResult.transaction.bookingDate, -3),
                shiftDate(rowResult.transaction.bookingDate, 3),
                { session },
              );
            const matches = candidates.filter(
              (candidate) =>
                classifyTransactionMatch(
                  candidate,
                  {
                    exactFingerprint,
                    eventCandidateFingerprint,
                  },
                ) === 'review_candidate',
            );
            if (matches.length) {
              row.status = 'review_candidate';
              row.candidateTransactionIds = matches.map(({ _id }) => _id);
            }
          }
        }
        row.expiresAt = stagingExpiry;
        await row.save({ session });
      }

      const allRows = await financeImportRepository.findRowsByTenantAndBatch(
        tenantId,
        batchId,
        { worksheet },
        { session },
      );
      batch.status = 'previewed';
      batch.selectedWorksheet = worksheet;
      batch.mapping = mapping;
      batch.version += 1;
      batch.counts = countsForRows(allRows, batch.counts);
      batch.expiresAt = expiresAt(STAGING_EXPIRY);
      await batch.save({ session });

      await financeAuditRepository.create(
        createAuditEntry({
          tenantId,
          actorUserId: userId,
          entityType: 'importBatch',
          entityId: batch._id,
          action: 'updated',
          changes: [
            { field: 'selectedWorksheet', after: worksheet },
            { field: 'mapping', after: mapping },
          ],
        }),
        session,
      );
      return { batch, header: normalized.header, rows: allRows };
    });

    const { limit, offset } = parsePage(req.query);
    const previewRows = result.rows.filter(
      (row) =>
        row.sourceRowNumber > mapping.headerRow && hasRowContent(row),
    );
    return {
      batch: serializeBatch(result.batch),
      headers: result.header,
      totalRows: previewRows.length,
      rows: previewRows
        .slice(offset, offset + limit)
        .map(serializeRow),
      limit,
      offset,
    };
  },

  async decisions(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const batchId = requireObjectId(req.params?.batchId);
    const expectedVersion = parseVersion(req.body?.expectedVersion);
    const decisions = req.body?.decisions;
    if (!Array.isArray(decisions) || decisions.length < 1 || decisions.length > IMPORT_LIMITS.maxRows) {
      throw financeError(400, 'FINANCE_IMPORT_DECISIONS_INVALID');
    }
    const seen = new Set();
    const updates = [];
    for (const item of decisions) {
      if (
        !item ||
        typeof item !== 'object' ||
        !['import', 'skip'].includes(item.decision)
      ) {
        throw financeError(400, 'FINANCE_IMPORT_DECISIONS_INVALID');
      }
      const rowId = requireObjectId(item.rowId);
      if (seen.has(String(rowId))) {
        throw financeError(400, 'FINANCE_IMPORT_DECISIONS_INVALID');
      }
      seen.add(String(rowId));
      updates.push({ rowId, decision: item.decision });
    }

    const batch = await runFinanceTransaction(async (session) => {
      const current = await requireBatch(tenantId, batchId, { session });
      if (current.version !== expectedVersion) {
        throw financeError(409, 'FINANCE_IMPORT_BATCH_CHANGED');
      }
      if (!['previewed', 'partially_confirmed'].includes(current.status)) {
        throw financeError(409, 'FINANCE_IMPORT_BATCH_NOT_PREVIEWED');
      }
      const rows = await financeImportRepository.findRowsByTenantAndBatch(
        tenantId,
        batchId,
        { rowIds: updates.map(({ rowId }) => rowId) },
        { session },
      );
      if (rows.length !== updates.length) {
        throw financeError(400, 'FINANCE_IMPORT_ROW_NOT_FOUND');
      }
      const stagingExpiry = expiresAt(STAGING_EXPIRY);
      await financeImportRepository.updateRowsExpiry(
        tenantId,
        batchId,
        stagingExpiry,
        { session },
      );
      const decisionById = new Map(
        updates.map(({ rowId, decision }) => [String(rowId), decision]),
      );
      for (const row of rows) {
        const decision = decisionById.get(String(row._id));
        if (
          !['ready', 'review_candidate', 'exact_duplicate'].includes(row.status) ||
          (row.status === 'exact_duplicate' && decision !== 'skip')
        ) {
          throw financeError(400, 'FINANCE_IMPORT_DECISION_NOT_ALLOWED');
        }
        row.decision = decision;
        await row.save({ session });
      }
      current.version += 1;
      const allRows = await financeImportRepository.findRowsByTenantAndBatch(
        tenantId,
        batchId,
        {},
        { session },
      );
      current.counts.skipped = allRows.filter(
        (row) => row.decision === 'skip',
      ).length;
      current.expiresAt = expiresAt(STAGING_EXPIRY);
      await current.save({ session });
      await financeAuditRepository.create(
        createAuditEntry({
          tenantId,
          actorUserId: userId,
          entityType: 'importBatch',
          entityId: current._id,
          action: 'updated',
          changes: [{ field: 'decisionsUpdated', after: updates.length }],
        }),
        session,
      );
      return current;
    });
    return { batch: serializeBatch(batch) };
  },

  async confirm(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const batchId = requireObjectId(req.params?.batchId);
    const expectedVersion = parseVersion(req.body?.expectedVersion);
    const rowIds = req.body?.rowIds;
    if (
      !Array.isArray(rowIds) ||
      rowIds.length < 1 ||
      rowIds.length > IMPORT_LIMITS.maxCommitRows
    ) {
      throw financeError(400, 'FINANCE_IMPORT_CONFIRMATION_LIMIT_EXCEEDED');
    }
    const normalizedRowIds = rowIds.map((id) => requireObjectId(id));
    if (new Set(normalizedRowIds.map(String)).size !== normalizedRowIds.length) {
      throw financeError(400, 'FINANCE_IMPORT_ROWS_INVALID');
    }

    const result = await runFinanceTransaction(async (session) => {
      const batch = await requireBatch(tenantId, batchId, { session });
      if (batch.version !== expectedVersion) {
        throw financeError(409, 'FINANCE_IMPORT_BATCH_CHANGED');
      }
      if (!['previewed', 'partially_confirmed'].includes(batch.status)) {
        throw financeError(409, 'FINANCE_IMPORT_BATCH_NOT_PREVIEWED');
      }
      const account = await financeAccountRepository.findByTenantAndId(
        tenantId,
        batch.accountId,
        { session },
      );
      if (!account || account.status !== 'active') {
        throw financeError(404, 'FINANCE_ACTIVE_ACCOUNT_NOT_FOUND');
      }
      const rows = await financeImportRepository.findRowsByTenantAndBatch(
        tenantId,
        batchId,
        { rowIds: normalizedRowIds },
        { session },
      );
      if (
        rows.length !== normalizedRowIds.length ||
        rows.some(
          (row) =>
            row.decision !== 'import' ||
            !['ready', 'review_candidate'].includes(row.status) ||
            !row.transaction ||
            !row.exactFingerprint
        )
      ) {
        throw financeError(400, 'FINANCE_IMPORT_ROWS_INVALID');
      }
      const allRows = await financeImportRepository.findRowsByTenantAndBatch(
        tenantId,
        batchId,
        { worksheet: batch.selectedWorksheet },
        { session },
      );
      if (
        allRows.some(
          (row) =>
            ['ready', 'review_candidate'].includes(row.status) &&
            !row.decision
        )
      ) {
        throw financeError(409, 'FINANCE_IMPORT_REVIEW_INCOMPLETE');
      }

      const ledgerAccount = await financeAccountRepository.bumpLedgerRevision(
        tenantId,
        account._id,
        { session, updatedBy: userId },
      );
      if (!ledgerAccount) {
        throw financeError(409, 'FINANCE_ACCOUNT_NOT_ACTIVE');
      }
      const committedExpiry = expiresAt(COMMITTED_EXPIRY);
      await financeImportRepository.updateRowsExpiry(
        tenantId,
        batchId,
        committedExpiry,
        { session },
      );

      for (const row of rows) {
        const duplicate =
          await financeTransactionRepository.findByTenantAccountFingerprint(
            tenantId,
            account._id,
            row.exactFingerprint,
            { session },
          );
        if (duplicate) {
          throw financeError(409, 'FINANCE_IMPORT_DUPLICATE_CHANGED');
        }
        const { transaction } = row;
        const canonical = validateCanonicalTransaction(
          {
            id: `import-row-${row._id}`,
            tenantId: String(tenantId),
            accountId: String(account._id),
            ...transaction,
            status: 'booked',
            origin: 'import',
            provider: batch.adapter,
            sourceReference: {
              importBatchId: String(batch._id),
              importRowId: String(row._id),
            },
          },
          {
            id: String(ledgerAccount._id),
            tenantId: String(ledgerAccount.tenantId),
            name: ledgerAccount.name,
            type: ledgerAccount.type,
            currency: ledgerAccount.currency,
            status: ledgerAccount.status,
            origin: ledgerAccount.origin,
            provider: ledgerAccount.provider,
          },
        );
        const eventCandidateFingerprint = createEventCandidateFingerprint({
          tenantId: String(tenantId),
          accountId: String(account._id),
          ...transaction,
        });
        const explicitCategoryId = transaction.categoryId ?? canonical.categoryId;
        const classified = explicitCategoryId
          ? {
              movement: {
                categoryId: explicitCategoryId,
                categoryOrigin: 'manual',
                cashflowKind: transaction.kind,
                cashflowMinor: transaction.cashflowMinor,
              },
            }
          : await categorizeFinanceMovement(
              tenantId,
              {
                ...transaction,
                accountId: String(account._id),
                origin: 'import',
                cashflowKind: transaction.kind,
              },
              { session },
            );
        const created = await financeTransactionRepository.create(
          {
            tenantId,
            accountId: account._id,
            amountMinor: canonical.amountMinor,
            currency: canonical.currency,
            direction: canonical.direction,
            bookingDate: canonical.bookingDate,
            description: canonical.description,
            ...(canonical.counterparty
              ? { counterparty: canonical.counterparty }
              : {}),
            ...(classified.movement.categoryId
              ? { categoryId: classified.movement.categoryId }
              : {}),
            ...(classified.movement.categoryOrigin
              ? { categoryOrigin: classified.movement.categoryOrigin }
              : {}),
            cashflowKind:
              classified.movement.cashflowKind ?? transaction.kind,
            cashflowMinor:
              classified.movement.cashflowMinor ?? transaction.cashflowMinor,
            status: 'booked',
            origin: 'import',
            provider: batch.adapter,
            sourceReference: canonical.sourceReference,
            exactFingerprint: row.exactFingerprint,
            eventCandidateFingerprint,
            createdBy: userId,
            updatedBy: userId,
          },
          session,
        );
        row.status = 'confirmed';
        await row.save({ session });
        await financeAuditRepository.create(
          createAuditEntry({
            tenantId,
            actorUserId: userId,
            entityType: 'transaction',
            entityId: created._id,
            action: 'created',
            changes: [
              { field: 'origin', after: 'import' },
              { field: 'bookingDate', after: created.bookingDate },
              { field: 'amountMinor', after: created.amountMinor },
              { field: 'accountId', after: String(created.accountId) },
              { field: 'importBatchId', after: String(batch._id) },
              { field: 'importRowId', after: String(row._id) },
            ],
          }),
          session,
        );
      }

      const remaining = allRows.filter(
        (row) =>
          ['ready', 'review_candidate'].includes(row.status) &&
          row.decision === 'import' &&
          !normalizedRowIds.some((id) => String(id) === String(row._id)),
      ).length;
      batch.version += 1;
      batch.status = remaining ? 'partially_confirmed' : 'confirmed';
      batch.counts.confirmed += rows.length;
      batch.expiresAt = committedExpiry;
      await batch.save({ session });
      await financeAuditRepository.create(
        createAuditEntry({
          tenantId,
          actorUserId: userId,
          entityType: 'importBatch',
          entityId: batch._id,
          action: 'imported',
          changes: [{ field: 'confirmedRows', after: rows.length }],
        }),
        session,
      );
      return { batch, importedCount: rows.length, remaining };
    });

    return {
      batch: serializeBatch(result.batch),
      importedCount: result.importedCount,
      remaining: result.remaining,
    };
  },

  async cancel(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const batchId = requireObjectId(req.params?.batchId);
    const batch = await runFinanceTransaction(async (session) => {
      const current = await requireBatch(tenantId, batchId, { session });
      const cancelledExpiry = expiresAt(CANCELLED_EXPIRY);
      await financeImportRepository.updateRowsExpiry(
        tenantId,
        batchId,
        cancelledExpiry,
        { session },
      );
      current.status = 'cancelled';
      current.version += 1;
      current.expiresAt = cancelledExpiry;
      await current.save({ session });
      await financeAuditRepository.create(
        createAuditEntry({
          tenantId,
          actorUserId: userId,
          entityType: 'importBatch',
          entityId: current._id,
          action: 'updated',
          changes: [{ field: 'status', after: 'cancelled' }],
        }),
        session,
      );
      return current;
    });
    return { batch: serializeBatch(batch) };
  },
};
