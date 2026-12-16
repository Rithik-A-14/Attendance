import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEVICE_COOKIE_NAME, hashDeviceId } from "@/lib/security/device";
import { signQrToken } from "@/lib/security/qr-token";

const { mockCreateAdminClient, mockCookies } = vi.hoisted(() => ({
  mockCreateAdminClient: vi.fn(),
  mockCookies: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: mockCreateAdminClient,
}));

vi.mock("next/headers", () => ({
  cookies: mockCookies,
}));

import { POST } from "./route";

const TEST_SECRET = "test-qr-signing-secret-for-checkin-route-tests!!";
const SESSION_ID = "550e8400-e29b-41d4-a716-446655440000";
const COURSE_ID = "660e8400-e29b-41d4-a716-446655440001";
const SAMPLE_SELFIE = `data:image/jpeg;base64,${Buffer.from("sample-jpeg-bytes").toString("base64")}`;

interface EnrolledStudent {
  id: string;
  roll_no: string;
  college_email: string | null;
}

interface MockDbOptions {
  session?: {
    id: string;
    course_id: string;
    status: string;
    lat: number;
    lng: number;
    radius_m: number;
    courses: {
      id: string;
      code: string;
      name: string;
      strict_roster: boolean;
    } | null;
  } | null;
  enrolledStudents?: EnrolledStudent[];
  uploadError?: { message: string } | null;
  insertError?: { code?: string; message: string } | null;
  recheckSessionStatus?: string;
}

function unescapeLike(pattern: string): string {
  return pattern.replace(/\\([%_\\])/g, "$1").toLowerCase();
}

function createMockAdmin(options: MockDbOptions = {}) {
  const defaultSession = {
    id: SESSION_ID,
    course_id: COURSE_ID,
    status: "active",
    lat: 12.9716,
    lng: 77.5946,
    radius_m: 100,
    courses: {
      id: COURSE_ID,
      code: "CS101",
      name: "Data Structures",
      strict_roster: false,
    },
  };

  const session = "session" in options ? options.session : defaultSession;
  const enrolledStudents = options.enrolledStudents ?? [];
  const uploadedFiles: Array<{
    bucket: string;
    path: string;
    buffer: Buffer;
    options: Record<string, unknown>;
  }> = [];
  const removedFiles: Array<{ bucket: string; paths: string[] }> = [];
  const insertedRecords: Array<Record<string, unknown>> = [];
  const deletedRecordIds: string[] = [];
  let sessionQueryCount = 0;

  const client = {
    from(table: string) {
      if (table === "sessions") {
        return {
          select() {
            return {
              eq() {
                return {
                  maybeSingle: async () => {
                    sessionQueryCount += 1;
                    if (
                      session &&
                      sessionQueryCount > 1 &&
                      options.recheckSessionStatus !== undefined
                    ) {
                      return {
                        data: { ...session, status: options.recheckSessionStatus },
                        error: null,
                      };
                    }
                    return {
                      data: session,
                      error: null,
                    };
                  },
                };
              },
            };
          },
        };
      }

      if (table === "course_students") {
        let filterCourseId = "";
        let filterCol = "";
        let filterPattern = "";
        const chain = {
          select() {
            return chain;
          },
          eq(col: string, val: string) {
            if (col === "course_id") filterCourseId = val;
            return chain;
          },
          ilike(col: string, pattern: string) {
            filterCol = col;
            filterPattern = pattern;
            return chain;
          },
          limit() {
            return chain;
          },
          maybeSingle: async () => {
            if (session && filterCourseId !== session.course_id) {
              return { data: null, error: null };
            }
            const target = unescapeLike(filterPattern);
            const match = enrolledStudents.find((s) => {
              const raw = filterCol === "roll_no" ? s.roll_no : s.college_email;
              return typeof raw === "string" && raw.toLowerCase() === target;
            });
            return { data: match ? { id: match.id } : null, error: null };
          },
        };
        return chain;
      }

      if (table === "attendance_records") {
        return {
          insert(payload: Record<string, unknown>) {
            insertedRecords.push(payload);
            return {
              select() {
                return {
                  single: async () => {
                    if (options.insertError) {
                      return { data: null, error: options.insertError };
                    }
                    return {
                      data: {
                        id: "rec-1",
                        ...payload,
                        checked_in_at: "2026-12-15T10:00:05.000Z",
                      },
                      error: null,
                    };
                  },
                };
              },
            };
          },
          delete() {
            return {
              eq: async (_col: string, id: string) => {
                deletedRecordIds.push(id);
                return { data: null, error: null };
              },
            };
          },
        };
      }

      throw new Error(`Unexpected table ${table}`);
    },
    storage: {
      from(bucket: string) {
        return {
          upload: async (
            path: string,
            buffer: Buffer,
            uploadOptions: Record<string, unknown>
          ) => {
            uploadedFiles.push({ bucket, path, buffer, options: uploadOptions });
            if (options.uploadError) {
              return { data: null, error: options.uploadError };
            }
            return { data: { path }, error: null };
          },
          remove: async (paths: string[]) => {
            removedFiles.push({ bucket, paths });
            return { data: [], error: null };
          },
        };
      },
    },
  };

  return {
    client,
    uploadedFiles,
    removedFiles,
    insertedRecords,
    deletedRecordIds,
  };
}

