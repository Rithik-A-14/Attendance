import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { serializeCsv } from "@/lib/export/csv";

const uuidSchema = z.string().uuid();

type RouteContext = { params: Promise<{ id: string }> };

interface SessionCourseRow {
  id: string;
  code: string;
  name: string;
  teacher_id: string;
}

interface SessionRow {
  id: string;
  course_id: string;
  teacher_id: string;
  started_at: string;
  courses: SessionCourseRow | SessionCourseRow[] | null;
}

interface CourseStudentRow {
  roll_no: string;
  college_email: string | null;
  full_name: string | null;
  phone: string | null;
}

interface AttendanceRecordRow {
  id: string;
  roll_no: string;
  college_email: string;
  phone: string;
  distance_m: number | null;
  status: "present" | "excused" | "rejected";
  source: "qr" | "manual";
  checked_in_at: string;
}

function isAnonJwt(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as {
      role?: unknown;
    };
    return payload.role === "anon";
  } catch {
    return false;
  }
}

function tryCreateAdminClient() {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey || isAnonJwt(serviceKey)) {
    return null;
  }
  try {
    return createAdminClient();
  } catch {
    return null;
  }
}

function normalizeKey(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      return NextResponse.json({ error: "Invalid session ID" }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    const isAdmin = profile?.role === "admin";
    const selectQuery = "id, course_id, teacher_id, started_at, courses(id, code, name, teacher_id)";

    let db: Awaited<ReturnType<typeof createClient>> | ReturnType<typeof createAdminClient> =
      supabase;

    let { data: sessionData, error: sessionErr } = await supabase
      .from("sessions")
      .select(selectQuery)
      .eq("id", id)
      .maybeSingle();

    if (!sessionData && isAdmin) {
      const adminClient = tryCreateAdminClient();
      if (adminClient) {
        const adminRes = await adminClient
          .from("sessions")
          .select(selectQuery)
          .eq("id", id)
          .maybeSingle();
        if (!adminRes.error && adminRes.data) {
          sessionData = adminRes.data;
          sessionErr = null;
          db = adminClient;
        }
      }
    }

    if (sessionErr) {
      return NextResponse.json({ error: sessionErr.message }, { status: 500 });
    }

    if (!sessionData) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    const session = sessionData as unknown as SessionRow;
    const course = Array.isArray(session.courses) ? (session.courses[0] ?? null) : session.courses;

    const isOwner = session.teacher_id === user.id || course?.teacher_id === user.id;
    if (!isOwner && !isAdmin) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const [studentsRes, recordsRes] = await Promise.all([
      db
        .from("course_students")
        .select("roll_no, college_email, full_name, phone")
        .eq("course_id", session.course_id),
      db
        .from("attendance_records")
        .select("id, roll_no, college_email, phone, distance_m, status, source, checked_in_at")
        .eq("session_id", id),
    ]);

    if (studentsRes.error) {
      return NextResponse.json({ error: studentsRes.error.message }, { status: 500 });
    }
    if (recordsRes.error) {
      return NextResponse.json({ error: recordsRes.error.message }, { status: 500 });
    }

    const students = (studentsRes.data ?? []) as CourseStudentRow[];
    const records = (recordsRes.data ?? []) as AttendanceRecordRow[];

    const recordByRoll = new Map<string, AttendanceRecordRow>();
    const recordByEmail = new Map<string, AttendanceRecordRow>();
    for (const record of records) {
      const rollKey = normalizeKey(record.roll_no);
      if (rollKey && !recordByRoll.has(rollKey)) {
        recordByRoll.set(rollKey, record);
      }
      const emailKey = normalizeKey(record.college_email);
      if (emailKey && !recordByEmail.has(emailKey)) {
        recordByEmail.set(emailKey, record);
      }
    }

    const matchedRecordIds = new Set<string>();

    interface ExportRow {
      roll_no: string;
      full_name: string;
      college_email: string;
      phone: string;
      status: string;
      source: string;
      distance_m: number | string;
      checked_in_at: string;
    }

    const exportRows: ExportRow[] = students.map((student) => {
      const record =
        recordByRoll.get(normalizeKey(student.roll_no)) ??
        (student.college_email ? recordByEmail.get(normalizeKey(student.college_email)) : undefined);

      if (record) {
        matchedRecordIds.add(record.id);
        return {
          roll_no: record.roll_no || student.roll_no,
          full_name: student.full_name ?? "",
          college_email: record.college_email || student.college_email || "",
          phone:
            record.phone && record.phone !== "N/A"
              ? record.phone
              : (student.phone ?? record.phone ?? ""),
          status: record.status,
          source: record.source,
          distance_m:
            record.distance_m !== null && record.distance_m !== undefined
              ? Math.round(record.distance_m * 10) / 10
              : "",
          checked_in_at: record.checked_in_at,
        };
      }

      return {
        roll_no: student.roll_no,
        full_name: student.full_name ?? "",
        college_email: student.college_email ?? "",
        phone: student.phone ?? "",
        status: "absent",
        source: "",
        distance_m: "",
        checked_in_at: "",
      };
    });

    for (const record of records) {
      if (matchedRecordIds.has(record.id)) continue;
      exportRows.push({
        roll_no: record.roll_no,
        full_name: "",
        college_email: record.college_email,
        phone: record.phone,
        status: record.status,
        source: record.source,
        distance_m:
          record.distance_m !== null && record.distance_m !== undefined
            ? Math.round(record.distance_m * 10) / 10
            : "",
        checked_in_at: record.checked_in_at,
      });
    }

    exportRows.sort((a, b) =>
      a.roll_no.localeCompare(b.roll_no, undefined, { numeric: true, sensitivity: "base" })
    );

    const csv = serializeCsv(
      [
        "roll_no",
        "full_name",
        "college_email",
        "phone",
        "status",
        "source",
        "distance_m",
        "checked_in_at",
      ],
      exportRows.map((row) => [
        row.roll_no,
        row.full_name,
        row.college_email,
        row.phone,
        row.status,
        row.source,
        row.distance_m,
        row.checked_in_at,
      ])
    );

    const safeCode = (course?.code ?? "session")
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "session";
    const dateSlug = session.started_at.slice(0, 10);
    const filename = `attendance-${safeCode}-${dateSlug}.csv`;

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to export attendance CSV" },
      { status: 500 }
    );
  }
}
