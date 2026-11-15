import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { financeError } from '../financeErrors.js';
import { IMPORT_LIMITS } from './limits.js';
import { parseCsvBuffer } from './csvParser.js';
import { parseXlsxBuffer } from './xlsxParser.js';

const extensionOf = (fileName) =>
  typeof fileName === 'string' ? fileName.toLowerCase().split('.').at(-1) : '';

export const detectAndParseImportFile = async (
  buffer,
  fileName,
  { delimiter } = {},
) => {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw financeError(400, 'FINANCE_IMPORT_FILE_REQUIRED');
  }
  if (buffer.length > IMPORT_LIMITS.maxFileBytes) {
    throw financeError(413, 'FINANCE_IMPORT_FILE_TOO_LARGE');
  }

  const extension = extensionOf(fileName);
  const isZip = buffer.length >= 4 && buffer.readUInt32LE(0) === 0x04034b50;
  if (isZip) {
    if (extension !== 'xlsx') {
      throw financeError(400, 'FINANCE_IMPORT_FILE_FORMAT_MISMATCH');
    }
    const sheets = await parseXlsxBuffer(buffer);
    return {
      format: 'xlsx',
      adapter: 'generic.xlsx',
      digest: createHash('sha256').update(buffer).digest('hex'),
      sheets,
    };
  }
  if (extension !== 'csv') {
    throw financeError(
      400,
      extension === 'xls' || extension === 'xlsm'
        ? 'FINANCE_IMPORT_FILE_FORMAT_UNSUPPORTED'
        : 'FINANCE_IMPORT_FILE_FORMAT_MISMATCH',
    );
  }
  const parsed = parseCsvBuffer(buffer, { delimiter });
  return {
    format: 'csv',
    adapter: 'generic.csv',
    digest: createHash('sha256').update(buffer).digest('hex'),
    sheets: [{ name: 'CSV', ...parsed }],
  };
};
