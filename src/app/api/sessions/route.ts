import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSessionSchema } from "@/lib/validation/session";

const uuidSchema = z.string().uuid();
const IDEMPOTENCY_TTL_MS = 5 * 60 * 1000;
const IDEMPOTENCY_MAX_ENTRIES = 500;

interface CachedIdempotentResponse {
  status: number;
  body: unknown;
  expiresAt: number;
}

const idempotencyCache = new Map<string, CachedIdempotentResponse>();

function readIdempotencyKey(request: Request): string | null {
  const raw = request.headers.get("idempotency-key")?.trim();
  if (!raw || raw.length > 128) return null;
  return raw;
}

function getCachedIdempotentResponse(cacheKey: string): NextResponse | null {
  const entry = idempotencyCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    idempotencyCache.delete(cacheKey);
    return null;
  }
  return NextResponse.json(entry.body, { status: entry.status });
}

function setCachedIdempotentResponse(
  cacheKey: string,
  status: number,
  body: unknown
): void {
  const now = Date.now();
  if (idempotencyCache.size >= IDEMPOTENCY_MAX_ENTRIES) {
    for (const [key, value] of idempotencyCache.entries()) {
      if (now > value.expiresAt) {
        idempotencyCache.delete(key);
      }
    }
    while (idempotencyCache.size >= IDEMPOTENCY_MAX_ENTRIES) {
      const oldestKey = idempotencyCache.keys().next().value;
      if (oldestKey === undefined) break;
      idempotencyCache.delete(oldestKey);
    }
  }
  idempotencyCache.set(cacheKey, {
    status,
    body,
    expiresAt: now + IDEMPOTENCY_TTL_MS,
  });
}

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

async function getAuthContext() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  const role = profile?.role;
  const isAuthorized = role === "teacher" || role === "admin";
  return {
    supabase,
    user,
    isAuthorized,
    isAdmin: role === "admin",
  };
}

export async function GET(request: Request) {
  try {
    const auth = await getAuthContext();
    if (!auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!auth.isAuthorized) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const courseId = searchParams.get("courseId");
    if (courseId !== null && !uuidSchema.safeParse(courseId).success) {
      return NextResponse.json({ error: "Invalid courseId" }, { status: 400 });
    }

    const useAdminClient = auth.isAdmin && hasUsableServiceRoleKey();
    const db = useAdminClient ? createAdminClient() : auth.supabase;

    let query = db
      .from("sessions")
      .select("*, courses(id, code, name)")
      .order("started_at", { ascending: false });

    if (courseId) {
      query = query.eq("course_id", courseId);
    }

    if (!auth.isAdmin) {
      query = query.eq("teacher_id", auth.user.id);
    }

    const { data, error } = await query;

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ sessions: data ?? [] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch sessions" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await getAuthContext();
    if (!auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!auth.isAuthorized) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = createSessionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const idempotencyKey = readIdempotencyKey(request);
    const idempotencyCacheKey = idempotencyKey
      ? `sessions:${auth.user.id}:${parsed.data.course_id}:${idempotencyKey}`
      : null;
    if (idempotencyCacheKey) {
      const cached = getCachedIdempotentResponse(idempotencyCacheKey);
      if (cached) {
        return cached;
      }
    }

    const canUseAdmin = auth.isAdmin && hasUsableServiceRoleKey();

    let { data: course, error: courseErr } = await auth.supabase
      .from("courses")
      .select("id, teacher_id, default_lat, default_lng, default_radius_m")
      .eq("id", parsed.data.course_id)
      .maybeSingle();

    if (!course && !courseErr && canUseAdmin) {
      const adminClient = createAdminClient();
      const adminRes = await adminClient
        .from("courses")
        .select("id, teacher_id, default_lat, default_lng, default_radius_m")
        .eq("id", parsed.data.course_id)
        .maybeSingle();
      course = adminRes.data;
      courseErr = adminRes.error;
    }

    if (courseErr) {
      return NextResponse.json({ error: courseErr.message }, { status: 500 });
    }

    if (!course) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    if (!auth.isAdmin && course.teacher_id !== auth.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const lat = parsed.data.lat ?? course.default_lat;
    const lng = parsed.data.lng ?? course.default_lng;
    const radius_m = parsed.data.radius_m ?? course.default_radius_m;
    const qr_interval_sec = parsed.data.qr_interval_sec;

    const needsAdminInsert = course.teacher_id !== auth.user.id && canUseAdmin;
    const insertDb = needsAdminInsert ? createAdminClient() : auth.supabase;
    const sessionTeacherId = needsAdminInsert ? course.teacher_id : auth.user.id;

    const { data: session, error: insertErr } = await insertDb
      .from("sessions")
      .insert({
        course_id: course.id,
        teacher_id: sessionTeacherId,
        status: "active",
        lat,
        lng,
        radius_m,
        qr_interval_sec,
      })
      .select("*")
      .single();

    if (insertErr || !session) {
      return NextResponse.json(
        { error: insertErr?.message ?? "Failed to start session" },
        { status: 500 }
      );
    }

    const responseBody = { session };
    if (idempotencyCacheKey) {
      setCachedIdempotentResponse(idempotencyCacheKey, 201, responseBody);
    }

    return NextResponse.json(responseBody, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to start session" },
      { status: 500 }
    );
  }
}