function makeRequest(body: unknown): Request {
  return new Request("http://localhost:3000/api/checkin", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function setRequestCookies(entries: Record<string, string>) {
  mockCookies.mockResolvedValue({
    get(name: string) {
      const value = entries[name];
      return value !== undefined ? { name, value } : undefined;
    },
  });
}

describe("POST /api/checkin", () => {
  const originalSecret = process.env.QR_SIGNING_SECRET;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.QR_SIGNING_SECRET = TEST_SECRET;
    setRequestCookies({});
  });

  afterEach(() => {
    vi.useRealTimers();
    if (originalSecret === undefined) {
      delete process.env.QR_SIGNING_SECRET;
    } else {
      process.env.QR_SIGNING_SECRET = originalSecret;
    }
  });

  it("returns 400 on invalid JSON or schema validation failure", async () => {
    const badJsonRes = await POST(makeRequest("{invalid"));
    expect(badJsonRes.status).toBe(400);

    const badFieldsRes = await POST(
      makeRequest({
        token: "abc.def",
        roll_no: "",
        college_email: "bad-email",
        phone: "123",
        lat: 12.9716,
        lng: 77.5946,
      })
    );
    expect(badFieldsRes.status).toBe(400);
    expect(mockCreateAdminClient).not.toHaveBeenCalled();
  });

  it("returns 401 for invalid or expired QR tokens", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-15T10:00:00.000Z"));

    const invalidRes = await POST(
      makeRequest({
        token: "tampered.token",
        roll_no: "CS2401",
        college_email: "cs2401@veltech.edu.in",
        phone: "9876543210",
        lat: 12.9716,
        lng: 77.5946,
        selfie_data_url: SAMPLE_SELFIE,
      })
    );
    expect(invalidRes.status).toBe(401);

    const { token } = signQrToken({ sessionId: SESSION_ID, ttlSec: 15 });
    vi.advanceTimersByTime(16_000);

    const expiredRes = await POST(
      makeRequest({
        token,
        roll_no: "CS2401",
        college_email: "cs2401@veltech.edu.in",
        phone: "9876543210",
        lat: 12.9716,
        lng: 77.5946,
        selfie_data_url: SAMPLE_SELFIE,
      })
    );
    expect(expiredRes.status).toBe(401);
    const expiredBody = await expiredRes.json();
    expect(expiredBody.error).toMatch(/expired/i);
    expect(mockCreateAdminClient).not.toHaveBeenCalled();
  });

  it("returns 404 when session is missing and 403 when session is closed", async () => {
    const { token } = signQrToken({ sessionId: SESSION_ID });

    const missingDb = createMockAdmin({ session: null });
    mockCreateAdminClient.mockReturnValue(missingDb.client);
    const missingRes = await POST(
      makeRequest({
        token,
        roll_no: "CS2401",
        college_email: "cs2401@veltech.edu.in",
        phone: "9876543210",
        lat: 12.9716,
        lng: 77.5946,
        selfie_data_url: SAMPLE_SELFIE,
      })
    );
    expect(missingRes.status).toBe(404);

    const closedDb = createMockAdmin({
      session: {
        id: SESSION_ID,
        course_id: COURSE_ID,
        status: "closed",
        lat: 12.9716,
        lng: 77.5946,
        radius_m: 100,
        courses: {
          id: COURSE_ID,
          code: "CS101",
          name: "Data Structures",
          strict_roster: false,
        },
      },
    });
    mockCreateAdminClient.mockReturnValue(closedDb.client);
    const closedRes = await POST(
      makeRequest({
        token,
        roll_no: "CS2401",
        college_email: "cs2401@veltech.edu.in",
        phone: "9876543210",
        lat: 12.9716,
        lng: 77.5946,
        selfie_data_url: SAMPLE_SELFIE,
      })
    );
    expect(closedRes.status).toBe(403);
  });

  it("returns 403 with distance and radius when outside geofence", async () => {
    const { token } = signQrToken({ sessionId: SESSION_ID });
    const db = createMockAdmin();
    mockCreateAdminClient.mockReturnValue(db.client);

    // ~222m north of 12.9716, 77.5946 (radius is 100m)
    const res = await POST(
      makeRequest({
        token,
        roll_no: "CS2401",
        college_email: "cs2401@veltech.edu.in",
        phone: "9876543210",
        lat: 12.9736,
        lng: 77.5946,
        selfie_data_url: SAMPLE_SELFIE,
      })
    );

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.radius_m).toBe(100);
    expect(body.distanceM).toBeGreaterThan(200);
    expect(body.error).toContain("100m");
    expect(db.uploadedFiles).toHaveLength(0);
    expect(db.insertedRecords).toHaveLength(0);
  });

  it("returns 400 when selfie_data_url is missing or exceeds 2MB", async () => {
    const { token } = signQrToken({ sessionId: SESSION_ID });
    const db = createMockAdmin();
    mockCreateAdminClient.mockReturnValue(db.client);

    const missingSelfieRes = await POST(
      makeRequest({
        token,
        roll_no: "CS2401",
        college_email: "cs2401@veltech.edu.in",
        phone: "9876543210",
        lat: 12.9716,
        lng: 77.5946,
      })
    );
    expect(missingSelfieRes.status).toBe(400);
    const missingBody = await missingSelfieRes.json();
    expect(missingBody.error).toMatch(/selfie/i);

    const oversized = `data:image/jpeg;base64,${Buffer.alloc(2 * 1024 * 1024 + 10, 1).toString("base64")}`;
    const oversizedRes = await POST(
      makeRequest({
        token,
        roll_no: "CS2401",
        college_email: "cs2401@veltech.edu.in",
        phone: "9876543210",
        lat: 12.9716,
        lng: 77.5946,
        selfie_data_url: oversized,
      })
    );
    expect(oversizedRes.status).toBe(400);
    const oversizedBody = await oversizedRes.json();
    expect(oversizedBody.error).toMatch(/2MB/i);
  });

  it("returns 403 when strict_roster is true and student is not enrolled", async () => {
    const { token } = signQrToken({ sessionId: SESSION_ID });
    const db = createMockAdmin({
      session: {
        id: SESSION_ID,
        course_id: COURSE_ID,
        status: "active",
        lat: 12.9716,
        lng: 77.5946,
        radius_m: 100,
        courses: {
          id: COURSE_ID,
          code: "CS101",
          name: "Data Structures",
          strict_roster: true,
        },
      },
      enrolledStudents: [
        {
          id: "stu-1",
          roll_no: "CS2401",
          college_email: "cs2401@veltech.edu.in",
        },
      ],
    });
    mockCreateAdminClient.mockReturnValue(db.client);

    const res = await POST(
      makeRequest({
        token,
        roll_no: "CS9999",
        college_email: "outsider@veltech.edu.in",
        phone: "9876543210",
        lat: 12.9716,
        lng: 77.5946,
        selfie_data_url: SAMPLE_SELFIE,
      })
    );

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toMatch(/roster/i);
    expect(db.uploadedFiles).toHaveLength(0);
  });

  it("allows strict_roster check-in on case-insensitive roll_no or email match", async () => {
    const { token } = signQrToken({ sessionId: SESSION_ID });
    const db = createMockAdmin({
      session: {
        id: SESSION_ID,
        course_id: COURSE_ID,
        status: "active",
        lat: 12.9716,
        lng: 77.5946,
        radius_m: 100,
        courses: {
          id: COURSE_ID,
          code: "CS101",
          name: "Data Structures",
          strict_roster: true,
        },
      },
      enrolledStudents: [
        {
          id: "stu-1",
          roll_no: "CS2401",
          college_email: "Alice@VelTech.edu.in",
        },
      ],
    });
    mockCreateAdminClient.mockReturnValue(db.client);

    // Match roll_no case-insensitively
    const rollMatchRes = await POST(
      makeRequest({
        token,
        roll_no: "cs2401",
        college_email: "other@veltech.edu.in",
        phone: "9876543210",
        lat: 12.9716,
        lng: 77.5946,
        selfie_data_url: SAMPLE_SELFIE,
      })
    );
    expect(rollMatchRes.status).toBe(201);

    // Match via college_email fallback when roll_no differs
    const emailMatchRes = await POST(
      makeRequest({
        token,
        roll_no: "ALT-01",
        college_email: "alice@veltech.edu.in",
        phone: "9876543210",
        lat: 12.9716,
        lng: 77.5946,
        selfie_data_url: SAMPLE_SELFIE,
      })
    );
    expect(emailMatchRes.status).toBe(201);
  });

  it("returns 409 on Postgres 23505 unique constraint error and cleans up selfie", async () => {
    const { token } = signQrToken({ sessionId: SESSION_ID });
    const db = createMockAdmin({
      insertError: {
        code: "23505",
        message: "duplicate key value violates unique constraint",
      },
    });
    mockCreateAdminClient.mockReturnValue(db.client);

    const res = await POST(
      makeRequest({
        token,
        roll_no: "CS2401",
        college_email: "cs2401@veltech.edu.in",
        phone: "9876543210",
        lat: 12.9716,
        lng: 77.5946,
        selfie_data_url: SAMPLE_SELFIE,
      })
    );

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe(
      "Already checked in with this roll number/email, or this device was already used in this session"
    );
    expect(db.uploadedFiles).toHaveLength(1);
    expect(db.removedFiles).toHaveLength(1);
    expect(db.removedFiles[0].paths).toEqual([db.uploadedFiles[0].path]);
  });

  it("returns 403 and cleans up record + selfie if session closes mid-flight", async () => {
    const { token } = signQrToken({ sessionId: SESSION_ID });
    const db = createMockAdmin({ recheckSessionStatus: "closed" });
    mockCreateAdminClient.mockReturnValue(db.client);

    const res = await POST(
      makeRequest({
        token,
        roll_no: "CS2401",
        college_email: "cs2401@veltech.edu.in",
        phone: "9876543210",
        lat: 12.9716,
        lng: 77.5946,
        selfie_data_url: SAMPLE_SELFIE,
      })
    );

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toMatch(/already ended/i);
    expect(db.insertedRecords).toHaveLength(1);
    expect(db.deletedRecordIds).toEqual(["rec-1"]);
    expect(db.uploadedFiles).toHaveLength(1);
    expect(db.removedFiles).toHaveLength(1);
    expect(db.removedFiles[0].paths).toEqual([db.uploadedFiles[0].path]);
  });

  it("rejects check-in when QR_SIGNING_SECRET is shorter than 32 characters", async () => {
    const { token } = signQrToken({ sessionId: SESSION_ID });
    process.env.QR_SIGNING_SECRET = "too-short-secret";

    const res = await POST(
      makeRequest({
        token,
        roll_no: "CS2401",
        college_email: "cs2401@veltech.edu.in",
        phone: "9876543210",
        lat: 12.9716,
        lng: 77.5946,
        selfie_data_url: SAMPLE_SELFIE,
      })
    );

    expect(res.status).toBe(401);
    expect(mockCreateAdminClient).not.toHaveBeenCalled();
  });

  it("returns 201, uploads selfie, records attendance, and sets HTTP-only device cookie", async () => {
    const { token } = signQrToken({ sessionId: SESSION_ID });
    const db = createMockAdmin();
    mockCreateAdminClient.mockReturnValue(db.client);

    const res = await POST(
      makeRequest({
        token,
        roll_no: "CS2401",
        college_email: "CS2401@VelTech.edu.in",
        phone: "+91 98765 43210",
        lat: 12.9718,
        lng: 77.5946,
        selfie_data_url: SAMPLE_SELFIE,
      })
    );

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.record.status).toBe("present");
    expect(body.record.roll_no).toBe("CS2401");
    expect(body.record.college_email).toBe("cs2401@veltech.edu.in");
    expect(body.course.code).toBe("CS101");

    expect(db.uploadedFiles).toHaveLength(1);
    expect(db.uploadedFiles[0].bucket).toBe("selfies");
    expect(db.uploadedFiles[0].path).toMatch(
      new RegExp(`^${SESSION_ID}/CS2401-\\d+\\.jpg$`)
    );
    expect(db.uploadedFiles[0].options.contentType).toBe("image/jpeg");

    const cookie = res.cookies.get(DEVICE_COOKIE_NAME);
    expect(cookie).toBeDefined();
    expect(cookie?.value).toMatch(/^[0-9a-f-]{36}$/i);

    const setCookieHeader = res.headers.get("set-cookie") ?? "";
    expect(setCookieHeader).toContain(`${DEVICE_COOKIE_NAME}=`);
    expect(setCookieHeader.toLowerCase()).toContain("httponly");
    expect(setCookieHeader.toLowerCase()).toContain("samesite=lax");
    expect(setCookieHeader).toContain("Path=/");

    expect(db.insertedRecords).toHaveLength(1);
    expect(db.insertedRecords[0]).toMatchObject({
      session_id: SESSION_ID,
      roll_no: "CS2401",
      college_email: "cs2401@veltech.edu.in",
      phone: "+91 98765 43210",
      device_hash: hashDeviceId(cookie!.value),
      status: "present",
      source: "qr",
    });
  });

  it("reuses an existing att_device_id cookie without overwriting it", async () => {
    const existingDeviceId = "existing-device-id-1234";
    setRequestCookies({ [DEVICE_COOKIE_NAME]: existingDeviceId });

    const { token } = signQrToken({ sessionId: SESSION_ID });
    const db = createMockAdmin();
    mockCreateAdminClient.mockReturnValue(db.client);

    const res = await POST(
      makeRequest({
        token,
        roll_no: "CS2402",
        college_email: "cs2402@veltech.edu.in",
        phone: "9876543211",
        lat: 12.9716,
        lng: 77.5946,
        selfie_data_url: `data:image/png;base64,${Buffer.from("png-bytes").toString("base64")}`,
      })
    );

    expect(res.status).toBe(201);
    expect(res.cookies.get(DEVICE_COOKIE_NAME)).toBeUndefined();
    expect(db.uploadedFiles[0].path).toMatch(/\.png$/);
    expect(db.insertedRecords[0].device_hash).toBe(hashDeviceId(existingDeviceId));
  });
});