import { getMortgageBalanceAt } from '../domain/mortgages.js';
import { parseDecimalMoney } from '../domain/money.js';
import { hashIdempotencyKey, hashRequest } from '../idempotency.js';
import { financeAuditRepository } from '../repositories/financeAuditRepository.js';
import { financeBalanceSheetRepository } from '../repositories/financeBalanceSheetRepository.js';
import { financeMortgagePaymentRepository } from '../repositories/financeMortgagePaymentRepository.js';
import { financeTransactionRepository } from '../repositories/financeTransactionRepository.js';
import { createAuditEntry, isDuplicateKeyError, requestContext, requireDateOnly } from './serviceHelpers.js';
import { financeError, requireObjectId, requireOwner } from '../financeErrors.js';
import { runFinanceTransaction } from './transactionRunner.js';

const today = () => new Date().toISOString().slice(0, 10);
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

const parseComponent = (value, currency, field) => {
  let amountMinor;
  try {
    amountMinor = parseDecimalMoney(value, currency).amountMinor;
  } catch {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED', { field });
  }
  if (amountMinor < 0) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED', { field });
  }
  return amountMinor;
};

const checkedSum = (values) => {
  const total = values.reduce((sum, value) => sum + BigInt(value), 0n);
  if (total > MAX_SAFE_BIGINT) {
    throw financeError(422, 'FINANCE_TOTAL_OUT_OF_RANGE');
  }
  return Number(total);
};

const serializePayment = (payment) => ({
  id: String(payment._id),
  liabilityId: String(payment.liabilityId),
  transactionId: String(payment.transactionId),
  paymentDate: payment.paymentDate,
  currency: payment.currency,
  principalMinor: payment.principalMinor,
  interestMinor: payment.interestMinor,
  feesMinor: payment.feesMinor,
  balanceBeforeMinor: payment.balanceBeforeMinor,
  balanceAfterMinor: payment.balanceAfterMinor,
});

