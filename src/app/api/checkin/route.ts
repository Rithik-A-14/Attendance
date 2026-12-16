import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  DEVICE_COOKIE_NAME,
  generateDeviceId,
  hashDeviceId,
} from "@/lib/security/device";
import { isWithinGeofence } from "@/lib/security/geo";
import { verifyQrToken } from "@/lib/security/qr-token";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkinPayloadSchema } from "@/lib/validation/session";

const MAX_SELFIE_BYTES = 2 * 1024 * 1024;
const SELFIE_STRICT_RE =
  /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
const DEVICE_COOKIE_MAX_AGE_SEC = 60 * 60 * 24 * 365;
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

interface SessionCourseRecord {
  id: string;
  code: string;
  name: string;
  strict_roster: boolean;
}

interface SessionQueryRow {
  id: string;
  course_id: string;
  status: string;
  lat: number;
  lng: number;
  radius_m: number;
  courses: SessionCourseRecord | SessionCourseRecord[] | null;
}

type ParsedSelfie =
  | {
      ok: true;
      mimeSubtype: "jpeg" | "png" | "webp";
      ext: "jpg" | "png" | "webp";
      buffer: Buffer;
    }
  | { ok: false; error: string };

/**
 * Validates a base64 selfie data URL and enforces the 2MB decoded size limit.
 */
function parseSelfieDataUrl(dataUrl: string | undefined): ParsedSelfie {
  if (!dataUrl) {
    return { ok: false, error: "A live selfie photo is required to check in." };
  }

  const match = SELFIE_STRICT_RE.exec(dataUrl);
  if (!match) {
    return {
      ok: false,
      error: "Selfie must be a valid JPEG, PNG, or WebP base64 image.",
    };
  }

  const mimeSubtype = match[1] as "jpeg" | "png" | "webp";
  const base64Body = match[2];
  const buffer = Buffer.from(base64Body, "base64");

  if (buffer.byteLength === 0) {
    return { ok: false, error: "Selfie image data is empty." };
  }

  if (buffer.byteLength > MAX_SELFIE_BYTES) {
    return {
      ok: false,
      error: "Selfie exceeds the 2MB size limit. Please retake your photo.",
    };
  }

  const ext = mimeSubtype === "jpeg" ? "jpg" : mimeSubtype;
  return { ok: true, mimeSubtype, ext, buffer };
}

/**
 * Escapes SQL LIKE/ILIKE wildcard characters so user input is matched literally.
 */
function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/**
 * Checks whether the incoming request arrived over HTTPS (directly or via proxy).
 */
