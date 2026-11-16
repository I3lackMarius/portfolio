import { createHash } from 'node:crypto';
import { getDefaultFinanceCategory } from '../domain/categories.js';
import {
  CATEGORY_RULE_LIMITS,
  applyCategoryRule,
  validateCategoryRule,
} from '../domain/categorizationRules.js';
import { financeAccountRepository } from '../repositories/financeAccountRepository.js';
import { financeAuditRepository } from '../repositories/financeAuditRepository.js';
import { financeCategoryRepository } from '../repositories/financeCategoryRepository.js';
import { financeCategoryRuleRepository } from '../repositories/financeCategoryRuleRepository.js';
import { financeTransactionRepository } from '../repositories/financeTransactionRepository.js';
import { assertSameIdempotentRequest, hashIdempotencyKey, hashRequest } from '../idempotency.js';
import {
  assertAllowedKeys,
  financeError,
  requireObjectId,
  requireOwner,
} from '../financeErrors.js';
import { runFinanceTransaction } from './transactionRunner.js';
import { createAuditEntry, isDuplicateKeyError, requestContext, requireDateOnly, requireText } from './serviceHelpers.js';

const hash = (value) => createHash('sha256').update(value, 'utf8').digest('hex');
const PREVIEW_TTL_MS = 24 * 60 * 60 * 1000;

const serializeRule = (rule) => ({
  id: String(rule._id),
  name: rule.name,
  active: rule.active,
  priority: rule.priority,
  conditions: rule.conditions.map((condition) => ({
    field: condition.field,
    operator: condition.operator,
    value: condition.value,
  })),
  categoryId: rule.categoryId,
  kind: rule.kind,
  createdAt: rule.createdAt,
  updatedAt: rule.updatedAt,
});

const readRuleInput = (body, kind) => {
  assertAllowedKeys(body, [
    'name',
    'active',
    'priority',
    'conditions',
    'categoryId',
  ]);
  if (
    body.active !== undefined &&
    typeof body.active !== 'boolean'
  ) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED');
  }
  const normalized = validateCategoryRule({
    name: body.name,
    active: body.active,
    priority: body.priority,
    conditions: body.conditions,
    categoryId: body.categoryId,
    kind,
  });
  return {
    ...normalized,
    categoryId: requireText(body.categoryId, { max: 128 }),
  };
};
const validateRuleTarget = async (tenantId, categoryId, { session } = {}) => {
  const systemCategory = getDefaultFinanceCategory(categoryId);
  if (systemCategory) return systemCategory.kind;
  const category = await financeCategoryRepository.findByTenantAndId(
    tenantId,
    categoryId,
    { session },
  );
  if (!category || category.status !== 'active') {
    throw financeError(400, 'FINANCE_CATEGORY_INVALID');
  }
  return category.kind;
};

const ruleFingerprint = (rules) =>
  hash(
    JSON.stringify(
      rules.map((rule) => ({
        id: String(rule._id),
        version: rule.__v ?? 0,
        updatedAt: rule.updatedAt?.toISOString?.() ?? null,
        name: rule.name,
        active: rule.active,
        priority: rule.priority,
        conditions: rule.conditions,
        categoryId: rule.categoryId,
        kind: rule.kind,
      })),
    ),
  );

const serializePreviewChange = (change, transactions, rules) => {
  const transaction = transactions.get(String(change.transactionId));
  const rule = rules.get(String(change.ruleId));
  return {
    transactionId: String(change.transactionId),
    bookingDate: transaction.bookingDate,
    description: transaction.description,
    amountMinor: transaction.amountMinor,
    currency: transaction.currency,
    previousCategoryId: change.beforeCategoryId ?? null,
    proposedCategoryId: change.afterCategoryId,
    ruleName: rule?.name ?? '',
  };
};

const serializePreview = (preview) => ({
  id: String(preview._id),
  status: preview.status,
  count: preview.changes.length,
  changes: preview.changes.map((change) => ({
    transactionId: String(change.transactionId),
    previousCategoryId: change.beforeCategoryId ?? null,
    proposedCategoryId: change.afterCategoryId,
    ruleId: String(change.ruleId),
    ruleName: change.ruleName,
    bookingDate: change.bookingDate,
    description: change.description,
    amountMinor: change.amountMinor,
    currency: change.currency,
  })),
  ...(preview.result ? { result: preview.result } : {}),
  expiresAt: preview.expiresAt,
});

