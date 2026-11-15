import { Buffer } from 'node:buffer';
import { parse } from 'csv-parse/sync';
import { financeError } from '../financeErrors.js';
import { IMPORT_LIMITS } from './limits.js';

const DELIMITERS = Object.freeze([',', ';', '\t']);

const makeRowLimitError = () =>
  financeError(413, 'FINANCE_IMPORT_ROW_LIMIT_EXCEEDED');

const parseWithDelimiter = (text, delimiter) => {
  let recordCount = 0;
  const parsed = parse(text, {
    delimiter,
    bom: true,
    columns: false,
    info: true,
    raw: true,
    relax_column_count: true,
    skip_empty_lines: false,
    max_record_size: IMPORT_LIMITS.maxRecordChars,
    on_record(record) {
      recordCount += 1;
      if (recordCount > IMPORT_LIMITS.maxRows + IMPORT_LIMITS.maxHeaderRow) {
        throw makeRowLimitError();
      }
      return record;
    },
  });

  const rows = [];
  let previousEndLine = 0;
  for (const entry of parsed) {
    const cells = entry.record;
    const sourceRowNumber = previousEndLine + 1;
    previousEndLine = entry.info.lines;

    if (
      !Array.isArray(cells) ||
      cells.length > IMPORT_LIMITS.maxColumns ||
      cells.some(
        (cell) =>
          typeof cell !== 'string' ||
          Array.from(cell).length > IMPORT_LIMITS.maxCellChars,
      )
    ) {
      throw financeError(413, 'FINANCE_IMPORT_CELL_LIMIT_EXCEEDED');
    }

    if (cells.every((cell) => cell.trim() === '')) continue;
    rows.push({ cells, sourceRowNumber });
  }
  return rows;
};

const isPlausibleTable = (rows) => {
  const widths = new Map();
  for (const row of rows) {
    widths.set(row.cells.length, (widths.get(row.cells.length) ?? 0) + 1);
  }
  const mostCommonWidth = [...widths.entries()].sort(
    (left, right) => right[1] - left[1] || right[0] - left[0],
  )[0];
  return mostCommonWidth?.[0] > 1;
};

const detectDelimiter = (text) => {
  const matches = [];
  for (const delimiter of DELIMITERS) {
    try {
      const rows = parseWithDelimiter(text, delimiter);
      if (rows.length && isPlausibleTable(rows)) {
        matches.push({ delimiter, rows });
      }
    } catch (error) {
      if (
        error?.code === 'FINANCE_IMPORT_ROW_LIMIT_EXCEEDED' ||
        error?.code === 'FINANCE_IMPORT_CELL_LIMIT_EXCEEDED'
      ) {
        throw error;
      }
    }
  }

  if (matches.length !== 1) {
    throw financeError(
      400,
      matches.length ? 'FINANCE_IMPORT_CSV_DELIMITER_AMBIGUOUS' : 'FINANCE_IMPORT_CSV_INVALID',
      matches.length ? { delimiters: matches.map(({ delimiter }) => delimiter) } : undefined,
    );
  }
  return matches[0];
};

export const parseCsvBuffer = (buffer, { delimiter } = {}) => {
  if (!Buffer.isBuffer(buffer) || buffer.length > IMPORT_LIMITS.maxFileBytes) {
    throw financeError(413, 'FINANCE_IMPORT_FILE_TOO_LARGE');
  }

  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    throw financeError(400, 'FINANCE_IMPORT_CSV_ENCODING_UNSUPPORTED');
  }
  if (text.includes('\0')) {
    throw financeError(400, 'FINANCE_IMPORT_CSV_INVALID');
  }

  let result;
  if (delimiter === undefined || delimiter === 'auto') {
    result = detectDelimiter(text);
  } else {
    if (!DELIMITERS.includes(delimiter)) {
      throw financeError(400, 'FINANCE_IMPORT_MAPPING_INVALID');
    }
    result = { delimiter, rows: parseWithDelimiter(text, delimiter) };
    if (result.rows.length && !isPlausibleTable(result.rows)) {
      throw financeError(400, 'FINANCE_IMPORT_CSV_INVALID');
    }
  }

  if (result.rows.length > IMPORT_LIMITS.maxRows + IMPORT_LIMITS.maxHeaderRow) {
    throw makeRowLimitError();
  }
  return result;
};

export { DELIMITERS };
