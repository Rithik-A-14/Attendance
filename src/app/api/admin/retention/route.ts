import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const retentionRequestSchema = z.object({
  daysOld: z.coerce.number().finite().int().min(0).max(3650).default(30),
});

interface ProfileRow {
  id: string;
  email: string;
  full_name: string | null;
  role: "admin" | "teacher";
  created_at: string;
}

interface CourseTeacherRow {
  id: string;
  teacher_id: string;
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

function getConfiguredAdminClient() {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) {
    return { client: null, warning: "SUPABASE_SERVICE_ROLE_KEY is not configured." };
  }
  if (isAnonJwt(serviceKey)) {
    return {
      client: null,
      warning:
        "SUPABASE_SERVICE_ROLE_KEY is currently set to an anon JWT. Replace it with your Supabase service_role key to enable storage retention and cross-teacher queries.",
    };
  }
  try {
    return { client: createAdminClient(), warning: null };
  } catch (err) {
    return {
      client: null,
      warning: err instanceof Error ? err.message : "Failed to initialize admin client.",
    };
  }
}

async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { errorResponse: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  const { data: profile, error: profileErr } = await supabase
    .from("profiles")
    .select("id, email, full_name, role")
    .eq("id", user.id)
    .maybeSingle();

  if (profileErr) {
    return {
      errorResponse: NextResponse.json({ error: profileErr.message }, { status: 500 }),
    };
  }

  if (!profile || profile.role !== "admin") {
    return {
      errorResponse: NextResponse.json(
        { error: "Forbidden: admin role required." },
        { status: 403 }
      ),
    };
  }

  return { supabase, adminProfile: profile };
}

async function listExpiredStoragePaths(
  adminClient: ReturnType<typeof createAdminClient>,
  cutoffMs: number
): Promise<string[]> {
  const expiredPaths: string[] = [];
  const pageSize = 1000;

  async function listFolder(prefix: string) {
    let offset = 0;
    while (true) {
      const { data, error } = await adminClient.storage.from("selfies").list(prefix, {
        limit: pageSize,
        offset,
      });
      if (error) {
        throw new Error(`Failed to list selfies bucket (${prefix || "root"}): ${error.message}`);
      }
      const items = data ?? [];
      for (const item of items) {
        const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
        if (item.id === null) {
          await listFolder(fullPath);
          continue;
        }
        const timestamp = item.created_at ?? item.updated_at;
        if (timestamp) {
          const parsedMs = Date.parse(timestamp);
          if (!Number.isNaN(parsedMs) && parsedMs < cutoffMs) {
            expiredPaths.push(fullPath);
          }
        }
      }
      if (items.length < pageSize) break;
      offset += pageSize;
    }
  }

  await listFolder("");
  return expiredPaths;
}

