import { assertDateOnly } from '../domain/dateOnly.js';
import { parseDecimalMoney } from '../domain/money.js';
import { assertAllowedKeys, financeError } from '../financeErrors.js';
import { IMPORT_LIMITS } from './limits.js';

const isEmptyCell = (value) =>
  value === null || value === undefined || String(value).trim() === '';

const validateColumn = (value) =>
  Number.isSafeInteger(value) &&
  value >= 0 &&
  value < IMPORT_LIMITS.maxColumns;

const parseDate = (value, dateFormat) => {
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'number' && dateFormat === 'excel_serial') {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.trunc(value) * 86_400_000);
    if (Number.isFinite(date.getTime())) return date.toISOString().slice(0, 10);
  }
  if (typeof value !== 'string') throw new TypeError('Invalid transaction date');
  const input = value.trim();
  if (dateFormat === 'iso' && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
    return assertDateOnly(input, 'bookingDate');
  }
  if (dateFormat === 'dmy' || dateFormat === 'mdy') {
    const match = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(input);
    if (match) {
      const [, first, second, year] = match;
      const day = dateFormat === 'dmy' ? first : second;
      const month = dateFormat === 'dmy' ? second : first;
      return assertDateOnly(
        `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`,
        'bookingDate',
      );
    }
  }
  throw new TypeError('Transaction date does not match the selected format');
};

const parseDecimal = (value, decimalSeparator) => {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('Invalid transaction amount');
    value = String(value);
  }
  if (typeof value !== 'string') throw new TypeError('Invalid transaction amount');
  let input = value.trim();
  if (decimalSeparator === '.') {
    if (!/^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(input)) {
      throw new TypeError('Amount does not match the selected decimal format');
    }
    input = input.replace(/,/g, '');
  } else {
    if (!/^-?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d+)?$/.test(input)) {
      throw new TypeError('Amount does not match the selected decimal format');
    }
    input = input.replace(/\./g, '').replace(',', '.');
  }
  return input;
};

const normalizeRow = (row, mapping, currency) => {
  const cells = row.cells;
  const bookingDate = parseDate(
    cells[mapping.dateColumn],
    mapping.dateFormat,
  );
  const description = String(cells[mapping.descriptionColumn] ?? '').trim();
  if (!description || description.length > 500) {
    throw new TypeError('Transaction description is required');
  }

  let amountMinor;
  if (mapping.amountMode === 'signed') {
    amountMinor = parseDecimalMoney(
      parseDecimal(cells[mapping.amountColumn], mapping.decimalSeparator),
      currency,
    ).amountMinor;
  } else {
    const debit = cells[mapping.debitColumn];
    const credit = cells[mapping.creditColumn];
    if (isEmptyCell(debit) === isEmptyCell(credit)) {
      throw new TypeError('Exactly one debit or credit amount is required');
    }
    const amount = parseDecimalMoney(
      parseDecimal(
        isEmptyCell(debit) ? credit : debit,
        mapping.decimalSeparator,
      ),
      currency,
    ).amountMinor;
    amountMinor = isEmptyCell(debit) ? Math.abs(amount) : -Math.abs(amount);
  }

  if (!Number.isSafeInteger(amountMinor) || amountMinor === 0) {
    throw new TypeError('Transaction amount must be non-zero');
  }

  const counterparty = mapping.counterpartyColumn === undefined
    ? undefined
    : String(cells[mapping.counterpartyColumn] ?? '').trim();
  if (counterparty && counterparty.length > 160) {
    throw new TypeError('Counterparty is too long');
  }

  return {
    bookingDate,
    description,
    amountMinor,
    currency,
    kind: amountMinor > 0 ? 'income' : 'expense',
    cashflowMinor: Math.abs(amountMinor),
    ...(counterparty ? { counterparty } : {}),
  };
};

export const validateImportMapping = (mapping) => {
  assertAllowedKeys(mapping, [
    'headerRow',
    'dateColumn',
    'descriptionColumn',
    'amountMode',
    'amountColumn',
    'debitColumn',
    'creditColumn',
    'counterpartyColumn',
    'dateFormat',
    'decimalSeparator',
  ]);
  if (
    !mapping ||
    typeof mapping !== 'object' ||
    Array.isArray(mapping) ||
    !Number.isSafeInteger(mapping.headerRow) ||
    mapping.headerRow < 1 ||
    mapping.headerRow > IMPORT_LIMITS.maxHeaderRow ||
    !validateColumn(mapping.dateColumn) ||
    !validateColumn(mapping.descriptionColumn) ||
    mapping.dateColumn === mapping.descriptionColumn ||
    !['iso', 'dmy', 'mdy', 'excel_serial'].includes(mapping.dateFormat) ||
    !['.', ','].includes(mapping.decimalSeparator)
  ) {
    throw financeError(400, 'FINANCE_IMPORT_MAPPING_INVALID');
  }

  const columns = [mapping.dateColumn, mapping.descriptionColumn];
  if (mapping.amountMode === 'signed') {
    if (!validateColumn(mapping.amountColumn)) {
      throw financeError(400, 'FINANCE_IMPORT_MAPPING_INVALID');
    }
    columns.push(mapping.amountColumn);
  } else if (mapping.amountMode === 'debit_credit') {
    if (
      !validateColumn(mapping.debitColumn) ||
      !validateColumn(mapping.creditColumn) ||
      mapping.debitColumn === mapping.creditColumn
    ) {
      throw financeError(400, 'FINANCE_IMPORT_MAPPING_INVALID');
    }
    columns.push(mapping.debitColumn, mapping.creditColumn);
  } else {
    throw financeError(400, 'FINANCE_IMPORT_MAPPING_INVALID');
  }

  if (mapping.counterpartyColumn !== undefined) {
    if (
      !validateColumn(mapping.counterpartyColumn) ||
      columns.includes(mapping.counterpartyColumn)
    ) {
      throw financeError(400, 'FINANCE_IMPORT_MAPPING_INVALID');
    }
  }
  if (new Set(columns).size !== columns.length) {
    throw financeError(400, 'FINANCE_IMPORT_MAPPING_INVALID');
  }
  return mapping;
};

export const normalizeImportRows = (rows, mappingValue, currency) => {
  const mapping = validateImportMapping(mappingValue);
  const headerIndex = rows.findIndex(
    ({ sourceRowNumber }) => sourceRowNumber === mapping.headerRow,
  );
  if (headerIndex < 0) {
    throw financeError(400, 'FINANCE_IMPORT_HEADER_ROW_NOT_FOUND');
  }
  const header = rows[headerIndex].cells.map((cell) => String(cell ?? '').trim());
  const normalized = [];
  for (const row of rows.slice(headerIndex + 1)) {
    if (row.cells.every(isEmptyCell)) continue;
    try {
      normalized.push({
        sourceRowNumber: row.sourceRowNumber,
        cells: row.cells,
        header,
        transaction: normalizeRow(row, mapping, currency),
        status: 'ready',
      });
    } catch (error) {
      normalized.push({
        sourceRowNumber: row.sourceRowNumber,
        cells: row.cells,
        header,
        status: 'invalid',
        errorCode: error?.code ?? 'FINANCE_IMPORT_ROW_INVALID',
      });
    }
  }
  return { header, rows: normalized };
};
