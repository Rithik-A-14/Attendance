import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  SessionDetailClient,
  type AttendanceCounts,
  type CourseDetailInfo,
  type RosterEntry,
  type SessionDetailInfo,
} from "@/components/session-detail-client";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

interface SessionRow extends SessionDetailInfo {
  teacher_id: string;
  courses: (CourseDetailInfo & { teacher_id: string }) | (CourseDetailInfo & { teacher_id: string })[] | null;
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

function normalizeKey(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

export default async function SessionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    notFound();
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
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

  let { data: sessionData } = await supabase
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
        db = adminClient;
      }
    }
  }

  if (!sessionData) {
    notFound();
  }

  const sessionRow = sessionData as unknown as SessionRow;
  const courseRow = Array.isArray(sessionRow.courses)
    ? (sessionRow.courses[0] ?? null)
    : sessionRow.courses;

  const isOwner = sessionRow.teacher_id === user.id || courseRow?.teacher_id === user.id;
  if (!isOwner && !isAdmin) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div className="max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">403 — Access Denied</h1>
          <p className="mt-2 text-sm text-slate-600">
            You do not have permission to view attendance records for this session.
          </p>
          <Link
            href="/dashboard"
            className="mt-4 inline-flex items-center rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
          >
            Back to Dashboard
          </Link>
        </div>
      </main>
    );
  }

  const [studentsRes, recordsRes] = await Promise.all([
    db
      .from("course_students")
      .select("id, roll_no, college_email, full_name, phone")
      .eq("course_id", sessionRow.course_id)
      .order("roll_no", { ascending: true }),
    db
      .from("attendance_records")
      .select(
        "id, roll_no, college_email, phone, selfie_path, lat, lng, distance_m, status, source, checked_in_at"
      )
      .eq("session_id", id)
      .order("checked_in_at", { ascending: false }),
  ]);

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
  const roster: RosterEntry[] = students.map((student) => {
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
        phone:
          record.phone && record.phone !== "N/A"
            ? record.phone
            : (student.phone ?? record.phone ?? null),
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
      status: "absent",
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
    roster.push({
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

  roster.sort((a, b) => {
    if (a.checked_in_at && b.checked_in_at) {
      return new Date(b.checked_in_at).getTime() - new Date(a.checked_in_at).getTime();
    }
    if (a.checked_in_at) return -1;
    if (b.checked_in_at) return 1;
    return a.roll_no.localeCompare(b.roll_no, undefined, { numeric: true, sensitivity: "base" });
  });

  const counts: AttendanceCounts = {
    total: roster.length,
    present: roster.filter((r) => r.status === "present").length,
    absent: roster.filter((r) => r.status === "absent").length,
    excused: roster.filter((r) => r.status === "excused").length,
    rejected: roster.filter((r) => r.status === "rejected").length,
  };

  const session: SessionDetailInfo = {
    id: sessionRow.id,
    course_id: sessionRow.course_id,
    status: sessionRow.status,
    lat: sessionRow.lat,
    lng: sessionRow.lng,
    radius_m: sessionRow.radius_m,
    qr_interval_sec: sessionRow.qr_interval_sec,
    started_at: sessionRow.started_at,
    ended_at: sessionRow.ended_at,
  };

  const course: CourseDetailInfo | null = courseRow
    ? {
        id: courseRow.id,
        code: courseRow.code,
        name: courseRow.name,
        strict_roster: courseRow.strict_roster,
      }
    : null;

  return (
    <SessionDetailClient
      initialSession={session}
      course={course}
      initialRoster={roster}
      initialCounts={counts}
    />
  );
}
