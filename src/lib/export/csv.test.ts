import { describe, expect, it } from "vitest";
import { escapeCsvCell, neutralizeFormulaInjection, serializeCsv } from "./csv";

describe("csv export", () => {
  describe("neutralizeFormulaInjection", () => {
    it("prefixes leading =, +, -, @, tab, and CR with a single quote", () => {
      expect(neutralizeFormulaInjection("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
      expect(neutralizeFormulaInjection("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
      expect(neutralizeFormulaInjection("-2+3")).toBe("'-2+3");
      expect(neutralizeFormulaInjection("@SUM(1+1)*cmd")).toBe("'@SUM(1+1)*cmd");
      expect(neutralizeFormulaInjection("\t=1+1")).toBe("'\t=1+1");
      expect(neutralizeFormulaInjection("\r=1+1")).toBe("'\r=1+1");
    });

    it("leaves safe values unchanged even if trigger characters appear mid-string", () => {
      expect(neutralizeFormulaInjection("CS2401")).toBe("CS2401");
      expect(neutralizeFormulaInjection("alice@college.edu")).toBe("alice@college.edu");
      expect(neutralizeFormulaInjection("Data Structures - Section A")).toBe(
        "Data Structures - Section A"
      );
      expect(neutralizeFormulaInjection("a=b+c")).toBe("a=b+c");
      expect(neutralizeFormulaInjection("")).toBe("");
    });
  });

  describe("escapeCsvCell", () => {
    it("quotes fields containing commas, quotes, CR, or LF per RFC-4180", () => {
      expect(escapeCsvCell("Menon, Priya")).toBe('"Menon, Priya"');
      expect(escapeCsvCell('Said "Present"')).toBe('"Said ""Present"""');
      expect(escapeCsvCell("Line 1\nLine 2")).toBe('"Line 1\nLine 2"');
      expect(escapeCsvCell("Line 1\r\nLine 2")).toBe('"Line 1\r\nLine 2"');
    });

    it("neutralizes formula injection before applying RFC-4180 quoting", () => {
      expect(escapeCsvCell('=HYPERLINK("https://evil.test","Click")')).toBe(
        '"\'=HYPERLINK(""https://evil.test"",""Click"")"'
      );
      expect(escapeCsvCell("\r=1+1")).toBe('"\'\r=1+1"');
      expect(escapeCsvCell("\t+1")).toBe("'\t+1");
    });

    it("handles null, undefined, numbers, booleans, and Dates", () => {
      expect(escapeCsvCell(null)).toBe("");
      expect(escapeCsvCell(undefined)).toBe("");
      expect(escapeCsvCell(42)).toBe("42");
      expect(escapeCsvCell(-12.5)).toBe("'-12.5");
      expect(escapeCsvCell(true)).toBe("true");
      expect(escapeCsvCell(new Date("2026-12-15T10:30:00.000Z"))).toBe(
        "2026-12-15T10:30:00.000Z"
      );
      expect(escapeCsvCell(new Date("invalid"))).toBe("");
    });
  });

  describe("serializeCsv", () => {
    it("serializes headers and rows with CRLF line endings", () => {
      const csv = serializeCsv(
        ["roll_no", "full_name", "status", "distance_m"],
        [
          ["CS2401", "Aarav Sharma", "present", 14.2],
          ["CS2402", "Neha, K", "absent", null],
          ["=CMD()", 'Bob "The" Builder', "excused", undefined],
        ]
      );

      expect(csv).toBe(
        [
          "roll_no,full_name,status,distance_m",
          "CS2401,Aarav Sharma,present,14.2",
          'CS2402,"Neha, K",absent,',
          "'=CMD(),\"Bob \"\"The\"\" Builder\",excused,",
        ].join("\r\n")
      );
    });

    it("neutralizes and escapes headers and supports empty row lists", () => {
      const csv = serializeCsv(["=col", "name, full"], []);
      expect(csv).toBe("'=col,\"name, full\"");
    });
  });
});
