import { Buffer } from 'node:buffer';
import {
  assertInvestmentTimeline,
  calculateInvestmentSnapshot,
  calculateTradeGrossMinor,
  formatInvestmentQuantity,
  InvestmentDomainError,
  parseInvestmentQuantity,
} from '../domain/investments.js';
import { parseDecimalMoney } from '../domain/money.js';
import { financeError, requireObjectId } from '../financeErrors.js';
import {
  requireDateOnly,
  requireEnum,
  requireText,
} from './serviceHelpers.js';
import {
  checkedBalanceSheetSum,
  parseBalanceSheetNote,
} from './financeBalanceSheetHelpers.js';
import { requirePlanningCurrency, requirePlanningDate } from './financePlanningHelpers.js';

const today = () => new Date().toISOString().slice(0, 10);

const positiveMoney = (value, currency, { allowZero = false } = {}) => {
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

const operationDate = (value) => {
  const date = requirePlanningDate(value ?? today(), 'operationDate');
  if (date > today()) {
    throw financeError(400, 'FINANCE_FUTURE_OPERATION_NOT_ALLOWED');
  }
  return date;
};

const parseQuantity = (value) => {
  try {
    return parseInvestmentQuantity(value);
  } catch (error) {
    if (error instanceof InvestmentDomainError) {
      throw financeError(400, error.code);
    }
    throw error;
  }
};

const calculateGross = (quantityAtoms, unitPriceMinor) => {
  try {
    return calculateTradeGrossMinor(quantityAtoms, unitPriceMinor);
  } catch (error) {
    if (error instanceof InvestmentDomainError) {
      throw financeError(422, error.code);
    }
    throw error;
  }
};

export const parseInvestmentPortfolioInput = (body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED');
  }
  if (
    Object.keys(body).some(
      (key) => !['name', 'currency', 'cashAccountId'].includes(key),
    )
  ) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED');
  }
  return {
    name: requireText(body.name, {
      max: 100,
      code: 'FINANCE_VALIDATION_FAILED',
    }),
    currency: requirePlanningCurrency(body.currency),
    cashAccountId: requireObjectId(body.cashAccountId),
  };
};

export const parseInvestmentOperationInput = (body, currency) => {
  const allowed = [
    'kind',
    'operationDate',
    'symbol',
    'instrumentName',
    'quantity',
    'unitPrice',
    'fees',
    'amount',
    'costBasis',
    'ledgerTransactionId',
    'note',
  ];
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => !allowed.includes(key))
  ) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED');
  }
  const kind = requireEnum(body.kind, [
    'buy',
    'sell',
    'opening_position',
    'contribution',
    'withdrawal',
    'dividend',
    'fee',
  ]);
  const date = operationDate(body.operationDate);
  const note = parseBalanceSheetNote(body.note);
  const ledgerTransactionId =
    body.ledgerTransactionId === undefined
      ? undefined
      : requireObjectId(body.ledgerTransactionId);

  if (['buy', 'sell', 'opening_position'].includes(kind)) {
    if (
      Object.keys(body).some(
        (key) =>
          ![
            'kind',
            'operationDate',
            'symbol',
            'instrumentName',
            'quantity',
            'unitPrice',
            'fees',
            'costBasis',
            'ledgerTransactionId',
            'note',
          ].includes(key),
      )
    ) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED');
    }
    const symbol = requireText(body.symbol, {
      max: 20,
      code: 'FINANCE_VALIDATION_FAILED',
    }).toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9.-]{0,19}$/.test(symbol)) {
      throw financeError(400, 'FINANCE_VALIDATION_FAILED', {
        field: 'symbol',
      });
    }
    const instrumentName = requireText(body.instrumentName, {
      max: 100,
      code: 'FINANCE_VALIDATION_FAILED',
    });
    const quantityAtoms = parseQuantity(body.quantity);
    if (kind === 'opening_position') {
      if (ledgerTransactionId) {
        throw financeError(400, 'FINANCE_VALIDATION_FAILED');
      }
      const costBasisMinor = positiveMoney(body.costBasis, currency);
      return {
        kind,
        operationDate: date,
        symbol,
        instrumentName,
        quantityAtoms,
        costBasisMinor,
        cashDeltaMinor: 0,
        netContributionMinor: costBasisMinor,
        feesMinor: 0,
        ...(note ? { note } : {}),
      };
    }
    const unitPriceMinor = positiveMoney(body.unitPrice, currency);
    const feesMinor =
      body.fees === undefined || body.fees === ''
        ? 0
        : positiveMoney(body.fees, currency, { allowZero: true });
    const grossAmountMinor = calculateGross(quantityAtoms, unitPriceMinor);
    const cashDeltaMinor = checkedBalanceSheetSum([
      kind === 'buy' ? -grossAmountMinor : grossAmountMinor,
      -feesMinor,
    ]);
    return {
      kind,
      operationDate: date,
      symbol,
      instrumentName,
      quantityAtoms,
      unitPriceMinor,
      grossAmountMinor,
      feesMinor,
      cashDeltaMinor,
      netContributionMinor: 0,
      ...(ledgerTransactionId
        ? { ledgerTransactionId: String(ledgerTransactionId) }
        : {}),
      ...(note ? { note } : {}),
    };
  }

  if (
    Object.keys(body).some(
      (key) =>
        ![
          'kind',
          'operationDate',
          'amount',
          'ledgerTransactionId',
          'note',
        ].includes(key),
    )
  ) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED');
  }
  const amountMinor = positiveMoney(body.amount, currency);
  const cashDeltaMinor =
    kind === 'contribution' || kind === 'dividend'
      ? amountMinor
      : -amountMinor;
  return {
    kind,
    operationDate: date,
    amountMinor,
    feesMinor: 0,
    cashDeltaMinor,
    ...(ledgerTransactionId
      ? { ledgerTransactionId: String(ledgerTransactionId) }
      : {}),
    netContributionMinor:
      kind === 'contribution'
        ? amountMinor
        : kind === 'withdrawal'
          ? -amountMinor
          : 0,
    ...(note ? { note } : {}),
  };
};

