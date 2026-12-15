export type CsvCellValue = string | number | boolean | Date | null | undefined;

const FORMULA_INJECTION_PREFIX_RE = /^[=+\-@\t\r]/;
const RFC4180_NEEDS_QUOTES_RE = /[,"\r\n]/;

/**
 * Neutralizes spreadsheet formula injection (CSV/DDE attacks) by prefixing
 * values that start with `=`, `+`, `-`, `@`, tab (`\t`), or CR (`\r`) with `'`.
 */
export function neutralizeFormulaInjection(value: string): string {
  if (FORMULA_INJECTION_PREFIX_RE.test(value)) {
    return `'${value}`;
  }
  return value;
}

function normalizeCellValue(value: CsvCellValue): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  }
  return String(value);
}

/**
 * Formats a single cell according to RFC-4180 after formula-injection neutralization.
 */
export function escapeCsvCell(value: CsvCellValue): string {
  const neutralized = neutralizeFormulaInjection(normalizeCellValue(value));
  if (RFC4180_NEEDS_QUOTES_RE.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

/**
 * Serializes headers and rows into an RFC-4180 compliant CSV string (`\r\n` line endings)
 * with spreadsheet formula-injection neutralization on every cell and header.
 */
export function serializeCsv(
  headers: readonly string[],
  rows: readonly (readonly CsvCellValue[])[]
): string {
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(",");
  const dataLines = rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(","));
  return [headerLine, ...dataLines].join("\r\n");
}
