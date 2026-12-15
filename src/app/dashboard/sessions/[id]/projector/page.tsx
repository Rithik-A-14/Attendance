import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  ProjectorClient,
  type ProjectorCourse,
  type ProjectorSession,
} from "@/components/projector-client";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

function hasUsableServiceRoleKey(): boolean {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!key) return false;
  if (key === process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()) return false;

  const parts = key.split(".");
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(
        Buffer.from(parts[1], "base64url").toString("utf8")
      ) as { role?: unknown };
      return payload.role !== "anon";
    } catch {
      return false;
    }
  }

  return true;
}

export default async function ProjectorPage({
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

  const role = profile?.role;
  const isAdmin = role === "admin";
  if (role !== "teacher" && !isAdmin) {
    redirect("/dashboard");
  }

  let db = supabase;
  let { data: session } = await db
    .from("sessions")
    .select("id, course_id, teacher_id, status, lat, lng, radius_m, qr_interval_sec, started_at, ended_at")
    .eq("id", id)
    .maybeSingle();

  if (!session && isAdmin && hasUsableServiceRoleKey()) {
    db = createAdminClient();
    const adminRes = await db
      .from("sessions")
      .select("id, course_id, teacher_id, status, lat, lng, radius_m, qr_interval_sec, started_at, ended_at")
      .eq("id", id)
      .maybeSingle();
    session = adminRes.data;
  }

  if (!session) {
    notFound();
  }

  const { data: course } = await db
    .from("courses")
    .select("id, code, name, teacher_id")
    .eq("id", session.course_id)
    .maybeSingle();

  if (!course) {
    notFound();
  }

  if (!isAdmin && session.teacher_id !== user.id && course.teacher_id !== user.id) {
    notFound();
  }

  const [{ count: presentCount }, { count: rosterCount }] = await Promise.all([
    db
      .from("attendance_records")
      .select("*", { count: "exact", head: true })
      .eq("session_id", session.id)
      .eq("status", "present"),
    db
      .from("course_students")
      .select("*", { count: "exact", head: true })
      .eq("course_id", course.id),
  ]);

  const projectorSession: ProjectorSession = {
    id: session.id,
    status: session.status as "active" | "closed",
    lat: session.lat,
    lng: session.lng,
    radius_m: session.radius_m,
    qr_interval_sec: session.qr_interval_sec,
    started_at: session.started_at,
    ended_at: session.ended_at,
  };

  const projectorCourse: ProjectorCourse = {
    id: course.id,
    code: course.code,
    name: course.name,
  };

  return (
    <ProjectorClient
      initialSession={projectorSession}
      course={projectorCourse}
      initialCheckInCount={presentCount ?? 0}
      rosterCount={rosterCount ?? 0}
    />
  );
}