function isHttpsRequest(request: Request): boolean {
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (forwardedProto) {
    return forwardedProto === "https";
  }
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Verifies whether a student matches the classroom roster by roll number or email.
 */
async function isStudentEnrolled(
  admin: ReturnType<typeof createAdminClient>,
  courseId: string,
  rollNo: string,
  collegeEmail: string
): Promise<{ enrolled: boolean; error?: string }> {
  const { data: byRoll, error: rollErr } = await admin
    .from("course_students")
    .select("id")
    .eq("course_id", courseId)
    .ilike("roll_no", escapeIlikePattern(rollNo))
    .limit(1)
    .maybeSingle();

  if (rollErr) {
    return { enrolled: false, error: "Failed to verify classroom enrollment." };
  }
  if (byRoll) {
    return { enrolled: true };
  }

  const { data: byEmail, error: emailErr } = await admin
    .from("course_students")
    .select("id")
    .eq("course_id", courseId)
    .ilike("college_email", escapeIlikePattern(collegeEmail))
    .limit(1)
    .maybeSingle();

  if (emailErr) {
    return { enrolled: false, error: "Failed to verify classroom enrollment." };
  }
  return { enrolled: Boolean(byEmail) };
}

/**
 * Removes an uploaded selfie on failed insert so orphaned files do not accumulate.
 */
async function cleanupOrphanSelfie(
  admin: ReturnType<typeof createAdminClient>,
  selfiePath: string
): Promise<void> {
  try {
    const bucket = admin.storage.from("selfies");
    if (typeof bucket.remove === "function") {
      await bucket.remove([selfiePath]);
    }
  } catch {
    // Best-effort cleanup only; the original error response takes precedence.
  }
}

/**
 * Public student QR check-in endpoint: verifies token, session status, geofence,
 * HTTP-only device lock, optional strict roster enrollment, and selfie upload.
 */
export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = checkinPayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { token, roll_no, college_email, phone, lat, lng, selfie_data_url } =
    parsed.data;

  const tokenResult = verifyQrToken(token);
  if (!tokenResult.valid) {
    return NextResponse.json(
      {
        error: `Invalid or expired QR code (${tokenResult.reason}). Scan the latest QR on the projector.`,
      },
      { status: 401 }
    );
  }

  const idempotencyKey = readIdempotencyKey(request);
  const idempotencyCacheKey = idempotencyKey
    ? `checkin:${tokenResult.sessionId}:${roll_no.toLowerCase()}:${college_email.toLowerCase()}:${idempotencyKey}`
    : null;
  if (idempotencyCacheKey) {
    const cached = getCachedIdempotentResponse(idempotencyCacheKey);
    if (cached) {
      return cached;
    }
  }

  const admin = createAdminClient();
  const { data: sessionData, error: sessionErr } = await admin
    .from("sessions")
    .select(
      "id, course_id, status, lat, lng, radius_m, courses(id, code, name, strict_roster)"
    )
    .eq("id", tokenResult.sessionId)
    .maybeSingle();

  if (sessionErr) {
    return NextResponse.json(
      { error: sessionErr.message ?? "Failed to load session" },
      { status: 500 }
    );
  }

  const session = sessionData as SessionQueryRow | null;
  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  if (session.status !== "active") {
    return NextResponse.json(
      { error: "This attendance session has already ended." },
      { status: 403 }
    );
  }

  const course = Array.isArray(session.courses)
    ? session.courses[0]
    : session.courses;
  if (!course) {
    return NextResponse.json(
      { error: "Course for session not found" },
      { status: 404 }
    );
  }

  const geofence = isWithinGeofence(
    session.lat,
    session.lng,
    session.radius_m,
    lat,
    lng
  );
  if (!geofence.allowed) {
    const roundedDistance = Math.round(geofence.distanceM);
    return NextResponse.json(
      {
        error: `Outside classroom geofence (${roundedDistance}m away; allowed radius is ${session.radius_m}m). Move closer and retry GPS.`,
        distanceM: geofence.distanceM,
        radius_m: session.radius_m,
      },
      { status: 403 }
    );
  }

  const cookieStore = await cookies();
  const existingDeviceId = cookieStore.get(DEVICE_COOKIE_NAME)?.value?.trim();
  const isNewDeviceCookie = !existingDeviceId || existingDeviceId.length > 128;
  const deviceId = isNewDeviceCookie ? generateDeviceId() : existingDeviceId;
  const deviceHash = hashDeviceId(deviceId);

  if (course.strict_roster) {
    const enrollment = await isStudentEnrolled(
      admin,
      session.course_id,
      roll_no,
      college_email
    );
    if (enrollment.error) {
      return NextResponse.json({ error: enrollment.error }, { status: 500 });
    }
    if (!enrollment.enrolled) {
      return NextResponse.json(
        {
          error:
            "You are not listed on this classroom's enrolled roster. Verify your roll number and college email.",
        },
        { status: 403 }
      );
    }
  }

  const parsedSelfie = parseSelfieDataUrl(selfie_data_url);
  if (!parsedSelfie.ok) {
    return NextResponse.json({ error: parsedSelfie.error }, { status: 400 });
  }

  const safeRollNo =
    roll_no.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "_") || "student";
  const selfiePath = `${session.id}/${safeRollNo}-${Date.now()}.${parsedSelfie.ext}`;

  const { error: uploadErr } = await admin.storage
    .from("selfies")
    .upload(selfiePath, parsedSelfie.buffer, {
      contentType: `image/${parsedSelfie.mimeSubtype}`,
      upsert: false,
    });

  if (uploadErr) {
    return NextResponse.json(
      { error: `Failed to store selfie: ${uploadErr.message}` },
      { status: 500 }
    );
  }

  const { data: inserted, error: insertErr } = await admin
    .from("attendance_records")
    .insert({
      session_id: session.id,
      roll_no,
      college_email,
      phone,
      selfie_path: selfiePath,
      lat,
      lng,
      distance_m: geofence.distanceM,
      device_hash: deviceHash,
      status: "present",
      source: "qr",
    })
    .select(
      "id, session_id, roll_no, college_email, status, distance_m, checked_in_at"
    )
    .single();

  if (insertErr) {
    await cleanupOrphanSelfie(admin, selfiePath);

    if (insertErr.code === "23505") {
      return NextResponse.json(
        {
          error:
            "Already checked in with this roll number/email, or this device was already used in this session",
        },
        { status: 409 }
      );
    }

    return NextResponse.json(
      { error: insertErr.message ?? "Failed to record attendance" },
      { status: 500 }
    );
  }

  // Re-verify session is still active after insert to close the TOCTOU window
  // if the professor ended the session while upload/insert was in flight.
  const { data: latestSession, error: latestSessionErr } = await admin
    .from("sessions")
    .select("status")
    .eq("id", session.id)
    .maybeSingle();

  if (
    latestSessionErr ||
    !latestSession ||
    latestSession.status !== "active"
  ) {
    if (inserted?.id) {
      await admin.from("attendance_records").delete().eq("id", inserted.id);
    }
    await cleanupOrphanSelfie(admin, selfiePath);

    if (latestSessionErr) {
      return NextResponse.json(
        {
          error:
            latestSessionErr.message ?? "Failed to verify session status",
        },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { error: "This attendance session has already ended." },
      { status: 403 }
    );
  }

  const responseBody = {
    record: {
      id: inserted?.id,
      session_id: inserted?.session_id ?? session.id,
      roll_no: inserted?.roll_no ?? roll_no,
      college_email: inserted?.college_email ?? college_email,
      status: inserted?.status ?? "present",
      distance_m: inserted?.distance_m ?? geofence.distanceM,
      checked_in_at: inserted?.checked_in_at ?? new Date().toISOString(),
    },
    course: {
      id: course.id,
      code: course.code,
      name: course.name,
    },
  };

  if (idempotencyCacheKey) {
    setCachedIdempotentResponse(idempotencyCacheKey, 201, responseBody);
  }

  const response = NextResponse.json(responseBody, { status: 201 });

  if (isNewDeviceCookie) {
    response.cookies.set(DEVICE_COOKIE_NAME, deviceId, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: isHttpsRequest(request),
      maxAge: DEVICE_COOKIE_MAX_AGE_SEC,
    });
  }

  return response;
}
