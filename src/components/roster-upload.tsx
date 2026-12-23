"use client";

import { useState } from "react";
import { FileSpreadsheet, Upload, CheckCircle2, AlertCircle } from "lucide-react";
import {
  applyRosterMapping,
  parseSpreadsheetBuffer,
  type NormalizedStudentRow,
  type ParsedSpreadsheet,
  type RosterMapping,
} from "@/lib/roster/parse-spreadsheet";

interface RosterUploadProps {
  onStudentsReady: (students: NormalizedStudentRow[]) => void;
}

export function RosterUpload({ onStudentsReady }: RosterUploadProps) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedSpreadsheet | null>(null);
  const [mapping, setMapping] = useState<Partial<RosterMapping>>({});
  const [error, setError] = useState<string | null>(null);
  const [studentCount, setStudentCount] = useState(0);

  function syncMapping(nextParsed: ParsedSpreadsheet, nextMapping: Partial<RosterMapping>) {
    setMapping(nextMapping);
    if (!nextMapping.roll_no) {
      setStudentCount(0);
      onStudentsReady([]);
      return;
    }
    const normalized = applyRosterMapping(nextParsed, nextMapping as RosterMapping);
    setStudentCount(normalized.length);
    onStudentsReady(normalized);
  }

  async function handleFile(file: File) {
    setError(null);
    try {
      const buf = await file.arrayBuffer();
      const result = parseSpreadsheetBuffer(buf);
      setFileName(file.name);
      setParsed(result);
      syncMapping(result, result.suggestedMapping);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not parse spreadsheet.");
      setParsed(null);
      setStudentCount(0);
      onStudentsReady([]);
    }
  }

  return (
    <div className="space-y-4 rounded-xl border border-white/10 bg-[#0B1112] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-medium text-[#F1F5F4]">
          <FileSpreadsheet className="h-4 w-4 text-[#2DD4BF]" aria-hidden="true" />
          <span>Student Excel / CSV Roster (any column layout)</span>
        </div>
        {studentCount > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#0F766E]/30 px-2.5 py-0.5 text-xs font-medium text-[#2DD4BF]">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            {studentCount} students ready
          </span>
        )}
      </div>

      <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-white/15 bg-[#111B1C] px-4 py-6 text-center transition hover:border-[#2DD4BF]">
        <Upload className="h-6 w-6 text-[#9FB0AE]" aria-hidden="true" />
        <span className="mt-2 text-sm font-medium text-[#F1F5F4]">
          {fileName ? `Loaded: ${fileName}` : "Click to upload .xlsx, .xls, or .csv"}
        </span>
        <span className="mt-1 text-xs text-[#7D918F]">
          Headers are auto-detected even if your sheet has title rows or custom column names.
        </span>
        <input
          type="file"
          accept=".xlsx,.xls,.csv"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleFile(file);
          }}
        />
      </label>

      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-lg border border-red-400/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {parsed && (
        <div className="space-y-3">
          <p className="text-xs font-medium text-[#9FB0AE]">
            Confirm column mapping (unmapped columns are preserved as extra metadata):
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                { key: "roll_no", label: "Roll No / ID *", required: true },
                { key: "college_email", label: "College Email", required: false },
                { key: "full_name", label: "Student Name", required: false },
                { key: "phone", label: "Phone Number", required: false },
              ] as const
            ).map(({ key, label }) => (
              <div key={key}>
                <label className="block text-xs font-medium text-[#CBD5D4]">{label}</label>
                <select
                  value={mapping[key] ?? ""}
                  onChange={(e) =>
                    syncMapping(parsed, {
                      ...mapping,
                      [key]: e.target.value || undefined,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#111B1C] px-2.5 py-1.5 text-xs text-[#F1F5F4] focus:border-[#2DD4BF] focus:outline-none"
                >
                  <option value="">-- Not mapped --</option>
                  {parsed.headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          {parsed.rows.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-white/10 bg-[#111B1C]">
              <table className="min-w-full divide-y divide-white/10 text-left text-xs">
                <thead className="bg-[#0B1112] text-[#9FB0AE]">
                  <tr>
                    {parsed.headers.slice(0, 6).map((h) => (
                      <th key={h} className="px-3 py-2 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-[#CBD5D4]">
                  {parsed.rows.slice(0, 5).map((row, idx) => (
                    <tr key={idx}>
                      {parsed.headers.slice(0, 6).map((h) => (
                        <td key={h} className="whitespace-nowrap px-3 py-1.5">
                          {row[h] || "—"}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