export async function GET() {
  try {
    const auth = await requireAdmin();
    if ("errorResponse" in auth) {
      return auth.errorResponse;
    }

    const { supabase } = auth;
    const { client: adminClient, warning: adminWarning } = getConfiguredAdminClient();

    const [profilesRes, coursesRes] = await Promise.all([
      supabase
        .from("profiles")
        .select("id, email, full_name, role, created_at")
        .order("created_at", { ascending: false }),
      supabase.from("courses").select("id, teacher_id"),
    ]);

    if (profilesRes.error) {
      return NextResponse.json({ error: profilesRes.error.message }, { status: 500 });
    }
    if (coursesRes.error) {
      return NextResponse.json({ error: coursesRes.error.message }, { status: 500 });
    }

    const profiles = (profilesRes.data ?? []) as ProfileRow[];
    const courses = (coursesRes.data ?? []) as CourseTeacherRow[];

    const coursesByTeacher = new Map<string, number>();
    for (const c of courses) {
      coursesByTeacher.set(c.teacher_id, (coursesByTeacher.get(c.teacher_id) ?? 0) + 1);
    }

    const statsDb = adminClient ?? supabase;
    const [sessionsTotalRes, activeSessionsRes, selfiesCountRes] = await Promise.all([
      statsDb.from("sessions").select("id", { count: "exact", head: true }),
      statsDb
        .from("sessions")
        .select("id", { count: "exact", head: true })
        .eq("status", "active"),
      statsDb
        .from("attendance_records")
        .select("id", { count: "exact", head: true })
        .not("selfie_path", "is", null),
    ]);

    let serviceRoleWarning = adminWarning;
    let serviceRoleReady = Boolean(adminClient);
    if (adminClient) {
      const { error: bucketErr } = await adminClient.storage.from("selfies").list("", { limit: 1 });
      if (bucketErr) {
        serviceRoleReady = false;
        serviceRoleWarning = `Unable to access selfies bucket: ${bucketErr.message}`;
      }
    }

    return NextResponse.json({
      profiles: profiles.map((p) => ({
        ...p,
        courseCount: coursesByTeacher.get(p.id) ?? 0,
      })),
      counts: {
        teachers: profiles.filter((p) => p.role === "teacher").length,
        admins: profiles.filter((p) => p.role === "admin").length,
        courses: courses.length,
        sessions: sessionsTotalRes.count ?? 0,
        activeSessions: activeSessionsRes.count ?? 0,
        selfiesStored: selfiesCountRes.count ?? 0,
      },
      serviceRoleReady,
      serviceRoleWarning,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load admin overview" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAdmin();
    if ("errorResponse" in auth) {
      return auth.errorResponse;
    }

    let rawBody: unknown = {};
    const text = await request.text();
    if (text.trim().length > 0) {
      try {
        rawBody = JSON.parse(text);
      } catch {
        return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
      }
    }

    const parsed = retentionRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { daysOld } = parsed.data;
    const cutoffMs = Date.now() - daysOld * 24 * 60 * 60 * 1000;
    const cutoffIso = new Date(cutoffMs).toISOString();

    const { client: adminClient, warning } = getConfiguredAdminClient();
    if (!adminClient) {
      return NextResponse.json(
        { error: warning ?? "Admin service role client is not configured." },
        { status: 503 }
      );
    }

    const [expiredRecordsRes, expiredStoragePaths] = await Promise.all([
      adminClient
        .from("attendance_records")
        .select("id, selfie_path")
        .not("selfie_path", "is", null)
        .lt("checked_in_at", cutoffIso),
      listExpiredStoragePaths(adminClient, cutoffMs),
    ]);

    if (expiredRecordsRes.error) {
      return NextResponse.json({ error: expiredRecordsRes.error.message }, { status: 500 });
    }

    const expiredRecords = (expiredRecordsRes.data ?? []) as {
      id: string;
      selfie_path: string | null;
    }[];

    const pathSet = new Set<string>(expiredStoragePaths);
    for (const rec of expiredRecords) {
      if (rec.selfie_path) {
        pathSet.add(rec.selfie_path);
      }
    }

    const pathsToDelete = Array.from(pathSet);
    let deletedFilesCount = 0;

    for (let i = 0; i < pathsToDelete.length; i += 100) {
      const chunk = pathsToDelete.slice(i, i + 100);
      const { data: removed, error: removeErr } = await adminClient.storage
        .from("selfies")
        .remove(chunk);
      if (removeErr) {
        return NextResponse.json(
          { error: `Failed to delete selfies: ${removeErr.message}` },
          { status: 500 }
        );
      }
      deletedFilesCount += removed?.length ?? chunk.length;
    }

    let clearedRecordsCount = 0;
    const recordIds = expiredRecords.map((r) => r.id);
    for (let i = 0; i < recordIds.length; i += 200) {
      const chunk = recordIds.slice(i, i + 200);
      const { error: updateErr } = await adminClient
        .from("attendance_records")
        .update({ selfie_path: null })
        .in("id", chunk);
      if (updateErr) {
        return NextResponse.json(
          { error: `Selfies removed, but failed to clear DB references: ${updateErr.message}` },
          { status: 500 }
        );
      }
      clearedRecordsCount += chunk.length;
    }

    return NextResponse.json({
      daysOld,
      cutoffIso,
      deletedFilesCount,
      clearedRecordsCount,
      message:
        deletedFilesCount === 0 && clearedRecordsCount === 0
          ? `No selfies older than ${daysOld} day(s) found.`
          : `Purged ${deletedFilesCount} selfie file(s) and cleared ${clearedRecordsCount} attendance record reference(s).`,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to run retention purge" },
      { status: 500 }
    );
  }
}
