import { parseDecimalMoney } from '../domain/money.js';
import { hashIdempotencyKey, hashRequest } from '../idempotency.js';
import { financeError } from '../financeErrors.js';
import {
  requireDateOnly,
  requireEnum,
  requireText,
} from './serviceHelpers.js';
import { requirePlanningCurrency, requirePlanningDate } from './financePlanningHelpers.js';

const today = () => new Date().toISOString().slice(0, 10);

export const parseBalanceSheetAmount = (
  value,
  currency,
  { allowZero = false } = {},
) => {
  let amountMinor;
  try {
    amountMinor = parseDecimalMoney(value, currency).amountMinor;
  } catch {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED', { field: 'amount' });
  }
  if (amountMinor < 0 || (!allowZero && amountMinor === 0)) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED', { field: 'amount' });
  }
  return amountMinor;
};

export const parseBalanceSheetNote = (value) => {
  if (value === undefined || value === '') return undefined;
  return requireText(value, { max: 200, code: 'FINANCE_VALIDATION_FAILED' });
};

export const parseValuationDate = (value) => {
  const date = requirePlanningDate(value ?? today(), 'valuationDate');
  if (date > today()) {
    throw financeError(400, 'FINANCE_FUTURE_VALUATION_NOT_ALLOWED');
  }
  return date;
};

export const parseBalanceSheetAsOf = (value) =>
  value === undefined ? today() : requireDateOnly(value, 'asOf');

export const parseBalanceSheetCreateInput = (
  body,
  {
    kinds,
    amountField,
    allowZero = false,
    additionalAllowedFields = [],
    parseAdditionalFields = () => ({}),
  },
) => {
  const allowed = [
    'name',
    'kind',
    'currency',
    amountField,
    'valuationDate',
    'note',
    ...additionalAllowedFields,
  ];
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => !allowed.includes(key))
  ) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED');
  }
  const name = requireText(body.name, {
    max: 100,
    code: 'FINANCE_VALIDATION_FAILED',
  });
  const kind = requireEnum(body.kind, kinds);
  const currency = requirePlanningCurrency(body.currency);
  const amountMinor = parseBalanceSheetAmount(body[amountField], currency, {
    allowZero,
  });
  const valuationDate = parseValuationDate(body.valuationDate);
  const note = parseBalanceSheetNote(body.note);
  return {
    name,
    kind,
    currency,
    amountMinor,
    valuationDate,
    ...(note ? { note } : {}),
    ...parseAdditionalFields(body, { kind, currency, amountMinor }),
  };
};

export const parseNewValuationInput = (
  body,
  { amountField, currency, allowZero = false },
) => {
  const allowed = [amountField, 'valuationDate', 'note'];
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => !allowed.includes(key))
  ) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED');
  }
  const amountMinor = parseBalanceSheetAmount(body[amountField], currency, {
    allowZero,
  });
  const valuationDate = parseValuationDate(body.valuationDate);
  const note = parseBalanceSheetNote(body.note);
  return {
    amountMinor,
    valuationDate,
    ...(note ? { note } : {}),
  };
};

export const balanceSheetRequestHash = (input) => hashRequest(input);
export const balanceSheetIdempotencyHash = (req) =>
  hashIdempotencyKey(
    req.get?.('Idempotency-Key') ?? req.headers?.['idempotency-key'],
  );

export const groupValuationsByRecord = (records, valuations, recordField) => {
  const grouped = new Map();
  for (const valuation of valuations) {
    const recordId = String(valuation[recordField]);
    const history = grouped.get(recordId) ?? [];
    history.push(valuation);
    grouped.set(recordId, history);
  }
  return records.map((record) => {
    const history = grouped.get(String(record._id)) ?? [];
    return { record, history };
  });
};

export const serializeBalanceSheetRecord = (
  record,
  history,
  { kind, amountField },
) => {
  const valuations = history.map((valuation) => ({
    id: String(valuation._id),
    valuationDate: valuation.valuationDate,
    [amountField]: valuation[amountField],
    note: valuation.note ?? '',
    createdAt: valuation.createdAt?.toISOString?.() ?? undefined,
  }));
  const latest = valuations.at(-1) ?? null;
  return {
    id: String(record._id),
    name: record.name,
    kind: record.kind,
    currency: record.currency,
    ...(Number.isSafeInteger(record.ownershipBasisPoints)
      ? { ownershipBasisPoints: record.ownershipBasisPoints }
      : {}),
    ...(record.mortgageTerms
      ? {
          mortgageTerms: {
            annualInterestRateBasisPoints:
              record.mortgageTerms.annualInterestRateBasisPoints,
            monthlyPaymentMinor: record.mortgageTerms.monthlyPaymentMinor,
            termMonths: record.mortgageTerms.termMonths,
            startDate: record.mortgageTerms.startDate,
          },
        }
      : {}),
    status: record.status,
    ...(record.archivedAt
      ? { archivedAt: record.archivedAt.toISOString() }
      : {}),
    valuation: latest
      ? {
          valuationDate: latest.valuationDate,
          [amountField]: latest[amountField],
        }
      : null,
    valuations,
    ...(kind ? { recordType: kind } : {}),
  };
};

export const checkedBalanceSheetSum = (values) => {
  const total = values.reduce((sum, value) => sum + BigInt(value), 0n);
  if (
    total > BigInt(Number.MAX_SAFE_INTEGER) ||
    total < BigInt(Number.MIN_SAFE_INTEGER)
  ) {
    throw financeError(422, 'FINANCE_TOTAL_OUT_OF_RANGE');
  }
  return Number(total);
};
