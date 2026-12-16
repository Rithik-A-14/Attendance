import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

function isAuthorizedCronRequest(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    return false;
  }

  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return false;
  }

  const providedToken = authHeader.slice("Bearer ".length).trim();
  if (!providedToken) {
    return false;
  }

  const providedBuf = Buffer.from(providedToken, "utf8");
  const expectedBuf = Buffer.from(cronSecret, "utf8");
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

function isAnonJwt(token: string): boolean {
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
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!serviceKey) {
    return { client: null, error: "SUPABASE_SERVICE_ROLE_KEY is not configured." };
  }
  if (isAnonJwt(serviceKey)) {
    return {
      client: null,
      error:
        "SUPABASE_SERVICE_ROLE_KEY is currently set to an anon JWT. Replace it with your Supabase service_role key to enable automated selfie retention.",
    };
  }
  try {
    return { client: createAdminClient(), error: null };
  } catch (err) {
    return {
      client: null,
      error: err instanceof Error ? err.message : "Failed to initialize admin client.",
    };
  }
}

function parseRetentionDays(): { daysOld: number } | { error: string } {
  const raw = process.env.SELFIE_RETENTION_DAYS?.trim();
  if (!raw) {
    return { daysOld: 30 };
  }
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) {
    return { error: "Invalid SELFIE_RETENTION_DAYS: must be an integer >= 1." };
  }
  return { daysOld: parsed };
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

export async function GET(request: Request) {
  try {
    if (!isAuthorizedCronRequest(request)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { client: adminClient, error: adminError } = getConfiguredAdminClient();
    if (!adminClient) {
      return NextResponse.json(
        { error: adminError ?? "Admin service role client is not configured." },
        { status: 503 }
      );
    }

    const retentionConfig = parseRetentionDays();
    if ("error" in retentionConfig) {
      return NextResponse.json({ error: retentionConfig.error }, { status: 500 });
    }

    const { daysOld } = retentionConfig;
    const cutoffMs = Date.now() - daysOld * 24 * 60 * 60 * 1000;
    const cutoffIso = new Date(cutoffMs).toISOString();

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
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to run retention cron" },
      { status: 500 }
    );
  }
}
