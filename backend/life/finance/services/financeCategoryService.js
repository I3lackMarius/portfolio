import { FINANCE_DEFAULT_CATEGORIES } from '../domain/categories.js';
import { financeAuditRepository } from '../repositories/financeAuditRepository.js';
import { financeCategoryRepository } from '../repositories/financeCategoryRepository.js';
import {
  assertSameIdempotentRequest,
  hashIdempotencyKey,
  hashRequest,
} from '../idempotency.js';
import {
  assertAllowedKeys,
  financeError,
  requireObjectId,
  requireOwner,
} from '../financeErrors.js';
import { runFinanceTransaction } from './transactionRunner.js';
import {
  createAuditEntry,
  isDuplicateKeyError,
  requestContext,
  requireEnum,
  requireText,
} from './serviceHelpers.js';

const serializeCategory = (category) => ({
  id: String(category._id),
  name: category.name,
  kind: category.kind,
  status: category.status,
  system: false,
});

export const financeCategoryService = {
  async list(req) {
    const { tenantId } = requestContext(req);
    const [custom] = await Promise.all([
      financeCategoryRepository.listByTenant(tenantId, {
        includeArchived: true,
      }),
    ]);
    return {
      categories: [
        ...FINANCE_DEFAULT_CATEGORIES.map((category) => ({
          ...category,
          status: 'active',
          system: true,
        })),
        ...custom.map(serializeCategory),
      ],
    };
  },

  async create(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    assertAllowedKeys(req.body, ['name', 'kind']);
    const name = requireText(req.body.name, { max: 60 });
    const kind = requireEnum(req.body.kind, ['income', 'expense']);
    const keyHash = hashIdempotencyKey(
      req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'],
    );
    const requestHashValue = hashRequest({ name, kind });
    const existing =
      await financeCategoryRepository.findByTenantAndIdempotencyKey(
        tenantId,
        keyHash,
      );
    if (existing) {
      assertSameIdempotentRequest(existing, requestHashValue);
      return serializeCategory(existing);
    }

    try {
      const category = await runFinanceTransaction(async (session) => {
        const replay =
          await financeCategoryRepository.findByTenantAndIdempotencyKey(
            tenantId,
            keyHash,
            { session },
          );
        if (replay) {
          assertSameIdempotentRequest(replay, requestHashValue);
          return replay;
        }
        const created = await financeCategoryRepository.create(
          {
            tenantId,
            name,
            normalizedName: name.toLocaleLowerCase('en-US'),
            kind,
            status: 'active',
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
            entityType: 'category',
            entityId: created._id,
            action: 'created',
            changes: [
              { field: 'name', after: created.name },
              { field: 'kind', after: created.kind },
            ],
          }),
          session,
        );
        return created;
      });
      return serializeCategory(category);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const duplicate =
          await financeCategoryRepository.findByTenantAndIdempotencyKey(
            tenantId,
            keyHash,
          );
        if (duplicate) {
          assertSameIdempotentRequest(duplicate, requestHashValue);
          return serializeCategory(duplicate);
        }
        throw financeError(409, 'FINANCE_CATEGORY_ALREADY_EXISTS');
      }
      throw error;
    }
  },

  async update(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    assertAllowedKeys(req.body, ['name', 'status']);
    if (Object.keys(req.body).length === 0) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED');
    }
    const categoryId = requireObjectId(req.params?.categoryId);
    const category = await financeCategoryRepository.findByTenantAndId(
      tenantId,
      categoryId,
    );
    if (!category) throw financeError(404, 'FINANCE_CATEGORY_NOT_FOUND');

    const changes = [];
    if (Object.hasOwn(req.body, 'name')) {
      const name = requireText(req.body.name, { max: 60 });
      if (name !== category.name) {
        changes.push({ field: 'name', before: category.name, after: name });
        category.name = name;
      }
    }
    if (Object.hasOwn(req.body, 'status')) {
      const status = requireEnum(req.body.status, ['active', 'archived']);
      if (status !== category.status) {
        changes.push({
          field: 'status',
          before: category.status,
          after: status,
        });
        category.status = status;
        category.archivedAt = status === 'archived' ? new Date() : null;
        category.archivedBy = status === 'archived' ? userId : null;
      }
    }
    if (!changes.length) return serializeCategory(category);

    try {
      const updated = await runFinanceTransaction(async (session) => {
        const current = await financeCategoryRepository.findByTenantAndId(
          tenantId,
          categoryId,
          { session },
        );
        if (!current) throw financeError(404, 'FINANCE_CATEGORY_NOT_FOUND');
        if (current.updatedAt.getTime() !== category.updatedAt.getTime()) {
          throw financeError(409, 'FINANCE_CATEGORY_CHANGED');
        }
        current.name = category.name;
        current.normalizedName = category.name.toLocaleLowerCase('en-US');
        current.status = category.status;
        current.archivedAt = category.archivedAt;
        current.archivedBy = category.archivedBy;
        const saved = await current.save({ session });
        await financeAuditRepository.create(
          createAuditEntry({
            tenantId,
            actorUserId: userId,
            entityType: 'category',
            entityId: categoryId,
            action:
              category.status === 'archived'
                ? 'archived'
                : category.status === 'active'
                  ? 'restored'
                  : 'updated',
            changes,
          }),
          session,
        );
        return saved;
      });
      return serializeCategory(updated);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw financeError(409, 'FINANCE_CATEGORY_ALREADY_EXISTS');
      }
      throw error;
    }
  },
};
