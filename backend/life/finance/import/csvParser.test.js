import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import test from 'node:test';
import { parseCsvBuffer } from './csvParser.js';
import { IMPORT_LIMITS } from './limits.js';

test('CSV parser preserves BOM data, quoted delimiters, newlines, and source lines', () => {
  const buffer = Buffer.from(
    '\uFEFFIntroduction\r\nDate,Description,Amount\r\n2026-11-01,"Cafe, central\r\nLondon",12.34\r\n\r\n2026-11-02,Other,-2.00',
  );
  const result = parseCsvBuffer(buffer);

  assert.equal(result.delimiter, ',');
  assert.deepEqual(
    result.rows.map(({ sourceRowNumber }) => sourceRowNumber),
    [1, 2, 3, 7],
  );
  assert.deepEqual(result.rows[2].cells, [
    '2026-11-01',
    'Cafe, central\r\nLondon',
    '12.34',
  ]);
});

test('CSV parser recognizes semicolon and tab-delimited records', () => {
  for (const [delimiter, source] of [
    [';', 'date;description;amount\n2026-11-01;Shop;12.34'],
    ['\t', 'date\tdescription\tamount\n2026-11-01\tShop\t12.34'],
  ]) {
    const result = parseCsvBuffer(Buffer.from(source));
    assert.equal(result.delimiter, delimiter);
    assert.equal(result.rows[1].cells[1], 'Shop');
  }
});

test('CSV delimiter detection rejects ambiguous structures and invalid quoting', () => {
  assert.throws(
    () => parseCsvBuffer(Buffer.from('a,b;c\n1,2;3')),
    { code: 'FINANCE_IMPORT_CSV_DELIMITER_AMBIGUOUS' },
  );
  assert.throws(
    () => parseCsvBuffer(Buffer.from('a,b\n"unfinished,2')),
    { code: 'FINANCE_IMPORT_CSV_INVALID' },
  );
});

test('CSV parser enforces UTF-8, row, column, cell, and byte bounds', () => {
  assert.throws(
    () => parseCsvBuffer(Buffer.from([0xc3, 0x28])),
    { code: 'FINANCE_IMPORT_CSV_ENCODING_UNSUPPORTED' },
  );
  assert.throws(
    () =>
      parseCsvBuffer(
        Buffer.from(
          `h\n${Array.from(
            { length: IMPORT_LIMITS.maxRows + IMPORT_LIMITS.maxHeaderRow + 1 },
            () => 'x,y',
          ).join('\n')}`,
        ),
        { delimiter: ',' },
      ),
    { code: 'FINANCE_IMPORT_ROW_LIMIT_EXCEEDED' },
  );
  assert.throws(
    () =>
      parseCsvBuffer(
        Buffer.from(
          `${Array.from(
            { length: IMPORT_LIMITS.maxColumns + 1 },
            (_, index) => `h${index}`,
          ).join(',')}\n${Array.from(
            { length: IMPORT_LIMITS.maxColumns + 1 },
            () => 'x',
          ).join(',')}`,
        ),
      ),
    { code: 'FINANCE_IMPORT_CELL_LIMIT_EXCEEDED' },
  );
  assert.throws(
    () =>
      parseCsvBuffer(
        Buffer.from(
          `a,b\n${'x'.repeat(IMPORT_LIMITS.maxCellChars + 1)},y`,
        ),
        { delimiter: ',' },
      ),
    { code: 'FINANCE_IMPORT_CELL_LIMIT_EXCEEDED' },
  );
  assert.throws(
    () =>
      parseCsvBuffer(
        Buffer.alloc(IMPORT_LIMITS.maxFileBytes + 1),
        { delimiter: ',' },
      ),
    { code: 'FINANCE_IMPORT_FILE_TOO_LARGE' },
  );
});