const buildPreviewChange = (transaction, rule) => ({
  transactionId: transaction._id,
  expectedVersion: transaction.__v ?? 0,
  ...(transaction.categoryId ? { beforeCategoryId: transaction.categoryId } : {}),
  ...(transaction.categoryOrigin
    ? { beforeCategoryOrigin: transaction.categoryOrigin }
    : {}),
  afterCategoryId: rule.categoryId,
  afterCategoryOrigin: 'rule',
  cashflowKind: rule.kind,
  cashflowMinor: Math.abs(transaction.amountMinor),
  ruleId: rule._id,
  ruleName: rule.name,
  bookingDate: transaction.bookingDate,
  description: transaction.description,
  amountMinor: transaction.amountMinor,
  currency: transaction.currency,
});

export const financeCategoryRuleService = {
  async list(req) {
    const { tenantId } = requestContext(req);
    const rules = await financeCategoryRuleRepository.listByTenant(tenantId);
    return { rules: rules.map(serializeRule) };
  },

  async create(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    assertAllowedKeys(req.body, [
      'name',
      'active',
      'priority',
      'conditions',
      'categoryId',
    ]);
    const categoryId = requireText(req.body?.categoryId, { max: 128 });
    const categoryKind = await validateRuleTarget(
      tenantId,
      categoryId,
    );
    const input = readRuleInput(req.body, categoryKind);
    for (const condition of input.conditions) {
      if (condition.field === 'accountId') {
        const account = await financeAccountRepository.findByTenantAndId(
          tenantId,
          condition.value,
        );
        if (!account) throw financeError(400, 'FINANCE_CATEGORY_RULE_ACCOUNT_INVALID');
      }
    }
    const keyHash = hashIdempotencyKey(
      req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'],
    );
    const requestHashValue = hashRequest(input);
    const existing = await financeCategoryRuleRepository.findByTenantAndIdempotencyKey(
      tenantId,
      keyHash,
    );
    if (existing) {
      assertSameIdempotentRequest(existing, requestHashValue);
      return serializeRule(existing);
    }
    try {
      const rule = await runFinanceTransaction(async (session) => {
        const replay = await financeCategoryRuleRepository.findByTenantAndIdempotencyKey(
          tenantId,
          keyHash,
          { session },
        );
        if (replay) {
          assertSameIdempotentRequest(replay, requestHashValue);
          return replay;
        }
        const created = await financeCategoryRuleRepository.create(
          {
            tenantId,
            ...input,
            kind: categoryKind,
            createdBy: userId,
            updatedBy: userId,
            idempotencyKeyHash: keyHash,
            requestHash: requestHashValue,
          },
          session,
        );
        await financeAuditRepository.create(
          createAuditEntry({
            tenantId,
            actorUserId: userId,
            entityType: 'categoryRule',
            entityId: created._id,
            action: 'created',
            changes: [
              { field: 'name', after: created.name },
              { field: 'categoryId', after: created.categoryId },
              { field: 'priority', after: created.priority },
            ],
          }),
          session,
        );
        return created;
      });
      return serializeRule(rule);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const replay = await financeCategoryRuleRepository.findByTenantAndIdempotencyKey(
          tenantId,
          keyHash,
        );
        if (replay) {
          assertSameIdempotentRequest(replay, requestHashValue);
          return serializeRule(replay);
        }
        throw financeError(409, 'FINANCE_CATEGORY_RULE_NAME_EXISTS');
      }
      throw error;
    }
  },

  async update(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const ruleId = requireObjectId(req.params?.ruleId);
    const existing = await financeCategoryRuleRepository.findByTenantAndId(
      tenantId,
      ruleId,
    );
    if (!existing) throw financeError(404, 'FINANCE_CATEGORY_RULE_NOT_FOUND');
    const allowed = ['name', 'active', 'priority', 'conditions', 'categoryId'];
    assertAllowedKeys(req.body, allowed);
    if (!Object.keys(req.body).length) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED');
    }
    const next = {
      name: req.body.name === undefined ? existing.name : req.body.name,
      active: req.body.active === undefined ? existing.active : req.body.active,
      priority: req.body.priority === undefined ? existing.priority : req.body.priority,
      conditions: req.body.conditions === undefined ? existing.conditions : req.body.conditions,
      categoryId: req.body.categoryId === undefined ? existing.categoryId : req.body.categoryId,
    };
    if (typeof next.active !== 'boolean') {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED');
    }
    const validated = validateCategoryRule({ ...next, kind: existing.kind });
    const categoryKind = await validateRuleTarget(tenantId, validated.categoryId);
    if (categoryKind !== existing.kind) {
      throw financeError(400, 'FINANCE_CATEGORY_KIND_MISMATCH');
    }
    for (const condition of validated.conditions) {
      if (condition.field === 'accountId') {
        const account = await financeAccountRepository.findByTenantAndId(
          tenantId,
          condition.value,
        );
        if (!account) throw financeError(400, 'FINANCE_CATEGORY_RULE_ACCOUNT_INVALID');
      }
    }
    const changes = ['name', 'active', 'priority', 'conditions', 'categoryId']
      .filter((field) => JSON.stringify(existing[field]) !== JSON.stringify(validated[field]))
      .map((field) => ({
        field,
        before: existing[field],
        after: validated[field],
      }));
    if (!changes.length) return serializeRule(existing);
    try {
      const saved = await runFinanceTransaction(async (session) => {
        const current = await financeCategoryRuleRepository.findByTenantAndId(
          tenantId,
          ruleId,
          { session },
        );
        if (!current || current.__v !== existing.__v) {
          throw financeError(409, 'FINANCE_CATEGORY_RULE_CHANGED');
        }
        current.name = validated.name;
        current.active = validated.active;
        current.priority = validated.priority;
        current.conditions = validated.conditions;
        current.categoryId = validated.categoryId;
        current.updatedBy = userId;
        await current.save({ session });
        await financeAuditRepository.create(
          createAuditEntry({
            tenantId,
            actorUserId: userId,
            entityType: 'categoryRule',
            entityId: ruleId,
            action: 'updated',
            changes,
          }),
          session,
        );
        return current;
      });
      return serializeRule(saved);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw financeError(409, 'FINANCE_CATEGORY_RULE_NAME_EXISTS');
      }
      throw error;
    }
  },

  async preview(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    assertAllowedKeys(req.body, ['from', 'to', 'accountId', 'ruleIds', 'includeManual']);
    const from = requireDateOnly(req.body.from, 'from');
    const to = requireDateOnly(req.body.to, 'to');
    if (from > to) throw financeError(400, 'FINANCE_DATE_RANGE_INVALID');
    if (
      req.body.includeManual !== undefined &&
      typeof req.body.includeManual !== 'boolean'
    ) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED');
    }
    let accountId;
    if (req.body.accountId) {
      accountId = requireObjectId(req.body.accountId);
      const account = await financeAccountRepository.findByTenantAndId(
        tenantId,
        accountId,
      );
      if (!account) throw financeError(404, 'FINANCE_ACCOUNT_NOT_FOUND');
    }
    let ruleIds;
    if (req.body.ruleIds !== undefined) {
      if (
        !Array.isArray(req.body.ruleIds) ||
        req.body.ruleIds.length < 1 ||
        req.body.ruleIds.length > 100
      ) {
        throw financeError(400, 'FINANCE_CATEGORY_RULE_SELECTION_INVALID');
      }
      ruleIds = req.body.ruleIds.map((id) =>
        requireObjectId(id, 'FINANCE_CATEGORY_RULE_SELECTION_INVALID'),
      );
      if (new Set(ruleIds.map(String)).size !== ruleIds.length) {
        throw financeError(400, 'FINANCE_CATEGORY_RULE_SELECTION_INVALID');
      }
    }
    const rules = await financeCategoryRuleRepository.findSelectedActiveByTenant(
      tenantId,
      ruleIds,
    );
    if (ruleIds && rules.length !== ruleIds.length) {
      throw financeError(400, 'FINANCE_CATEGORY_RULE_SELECTION_INVALID');
    }
    for (const rule of rules) {
      if (await validateRuleTarget(tenantId, rule.categoryId) !== rule.kind) {
        throw financeError(409, 'FINANCE_CATEGORY_RULE_CHANGED');
      }
    }
    const transactions = await financeTransactionRepository.listForCategoryRulePreview(
      tenantId,
      {
        from,
        to,
        accountId,
        limit: CATEGORY_RULE_LIMITS.previewBatchSize + 1,
      },
    );
    if (transactions.length > CATEGORY_RULE_LIMITS.previewBatchSize) {
      throw financeError(413, 'FINANCE_CATEGORY_RULE_PREVIEW_LIMIT');
    }
    const changes = [];
    for (const transaction of transactions) {
      if (
        transaction.categoryOrigin === 'manual' &&
        req.body.includeManual !== true
      ) {
        continue;
      }
      const transactionRules = rules.filter(
        (rule) =>
          !rule.conditions.some(
            (condition) =>
              condition.field === 'accountId' &&
              String(condition.value) !== String(transaction.accountId),
          ),
      );
      const { rule } = applyCategoryRule(
        transactionRules,
        {
          ...transaction.toObject(),
          accountId: String(transaction.accountId),
        },
        { allowManual: req.body.includeManual === true },
      );
      if (
        rule &&
        (transaction.categoryId !== rule.categoryId ||
          transaction.categoryOrigin !== 'rule' ||
          transaction.cashflowKind !== rule.kind)
      ) {
        changes.push(buildPreviewChange(transaction, rule));
      }
    }
    const preview = await financeCategoryRuleRepository.createPreview({
      tenantId,
      actorUserId: userId,
      ruleIds: rules.map((rule) => rule._id),
      ruleFingerprint: ruleFingerprint(rules),
      filters: {
        from,
        to,
        ...(accountId ? { accountId } : {}),
        includeManual: req.body.includeManual === true,
      },
      changes,
      status: 'ready',
      expiresAt: new Date(Date.now() + PREVIEW_TTL_MS),
    });
    const transactionsById = new Map(
      transactions.map((transaction) => [String(transaction._id), transaction]),
    );
    const rulesById = new Map(rules.map((rule) => [String(rule._id), rule]));
    const serialized = serializePreview(preview);
    serialized.changes = changes.map((change) =>
      serializePreviewChange(change, transactionsById, rulesById),
    );
    return serialized;
  },

  async confirm(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    assertAllowedKeys(req.body, ['previewId']);
    const previewId = requireObjectId(req.body.previewId);
    const keyHash = hashIdempotencyKey(
      req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'],
    );
    const requestHashValue = hashRequest({ previewId: String(previewId) });
    const result = await runFinanceTransaction(async (session) => {
      const preview = await financeCategoryRuleRepository.findPreviewByTenantAndId(
        tenantId,
        previewId,
        { session },
      );
      if (!preview || String(preview.actorUserId) !== String(userId)) {
        throw financeError(404, 'FINANCE_CATEGORY_RULE_PREVIEW_NOT_FOUND');
      }
      if (preview.status === 'confirmed') {
        if (
          preview.idempotencyKeyHash !== keyHash ||
          preview.requestHash !== requestHashValue
        ) {
          throw financeError(409, 'FINANCE_CATEGORY_RULE_PREVIEW_ALREADY_CONFIRMED');
        }
        return preview.result;
      }
      if (preview.status !== 'ready') {
        throw financeError(409, 'FINANCE_CATEGORY_RULE_PREVIEW_STALE');
      }
      const rules = await financeCategoryRuleRepository.findSelectedActiveByTenant(
        tenantId,
        preview.ruleIds,
        { session },
      );
      if (
        rules.length !== preview.ruleIds.length ||
        ruleFingerprint(rules) !== preview.ruleFingerprint
      ) {
        preview.status = 'stale';
        await preview.save({ session });
        return { stale: true };
      }
      for (const rule of rules) {
        try {
          if (
            await validateRuleTarget(tenantId, rule.categoryId, { session }) !==
            rule.kind
          ) {
            preview.status = 'stale';
            await preview.save({ session });
            return { stale: true };
          }
        } catch (error) {
          if (error?.code !== 'FINANCE_CATEGORY_INVALID') throw error;
          preview.status = 'stale';
          await preview.save({ session });
          return { stale: true };
        }
      }
      for (const change of preview.changes) {
        const current = await financeTransactionRepository.findByTenantAndId(
          tenantId,
          change.transactionId,
          { session },
        );
        if (!current || (current.__v ?? 0) !== change.expectedVersion) {
          preview.status = 'stale';
          await preview.save({ session });
          return { stale: true };
        }
      }
      for (let index = 0; index < preview.changes.length; index += 1) {
        const change = preview.changes[index];
        const updated = await financeTransactionRepository.updateCategoryForTenant({
          tenantId,
          transactionId: change.transactionId,
          expectedVersion: change.expectedVersion,
          categoryId: change.afterCategoryId,
          categoryOrigin: change.afterCategoryOrigin,
          cashflowKind: change.cashflowKind,
          cashflowMinor: change.cashflowMinor,
          session,
        });
        if (!updated) throw financeError(409, 'FINANCE_CATEGORY_RULE_PREVIEW_STALE');
        await financeAuditRepository.create(
          createAuditEntry({
            tenantId,
            actorUserId: userId,
            entityType: 'transaction',
            entityId: updated._id,
            action: 'recategorized',
            changes: [
              {
                field: 'categoryId',
                ...(change.beforeCategoryId
                  ? { before: change.beforeCategoryId }
                  : {}),
                after: change.afterCategoryId,
              },
              {
                field: 'categoryOrigin',
                ...(change.beforeCategoryOrigin
                  ? { before: change.beforeCategoryOrigin }
                  : {}),
                after: 'rule',
              },
              { field: 'ruleId', after: String(change.ruleId) },
            ],
          }),
          session,
        );
      }
      const confirmation = {
        stale: false,
        updated: preview.changes.length,
        previewId: String(preview._id),
      };
      preview.status = 'confirmed';
      preview.idempotencyKeyHash = keyHash;
      preview.requestHash = requestHashValue;
      preview.result = confirmation;
      await preview.save({ session });
      return confirmation;
    });
    if (result.stale) {
      throw financeError(409, 'FINANCE_CATEGORY_RULE_PREVIEW_STALE');
    }
    return result;
  },
};
