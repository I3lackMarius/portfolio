import { financeAuditRepository } from '../repositories/financeAuditRepository.js';
import { financeError, requireOwner, requireObjectId } from '../financeErrors.js';
import { runFinanceTransaction } from './transactionRunner.js';
import {
  createAuditEntry,
  isDuplicateKeyError,
  requireText,
  requestContext,
} from './serviceHelpers.js';
import {
  balanceSheetIdempotencyHash,
  balanceSheetRequestHash,
  groupValuationsByRecord,
  parseBalanceSheetAsOf,
  parseBalanceSheetCreateInput,
  parseNewValuationInput,
  serializeBalanceSheetRecord,
} from './financeBalanceSheetHelpers.js';

const serializeValuation = (valuation, amountField) => ({
  id: String(valuation._id),
  valuationDate: valuation.valuationDate,
  [amountField]: valuation[amountField],
  note: valuation.note ?? '',
});

export const createFinanceBalanceSheetService = ({
  entityName,
  collectionName,
  auditEntityType,
  valuationAuditEntityType,
  recordField,
  amountField,
  amountInputField,
  kinds,
  allowZero,
  repository,
  additionalAllowedFields = [],
  parseAdditionalFields,
  revisionField,
}) => {
  const findRecord = (tenantId, id, options) =>
    repository[`find${entityName}ByTenantAndId`](tenantId, id, options);
  const findRecordByKey = (tenantId, key) =>
    repository[`find${entityName}ByIdempotencyKey`](tenantId, key);
  const findValuationByKey = (tenantId, key) =>
    repository[`find${entityName}ValuationByIdempotencyKey`](tenantId, key);
  const listRecords = (tenantId, options) =>
    repository[
      `list${collectionName[0].toUpperCase()}${collectionName.slice(1)}`
    ](tenantId, options);
  const listValuations = (tenantId, ids, asOf) =>
    repository[`list${entityName}Valuations`](tenantId, ids, asOf);
  const createRecord = (data, session) =>
    repository[`create${entityName}`](data, session);
  const createValuation = (data, session) =>
    repository[`create${entityName}Valuation`](data, session);
  const serialize = (record, history) =>
    serializeBalanceSheetRecord(record, history, { amountField });

  const list = async (req, { includeArchived: forceIncludeArchived = false } = {}) => {
    const { tenantId } = requestContext(req);
    const asOf = parseBalanceSheetAsOf(req.query?.asOf);
    const includeArchived =
      forceIncludeArchived || req.query?.includeArchived === 'true';
    const records = await listRecords(tenantId, { includeArchived });
    const valuations = await listValuations(
      tenantId,
      records.map((record) => record._id),
      asOf,
    );
    const grouped = groupValuationsByRecord(records, valuations, recordField);
    return {
      asOf,
      [collectionName.toLowerCase()]: grouped.map(({ record, history }) =>
        serialize(record, history),
      ),
    };
  };

  const create = async (req) => {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const input = parseBalanceSheetCreateInput(req.body, {
      kinds,
      amountField: amountInputField,
      allowZero,
      additionalAllowedFields,
      parseAdditionalFields,
    });
    const keyHash = balanceSheetIdempotencyHash(req);
    const inputHash = balanceSheetRequestHash(input);
    const existing = await findRecordByKey(tenantId, keyHash);
    if (existing) {
      if (existing.requestHash !== inputHash) {
        throw financeError(409, 'IDEMPOTENCY_KEY_REUSED');
      }
      const valuation = await findValuationByKey(tenantId, keyHash);
      return serialize(existing, valuation ? [valuation] : []);
    }

    try {
      const result = await runFinanceTransaction(async (session) => {
        const record = await createRecord(
          {
            tenantId,
            name: input.name,
            kind: input.kind,
            currency: input.currency,
            ...(input.recordFields ?? {}),
            status: 'active',
            createdBy: userId,
            updatedBy: userId,
            idempotencyKeyHash: keyHash,
            requestHash: inputHash,
          },
          session,
        );
        const valuation = await createValuation(
          {
            tenantId,
            [recordField]: record._id,
            valuationDate: input.valuationDate,
            [amountField]: input.amountMinor,
            currency: input.currency,
            ...(input.note ? { note: input.note } : {}),
            createdBy: userId,
            idempotencyKeyHash: keyHash,
            requestHash: inputHash,
          },
          session,
        );
        await financeAuditRepository.create(
          createAuditEntry({
            tenantId,
            actorUserId: userId,
            entityType: auditEntityType,
            entityId: record._id,
            action: 'created',
            changes: [
              { field: 'name', after: input.name },
              { field: 'kind', after: input.kind },
              { field: 'currency', after: input.currency },
            ],
          }),
          session,
        );
        await financeAuditRepository.create(
          createAuditEntry({
            tenantId,
            actorUserId: userId,
            entityType: valuationAuditEntityType,
            entityId: valuation._id,
            action: 'valued',
            changes: [
              { field: amountField, after: input.amountMinor },
              { field: 'valuationDate', after: input.valuationDate },
            ],
          }),
          session,
        );
        return { record, valuation };
      });
      return serialize(result.record, [result.valuation]);
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      const replay = await findRecordByKey(tenantId, keyHash);
      if (replay) {
        if (replay.requestHash !== inputHash) {
          throw financeError(409, 'IDEMPOTENCY_KEY_REUSED');
        }
        const valuation = await findValuationByKey(tenantId, keyHash);
        return serialize(replay, valuation ? [valuation] : []);
      }
      throw financeError(409, 'FINANCE_CONFLICT');
    }
  };

  const addValuation = async (req) => {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const id = requireObjectId(req.params?.[`${entityName.toLowerCase()}Id`]);
    const record = await findRecord(tenantId, id);
    if (!record) throw financeError(404, `FINANCE_${entityName.toUpperCase()}_NOT_FOUND`);
    if (record.status !== 'active') {
      throw financeError(409, 'FINANCE_RECORD_ARCHIVED');
    }
    const input = parseNewValuationInput(req.body, {
      amountField: amountInputField,
      currency: record.currency,
      allowZero,
    });
    const keyHash = balanceSheetIdempotencyHash(req);
    const requestHashValue = balanceSheetRequestHash({
      recordId: String(record._id),
      ...input,
    });
    const existing = await findValuationByKey(tenantId, keyHash);
    if (existing) {
      if (existing.requestHash !== requestHashValue) {
        throw financeError(409, 'IDEMPOTENCY_KEY_REUSED');
      }
      return serializeValuation(existing, amountField);
    }

    try {
      const valuation = await runFinanceTransaction(async (session) => {
        const current = await findRecord(tenantId, id, { session });
        if (!current) {
          throw financeError(404, `FINANCE_${entityName.toUpperCase()}_NOT_FOUND`);
        }
        if (current.status !== 'active') {
          throw financeError(409, 'FINANCE_RECORD_ARCHIVED');
        }
        if (revisionField) {
          const bumped = await repository[
            `bump${entityName}Revision`
          ](tenantId, id, current[revisionField], session, userId);
          if (!bumped) throw financeError(409, 'FINANCE_RECORD_CHANGED');
        }
        const created = await createValuation(
          {
            tenantId,
            [recordField]: id,
            valuationDate: input.valuationDate,
            [amountField]: input.amountMinor,
            currency: current.currency,
            ...(input.note ? { note: input.note } : {}),
            createdBy: userId,
            idempotencyKeyHash: keyHash,
            requestHash: requestHashValue,
          },
          session,
        );
        await financeAuditRepository.create(
          createAuditEntry({
            tenantId,
            actorUserId: userId,
            entityType: valuationAuditEntityType,
            entityId: created._id,
            action: 'valued',
            changes: [
              { field: amountField, after: input.amountMinor },
              { field: 'valuationDate', after: input.valuationDate },
            ],
          }),
          session,
        );
        return created;
      });
      return serializeValuation(valuation, amountField);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const replay = await findValuationByKey(tenantId, keyHash);
        if (replay) {
          if (replay.requestHash !== requestHashValue) {
            throw financeError(409, 'IDEMPOTENCY_KEY_REUSED');
          }
          return serializeValuation(replay, amountField);
        }
        throw financeError(409, 'FINANCE_VALUATION_DATE_ALREADY_EXISTS');
      }
      throw error;
    }
  };

  const update = async (req) => {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const id = requireObjectId(req.params?.[`${entityName.toLowerCase()}Id`]);
    const body = req.body;
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).length === 0 ||
      Object.keys(body).some((key) => !['name', 'status'].includes(key))
    ) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED');
    }
    const current = await findRecord(tenantId, id);
    if (!current) throw financeError(404, `FINANCE_${entityName.toUpperCase()}_NOT_FOUND`);
    const changes = [];
    if (Object.hasOwn(body, 'name')) {
      const name = requireText(body.name, {
        max: 100,
        code: 'FINANCE_VALIDATION_FAILED',
      });
      if (name !== current.name) {
        changes.push({ field: 'name', before: current.name, after: name });
      }
    }
    if (Object.hasOwn(body, 'status')) {
      if (!['active', 'archived'].includes(body.status)) {
        throw financeError(400, 'FINANCE_VALIDATION_FAILED');
      }
      if (body.status !== current.status) {
        changes.push({
          field: 'status',
          before: current.status,
          after: body.status,
        });
      }
    }
    if (!changes.length) {
      const asOf = parseBalanceSheetAsOf(req.query?.asOf);
      const history = await listValuations(tenantId, [id], asOf);
      return serialize(current, history);
    }

    const updated = await runFinanceTransaction(async (session) => {
      const latest = await findRecord(tenantId, id, { session });
      if (!latest) {
        throw financeError(404, `FINANCE_${entityName.toUpperCase()}_NOT_FOUND`);
      }
      if (latest.updatedAt.getTime() !== current.updatedAt.getTime()) {
        throw financeError(409, 'FINANCE_RECORD_CHANGED');
      }
      if (revisionField) {
        const bumped = await repository[
          `bump${entityName}Revision`
        ](tenantId, id, latest[revisionField], session, userId);
        if (!bumped) throw financeError(409, 'FINANCE_RECORD_CHANGED');
        latest[revisionField] = bumped[revisionField];
      }
      for (const { field, after } of changes) latest[field] = after;
      latest.updatedBy = userId;
      const saved = await latest.save({ session });
      await financeAuditRepository.create(
        createAuditEntry({
          tenantId,
          actorUserId: userId,
          entityType: auditEntityType,
          entityId: id,
          action:
            body.status === 'archived'
              ? 'archived'
              : body.status === 'active'
                ? 'restored'
                : 'updated',
          changes,
        }),
        session,
      );
      return saved;
    });
    const history = await listValuations(tenantId, [id], parseBalanceSheetAsOf());
    return serialize(updated, history);
  };

  return { list, create, addValuation, update };
};
