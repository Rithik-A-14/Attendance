import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { signQrToken } from "@/lib/security/qr-token";

const uuidSchema = z.string().uuid();
const HOST_HEADER_RE = /^[a-zA-Z0-9.-]+(:\d+)?$/;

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

function resolveRequestOrigin(request: Request): string {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();

  if (forwardedHost && HOST_HEADER_RE.test(forwardedHost)) {
    const proto = forwardedProto === "http" || forwardedProto === "https" ? forwardedProto : "https";
    return `${proto}://${forwardedHost}`;
  }

  return new URL(request.url).origin;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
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

    const role = profile?.role;
    if (role !== "teacher" && role !== "admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) {
      return NextResponse.json({ error: "Invalid session ID" }, { status: 400 });
    }

    const isAdmin = role === "admin";
    let db = supabase;

    let { data: session, error: sessionErr } = await db
      .from("sessions")
      .select("id, course_id, teacher_id, status, qr_interval_sec")
      .eq("id", id)
      .maybeSingle();

    if (!session && !sessionErr && isAdmin && hasUsableServiceRoleKey()) {
      db = createAdminClient();
      const adminRes = await db
        .from("sessions")
        .select("id, course_id, teacher_id, status, qr_interval_sec")
        .eq("id", id)
        .maybeSingle();
      session = adminRes.data;
      sessionErr = adminRes.error;
    }

    if (sessionErr) {
      return NextResponse.json({ error: sessionErr.message }, { status: 500 });
    }

    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    if (!isAdmin && session.teacher_id !== user.id) {
      const { data: course } = await db
        .from("courses")
        .select("teacher_id")
        .eq("id", session.course_id)
        .maybeSingle();

      if (course?.teacher_id !== user.id) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    if (session.status !== "active") {
      return NextResponse.json(
        { error: "Session is closed", status: session.status },
        { status: 409, headers: { "Cache-Control": "no-store" } }
      );
    }

    const ttlSec = Math.max(15, session.qr_interval_sec + 7);
    const { token, expiresAt } = signQrToken({ sessionId: id, ttlSec });
    const origin = resolveRequestOrigin(request);
    const checkInUrl = `${origin}/checkin?t=${encodeURIComponent(token)}`;

    return NextResponse.json(
      {
        token,
        expiresAt,
        checkInUrl,
        qrIntervalSec: session.qr_interval_sec,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate QR token" },
      { status: 500 }
    );
  }
}
