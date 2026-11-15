import { Buffer } from 'node:buffer';
import { inflateRawSync } from 'node:zlib';
import readExcelFile from 'read-excel-file/node';
import { financeError } from '../financeErrors.js';
import { IMPORT_LIMITS } from './limits.js';

const ZIP_LOCAL_HEADER = 0x04034b50;
const ZIP_CENTRAL_HEADER = 0x02014b50;
const ZIP_END = 0x06054b50;
const ZIP64_SENTINEL = 0xffffffff;

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  return value >>> 0;
});

const crc32 = (buffer) => {
  let value = 0xffffffff;
  for (const byte of buffer) {
    value = crcTable[(value ^ byte) & 0xff] ^ (value >>> 8);
  }
  return (value ^ 0xffffffff) >>> 0;
};

const invalidXlsx = () => financeError(400, 'FINANCE_IMPORT_XLSX_INVALID');

const findEndRecord = (buffer) => {
  const minimum = Math.max(0, buffer.length - 65_557);
  for (let offset = buffer.length - 22; offset >= minimum; offset -= 1) {
    if (
      buffer.readUInt32LE(offset) === ZIP_END &&
      offset + 22 + buffer.readUInt16LE(offset + 20) === buffer.length
    ) {
      return offset;
    }
  }
  throw invalidXlsx();
};

const decodeEntryName = (buffer, start, end) => {
  const bytes = buffer.subarray(start, end);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw invalidXlsx();
  }
};

const inflateEntry = (buffer, method, compressedSize, uncompressedSize) => {
  if (uncompressedSize > IMPORT_LIMITS.maxZipEntryBytes) {
    throw financeError(413, 'FINANCE_IMPORT_XLSX_EXPANSION_LIMIT_EXCEEDED');
  }
  if (
    uncompressedSize > 0 &&
    uncompressedSize / Math.max(compressedSize, 1) >
      IMPORT_LIMITS.maxCompressionRatio
  ) {
    throw financeError(413, 'FINANCE_IMPORT_XLSX_COMPRESSION_RATIO_EXCEEDED');
  }

  try {
    const output =
      method === 0
        ? Buffer.from(buffer)
        : method === 8
          ? inflateRawSync(buffer, {
              maxOutputLength: IMPORT_LIMITS.maxZipEntryBytes,
            })
          : null;
    if (!output || output.length !== uncompressedSize) throw invalidXlsx();
    return output;
  } catch (error) {
    if (error?.code?.startsWith('FINANCE_IMPORT_')) throw error;
    if (error?.code === 'ERR_BUFFER_TOO_LARGE') {
      throw financeError(413, 'FINANCE_IMPORT_XLSX_EXPANSION_LIMIT_EXCEEDED');
    }
    throw invalidXlsx();
  }
};

const readZipEntries = (buffer) => {
  const endOffset = findEndRecord(buffer);
  const diskNumber = buffer.readUInt16LE(endOffset + 4);
  const centralDisk = buffer.readUInt16LE(endOffset + 6);
  const diskEntries = buffer.readUInt16LE(endOffset + 8);
  const entryCount = buffer.readUInt16LE(endOffset + 10);
  const centralSize = buffer.readUInt32LE(endOffset + 12);
  const centralOffset = buffer.readUInt32LE(endOffset + 16);
  if (
    diskNumber !== 0 ||
    centralDisk !== 0 ||
    diskEntries !== entryCount ||
    entryCount === 0xffff ||
    entryCount > IMPORT_LIMITS.maxZipEntries ||
    centralSize === ZIP64_SENTINEL ||
    centralOffset === ZIP64_SENTINEL ||
    centralOffset + centralSize > endOffset
  ) {
    throw financeError(413, 'FINANCE_IMPORT_XLSX_ARCHIVE_LIMIT_EXCEEDED');
  }

  const entries = new Map();
  let offset = centralOffset;
  let expandedBytes = 0;
  for (let index = 0; index < entryCount; index += 1) {
    if (
      offset + 46 > buffer.length ||
      buffer.readUInt32LE(offset) !== ZIP_CENTRAL_HEADER
    ) {
      throw invalidXlsx();
    }
    const flags = buffer.readUInt16LE(offset + 8);
    const method = buffer.readUInt16LE(offset + 10);
    const expectedCrc = buffer.readUInt32LE(offset + 16);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const nameStart = offset + 46;
    const nextOffset = nameStart + nameLength + extraLength + commentLength;
    if (
      nextOffset > buffer.length ||
      compressedSize === ZIP64_SENTINEL ||
      uncompressedSize === ZIP64_SENTINEL ||
      localOffset === ZIP64_SENTINEL ||
      flags & 1 ||
      (method !== 0 && method !== 8)
    ) {
      throw invalidXlsx();
    }
    const name = decodeEntryName(buffer, nameStart, nameStart + nameLength);
    if (
      !name ||
      name.startsWith('/') ||
      name.includes('\\') ||
      name.split('/').includes('..') ||
      entries.has(name)
    ) {
      throw invalidXlsx();
    }
    expandedBytes += uncompressedSize;
    if (expandedBytes > IMPORT_LIMITS.maxZipExpandedBytes) {
      throw financeError(413, 'FINANCE_IMPORT_XLSX_EXPANSION_LIMIT_EXCEEDED');
    }

    if (
      localOffset + 30 > centralOffset ||
      buffer.readUInt32LE(localOffset) !== ZIP_LOCAL_HEADER ||
      buffer.readUInt16LE(localOffset + 6) !== flags ||
      buffer.readUInt16LE(localOffset + 8) !== method
    ) {
      throw invalidXlsx();
    }
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (
      dataStart > centralOffset ||
      dataEnd > centralOffset ||
      localOffset + 30 + localNameLength > centralOffset
    ) {
      throw invalidXlsx();
    }
    const localName = decodeEntryName(
      buffer,
      localOffset + 30,
      localOffset + 30 + localNameLength,
    );
    if (localName !== name) throw invalidXlsx();

    const content = inflateEntry(
      buffer.subarray(dataStart, dataEnd),
      method,
      compressedSize,
      uncompressedSize,
    );
    if (crc32(content) !== expectedCrc) throw invalidXlsx();
    entries.set(name, content);
    offset = nextOffset;
  }
  if (offset !== centralOffset + centralSize) throw invalidXlsx();
  return entries;
};

