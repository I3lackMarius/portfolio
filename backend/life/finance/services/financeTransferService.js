import mongoose from 'mongoose';
import { createTransferPair } from '../domain/transfers.js';
import {
  directionFromMoney,
  parseDecimalMoney,
} from '../domain/money.js';
import { financeAccountRepository } from '../repositories/financeAccountRepository.js';
import { financeAuditRepository } from '../repositories/financeAuditRepository.js';
import { financeTransactionRepository } from '../repositories/financeTransactionRepository.js';
import { financeTransferRepository } from '../repositories/financeTransferRepository.js';
import { financeInvestmentRepository } from '../repositories/financeInvestmentRepository.js';
import { recordInvestmentTransfer } from './financeInvestmentService.js';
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
  replayOrConflict,
  requestContext,
  requireDateOnly,
  requireEnum,
} from './serviceHelpers.js';
import { serializeTransaction } from './financeTransactionService.js';

const serializeTransfer = (transfer) => ({
  id: String(transfer._id),
  sourceAccountId: String(transfer.sourceAccountId),
  destinationAccountId: String(transfer.destinationAccountId),
  sourceAmountMinor: transfer.sourceAmountMinor,
  sourceCurrency: transfer.sourceCurrency,
  destinationAmountMinor: transfer.destinationAmountMinor,
  destinationCurrency: transfer.destinationCurrency,
  bookingDate: transfer.bookingDate,
  ...(transfer.feeAmountMinor !== undefined
    ? {
        feeAmountMinor: transfer.feeAmountMinor,
        feeCurrency: transfer.feeCurrency,
        feeTreatment: transfer.feeTreatment,
      }
    : {}),
  status: transfer.status,
  createdAt: transfer.createdAt,
});

const transactionData = ({
  tenantId,
  userId,
  transferId,
  accountId,
  amountMinor,
  currency,
  bookingDate,
  description,
  transferRole,
  cashflowKind = null,
  cashflowMinor = 0,
  categoryId,
  reversalOfTransactionId,
}) => ({
  tenantId,
  accountId,
  amountMinor,
  currency,
  direction: directionFromMoney({ amountMinor, currency }),
  bookingDate,
  description,
  ...(categoryId ? { categoryId } : {}),
  cashflowKind,
  cashflowMinor,
  status: 'booked',
  origin: 'manual',
  transferId,
  transferRole,
  ...(reversalOfTransactionId ? { reversalOfTransactionId } : {}),
  createdBy: userId,
  updatedBy: userId,
});

const getCreateReplay = async (tenantId, keyHash, requestHashValue) => {
  const existing =
    await financeTransferRepository.findByTenantAndIdempotencyKey(
      tenantId,
      keyHash,
    );
  return replayOrConflict(existing, requestHashValue);
};

const getReverseReplay = async (tenantId, keyHash, requestHashValue) => {
  const existing =
    await financeTransferRepository.findByTenantAndReversalIdempotencyKey(
      tenantId,
      keyHash,
    );
  if (existing && existing.reversalRequestHash !== requestHashValue) {
    throw financeError(409, 'IDEMPOTENCY_KEY_REUSED');
  }
  return existing;
};

const serializeReversedTransfer = async (tenantId, transfer) => {
  const reversals =
    await financeTransactionRepository.findReversalsByTenantAndTransfer(
      tenantId,
      transfer._id,
    );
  return {
    transfer: serializeTransfer(transfer),
    reversals: reversals.map(serializeTransaction),
  };
};

const recordMappedTransferMovements = async ({
  tenantId,
  userId,
  transfer,
  movements,
  accountsById,
  session,
}) => {
  for (const transaction of movements) {
    const account = accountsById.get(String(transaction.accountId));
    if (!account) continue;
    const portfolio =
      await financeInvestmentRepository.findPortfolioByCashAccountId(
        tenantId,
        account._id,
        { session },
      );
    if (!portfolio) continue;

    const isFee = ['fee', 'reversal_fee'].includes(transaction.transferRole);
    let kind;
    let netContributionMinor;
    if (isFee) {
      kind = 'fee';
      netContributionMinor = 0;
    } else {
      kind = transaction.amountMinor > 0 ? 'contribution' : 'withdrawal';
      const transferFee =
        transfer.feeTreatment === 'included' ? transfer.feeAmountMinor : 0;
      const principal =
        transaction.transferRole === 'source' ||
        transaction.transferRole === 'reversal_source'
          ? Math.abs(transaction.amountMinor) - transferFee
          : Math.abs(transaction.amountMinor);
      netContributionMinor =
        kind === 'contribution' ? principal : -principal;
    }

    await recordInvestmentTransfer({
      tenantId,
      userId,
      portfolio,
      transfer,
      cashAccount: account,
      transaction,
      kind,
      amountMinor: Math.abs(transaction.amountMinor),
      cashDeltaMinor: transaction.amountMinor,
      netContributionMinor,
      session,
    });
  }
};

