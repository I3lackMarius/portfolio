import { parseFxRate, formatFxRate } from '../domain/fxRates.js';
import { hashIdempotencyKey, hashRequest } from '../idempotency.js';
import { financeAuditRepository } from '../repositories/financeAuditRepository.js';
import { financeFxRateRepository } from '../repositories/financeFxRateRepository.js';
import { financeError, requireOwner } from '../financeErrors.js';
import {
  createAuditEntry,
  isDuplicateKeyError,
  requestContext,
  requireDateOnly,
  requireText,
} from './serviceHelpers.js';
import { requirePlanningCurrency } from './financePlanningHelpers.js';
import { runFinanceTransaction } from './transactionRunner.js';

const today = () => new Date().toISOString().slice(0, 10);

const serializeRate = (rate) => ({
  id: String(rate._id),
  baseCurrency: rate.baseCurrency,
  quoteCurrency: rate.quoteCurrency,
  rate: formatFxRate(rate.rateScaled),
  effectiveDate: rate.effectiveDate,
  note: rate.note ?? '',
});

export const financeFxRateService = {
  async list(req) {
    const { tenantId } = requestContext(req);
    const asOf = req.query?.asOf
      ? requireDateOnly(req.query.asOf, 'asOf')
      : today();
    const rates = await financeFxRateRepository.listByTenant(tenantId, {
      asOf,
    });
    return { asOf, rates: rates.map(serializeRate) };
  },

  async create(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const body = req.body;
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).some(
        (key) =>
          ![
            'baseCurrency',
            'quoteCurrency',
            'rate',
            'effectiveDate',
            'note',
          ].includes(key),
      )
    ) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED');
    }
    const baseCurrency = requirePlanningCurrency(body.baseCurrency);
    const quoteCurrency = requirePlanningCurrency(body.quoteCurrency);
    if (baseCurrency === quoteCurrency) {
      throw financeError(400, 'FINANCE_FX_CURRENCIES_MUST_DIFFER');
    }
    let rateScaled;
    try {
      rateScaled = parseFxRate(body.rate);
    } catch (error) {
      if (error?.code === 'FINANCE_FX_RATE_INVALID') {
        throw financeError(400, 'FINANCE_VALIDATION_FAILED', {
          field: 'rate',
        });
      }
      throw error;
    }
    const effectiveDate = requireDateOnly(
      body.effectiveDate,
      'effectiveDate',
    );
    if (effectiveDate > today()) {
      throw financeError(400, 'FINANCE_FUTURE_VALUATION_NOT_ALLOWED');
    }
    const note =
      body.note === undefined || body.note === ''
        ? undefined
        : requireText(body.note, {
            max: 200,
            code: 'FINANCE_VALIDATION_FAILED',
          });
    const normalized = {
      baseCurrency,
      quoteCurrency,
      rateScaled,
      effectiveDate,
      ...(note ? { note } : {}),
    };
    const keyHash = hashIdempotencyKey(
      req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'],
    );
    const requestHashValue = hashRequest(normalized);
    const existing = await financeFxRateRepository.findByIdempotencyKey(
      tenantId,
      keyHash,
    );
    if (existing) {
      if (existing.requestHash !== requestHashValue) {
        throw financeError(409, 'IDEMPOTENCY_KEY_REUSED');
      }
      return serializeRate(existing);
    }

    try {
      const rate = await runFinanceTransaction(async (session) => {
        const created = await financeFxRateRepository.create(
          {
            tenantId,
            ...normalized,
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
            entityType: 'fxRate',
            entityId: created._id,
            action: 'created',
            changes: [
              { field: 'baseCurrency', after: baseCurrency },
              { field: 'quoteCurrency', after: quoteCurrency },
              { field: 'rate', after: formatFxRate(rateScaled) },
              { field: 'effectiveDate', after: effectiveDate },
            ],
          }),
          session,
        );
        return created;
      });
      return serializeRate(rate);
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      const replay = await financeFxRateRepository.findByIdempotencyKey(
        tenantId,
        keyHash,
      );
      if (replay) {
        if (replay.requestHash !== requestHashValue) {
          throw financeError(409, 'IDEMPOTENCY_KEY_REUSED');
        }
        return serializeRate(replay);
      }
      throw financeError(409, 'FINANCE_FX_RATE_DATE_EXISTS');
    }
  },
};
