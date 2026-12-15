import * as XLSX from "xlsx";

export type RosterField = "roll_no" | "college_email" | "full_name" | "phone";

export type RosterMapping = {
  roll_no: string;
  college_email?: string;
  full_name?: string;
  phone?: string;
};

export interface ParsedSpreadsheet {
  headers: string[];
  headerRowIndex: number;
  rows: Record<string, string>[];
  suggestedMapping: Partial<RosterMapping>;
}

export interface NormalizedStudentRow {
  roll_no: string;
  college_email: string | null;
  full_name: string | null;
  phone: string | null;
  extra: Record<string, string>;
}

const FIELD_PATTERNS: Record<RosterField, RegExp[]> = {
  roll_no: [
    /^roll[\s_-]*(no|num|number)?$/i,
    /^usn$/i,
    /^reg(istration)?[\s_-]*(no|num|number|id)?$/i,
    /^student[\s_-]*id$/i,
    /^id$/i,
    /^enrollment/i,
  ],
  college_email: [
    /^(college[\s_-]*)?(e?mail|mail[\s_-]*id)$/i,
    /email/i,
  ],
  full_name: [
    /^(full[\s_-]*)?name$/i,
    /^student[\s_-]*name$/i,
  ],
  phone: [
    /^(phone|mobile|contact|cell|tel)([\s_-]*(no|num|number))?$/i,
  ],
};

function cellToString(val: unknown): string {
  if (val === null || val === undefined) return "";
  return String(val).trim();
}

function detectHeaderRow(matrix: unknown[][]): number {
  let bestIdx = 0;
  let bestScore = -1;
  const limit = Math.min(matrix.length, 15);

  for (let i = 0; i < limit; i++) {
    const row = matrix[i] ?? [];
    const nonEmpty = row.map(cellToString).filter(Boolean);
    if (nonEmpty.length < 2) continue;

    let score = nonEmpty.length;
    for (const cell of nonEmpty) {
      for (const patterns of Object.values(FIELD_PATTERNS)) {
        if (patterns.some((p) => p.test(cell))) {
          score += 5;
          break;
        }
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function suggestMapping(headers: string[]): Partial<RosterMapping> {
  const mapping: Partial<RosterMapping> = {};
  const used = new Set<string>();

  for (const field of ["roll_no", "college_email", "full_name", "phone"] as RosterField[]) {
    for (const pattern of FIELD_PATTERNS[field]) {
      const match = headers.find((h) => !used.has(h) && pattern.test(h));
      if (match) {
        mapping[field] = match;
        used.add(match);
        break;
      }
    }
  }
  return mapping;
}

/**
 * Parses an .xlsx, .xls, or .csv buffer of any column layout,
 * detects the header row, and suggests field mappings.
 */
export function parseSpreadsheetBuffer(buffer: ArrayBuffer | Uint8Array): ParsedSpreadsheet {
  const wb = XLSX.read(buffer, { type: "array" });
  const firstSheetName = wb.SheetNames[0];
  if (!firstSheetName) {
    throw new Error("Spreadsheet has no sheets.");
  }

  const ws = wb.Sheets[firstSheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    blankrows: true,
    defval: "",
  });

  if (matrix.length === 0) {
    throw new Error("Spreadsheet is empty.");
  }

  const headerRowIndex = detectHeaderRow(matrix);
  const rawHeaders = (matrix[headerRowIndex] ?? []).map(cellToString);
  const headers = rawHeaders.map((h, idx) => h || `Column ${idx + 1}`);

  const rows: Record<string, string>[] = [];
  for (let r = headerRowIndex + 1; r < matrix.length; r++) {
    const rawRow = matrix[r] ?? [];
    const record: Record<string, string> = {};
    let hasValue = false;
    headers.forEach((header, idx) => {
      const v = cellToString(rawRow[idx]);
      if (v) hasValue = true;
      record[header] = v;
    });
    if (hasValue) rows.push(record);
  }

  return {
    headers,
    headerRowIndex,
    rows,
    suggestedMapping: suggestMapping(headers),
  };
}

/**
 * Applies confirmed column mapping to parsed rows, deduplicating by roll_no
 * and storing unmapped columns in `extra`.
 */
export function applyRosterMapping(
  parsed: ParsedSpreadsheet,
  mapping: RosterMapping
): NormalizedStudentRow[] {
  if (!mapping.roll_no) {
    throw new Error("Roll No column mapping is required.");
  }

  const mappedCols = new Set(
    [mapping.roll_no, mapping.college_email, mapping.full_name, mapping.phone].filter(
      Boolean
    ) as string[]
  );

  const seenRoll = new Set<string>();
  const result: NormalizedStudentRow[] = [];

  for (const row of parsed.rows) {
    const roll = (row[mapping.roll_no] ?? "").trim();
    if (!roll) continue;
    const rollKey = roll.toLowerCase();
    if (seenRoll.has(rollKey)) continue;
    seenRoll.add(rollKey);

    const extra: Record<string, string> = {};
    for (const [col, val] of Object.entries(row)) {
      if (!mappedCols.has(col) && val) {
        extra[col] = val;
      }
    }

    result.push({
      roll_no: roll,
      college_email: mapping.college_email ? row[mapping.college_email]?.trim() || null : null,
      full_name: mapping.full_name ? row[mapping.full_name]?.trim() || null : null,
      phone: mapping.phone ? row[mapping.phone]?.trim() || null : null,
      extra,
    });
  }

  return result;
}