const parseTransferInput = async (tenantId, body, { session } = {}) => {
  assertAllowedKeys(body, [
    'sourceAccountId',
    'destinationAccountId',
    'sourceAmount',
    'destinationAmount',
    'bookingDate',
    'feeAmount',
    'feeTreatment',
  ]);
  const sourceAccountId = requireObjectId(body.sourceAccountId);
  const destinationAccountId = requireObjectId(body.destinationAccountId);
  if (String(sourceAccountId) === String(destinationAccountId)) {
    throw financeError(400, 'FINANCE_TRANSFER_ACCOUNTS_MUST_DIFFER');
  }
  let sourceAccount;
  let destinationAccount;
  if (session) {
    sourceAccount = await financeAccountRepository.findByTenantAndId(
      tenantId,
      sourceAccountId,
      { session },
    );
    destinationAccount = await financeAccountRepository.findByTenantAndId(
      tenantId,
      destinationAccountId,
      { session },
    );
  } else {
    [sourceAccount, destinationAccount] = await Promise.all([
      financeAccountRepository.findByTenantAndId(tenantId, sourceAccountId),
      financeAccountRepository.findByTenantAndId(
        tenantId,
        destinationAccountId,
      ),
    ]);
  }
  if (!sourceAccount || sourceAccount.status !== 'active') {
    throw financeError(404, 'FINANCE_SOURCE_ACCOUNT_NOT_FOUND');
  }
  if (!destinationAccount || destinationAccount.status !== 'active') {
    throw financeError(404, 'FINANCE_DESTINATION_ACCOUNT_NOT_FOUND');
  }

  const sourceAmount = parseDecimalMoney(
    body.sourceAmount,
    sourceAccount.currency,
  );
  const destinationAmount = parseDecimalMoney(
    body.destinationAmount,
    destinationAccount.currency,
  );
  if (sourceAmount.amountMinor <= 0 || destinationAmount.amountMinor <= 0) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED');
  }
  const bookingDate = requireDateOnly(body.bookingDate, 'bookingDate');
  const hasFee = Object.hasOwn(body, 'feeAmount');
  if (hasFee !== Object.hasOwn(body, 'feeTreatment')) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED');
  }
  const fee = hasFee
    ? parseDecimalMoney(body.feeAmount, sourceAccount.currency)
    : undefined;
  const feeTreatment = hasFee
    ? requireEnum(body.feeTreatment, ['included', 'separate'])
    : undefined;
  if (fee && fee.amountMinor <= 0) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED');
  }
  if (
    sourceAccount.currency === destinationAccount.currency &&
    (feeTreatment === 'included'
      ? sourceAmount.amountMinor !==
        destinationAmount.amountMinor + fee.amountMinor
      : sourceAmount.amountMinor !== destinationAmount.amountMinor)
  ) {
    throw financeError(400, 'FINANCE_SAME_CURRENCY_TRANSFER_MISMATCH');
  }

  return {
    sourceAccount,
    destinationAccount,
    sourceAmount,
    destinationAmount,
    bookingDate,
    ...(fee
      ? { fee, feeTreatment }
      : {}),
  };
};