const validateWorksheetXml = (name, buffer) => {
  if (!/^xl\/worksheets\/[^/]+\.xml$/i.test(name)) return;
  let xml;
  try {
    xml = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    throw invalidXlsx();
  }
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw invalidXlsx();
  if (/<(?:[A-Za-z_][\w.-]*:)?f(?:\s|\/?>)/i.test(xml)) {
    throw financeError(400, 'FINANCE_IMPORT_XLSX_FORMULAS_UNSUPPORTED');
  }

  const rowMatches = [...xml.matchAll(/<row\b([^>]*)>/gi)];
  if (rowMatches.length > IMPORT_LIMITS.maxRows + IMPORT_LIMITS.maxHeaderRow) {
    throw financeError(413, 'FINANCE_IMPORT_ROW_LIMIT_EXCEEDED');
  }
  for (const [, attributes] of rowMatches) {
    const rowIndex = /\br="(\d+)"/i.exec(attributes)?.[1];
    if (rowIndex && Number(rowIndex) > IMPORT_LIMITS.maxRows + IMPORT_LIMITS.maxHeaderRow) {
      throw financeError(413, 'FINANCE_IMPORT_ROW_LIMIT_EXCEEDED');
    }
  }

  for (const [, attributes] of xml.matchAll(/<c\b([^>]*)>/gi)) {
    const reference = /\br="([A-Z]+)(\d+)"/i.exec(attributes);
    if (!reference) continue;
    const column = [...reference[1]].reduce(
      (value, character) => value * 26 + character.charCodeAt(0) - 64,
      0,
    );
    if (
      column > IMPORT_LIMITS.maxColumns ||
      Number(reference[2]) > IMPORT_LIMITS.maxRows + IMPORT_LIMITS.maxHeaderRow
    ) {
      throw financeError(413, 'FINANCE_IMPORT_CELL_LIMIT_EXCEEDED');
    }
  }
};

export const inspectXlsxBuffer = (buffer) => {
  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length > IMPORT_LIMITS.maxFileBytes ||
    buffer.length < 4 ||
    buffer.readUInt32LE(0) !== ZIP_LOCAL_HEADER
  ) {
    throw invalidXlsx();
  }
  const entries = readZipEntries(buffer);
  const contentTypes = entries.get('[Content_Types].xml');
  const workbook = entries.get('xl/workbook.xml');
  if (!contentTypes || !workbook || entries.has('xl/vbaProject.bin')) {
    throw invalidXlsx();
  }
  const types = contentTypes.toString('utf8');
  if (
    !types.includes(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml',
    ) ||
    types.includes('macroEnabled')
  ) {
    throw financeError(400, 'FINANCE_IMPORT_XLSX_MACROS_UNSUPPORTED');
  }
  const worksheetEntries = [...entries.entries()].filter(([name]) =>
    /^xl\/worksheets\/[^/]+\.xml$/i.test(name),
  );
  if (
    worksheetEntries.length === 0 ||
    worksheetEntries.length > IMPORT_LIMITS.maxWorksheets
  ) {
    throw financeError(413, 'FINANCE_IMPORT_WORKSHEET_LIMIT_EXCEEDED');
  }
  for (const [name, content] of worksheetEntries) {
    validateWorksheetXml(name, content);
  }
  return entries;
};

export const parseXlsxBuffer = async (buffer) => {
  inspectXlsxBuffer(buffer);
  let sheets;
  try {
    sheets = await readExcelFile(buffer);
  } catch {
    throw invalidXlsx();
  }
  if (
    !Array.isArray(sheets) ||
    sheets.length === 0 ||
    sheets.length > IMPORT_LIMITS.maxWorksheets
  ) {
    throw financeError(413, 'FINANCE_IMPORT_WORKSHEET_LIMIT_EXCEEDED');
  }

  let totalRows = 0;
  return sheets.map(({ sheet, data }) => {
    if (typeof sheet !== 'string' || !Array.isArray(data)) {
      throw invalidXlsx();
    }
    if (data.length > IMPORT_LIMITS.maxRows + IMPORT_LIMITS.maxHeaderRow) {
      throw financeError(413, 'FINANCE_IMPORT_ROW_LIMIT_EXCEEDED');
    }
    totalRows += data.length;
    if (totalRows > IMPORT_LIMITS.maxRows + IMPORT_LIMITS.maxHeaderRow) {
      throw financeError(413, 'FINANCE_IMPORT_ROW_LIMIT_EXCEEDED');
    }
    const rows = data.map((cells, index) => {
      if (
        !Array.isArray(cells) ||
        cells.length > IMPORT_LIMITS.maxColumns ||
        cells.some(
          (cell) =>
            typeof cell === 'string' &&
            Array.from(cell).length > IMPORT_LIMITS.maxCellChars,
        )
      ) {
        throw financeError(413, 'FINANCE_IMPORT_CELL_LIMIT_EXCEEDED');
      }
      return {
        cells: cells.map((cell) => (cell === null ? '' : cell)),
        sourceRowNumber: index + 1,
      };
    });
    return { name: sheet, rows };
  });
};