export const financeMortgageService = {
  async listPayments(req) {
    const { tenantId } = requestContext(req);
    const liabilityId = requireObjectId(req.params?.liabilityId);
    const asOf = req.query?.asOf
      ? requireDateOnly(req.query.asOf, 'asOf')
      : today();
    const liability =
      await financeBalanceSheetRepository.findLiabilityByTenantAndId(
        tenantId,
        liabilityId,
      );
    if (!liability) throw financeError(404, 'FINANCE_LIABILITY_NOT_FOUND');
    const payments = await financeMortgagePaymentRepository.listByLiability(
      tenantId,
      liabilityId,
      asOf,
    );
    return {
      payments: payments.map(serializePayment),
    };
  },

  async createPayment(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const liabilityId = requireObjectId(req.params?.liabilityId);
    const body = req.body;
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).length !== 4 ||
      Object.keys(body).some(
        (key) =>
          !['transactionId', 'principal', 'interest', 'fees'].includes(key),
      )
    ) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED');
    }

    const initialLiability =
      await financeBalanceSheetRepository.findLiabilityByTenantAndId(
        tenantId,
        liabilityId,
      );
    if (!initialLiability) throw financeError(404, 'FINANCE_LIABILITY_NOT_FOUND');
    if (initialLiability.kind !== 'mortgage') {
      throw financeError(409, 'FINANCE_MORTGAGE_REQUIRED');
    }
    if (initialLiability.status !== 'active') {
      throw financeError(409, 'FINANCE_RECORD_ARCHIVED');
    }
    const transactionId = requireObjectId(body.transactionId);
    const initialTransaction =
      await financeTransactionRepository.findByTenantAndId(
        tenantId,
        transactionId,
      );
    if (!initialTransaction) {
      throw financeError(404, 'FINANCE_TRANSACTION_NOT_FOUND');
    }
    const paymentDate = requireDateOnly(
      initialTransaction.bookingDate,
      'paymentDate',
    );
    if (paymentDate > today()) {
      throw financeError(400, 'FINANCE_FUTURE_VALUATION_NOT_ALLOWED');
    }
    const principalMinor = parseComponent(
      body.principal,
      initialLiability.currency,
      'principal',
    );
    const interestMinor = parseComponent(
      body.interest,
      initialLiability.currency,
      'interest',
    );
    const feesMinor = parseComponent(
      body.fees,
      initialLiability.currency,
      'fees',
    );
    const totalMinor = checkedSum([
      principalMinor,
      interestMinor,
      feesMinor,
    ]);
    if (
      !totalMinor ||
      totalMinor !== Math.abs(initialTransaction.amountMinor) ||
      initialTransaction.amountMinor >= 0 ||
      initialTransaction.currency !== initialLiability.currency ||
      initialTransaction.status !== 'booked' ||
      initialTransaction.transferId ||
      initialTransaction.reversalOfTransactionId ||
      initialTransaction.correctedFromTransactionId
    ) {
      throw financeError(409, 'FINANCE_MORTGAGE_PAYMENT_TRANSACTION_INVALID');
    }
    const normalized = {
      liabilityId: String(liabilityId),
      transactionId: String(transactionId),
      principalMinor,
      interestMinor,
      feesMinor,
      paymentDate,
    };
    const keyHash = hashIdempotencyKey(
      req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'],
    );
    const requestHashValue = hashRequest(normalized);
    const existing = await financeMortgagePaymentRepository.findByIdempotencyKey(
      tenantId,
      keyHash,
    );
    if (existing) {
      if (existing.requestHash !== requestHashValue) {
        throw financeError(409, 'IDEMPOTENCY_KEY_REUSED');
      }
      return serializePayment(existing);
    }

    try {
      const payment = await runFinanceTransaction(async (session) => {
        const liability =
          await financeBalanceSheetRepository.findLiabilityByTenantAndId(
            tenantId,
            liabilityId,
            { session },
          );
        if (
          !liability ||
          liability.kind !== 'mortgage' ||
          liability.status !== 'active'
        ) {
          throw financeError(409, 'FINANCE_LIABILITY_NOT_ACTIVE');
        }
        const updatedLiability =
          await financeBalanceSheetRepository.bumpLiabilityRevision(
            tenantId,
            liabilityId,
            liability.revision,
            session,
            userId,
          );
        if (!updatedLiability) {
          throw financeError(409, 'FINANCE_RECORD_CHANGED');
        }
        const transaction =
          await financeTransactionRepository.findByTenantAndId(
            tenantId,
            transactionId,
            { session },
          );
        if (
          !transaction ||
          transaction.amountMinor >= 0 ||
          transaction.currency !== liability.currency ||
          transaction.status !== 'booked' ||
          transaction.transferId ||
          transaction.reversalOfTransactionId ||
          transaction.correctedFromTransactionId ||
          transaction.mortgagePaymentId ||
          transaction.__v !== initialTransaction.__v
        ) {
          throw financeError(409, 'FINANCE_MORTGAGE_PAYMENT_TRANSACTION_INVALID');
        }
        if (
          await financeMortgagePaymentRepository.findByTransactionId(
            tenantId,
            transactionId,
            { session },
          )
        ) {
          throw financeError(409, 'FINANCE_MORTGAGE_PAYMENT_ALREADY_LINKED');
        }

        const valuations =
          await financeBalanceSheetRepository.listLiabilityValuations(
            tenantId,
            [liabilityId],
            '9999-12-31',
            { session },
          );
        const priorPayments =
          await financeMortgagePaymentRepository.listByLiability(
            tenantId,
            liabilityId,
            '9999-12-31',
            { session },
          );
        const history = valuations
          .filter((valuation) => String(valuation.liabilityId) === String(liabilityId))
          .map((valuation) => ({
            ...valuation.toObject(),
            id: String(valuation._id),
          }));
        const latestEvent = getMortgageBalanceAt(
          history,
          priorPayments,
          '9999-12-31',
        );
        if (!latestEvent || latestEvent.date > paymentDate) {
          throw financeError(409, 'FINANCE_MORTGAGE_PAYMENT_DATE_CONFLICT');
        }
        const balanceAtPayment = getMortgageBalanceAt(
          history,
          priorPayments,
          paymentDate,
        );
        if (!balanceAtPayment) {
          throw financeError(409, 'FINANCE_MORTGAGE_BALANCE_UNAVAILABLE');
        }
        if (principalMinor > balanceAtPayment.balanceMinor) {
          throw financeError(409, 'FINANCE_MORTGAGE_PRINCIPAL_EXCEEDS_BALANCE');
        }

        const created = await financeMortgagePaymentRepository.create(
          {
            tenantId,
            liabilityId,
            transactionId,
            paymentDate,
            currency: liability.currency,
            principalMinor,
            interestMinor,
            feesMinor,
            balanceBeforeMinor: balanceAtPayment.balanceMinor,
            balanceAfterMinor: balanceAtPayment.balanceMinor - principalMinor,
            createdBy: userId,
            idempotencyKeyHash: keyHash,
            requestHash: requestHashValue,
          },
          session,
        );
        const linkedTransaction =
          await financeTransactionRepository.updateMortgagePaymentForTenant({
            tenantId,
            transactionId,
            expectedVersion: transaction.__v,
            mortgagePaymentId: created._id,
            cashflowMinor: checkedSum([interestMinor, feesMinor]),
            updatedBy: userId,
            session,
          });
        if (!linkedTransaction) {
          throw financeError(409, 'FINANCE_MORTGAGE_PAYMENT_TRANSACTION_INVALID');
        }
        await financeAuditRepository.create(
          createAuditEntry({
            tenantId,
            actorUserId: userId,
            entityType: 'mortgagePayment',
            entityId: created._id,
            action: 'paid',
            changes: [
              { field: 'transactionId', after: String(transactionId) },
              { field: 'principalMinor', after: principalMinor },
              { field: 'interestMinor', after: interestMinor },
              { field: 'feesMinor', after: feesMinor },
              {
                field: 'balanceAfterMinor',
                after: created.balanceAfterMinor,
              },
            ],
          }),
          session,
        );
        await financeAuditRepository.create(
          createAuditEntry({
            tenantId,
            actorUserId: userId,
            entityType: 'transaction',
            entityId: transactionId,
            action: 'updated',
            changes: [
              { field: 'mortgagePaymentId', after: String(created._id) },
              {
                field: 'cashflowMinor',
                before: transaction.cashflowMinor,
                after: linkedTransaction.cashflowMinor,
              },
            ],
          }),
          session,
        );
        return created;
      });
      return serializePayment(payment);
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      const replay = await financeMortgagePaymentRepository.findByIdempotencyKey(
        tenantId,
        keyHash,
      );
      if (replay) {
        if (replay.requestHash !== requestHashValue) {
          throw financeError(409, 'IDEMPOTENCY_KEY_REUSED');
        }
        return serializePayment(replay);
      }
      throw financeError(409, 'FINANCE_MORTGAGE_PAYMENT_ALREADY_LINKED');
    }
  },
};

export { serializePayment as serializeMortgagePayment };
