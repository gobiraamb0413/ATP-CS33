import path from "path";
import Papa from "papaparse";
import ExcelJS from "exceljs";
import type { PrimitiveCell } from "../../shared/contracts";
import { AppError } from "../utils/errors";

export interface ParsedTabularDataset {
  fileFormat: "csv" | "xlsx";
  availableSheets: string[];
  selectedSheet?: string;
  columnNames: string[];
  rows: Record<string, PrimitiveCell>[];
}

export interface ParseOptions {
  originalFileName: string;
  sheetName?: string;
  maxRows?: number;
}

const NUMERIC_PATTERN = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;

/**
 * Converts a raw string cell into PrimitiveCell while preserving leading/trailing
 * whitespace defects on string values so the quality engine can detect and preview fixes.
 */
export function normalizeStringCell(raw: string): PrimitiveCell {
  if (raw === "") {
    return null;
  }

  const trimmed = raw.trim();
  if (trimmed === "") {
    return null;
  }

  // If leading or trailing whitespace exists, preserve as raw string so whitespace hygiene is detected
  if (raw !== trimmed) {
    return raw;
  }

  const lower = trimmed.toLowerCase();
  // Preserve uppercase "NA" (e.g. North America region code); treat explicit null tokens as null
  if (lower === "null" || lower === "n/a" || lower === "nan" || trimmed === "na") {
    return null;
  }
  if (lower === "true") {
    return true;
  }
  if (lower === "false") {
    return false;
  }

  if (NUMERIC_PATTERN.test(trimmed)) {
    const num = Number(trimmed);
    if (Number.isFinite(num) && Number.isSafeInteger(Math.trunc(num))) {
      return num;
    }
  }

  return raw;
}

function sanitizeHeaders(rawHeaders: unknown[]): string[] {
  const seen = new Map<string, number>();
  const headers: string[] = [];

  for (let i = 0; i < rawHeaders.length; i++) {
    const rawVal = rawHeaders[i];
    const base =
      rawVal === null || rawVal === undefined || String(rawVal).trim() === ""
        ? `column_${i + 1}`
        : String(rawVal).trim();

    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    headers.push(count === 0 ? base : `${base}_${count + 1}`);
  }

  return headers;
}

function validateNonEmptyBinaryCheckForCsv(buffer: Buffer): string {
  // Check for UTF-16 BOM or embedded null bytes (binary file renamed to .csv)
  if (
    (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) ||
    (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe)
  ) {
    return buffer.toString("utf16le").replace(/^\uFEFF/, "");
  }

  let nullByteCount = 0;
  const checkLen = Math.min(buffer.length, 4096);
  for (let i = 0; i < checkLen; i++) {
    if (buffer[i] === 0x00) {
      nullByteCount++;
    }
  }
  if (nullByteCount > 0) {
    throw new AppError(
      "INVALID_FILE_ENCODING",
      "The uploaded CSV file contains binary null bytes and is not valid UTF-8 text.",
      400
    );
  }

  const text = buffer.toString("utf8").replace(/^\uFEFF/, "");
  const replacementChars = (text.slice(0, 4096).match(/\uFFFD/g) || []).length;
  if (replacementChars > 5) {
    throw new AppError(
      "INVALID_FILE_ENCODING",
      "The uploaded CSV file has unsupported character encoding. Please save the CSV as UTF-8.",
      400
    );
  }

  return text;
}

