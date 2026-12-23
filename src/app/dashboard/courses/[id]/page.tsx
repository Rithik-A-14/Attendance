import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import {
  ArrowLeft,
  Calendar,
  Download,
  MapPin,
  Monitor,
  ShieldCheck,
  Users,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

interface CourseRow {
  id: string;
  code: string;
  name: string;
  teacher_id: string;
  default_lat: number;
  default_lng: number;
  default_radius_m: number;
  strict_roster: boolean;
  created_at: string;
}

interface CourseStudentRow {
  id: string;
  roll_no: string;
  college_email: string | null;
  full_name: string | null;
  phone: string | null;
  extra: Record<string, string> | null;
}

interface SessionHistoryRow {
  id: string;
  status: "active" | "closed";
  radius_m: number;
  qr_interval_sec: number;
  started_at: string;
  ended_at: string | null;
  attendance_records?: { status: string }[] | null;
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

function formatDateTime(iso: string | null): string {
  if (!iso) return "--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--";
  return d.toLocaleString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default async function CourseDetailPage({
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

  const [{ data: profile }, { data: courseData }] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    supabase
      .from("courses")
      .select(
        "id, code, name, teacher_id, default_lat, default_lng, default_radius_m, strict_roster, created_at"
      )
      .eq("id", id)
      .maybeSingle(),
  ]);

  const isAdmin = profile?.role === "admin";
  let course = courseData as CourseRow | null;
  let db: Awaited<ReturnType<typeof createClient>> | ReturnType<typeof createAdminClient> =
    supabase;

  if (!course && isAdmin) {
    const adminClient = tryCreateAdminClient();
    if (adminClient) {
      const adminRes = await adminClient
        .from("courses")
        .select(
          "id, code, name, teacher_id, default_lat, default_lng, default_radius_m, strict_roster, created_at"
        )
        .eq("id", id)
        .maybeSingle();
      if (!adminRes.error && adminRes.data) {
        course = adminRes.data as CourseRow;
        db = adminClient;
      }
    }
  }

  if (!course) {
    notFound();
  }

  if (course.teacher_id !== user.id && !isAdmin) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div className="max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">403 — Access Denied</h1>
          <p className="mt-2 text-sm text-slate-600">
            You do not have permission to view this classroom.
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

  if (isAdmin && course.teacher_id !== user.id) {
    const adminClient = tryCreateAdminClient();
    if (adminClient) {
      db = adminClient;
    }
  }

  const [studentsRes, sessionsRes] = await Promise.all([
    db
      .from("course_students")
      .select("id, roll_no, college_email, full_name, phone, extra")
      .eq("course_id", course.id),
    db
      .from("sessions")
      .select(
        "id, status, radius_m, qr_interval_sec, started_at, ended_at, attendance_records(status)"
      )
      .eq("course_id", course.id)
      .order("started_at", { ascending: false }),
  ]);

  const students = ((studentsRes.data ?? []) as CourseStudentRow[]).sort((a, b) =>
    a.roll_no.localeCompare(b.roll_no, undefined, { numeric: true, sensitivity: "base" })
  );
  const sessions = (sessionsRes.data ?? []) as SessionHistoryRow[];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="flex w-full items-center justify-between px-6 py-4 lg:px-10">
          <div className="flex items-center gap-3 text-sm">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 font-medium text-slate-600 transition hover:text-slate-900"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Dashboard
            </Link>
            <span className="text-slate-300">/</span>
            <span className="font-semibold text-slate-900">{course.code}</span>
          </div>
          <Link
            href="/dashboard"
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
          >
            All Classrooms
          </Link>
        </div>
      </header>

      <main className="w-full space-y-8 px-6 py-8 lg:px-10">
        {/* Course summary */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-teal-50 px-2.5 py-0.5 font-mono text-xs font-bold text-teal-800">
                  {course.code}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    course.strict_roster
                      ? "bg-amber-50 text-amber-800"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {course.strict_roster ? "Strict Roster Enforced" : "Open Enrollment"}
                </span>
              </div>
              <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-slate-900">
                {course.name}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <MapPin className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                  Default Geofence: {course.default_lat.toFixed(4)},{" "}
                  {course.default_lng.toFixed(4)} ({course.default_radius_m}m)
                </span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  {students.length} enrolled
                </span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  {sessions.length} session{sessions.length === 1 ? "" : "s"}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Sessions History */}
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-6 py-4">
            <h2 className="text-base font-bold text-slate-900">Sessions History</h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Open a live or closed session to audit selfies, override attendance, project QR, or
              export CSV.
            </p>
          </div>

          {sessions.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500">
              No sessions recorded yet. Start a live session from the{" "}
              <Link href="/dashboard" className="font-semibold text-teal-700 hover:underline">
                Dashboard
              </Link>
              .
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {sessions.map((session) => {
                const recs = session.attendance_records ?? [];
                const presentCount = recs.filter((r) => r.status === "present").length;
                const excusedCount = recs.filter((r) => r.status === "excused").length;
                const rejectedCount = recs.filter((r) => r.status === "rejected").length;
                return (
                  <div
                    key={session.id}
                    className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 transition hover:bg-slate-50"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            session.status === "active"
                              ? "bg-emerald-50 text-emerald-800"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {session.status === "active" ? "Active" : "Closed"}
                        </span>
                        <span className="text-sm font-medium tabular-nums text-slate-900">
                          {formatDateTime(session.started_at)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs tabular-nums text-slate-600">
                        Radius: {session.radius_m}m · Static QR ·{" "}
                        <span className="font-medium text-emerald-700">{presentCount} present</span>
                        {excusedCount > 0 ? ` · ${excusedCount} excused` : ""}
                        {rejectedCount > 0 ? ` · ${rejectedCount} rejected` : ""}
                        {session.ended_at ? ` · Ended ${formatDateTime(session.ended_at)}` : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={`/api/sessions/${session.id}/export`}
                        download
                        className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        CSV
                      </a>
                      <Link
                        href={`/dashboard/sessions/${session.id}/projector`}
                        className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                      >
                        <Monitor className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                        Projector
                      </Link>
                      <Link
                        href={`/dashboard/sessions/${session.id}`}
                        className="inline-flex min-h-[40px] items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-teal-600"
                      >
                        Attendance Roster
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Enrolled Students Table */}
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-6 py-4">
            <h2 className="text-base font-bold tabular-nums text-slate-900">
              Enrolled Students ({students.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Students uploaded via Excel/CSV roster for Present vs. Absent tracking.
            </p>
          </div>

          {students.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500">
              No students uploaded to this classroom roster yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                    <th scope="col" className="px-6 py-3">
                      Roll No
                    </th>
                    <th scope="col" className="px-6 py-3">
                      Full Name
                    </th>
                    <th scope="col" className="px-6 py-3">
                      College Email
                    </th>
                    <th scope="col" className="px-6 py-3">
                      Phone
                    </th>
                    <th scope="col" className="px-6 py-3">
                      Extra Metadata
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {students.map((student) => {
                    const extraEntries = Object.entries(student.extra ?? {});
                    return (
                      <tr key={student.id} className="hover:bg-slate-50">
                        <td className="px-6 py-3 font-mono text-xs font-semibold tabular-nums text-slate-900">
                          {student.roll_no}
                        </td>
                        <td className="px-6 py-3 text-xs text-slate-700">
                          {student.full_name ?? "--"}
                        </td>
                        <td className="px-6 py-3 text-xs text-slate-600">
                          {student.college_email ?? "--"}
                        </td>
                        <td className="px-6 py-3 text-xs tabular-nums text-slate-600">
                          {student.phone ?? "--"}
                        </td>
                        <td className="px-6 py-3 text-xs text-slate-600">
                          {extraEntries.length === 0 ? (
                            "--"
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {extraEntries.map(([key, val]) => (
                                <span
                                  key={key}
                                  className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700"
                                >
                                  {key}: {val}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}