import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeImportRows, validateImportMapping } from './normalizer.js';

const mapping = {
  headerRow: 1,
  dateColumn: 0,
  descriptionColumn: 1,
  amountMode: 'signed',
  amountColumn: 2,
  dateFormat: 'dmy',
  decimalSeparator: ',',
};

test('import normalizer maps signed and debit/credit rows without floating-point values', () => {
  const signed = normalizeImportRows(
    [
      { sourceRowNumber: 1, cells: ['Data', 'Descrizione', 'Importo'] },
      { sourceRowNumber: 2, cells: ['02/11/2026', 'Stipendio', '1.234,56'] },
      { sourceRowNumber: 3, cells: ['03/11/2026', 'Spesa', '-12,34'] },
    ],
    mapping,
    'EUR',
  );
  assert.deepEqual(
    signed.rows.map(({ transaction }) => transaction.amountMinor),
    [123456, -1234],
  );
  assert.deepEqual(
    signed.rows.map(({ transaction }) => transaction.bookingDate),
    ['2026-11-02', '2026-11-03'],
  );

  const debitCredit = normalizeImportRows(
    [
      { sourceRowNumber: 1, cells: ['Data', 'Descrizione', 'Uscita', 'Entrata'] },
      { sourceRowNumber: 2, cells: ['02/11/2026', 'Incasso', '', '20,00'] },
      { sourceRowNumber: 3, cells: ['03/11/2026', 'Acquisto', '5,10', ''] },
    ],
    {
      ...mapping,
      amountMode: 'debit_credit',
      debitColumn: 2,
      creditColumn: 3,
      amountColumn: undefined,
    },
    'EUR',
  );
  assert.deepEqual(
    debitCredit.rows.map(({ transaction }) => transaction.amountMinor),
    [2000, -510],
  );
});

test('import normalizer retains row-level errors without silently importing them', () => {
  const result = normalizeImportRows(
    [
      { sourceRowNumber: 1, cells: ['Date', 'Description', 'Amount'] },
      { sourceRowNumber: 2, cells: ['31/02/2026', 'Bad date', '1,00'] },
      { sourceRowNumber: 3, cells: ['02/11/2026', '', '1,00'] },
      { sourceRowNumber: 4, cells: ['02/11/2026', 'Zero amount', '0,00'] },
    ],
    mapping,
    'EUR',
  );
  assert.deepEqual(
    result.rows.map(({ status }) => status),
    ['invalid', 'invalid', 'invalid'],
  );
  assert.ok(result.rows.every(({ errorCode }) => errorCode));
});

test('mapping rejects conflicting columns and missing header rows', () => {
  assert.throws(
    () => validateImportMapping({ ...mapping, amountColumn: 1 }),
    { code: 'FINANCE_IMPORT_MAPPING_INVALID' },
  );
  assert.throws(
    () =>
      normalizeImportRows(
        [{ sourceRowNumber: 2, cells: ['Date', 'Description', 'Amount'] }],
        mapping,
        'EUR',
      ),
    { code: 'FINANCE_IMPORT_HEADER_ROW_NOT_FOUND' },
  );
});
