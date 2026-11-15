import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import test from 'node:test';
import { parseXlsxBuffer } from './xlsxParser.js';
import { IMPORT_LIMITS } from './limits.js';
import { makeXlsxFixture } from './xlsxFixture.js';

test('XLSX parser exposes worksheet selection and preserves cell types', async () => {
  const sheets = await parseXlsxBuffer(
    makeXlsxFixture({ sheetNames: ['Primary', 'Archive'] }),
  );

  assert.deepEqual(
    sheets.map(({ name }) => name),
    ['Primary', 'Archive'],
  );
  assert.equal(sheets[0].rows[0].cells[1], 'Description');
  assert.equal(sheets[0].rows[1].cells[2], '-12.34');
  assert.equal(sheets[0].rows[1].sourceRowNumber, 2);
});

test('XLSX parser rejects corrupt archives, formulas, and oversized worksheets', async () => {
  await assert.rejects(() => parseXlsxBuffer(Buffer.from('not an xlsx')), {
    code: 'FINANCE_IMPORT_XLSX_INVALID',
  });
  for (const formula of [true, 'empty']) {
    await assert.rejects(
      () => parseXlsxBuffer(makeXlsxFixture({ formula })),
      { code: 'FINANCE_IMPORT_XLSX_FORMULAS_UNSUPPORTED' },
    );
  }

  const tooManyRows = Array.from(
    { length: IMPORT_LIMITS.maxRows + IMPORT_LIMITS.maxHeaderRow + 1 },
    () => ['value'],
  );
  await assert.rejects(
    () =>
      parseXlsxBuffer(
        makeXlsxFixture({ sheetNames: ['Large'], rows: tooManyRows }),
      ),
    { code: 'FINANCE_IMPORT_ROW_LIMIT_EXCEEDED' },
  );
});
