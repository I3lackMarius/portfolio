import { createHash } from 'node:crypto';
import { parseDecimalMoney } from '../domain/money.js';
import { ENABLE_BANKING_BALANCE_TYPES } from './models/financeBankBalanceSnapshotSchema.js';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const BOOKED_STATUS = 'BOOK';
const PENDING_STATUS = 'PDNG';
const STATUS_CANDIDATE_KINDS = new Map([
  ['CNCL', 'cancelled'],
  ['RJCT', 'invalid'],
  ['HOLD', 'pending'],
  ['SCHD', 'pending'],
]);

const validDateOnly = (value) =>
  typeof value === 'string' &&
  DATE_PATTERN.test(value) &&
  Number.isFinite(Date.parse(`${value}T00:00:00.000Z`)) &&
  new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;

const safeText = (value, maxLength) =>
  typeof value === 'string' && value.trim().length > 0
    ? value.trim().replace(/\s+/g, ' ').slice(0, maxLength)
    : undefined;

export const digestBankPayload = (value) =>
  createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex');

export const normalizeBankTransaction = (transaction, accountCurrency) => {
  const status =
    typeof transaction?.status === 'string'
      ? transaction.status.toUpperCase()
      : '';
  const kind =
    status === BOOKED_STATUS
      ? 'booked'
      : status === PENDING_STATUS
        ? 'pending'
        : STATUS_CANDIDATE_KINDS.get(status) ?? 'unknown_status';
  const rawAmount = transaction?.transaction_amount?.amount;
  const currency = transaction?.transaction_amount?.currency;
  const date =
    transaction?.booking_date ??
    transaction?.value_date ??
    transaction?.transaction_date;
  const description =
    (Array.isArray(transaction?.remittance_information)
      ? transaction.remittance_information
          .map((line) => safeText(line, 200))
          .filter(Boolean)
          .join(' ')
      : '') || 'Bank transaction';
  const counterparty =
    safeText(transaction?.creditor_name, 160) ??
    safeText(transaction?.debtor_name, 160);

  try {
    if (
      typeof rawAmount !== 'string' ||
      rawAmount.startsWith('-') ||
      !['CRDT', 'DBIT'].includes(transaction?.credit_debit_indicator)
    ) {
      throw new TypeError('Invalid transaction amount or direction.');
    }
    const parsed = parseDecimalMoney(rawAmount, currency);
    if (
      parsed.amountMinor === 0 ||
      currency !== accountCurrency ||
      !validDateOnly(date) ||
      (kind === 'booked' && !validDateOnly(transaction?.booking_date))
    ) {
      throw new TypeError('Transaction amount, currency, or date is invalid.');
    }
    const amountMinor =
      transaction.credit_debit_indicator === 'DBIT'
        ? -parsed.amountMinor
        : parsed.amountMinor;
    return {
      kind,
      status,
      transaction: {
        amountMinor,
        currency,
        direction: amountMinor > 0 ? 'increase' : 'decrease',
        bookingDate: date,
        ...(validDateOnly(transaction?.value_date)
          ? { valueDate: transaction.value_date }
          : {}),
        ...(validDateOnly(transaction?.transaction_date)
          ? { providerTransactionDate: transaction.transaction_date }
          : {}),
        description,
        ...(counterparty ? { counterparty } : {}),
        status,
      },
      entryReference:
        typeof transaction?.entry_reference === 'string' &&
        transaction.entry_reference.length > 0
          ? transaction.entry_reference
          : undefined,
      transactionId:
        typeof transaction?.transaction_id === 'string' &&
        transaction.transaction_id.length > 0
          ? transaction.transaction_id
          : undefined,
      payloadDigest: digestBankPayload({
        status,
        amountMinor,
        currency,
        bookingDate: date,
        valueDate: transaction?.value_date,
        description,
        counterparty,
      }),
    };
  } catch {
    return {
      kind: 'invalid',
      status,
      reasonCode: 'BANK_TRANSACTION_NORMALIZATION_FAILED',
      payloadDigest: digestBankPayload({
        status,
        amount: rawAmount,
        currency,
        bookingDate: date,
        valueDate: transaction?.value_date,
      }),
    };
  }
};

export const normalizeBankBalances = (balances, accountCurrency) => {
  const allowedTypes = new Set(ENABLE_BANKING_BALANCE_TYPES);
  const normalized = [];
  let invalidCount = 0;
  for (const balance of balances) {
    const balanceType = balance?.balance_type;
    const currency = balance?.balance_amount?.currency;
    try {
      const parsed = parseDecimalMoney(
        balance?.balance_amount?.amount,
        currency,
      );
      if (
        !allowedTypes.has(balanceType) ||
        currency !== accountCurrency ||
        (balance.reference_date !== undefined &&
          !validDateOnly(balance.reference_date))
      ) {
        throw new TypeError('Unsupported bank balance.');
      }
      normalized.push({
        balanceType,
        amountMinor: parsed.amountMinor,
        currency,
        ...(balance.reference_date
          ? { referenceDate: balance.reference_date }
          : {}),
      });
    } catch {
      invalidCount += 1;
    }
  }
  return { balances: normalized, invalidCount };
};