function parseCsvBuffer(buffer: Buffer, maxRows: number): ParsedTabularDataset {
  const csvText = validateNonEmptyBinaryCheckForCsv(buffer);
  if (csvText.trim().length === 0) {
    throw new AppError("EMPTY_FILE", "The uploaded CSV file contains no content.", 400);
  }

  const parsed = Papa.parse<string[]>(csvText, {
    header: false,
    skipEmptyLines: "greedy",
  });

  const fatalErrors = parsed.errors.filter((e) => e.type === "Quotes");
  if (fatalErrors.length > 0) {
    throw new AppError(
      "MALFORMED_CSV",
      `CSV parsing error near row ${(fatalErrors[0].row ?? 0) + 1}: ${fatalErrors[0].message}`,
      400,
      { parserErrors: fatalErrors.slice(0, 3) }
    );
  }

  const matrix = parsed.data;
  if (!matrix || matrix.length === 0) {
    throw new AppError("EMPTY_FILE", "The uploaded CSV file contains no rows.", 400);
  }

  const rawHeaders = matrix[0];
  if (!rawHeaders || rawHeaders.every((cell) => String(cell ?? "").trim() === "")) {
    throw new AppError(
      "MISSING_HEADERS",
      "The CSV header row is empty. Ensure the first row contains column names.",
      400
    );
  }

  const columnNames = sanitizeHeaders(rawHeaders);
  const dataMatrix = matrix.slice(1);
  if (dataMatrix.length === 0) {
    throw new AppError(
      "EMPTY_DATASET_ROWS",
      "The dataset contains column headers but zero data rows.",
      400
    );
  }

  if (dataMatrix.length > maxRows) {
    throw new AppError(
      "DATASET_TOO_LARGE",
      `Dataset contains ${dataMatrix.length.toLocaleString()} rows, exceeding the maximum allowed limit of ${maxRows.toLocaleString()} rows.`,
      413,
      { rowCount: dataMatrix.length, maxRows }
    );
  }

  const rows: Record<string, PrimitiveCell>[] = dataMatrix.map((rawRow) => {
    const record: Record<string, PrimitiveCell> = {};
    for (let c = 0; c < columnNames.length; c++) {
      const cellStr = c < rawRow.length && rawRow[c] !== undefined ? String(rawRow[c]) : "";
      record[columnNames[c]] = normalizeStringCell(cellStr);
    }
    return record;
  });

  return {
    fileFormat: "csv",
    availableSheets: [],
    columnNames,
    rows,
  };
}

function extractExcelCellValue(cellValue: ExcelJS.CellValue): PrimitiveCell {
  if (cellValue === null || cellValue === undefined) {
    return null;
  }
  if (typeof cellValue === "number") {
    return Number.isFinite(cellValue) ? cellValue : null;
  }
  if (typeof cellValue === "boolean") {
    return cellValue;
  }
  if (cellValue instanceof Date) {
    return isNaN(cellValue.getTime()) ? null : cellValue.toISOString().slice(0, 10);
  }
  if (typeof cellValue === "string") {
    return normalizeStringCell(cellValue);
  }
  if (typeof cellValue === "object") {
    // Formula cell
    if ("result" in cellValue) {
      const res = cellValue.result;
      if (res && typeof res === "object" && "error" in res) {
        return null;
      }
      return extractExcelCellValue(res as ExcelJS.CellValue);
    }
    // RichText cell
    if ("richText" in cellValue && Array.isArray(cellValue.richText)) {
      const combined = cellValue.richText.map((part) => part.text || "").join("");
      return normalizeStringCell(combined);
    }
    // Hyperlink cell
    if ("text" in cellValue && typeof cellValue.text === "string") {
      return normalizeStringCell(cellValue.text);
    }
    // Error cell (#N/A, #VALUE!, etc.)
    if ("error" in cellValue) {
      return null;
    }
  }
  return normalizeStringCell(String(cellValue));
}

