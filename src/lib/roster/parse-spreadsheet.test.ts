import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  applyRosterMapping,
  parseSpreadsheetBuffer,
} from "./parse-spreadsheet";

function makeWorkbookBuffer(rows: unknown[][]): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, "Students");
  const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return buf;
}

describe("parseSpreadsheetBuffer", () => {
  it("parses standard headers and auto-suggests mapping", () => {
    const buf = makeWorkbookBuffer([
      ["Roll No", "College Email", "Full Name", "Phone"],
      ["CS2401", "a@college.edu", "Aarav Sharma", "9876543210"],
      ["CS2402", "b@college.edu", "Diya Patel", "9876543211"],
    ]);

    const parsed = parseSpreadsheetBuffer(buf);
    expect(parsed.headers).toEqual(["Roll No", "College Email", "Full Name", "Phone"]);
    expect(parsed.suggestedMapping).toEqual({
      roll_no: "Roll No",
      college_email: "College Email",
      full_name: "Full Name",
      phone: "Phone",
    });
    expect(parsed.rows).toHaveLength(2);
  });

  it("handles leading title and blank rows to detect the real header row", () => {
    const buf = makeWorkbookBuffer([
      ["Department of Computer Science — Fall 2026"],
      [],
      ["USN", "Student Name", "Mail ID", "Mobile", "Section"],
      ["1RV24CS001", "Rohan Verma", "rohan@uni.edu", "9900112233", "A"],
      ["1RV24CS002", "Meera Nair", "meera@uni.edu", "9900112244", "B"],
    ]);

    const parsed = parseSpreadsheetBuffer(buf);
    expect(parsed.headerRowIndex).toBe(2);
    expect(parsed.suggestedMapping.roll_no).toBe("USN");
    expect(parsed.suggestedMapping.full_name).toBe("Student Name");
    expect(parsed.suggestedMapping.college_email).toBe("Mail ID");
    expect(parsed.suggestedMapping.phone).toBe("Mobile");

    if (!parsed.suggestedMapping.roll_no) {
      throw new Error("Expected roll_no mapping");
    }
    const mapped = applyRosterMapping(parsed, {
      ...parsed.suggestedMapping,
      roll_no: parsed.suggestedMapping.roll_no,
    });
    expect(mapped).toEqual([
      {
        roll_no: "1RV24CS001",
        full_name: "Rohan Verma",
        college_email: "rohan@uni.edu",
        phone: "9900112233",
        extra: { Section: "A" },
      },
      {
        roll_no: "1RV24CS002",
        full_name: "Meera Nair",
        college_email: "meera@uni.edu",
        phone: "9900112244",
        extra: { Section: "B" },
      },
    ]);
  });

  it("deduplicates by roll_no and skips rows missing roll_no", () => {
    const buf = makeWorkbookBuffer([
      ["Reg No", "Email"],
      ["101", "one@uni.edu"],
      ["", "missing@uni.edu"],
      ["101", "duplicate@uni.edu"],
    ]);

    const parsed = parseSpreadsheetBuffer(buf);
    const mapped = applyRosterMapping(parsed, { roll_no: "Reg No", college_email: "Email" });
    expect(mapped).toHaveLength(1);
    expect(mapped[0].college_email).toBe("one@uni.edu");
  });
});
