import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const uuidSchema = z.string().uuid();

const patchSessionSchema = z.object({
  status: z.literal("closed"),
});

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

async function getAuthorizedSession(sessionId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  const role = profile?.role;
  if (role !== "teacher" && role !== "admin") {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }

  if (!uuidSchema.safeParse(sessionId).success) {
    return { error: NextResponse.json({ error: "Invalid session ID" }, { status: 400 }) };
  }

  const isAdmin = role === "admin";
  let db = supabase;

  let { data: session, error: sessionErr } = await db
    .from("sessions")
    .select("*")
    .eq("id", sessionId)
    .maybeSingle();

  if (!session && !sessionErr && isAdmin && hasUsableServiceRoleKey()) {
    db = createAdminClient();
    const adminRes = await db
      .from("sessions")
      .select("*")
      .eq("id", sessionId)
      .maybeSingle();
    session = adminRes.data;
    sessionErr = adminRes.error;
  }

  if (sessionErr) {
    return { error: NextResponse.json({ error: sessionErr.message }, { status: 500 }) };
  }

  if (!session) {
    return { error: NextResponse.json({ error: "Session not found" }, { status: 404 }) };
  }

  const { data: course, error: courseErr } = await db
    .from("courses")
    .select("*")
    .eq("id", session.course_id)
    .maybeSingle();

  if (courseErr) {
    return { error: NextResponse.json({ error: courseErr.message }, { status: 500 }) };
  }

  if (!isAdmin && session.teacher_id !== user.id && course?.teacher_id !== user.id) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }

  return { db, session, course: course ?? null };
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const result = await getAuthorizedSession(id);
    if ("error" in result) {
      return result.error;
    }

    const { db, session, course } = result;
    const { count: checkInCount, error: countErr } = await db
      .from("attendance_records")
      .select("*", { count: "exact", head: true })
      .eq("session_id", id)
      .eq("status", "present");

    if (countErr) {
      return NextResponse.json({ error: countErr.message }, { status: 500 });
    }

    return NextResponse.json({
      session,
      course,
      checkInCount: checkInCount ?? 0,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch session" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const result = await getAuthorizedSession(id);
    if ("error" in result) {
      return result.error;
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = patchSessionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { db, session, course } = result;
    if (session.status === "closed") {
      return NextResponse.json({ session, course });
    }

    const { data: updated, error: updateErr } = await db
      .from("sessions")
      .update({
        status: parsed.data.status,
        ended_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select("*")
      .single();

    if (updateErr || !updated) {
      return NextResponse.json(
        { error: updateErr?.message ?? "Failed to close session" },
        { status: 500 }
      );
    }

    return NextResponse.json({ session: updated, course });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update session" },
      { status: 500 }
    );
  }
}