async function parseXlsxBuffer(
  buffer: Buffer,
  requestedSheet: string | undefined,
  maxRows: number
): Promise<ParsedTabularDataset> {
  // Valid .xlsx files are OOXML ZIP archives starting with PK\x03\x04
  if (
    buffer.length < 4 ||
    buffer[0] !== 0x50 ||
    buffer[1] !== 0x4b ||
    buffer[2] !== 0x03 ||
    buffer[3] !== 0x04
  ) {
    throw new AppError(
      "MALFORMED_XLSX",
      "The uploaded .xlsx file is corrupted or not a valid Excel OpenXML workbook.",
      400
    );
  }

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer as any);
  } catch (err: any) {
    throw new AppError(
      "MALFORMED_XLSX",
      `Unable to parse .xlsx workbook: ${err?.message || "corrupted Excel structure"}.`,
      400
    );
  }

  const worksheets = workbook.worksheets;
  if (!worksheets || worksheets.length === 0) {
    throw new AppError("EMPTY_WORKBOOK", "The uploaded .xlsx workbook contains no worksheets.", 400);
  }

  const availableSheets = worksheets.map((ws) => ws.name);
  let targetSheet: ExcelJS.Worksheet | undefined;

  if (requestedSheet && requestedSheet.trim().length > 0) {
    targetSheet = worksheets.find((ws) => ws.name === requestedSheet.trim());
    if (!targetSheet) {
      throw new AppError(
        "SHEET_NOT_FOUND",
        `Worksheet '${requestedSheet}' was not found in workbook. Available sheets: ${availableSheets.join(", ")}.`,
        400,
        { availableSheets }
      );
    }
  } else {
    targetSheet = worksheets.find((ws) => ws.actualRowCount > 0) || worksheets[0];
  }

  // Extract non-empty rows from worksheet
  let headerRowValues: unknown[] | null = null;
  let maxColIndex = 0;
  const rawDataRows: ExcelJS.Row[] = [];

  targetSheet.eachRow({ includeEmpty: false }, (row) => {
    const colCount = row.cellCount;
    let hasContent = false;
    for (let c = 1; c <= colCount; c++) {
      const val = row.getCell(c).value;
      if (val !== null && val !== undefined && String(val).trim() !== "") {
        hasContent = true;
        break;
      }
    }
    if (!hasContent) return;

    if (!headerRowValues) {
      maxColIndex = row.cellCount;
      const hdrs: unknown[] = [];
      for (let c = 1; c <= maxColIndex; c++) {
        hdrs.push(extractExcelCellValue(row.getCell(c).value));
      }
      headerRowValues = hdrs;
    } else {
      if (row.cellCount > maxColIndex) {
        maxColIndex = row.cellCount;
      }
      rawDataRows.push(row);
    }
  });

  if (!headerRowValues || (headerRowValues as unknown[]).length === 0) {
    throw new AppError(
      "EMPTY_WORKSHEET",
      `Worksheet '${targetSheet.name}' contains no header or data cells.`,
      400,
      { sheetName: targetSheet.name, availableSheets }
    );
  }

  // Pad header list if later rows had wider columns
  const hdrArray: unknown[] = headerRowValues;
  while (hdrArray.length < maxColIndex) {
    hdrArray.push(`column_${hdrArray.length + 1}`);
  }

  const columnNames = sanitizeHeaders(hdrArray);
  if (rawDataRows.length === 0) {
    throw new AppError(
      "EMPTY_DATASET_ROWS",
      `Worksheet '${targetSheet.name}' contains headers but zero data rows.`,
      400,
      { sheetName: targetSheet.name, availableSheets }
    );
  }

  if (rawDataRows.length > maxRows) {
    throw new AppError(
      "DATASET_TOO_LARGE",
      `Worksheet '${targetSheet.name}' contains ${rawDataRows.length.toLocaleString()} rows, exceeding the maximum allowed limit of ${maxRows.toLocaleString()} rows.`,
      413,
      { rowCount: rawDataRows.length, maxRows }
    );
  }

  const rows: Record<string, PrimitiveCell>[] = rawDataRows.map((excelRow) => {
    const record: Record<string, PrimitiveCell> = {};
    for (let c = 0; c < columnNames.length; c++) {
      record[columnNames[c]] = extractExcelCellValue(excelRow.getCell(c + 1).value);
    }
    return record;
  });

  return {
    fileFormat: "xlsx",
    availableSheets,
    selectedSheet: targetSheet.name,
    columnNames,
    rows,
  };
}

export async function parseTabularBuffer(
  buffer: Buffer,
  options: ParseOptions
): Promise<ParsedTabularDataset> {
  if (!buffer || buffer.length === 0) {
    throw new AppError("EMPTY_FILE", "Uploaded file is empty (0 bytes).", 400);
  }

  const ext = path.extname(options.originalFileName || "").toLowerCase();
  const maxRows = options.maxRows ?? 100000;

  if (ext === ".csv") {
    return parseCsvBuffer(buffer, maxRows);
  }
  if (ext === ".xlsx") {
    return parseXlsxBuffer(buffer, options.sheetName, maxRows);
  }

  throw new AppError(
    "INVALID_FILE_FORMAT",
    `Unsupported file format '${ext || "unknown"}'. Only .csv and .xlsx datasets are supported.`,
    400,
    { allowedExtensions: [".csv", ".xlsx"] }
  );
}
