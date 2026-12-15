import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { overrideAttendanceSchema } from "@/lib/validation/session";
import type { RosterEntry } from "@/components/session-detail-client";

const uuidSchema = z.string().uuid();

type RouteContext = { params: Promise<{ id: string }> };

interface SessionCourseRow {
  id: string;
  code: string;
  name: string;
  teacher_id: string;
  strict_roster: boolean;
}

interface SessionRow {
  id: string;
  course_id: string;
  teacher_id: string;
  status: "active" | "closed";
  lat: number;
  lng: number;
  radius_m: number;
  qr_interval_sec: number;
  started_at: string;
  ended_at: string | null;
  courses: SessionCourseRow | SessionCourseRow[] | null;
}

interface CourseStudentRow {
  id: string;
  roll_no: string;
  college_email: string | null;
  full_name: string | null;
  phone: string | null;
}

interface AttendanceRecordRow {
  id: string;
  session_id: string;
  roll_no: string;
  college_email: string;
  phone: string;
  selfie_path: string | null;
  lat: number | null;
  lng: number | null;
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

function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

async function authorizeSessionAccess(sessionId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { errorResponse: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  const isAdmin = profile?.role === "admin";
  const selectQuery =
    "id, course_id, teacher_id, status, lat, lng, radius_m, qr_interval_sec, started_at, ended_at, courses(id, code, name, teacher_id, strict_roster)";

  let db: Awaited<ReturnType<typeof createClient>> | ReturnType<typeof createAdminClient> =
    supabase;

  let { data: sessionData, error: sessionErr } = await supabase
    .from("sessions")
    .select(selectQuery)
    .eq("id", sessionId)
    .maybeSingle();

  if (!sessionData && isAdmin) {
    const adminClient = tryCreateAdminClient();
    if (adminClient) {
      const adminRes = await adminClient
        .from("sessions")
        .select(selectQuery)
        .eq("id", sessionId)
        .maybeSingle();
      if (!adminRes.error && adminRes.data) {
        sessionData = adminRes.data;
        sessionErr = null;
        db = adminClient;
      }
    }
  }

  if (sessionErr) {
    return {
      errorResponse: NextResponse.json({ error: sessionErr.message }, { status: 500 }),
    };
  }

  if (!sessionData) {
    return { errorResponse: NextResponse.json({ error: "Session not found" }, { status: 404 }) };
  }

  const session = sessionData as unknown as SessionRow;
  const course = Array.isArray(session.courses) ? (session.courses[0] ?? null) : session.courses;

  const isOwner = session.teacher_id === user.id || course?.teacher_id === user.id;
  if (!isOwner && !isAdmin) {
    return { errorResponse: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }

  return { db, session, course };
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

    const auth = await authorizeSessionAccess(id);
    if ("errorResponse" in auth) {
      return auth.errorResponse;
    }

    const { db, session, course } = auth;

    const [studentsRes, recordsRes] = await Promise.all([
      db
        .from("course_students")
        .select("id, roll_no, college_email, full_name, phone")
        .eq("course_id", session.course_id)
        .order("roll_no", { ascending: true }),
      db
        .from("attendance_records")
        .select(
          "id, session_id, roll_no, college_email, phone, selfie_path, lat, lng, distance_m, status, source, checked_in_at"
        )
        .eq("session_id", id)
        .order("checked_in_at", { ascending: false }),
    ]);

    if (studentsRes.error) {
      return NextResponse.json({ error: studentsRes.error.message }, { status: 500 });
    }
    if (recordsRes.error) {
      return NextResponse.json({ error: recordsRes.error.message }, { status: 500 });
    }

    const students = (studentsRes.data ?? []) as CourseStudentRow[];
    const records = (recordsRes.data ?? []) as AttendanceRecordRow[];

    const signedUrlByRecordId = new Map<string, string | null>();
    const recordsWithSelfies = records.filter((r) => Boolean(r.selfie_path));
    if (recordsWithSelfies.length > 0) {
      const adminClient = tryCreateAdminClient();
      if (adminClient) {
        await Promise.all(
          recordsWithSelfies.map(async (record) => {
            if (!record.selfie_path) return;
            try {
              const { data, error } = await adminClient.storage
                .from("selfies")
                .createSignedUrl(record.selfie_path, 120);
              signedUrlByRecordId.set(record.id, !error && data?.signedUrl ? data.signedUrl : null);
            } catch {
              signedUrlByRecordId.set(record.id, null);
            }
          })
        );
      }
    }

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
    const merged: RosterEntry[] = students.map((student) => {
      const record =
        recordByRoll.get(normalizeKey(student.roll_no)) ??
        (student.college_email ? recordByEmail.get(normalizeKey(student.college_email)) : undefined);

      if (record) {
        matchedRecordIds.add(record.id);
        return {
          record_id: record.id,
          student_id: student.id,
          roll_no: record.roll_no || student.roll_no,
          full_name: student.full_name ?? null,
          college_email: record.college_email || student.college_email || null,
          phone: record.phone && record.phone !== "N/A" ? record.phone : (student.phone ?? record.phone ?? null),
          status: record.status,
          source: record.source,
          distance_m: record.distance_m,
          lat: record.lat,
          lng: record.lng,
          selfie_path: record.selfie_path,
          selfie_url: record.selfie_path ? (signedUrlByRecordId.get(record.id) ?? null) : null,
          checked_in_at: record.checked_in_at,
          in_roster: true,
        };
      }

      return {
        record_id: null,
        student_id: student.id,
        roll_no: student.roll_no,
        full_name: student.full_name ?? null,
        college_email: student.college_email ?? null,
        phone: student.phone ?? null,
        status: "absent" as const,
        source: null,
        distance_m: null,
        lat: null,
        lng: null,
        selfie_path: null,
        selfie_url: null,
        checked_in_at: null,
        in_roster: true,
      };
    });

    for (const record of records) {
      if (matchedRecordIds.has(record.id)) continue;
      merged.push({
        record_id: record.id,
        student_id: null,
        roll_no: record.roll_no,
        full_name: null,
        college_email: record.college_email,
        phone: record.phone,
        status: record.status,
        source: record.source,
        distance_m: record.distance_m,
        lat: record.lat,
        lng: record.lng,
        selfie_path: record.selfie_path,
        selfie_url: record.selfie_path ? (signedUrlByRecordId.get(record.id) ?? null) : null,
        checked_in_at: record.checked_in_at,
        in_roster: false,
      });
    }

    merged.sort((a, b) => {
      if (a.checked_in_at && b.checked_in_at) {
        return new Date(b.checked_in_at).getTime() - new Date(a.checked_in_at).getTime();
      }
      if (a.checked_in_at) return -1;
      if (b.checked_in_at) return 1;
      return a.roll_no.localeCompare(b.roll_no, undefined, { numeric: true, sensitivity: "base" });
    });

    const counts = {
      total: merged.length,
      present: merged.filter((r) => r.status === "present").length,
      absent: merged.filter((r) => r.status === "absent").length,
      excused: merged.filter((r) => r.status === "excused").length,
      rejected: merged.filter((r) => r.status === "rejected").length,
    };

    return NextResponse.json({
      session: {
        id: session.id,
        course_id: session.course_id,
        status: session.status,
        lat: session.lat,
        lng: session.lng,
        radius_m: session.radius_m,
        qr_interval_sec: session.qr_interval_sec,
        started_at: session.started_at,
        ended_at: session.ended_at,
      },
      course,
      counts,
      roster: merged,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load attendance" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      return NextResponse.json({ error: "Invalid session ID" }, { status: 400 });
    }

    const auth = await authorizeSessionAccess(id);
    if ("errorResponse" in auth) {
      return auth.errorResponse;
    }

    const { db, session } = auth;

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = overrideAttendanceSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const input = parsed.data;
    if (input.session_id && input.session_id !== id) {
      return NextResponse.json({ error: "session_id mismatch" }, { status: 400 });
    }

    if (input.record_id) {
      const { data: existing, error: fetchErr } = await db
        .from("attendance_records")
        .select("id")
        .eq("id", input.record_id)
        .eq("session_id", id)
        .maybeSingle();

      if (fetchErr) {
        return NextResponse.json({ error: fetchErr.message }, { status: 500 });
      }
      if (!existing) {
        return NextResponse.json({ error: "Attendance record not found" }, { status: 404 });
      }

      const updatePayload: Record<string, unknown> = {
        status: input.status,
        source: "manual",
      };
      if (input.college_email) {
        updatePayload.college_email = input.college_email;
      }
      if (input.phone && input.phone.trim().length > 0) {
        updatePayload.phone = input.phone.trim();
      }

      const { data: updated, error: updateErr } = await db
        .from("attendance_records")
        .update(updatePayload)
        .eq("id", input.record_id)
        .eq("session_id", id)
        .select()
        .single();

      if (updateErr) {
        if (updateErr.code === "23505") {
          return NextResponse.json(
            { error: "Another record in this session already uses that roll number or email." },
            { status: 409 }
          );
        }
        return NextResponse.json({ error: updateErr.message }, { status: 500 });
      }

      return NextResponse.json({ record: updated }, { status: 200 });
    }

    const rollNoInput = input.roll_no!.trim();
    const rollNoPattern = escapeIlikePattern(rollNoInput);

    const [{ data: enrolledMatches, error: studentErr }, { data: existingMatches, error: existingErr }] =
      await Promise.all([
        db
          .from("course_students")
          .select("id, roll_no, college_email, full_name, phone")
          .eq("course_id", session.course_id)
          .ilike("roll_no", rollNoPattern)
          .limit(1),
        db
          .from("attendance_records")
          .select("id, roll_no, college_email, phone")
          .eq("session_id", id)
          .ilike("roll_no", rollNoPattern)
          .limit(1),
      ]);

    if (studentErr) {
      return NextResponse.json({ error: studentErr.message }, { status: 500 });
    }
    if (existingErr) {
      return NextResponse.json({ error: existingErr.message }, { status: 500 });
    }

    const enrolled = (enrolledMatches?.[0] as CourseStudentRow | undefined) ?? null;
    const existingRecord = existingMatches?.[0] ?? null;

    if (existingRecord) {
      const updatePayload: Record<string, unknown> = {
        status: input.status,
        source: "manual",
      };
      if (input.college_email) {
        updatePayload.college_email = input.college_email;
      }
      if (input.phone && input.phone.trim().length > 0) {
        updatePayload.phone = input.phone.trim();
      }

      const { data: updated, error: updateErr } = await db
        .from("attendance_records")
        .update(updatePayload)
        .eq("id", existingRecord.id)
        .eq("session_id", id)
        .select()
        .single();

      if (updateErr) {
        if (updateErr.code === "23505") {
          return NextResponse.json(
            { error: "Another record in this session already uses that roll number or email." },
            { status: 409 }
          );
        }
        return NextResponse.json({ error: updateErr.message }, { status: 500 });
      }

      return NextResponse.json({ record: updated }, { status: 200 });
    }

    const canonicalRollNo = enrolled?.roll_no ?? rollNoInput;
    const emailFromInput = input.college_email?.trim().toLowerCase();
    const emailFromRoster = enrolled?.college_email?.trim().toLowerCase();
    const fallbackLocalPart = canonicalRollNo.replace(/\s+/g, "");
    const resolvedEmail = emailFromInput || emailFromRoster || `${fallbackLocalPart}@manual.local`;

    const phoneFromInput = input.phone?.trim();
    const phoneFromRoster = enrolled?.phone?.trim();
    const resolvedPhone = phoneFromInput || phoneFromRoster || "N/A";

    const { data: inserted, error: insertErr } = await db
      .from("attendance_records")
      .insert({
        session_id: id,
        roll_no: canonicalRollNo,
        college_email: resolvedEmail,
        phone: resolvedPhone,
        status: input.status,
        source: "manual",
        checked_in_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (insertErr) {
      if (insertErr.code === "23505") {
        return NextResponse.json(
          { error: "A record with this roll number or college email already exists in this session." },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    return NextResponse.json({ record: inserted }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to override attendance" },
      { status: 500 }
    );
  }
}