export const financeTransferService = {
  async list(req) {
    const { tenantId } = requestContext(req);
    const from = req.query?.from
      ? requireDateOnly(req.query.from, 'from')
      : undefined;
    const to = req.query?.to
      ? requireDateOnly(req.query.to, 'to')
      : undefined;
    if (from && to && from > to) {
      throw financeError(400, 'FINANCE_DATE_RANGE_INVALID');
    }
    const transfers = await financeTransferRepository.listByTenant(tenantId, {
      from,
      to,
      limit: 100,
    });
    return { transfers: transfers.map(serializeTransfer) };
  },

  async create(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    const input = await parseTransferInput(tenantId, req.body);
    const normalized = {
      sourceAccountId: String(input.sourceAccount._id),
      destinationAccountId: String(input.destinationAccount._id),
      sourceAmountMinor: input.sourceAmount.amountMinor,
      sourceCurrency: input.sourceAmount.currency,
      destinationAmountMinor: input.destinationAmount.amountMinor,
      destinationCurrency: input.destinationAmount.currency,
      bookingDate: input.bookingDate,
      ...(input.fee
        ? {
            feeAmountMinor: input.fee.amountMinor,
            feeCurrency: input.fee.currency,
            feeTreatment: input.feeTreatment,
          }
        : {}),
    };
    const keyHash = hashIdempotencyKey(
      req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'],
    );
    const requestHashValue = hashRequest(normalized);
    const replay = await getCreateReplay(tenantId, keyHash, requestHashValue);
    if (replay) return serializeTransfer(replay);

    try {
      return await runFinanceTransaction(async (session) => {
        const existing =
          await financeTransferRepository.findByTenantAndIdempotencyKey(
            tenantId,
            keyHash,
            { session },
          );
        if (existing) {
          assertSameIdempotentRequest(existing, requestHashValue);
          return serializeTransfer(existing);
        }
        const freshInput = await parseTransferInput(tenantId, req.body, {
          session,
        });
        const sourceAccount =
          await financeAccountRepository.bumpLedgerRevision(
            tenantId,
            freshInput.sourceAccount._id,
            { session, updatedBy: userId },
          );
        const destinationAccount =
          await financeAccountRepository.bumpLedgerRevision(
            tenantId,
            freshInput.destinationAccount._id,
            { session, updatedBy: userId },
          );
        if (!sourceAccount || !destinationAccount) {
          throw financeError(409, 'FINANCE_ACCOUNT_NOT_ACTIVE');
        }
        freshInput.sourceAccount = sourceAccount;
        freshInput.destinationAccount = destinationAccount;
        const transferId = new mongoose.Types.ObjectId();
        const feeTransactionId = freshInput.fee
          ? new mongoose.Types.ObjectId()
          : undefined;
        const transferPair = createTransferPair({
          transferId: String(transferId),
          tenantId: String(tenantId),
          sourceAccount: {
            id: String(freshInput.sourceAccount._id),
            tenantId: String(tenantId),
            name: freshInput.sourceAccount.name,
            type: freshInput.sourceAccount.type,
            currency: freshInput.sourceAccount.currency,
            status: freshInput.sourceAccount.status,
            origin: freshInput.sourceAccount.origin,
          },
          destinationAccount: {
            id: String(freshInput.destinationAccount._id),
            tenantId: String(tenantId),
            name: freshInput.destinationAccount.name,
            type: freshInput.destinationAccount.type,
            currency: freshInput.destinationAccount.currency,
            status: freshInput.destinationAccount.status,
            origin: freshInput.destinationAccount.origin,
          },
          sourceAmount: freshInput.sourceAmount,
          destinationAmount: freshInput.destinationAmount,
          ...(freshInput.fee
            ? {
                fee: {
                  amount: freshInput.fee,
                  treatment: freshInput.feeTreatment,
                  ...(freshInput.feeTreatment === 'separate'
                    ? {
                        transaction: {
                          id: String(feeTransactionId),
                          tenantId: String(tenantId),
                          accountId: String(freshInput.sourceAccount._id),
                          amountMinor: -freshInput.fee.amountMinor,
                          currency: freshInput.fee.currency,
                        },
                      }
                    : {}),
                },
              }
            : {}),
        });
        const sourceCashflowKind =
          freshInput.feeTreatment === 'included' ? 'expense' : null;
        const sourceCashflowMinor =
          freshInput.feeTreatment === 'included'
            ? freshInput.fee.amountMinor
            : 0;
        const transfer = await financeTransferRepository.create(
          {
            _id: transferId,
            tenantId,
            sourceAccountId: freshInput.sourceAccount._id,
            destinationAccountId: freshInput.destinationAccount._id,
            sourceAmountMinor: freshInput.sourceAmount.amountMinor,
            sourceCurrency: freshInput.sourceAmount.currency,
            destinationAmountMinor: freshInput.destinationAmount.amountMinor,
            destinationCurrency: freshInput.destinationAmount.currency,
            bookingDate: freshInput.bookingDate,
            ...(freshInput.fee
              ? {
                  feeAmountMinor: freshInput.fee.amountMinor,
                  feeCurrency: freshInput.fee.currency,
                  feeTreatment: freshInput.feeTreatment,
                  ...(freshInput.feeTreatment === 'separate'
                    ? {
                        feeAccountId: freshInput.sourceAccount._id,
                        feeTransactionId,
                      }
                    : {}),
                }
              : {}),
            sourceTransactionId: new mongoose.Types.ObjectId(),
            destinationTransactionId: new mongoose.Types.ObjectId(),
            status: 'completed',
            createdBy: userId,
            idempotencyKeyHash: keyHash,
            requestHash: requestHashValue,
          },
          session,
        );

        const sourceTransaction = await financeTransactionRepository.create(
          transactionData({
            tenantId,
            userId,
            transferId: transfer._id,
            accountId: freshInput.sourceAccount._id,
            amountMinor: transferPair.source.amount.amountMinor,
            currency: freshInput.sourceAccount.currency,
            bookingDate: freshInput.bookingDate,
            description: 'Transfer to another account',
            transferRole: 'source',
            cashflowKind: sourceCashflowKind,
            cashflowMinor: sourceCashflowMinor,
            ...(sourceCashflowKind ? { categoryId: 'system:fees' } : {}),
          }),
          session,
        );
        const destinationTransaction =
          await financeTransactionRepository.create(
            transactionData({
              tenantId,
              userId,
              transferId: transfer._id,
              accountId: freshInput.destinationAccount._id,
              amountMinor: transferPair.destination.amount.amountMinor,
              currency: freshInput.destinationAccount.currency,
              bookingDate: freshInput.bookingDate,
              description: 'Transfer from another account',
              transferRole: 'destination',
            }),
            session,
          );
        transfer.sourceTransactionId = sourceTransaction._id;
        transfer.destinationTransactionId = destinationTransaction._id;
        const linkedMovements = [sourceTransaction, destinationTransaction];
        if (freshInput.feeTreatment === 'separate') {
          const feeTransaction = await financeTransactionRepository.create(
            transactionData({
              tenantId,
              userId,
              transferId: transfer._id,
              accountId: freshInput.sourceAccount._id,
              amountMinor: -freshInput.fee.amountMinor,
              currency: freshInput.fee.currency,
              bookingDate: freshInput.bookingDate,
              description: 'Transfer fee',
              transferRole: 'fee',
              cashflowKind: 'expense',
              cashflowMinor: freshInput.fee.amountMinor,
              categoryId: 'system:fees',
            }),
            session,
          );
          transfer.feeTransactionId = feeTransaction._id;
          linkedMovements.push(feeTransaction);
        }
        await transfer.save({ session });
        await recordMappedTransferMovements({
          tenantId,
          userId,
          transfer,
          movements: linkedMovements,
          accountsById: new Map(
            [
              freshInput.sourceAccount,
              freshInput.destinationAccount,
            ].map((account) => [String(account._id), account]),
          ),
          session,
        });

        await financeAuditRepository.create(
          createAuditEntry({
            tenantId,
            actorUserId: userId,
            entityType: 'transfer',
            entityId: transfer._id,
            action: 'created',
            changes: [
              { field: 'sourceAccountId', after: String(transfer.sourceAccountId) },
              {
                field: 'destinationAccountId',
                after: String(transfer.destinationAccountId),
              },
              { field: 'sourceAmountMinor', after: transfer.sourceAmountMinor },
              {
                field: 'destinationAmountMinor',
                after: transfer.destinationAmountMinor,
              },
              ...(transfer.feeAmountMinor !== undefined
                ? [
                    {
                      field: 'feeAmountMinor',
                      after: transfer.feeAmountMinor,
                    },
                    { field: 'feeTreatment', after: transfer.feeTreatment },
                  ]
                : []),
            ],
          }),
          session,
        );
        return serializeTransfer(transfer);
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const duplicate = await getCreateReplay(
          tenantId,
          keyHash,
          requestHashValue,
        );
        if (duplicate) return serializeTransfer(duplicate);
        throw financeError(409, 'FINANCE_TRANSFER_CONFLICT');
      }
      throw error;
    }
  },

  async reverse(req) {
    const { tenantId, userId } = requestContext(req);
    requireOwner(req.life.membership.role);
    assertAllowedKeys(req.body ?? {}, ['bookingDate']);
    const transferId = requireObjectId(req.params?.transferId);
    const bookingDate = req.body?.bookingDate
      ? requireDateOnly(req.body.bookingDate, 'bookingDate')
      : new Date().toISOString().slice(0, 10);
    const normalized = { transferId: String(transferId), bookingDate };
    const keyHash = hashIdempotencyKey(
      req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'],
    );
    const requestHashValue = hashRequest(normalized);
    const replay = await getReverseReplay(
      tenantId,
      keyHash,
      requestHashValue,
    );
    if (replay) return serializeReversedTransfer(tenantId, replay);

    try {
      return await runFinanceTransaction(async (session) => {
        const transfer = await financeTransferRepository.findByTenantAndId(
          tenantId,
          transferId,
          { session },
        );
        if (!transfer || transfer.status !== 'completed') {
          throw financeError(409, 'FINANCE_TRANSFER_NOT_REVERSIBLE');
        }
        const originals = [];
        for (const id of [
          transfer.sourceTransactionId,
          transfer.destinationTransactionId,
          ...(transfer.feeTransactionId ? [transfer.feeTransactionId] : []),
        ]) {
          originals.push(
            await financeTransactionRepository.findByTenantAndId(
              tenantId,
              id,
              { session },
            ),
          );
        }
        if (
          originals.some(
            (entry) =>
              !entry ||
              entry.status !== 'booked' ||
              String(entry.transferId) !== String(transfer._id),
          )
        ) {
          throw financeError(409, 'FINANCE_TRANSFER_LEDGER_INCONSISTENT');
        }
        const accountIds = [
          ...new Set(originals.map((entry) => String(entry.accountId))),
        ];
        const accountsById = new Map();
        for (const accountId of accountIds) {
          const account =
            await financeAccountRepository.bumpLedgerRevision(
              tenantId,
              accountId,
              { session, requireActive: false, updatedBy: userId },
            );
          if (!account) throw financeError(404, 'FINANCE_ACCOUNT_NOT_FOUND');
          accountsById.set(String(account._id), account);
        }
        const reversalByOriginal = new Map();
        for (const original of originals) {
          const roleByOriginal = {
            source: 'reversal_source',
            destination: 'reversal_destination',
            fee: 'reversal_fee',
          };
          const cashflowKind = original.cashflowKind;
          const reversal = await financeTransactionRepository.create(
            transactionData({
              tenantId,
              userId,
              transferId: transfer._id,
              accountId: original.accountId,
              amountMinor: -original.amountMinor,
              currency: original.currency,
              bookingDate,
              description: 'Transfer reversal',
              transferRole: roleByOriginal[original.transferRole],
              cashflowKind,
              cashflowMinor: -original.cashflowMinor,
              ...(original.categoryId
                ? { categoryId: original.categoryId }
                : {}),
              reversalOfTransactionId: original._id,
            }),
            session,
          );
          reversalByOriginal.set(String(original._id), reversal);
          await recordMappedTransferMovements({
            tenantId,
            userId,
            transfer: { ...transfer.toObject(), bookingDate },
            movements: [reversal],
            accountsById,
            session,
          });
          original.status = 'reversed';
          original.reversedByTransactionId = reversal._id;
          original.updatedBy = userId;
          await original.save({ session });
        }

        transfer.status = 'reversed';
        transfer.reversedAt = new Date();
        transfer.reversedBy = userId;
        transfer.reversalIdempotencyKeyHash = keyHash;
        transfer.reversalRequestHash = requestHashValue;
        await transfer.save({ session });

        await financeAuditRepository.create(
          createAuditEntry({
            tenantId,
            actorUserId: userId,
            entityType: 'transfer',
            entityId: transfer._id,
            action: 'reversed',
            changes: [
              { field: 'status', before: 'completed', after: 'reversed' },
              { field: 'reversedAt', after: transfer.reversedAt },
            ],
          }),
          session,
        );
        return {
          transfer: serializeTransfer(transfer),
          reversals: [...reversalByOriginal.values()].map(serializeTransaction),
        };
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const duplicate = await getReverseReplay(
          tenantId,
          keyHash,
          requestHashValue,
        );
        if (duplicate) return serializeReversedTransfer(tenantId, duplicate);
        throw financeError(409, 'FINANCE_TRANSFER_CONFLICT');
      }
      throw error;
    }
  },
};

export { serializeTransfer, serializeTransaction };