export const parseInvestmentValuationInput = (body, currency) => {
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).some(
      (key) => !['value', 'valuationDate', 'note'].includes(key),
    )
  ) {
    throw financeError(400, 'FINANCE_VALIDATION_FAILED');
  }
  const valuationDate = requirePlanningDate(
    body.valuationDate ?? today(),
    'valuationDate',
  );
  if (valuationDate > today()) {
    throw financeError(400, 'FINANCE_FUTURE_VALUATION_NOT_ALLOWED');
  }
  const note = parseBalanceSheetNote(body.note);
  return {
    valuationDate,
    securitiesValueMinor: positiveMoney(body.value, currency, {
      allowZero: true,
    }),
    ...(note ? { note } : {}),
  };
};

export const parseInvestmentAsOf = (value) =>
  value === undefined ? today() : requireDateOnly(value, 'asOf');

export const serializeInvestmentPortfolio = (portfolio) => ({
  id: String(portfolio._id),
  name: portfolio.name,
  currency: portfolio.currency,
  status: portfolio.status,
  revision: portfolio.revision,
  ...(portfolio.cashAccountId
    ? { cashAccountId: String(portfolio.cashAccountId) }
    : {}),
  ...(portfolio.archivedAt
    ? { archivedAt: portfolio.archivedAt.toISOString() }
    : {}),
});

export const serializeInvestmentOperation = (operation, currency) => ({
  id: String(operation._id),
  kind: operation.kind,
  operationDate: operation.operationDate,
  currency,
  ...(operation.symbol ? { symbol: operation.symbol } : {}),
  ...(operation.instrumentName
    ? { instrumentName: operation.instrumentName }
    : {}),
  ...(operation.quantityAtoms !== undefined
    ? {
        quantityAtoms: operation.quantityAtoms,
        quantity: formatInvestmentQuantity(operation.quantityAtoms),
      }
    : {}),
  ...(operation.unitPriceMinor !== undefined
    ? { unitPriceMinor: operation.unitPriceMinor }
    : {}),
  ...(operation.grossAmountMinor !== undefined
    ? { grossAmountMinor: operation.grossAmountMinor }
    : {}),
  ...(operation.costBasisMinor !== undefined
    ? { costBasisMinor: operation.costBasisMinor }
    : {}),
  ...(operation.feesMinor > 0 ? { feesMinor: operation.feesMinor } : {}),
  ...(operation.amountMinor !== undefined
    ? { amountMinor: operation.amountMinor }
    : {}),
  cashDeltaMinor: operation.cashDeltaMinor,
  ...(operation.ledgerTransactionId
    ? { ledgerTransactionId: String(operation.ledgerTransactionId) }
    : {}),
  ...(operation.linkedTransferId
    ? { linkedTransferId: String(operation.linkedTransferId) }
    : {}),
  ...(operation.correctsOperationId
    ? { correctsOperationId: String(operation.correctsOperationId) }
    : {}),
  note: operation.note ?? '',
});

export const serializeInvestmentValuation = (valuation) => ({
  id: String(valuation._id),
  valuationDate: valuation.valuationDate,
  securitiesValueMinor: valuation.securitiesValueMinor,
  note: valuation.note ?? '',
});

export const createInvestmentSnapshot = (operations) => {
  try {
    return calculateInvestmentSnapshot(operations);
  } catch (error) {
    if (error instanceof InvestmentDomainError) {
      throw financeError(422, error.code);
    }
    throw error;
  }
};

export const validateInvestmentTimeline = (operations) => {
  try {
    return assertInvestmentTimeline(operations);
  } catch (error) {
    if (error instanceof InvestmentDomainError) {
      throw financeError(409, error.code);
    }
    throw error;
  }
};

export const sumInvestmentValues = checkedBalanceSheetSum;

export const parseInvestmentCursor = (cursor) => {
  if (cursor === undefined) return undefined;
  if (typeof cursor !== 'string' || cursor.length > 256) {
    throw financeError(400, 'FINANCE_CURSOR_INVALID');
  }
  let value;
  try {
    value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    throw financeError(400, 'FINANCE_CURSOR_INVALID');
  }
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    typeof value.id !== 'string' ||
    !/^[a-f\d]{24}$/i.test(value.id)
  ) {
    throw financeError(400, 'FINANCE_CURSOR_INVALID');
  }
  let operationDateValue;
  try {
    operationDateValue = requireDateOnly(value.operationDate, 'operationDate');
  } catch {
    throw financeError(400, 'FINANCE_CURSOR_INVALID');
  }
  return { operationDate: operationDateValue, id: value.id };
};

export const makeInvestmentCursor = (operation) =>
  Buffer.from(
    JSON.stringify({
      operationDate: operation.operationDate,
      id: String(operation._id),
    }),
    'utf8',
  ).toString('base64url');

export const parseInvestmentLimit = (value) => {
  if (value === undefined) return 50;
  const limit = Number(value);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw financeError(400, 'FINANCE_LIMIT_INVALID');
  }
  return limit;
};
