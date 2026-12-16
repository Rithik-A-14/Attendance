import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signQrToken, verifyQrToken } from "./qr-token";
import { haversineDistanceMeters, isWithinGeofence } from "./geo";
import { DEVICE_COOKIE_NAME, generateDeviceId, hashDeviceId } from "./device";
import {
  checkinPayloadSchema,
  createSessionSchema,
  overrideAttendanceSchema,
} from "../validation/session";

const TEST_SECRET = "test-qr-signing-secret-32-bytes-minimum!!";

describe("qr-token", () => {
  const originalSecret = process.env.QR_SIGNING_SECRET;

  beforeEach(() => {
    process.env.QR_SIGNING_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.useRealTimers();
    if (originalSecret === undefined) {
      delete process.env.QR_SIGNING_SECRET;
    } else {
      process.env.QR_SIGNING_SECRET = originalSecret;
    }
  });

  it("signs and verifies a valid QR token with default 15s TTL", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-15T10:00:00.000Z"));

    const signed = signQrToken({ sessionId: "550e8400-e29b-41d4-a716-446655440000" });
    expect(signed.token).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(signed.expiresAt).toBe("2026-12-15T10:00:15.000Z");

    const verified = verifyQrToken(signed.token);
    expect(verified).toEqual({
      valid: true,
      sessionId: "550e8400-e29b-41d4-a716-446655440000",
      iat: Math.floor(new Date("2026-12-15T10:00:00.000Z").getTime() / 1000),
      exp: Math.floor(new Date("2026-12-15T10:00:15.000Z").getTime() / 1000),
    });
  });

  it("produces unique tokens for repeated signs in the same second via nonce", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-15T10:00:00.000Z"));

    const a = signQrToken({ sessionId: "sess-1", ttlSec: 10 });
    const b = signQrToken({ sessionId: "sess-1", ttlSec: 10 });
    expect(a.token).not.toBe(b.token);
    expect(verifyQrToken(a.token).valid).toBe(true);
    expect(verifyQrToken(b.token).valid).toBe(true);
  });

  it("rejects missing QR_SIGNING_SECRET when signing and verifying", () => {
    const signed = signQrToken({ sessionId: "sess-1" });
    delete process.env.QR_SIGNING_SECRET;

    expect(() => signQrToken({ sessionId: "sess-1" })).toThrow(/QR_SIGNING_SECRET/);

    const verified = verifyQrToken(signed.token);
    expect(verified.valid).toBe(false);
    if (!verified.valid) {
      expect(verified.reason.toLowerCase()).toContain("secret");
    }
  });

  it("rejects QR_SIGNING_SECRET shorter than 32 characters", () => {
    const signed = signQrToken({ sessionId: "sess-1" });
    process.env.QR_SIGNING_SECRET = "too-short-secret-31-chars-12345";

    expect(() => signQrToken({ sessionId: "sess-1" })).toThrow(/32 characters/);

    const verified = verifyQrToken(signed.token);
    expect(verified.valid).toBe(false);
    if (!verified.valid) {
      expect(verified.reason.toLowerCase()).toContain("secret");
    }

    process.env.QR_SIGNING_SECRET = "   short-padded   ";
    expect(() => signQrToken({ sessionId: "sess-1" })).toThrow(/32 characters/);
    expect(verifyQrToken(signed.token).valid).toBe(false);
  });

  it("rejects malformed tokens", () => {
    const malformedInputs = [
      "",
      "   ",
      "not-a-token",
      "part1.part2.part3",
      ".signature",
      "payload.",
      "bad+chars.sig",
      `${Buffer.from("not-json").toString("base64url")}.sig`,
    ];

    for (const input of malformedInputs) {
      const res = verifyQrToken(input);
      expect(res.valid).toBe(false);
    }
  });

  it("rejects tampered payload, tampered signature, or token signed with wrong secret", () => {
    const { token } = signQrToken({ sessionId: "sess-1" });
    const [payloadB64, sigB64] = token.split(".");

    const tamperedPayload = Buffer.from(
      JSON.stringify({
        sessionId: "sess-other",
        iat: 1700000000,
        exp: 9999999999,
        nonce: "x",
      })
    ).toString("base64url");

    expect(verifyQrToken(`${tamperedPayload}.${sigB64}`)).toEqual({
      valid: false,
      reason: expect.stringMatching(/signature/i),
    });

    const flippedChar = sigB64[0] === "a" ? "b" : "a";
    const tamperedSig = `${flippedChar}${sigB64.slice(1)}`;
    expect(verifyQrToken(`${payloadB64}.${tamperedSig}`)).toEqual({
      valid: false,
      reason: expect.stringMatching(/signature/i),
    });

    process.env.QR_SIGNING_SECRET = "another-test-qr-signing-secret-at-least-32-bytes";
    expect(verifyQrToken(token)).toEqual({
      valid: false,
      reason: expect.stringMatching(/signature/i),
    });
  });

  it("rejects expired tokens after ttlSec elapses", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-15T10:00:00.000Z"));

    const { token } = signQrToken({ sessionId: "sess-1", ttlSec: 15 });

    vi.advanceTimersByTime(14_000);
    expect(verifyQrToken(token).valid).toBe(true);

    vi.advanceTimersByTime(1_000);
    const expired = verifyQrToken(token);
    expect(expired.valid).toBe(false);
    if (!expired.valid) {
      expect(expired.reason.toLowerCase()).toContain("expired");
    }
  });
});

describe("geo", () => {
  it("computes 0 distance for identical coordinates", () => {
    expect(haversineDistanceMeters(12.9716, 77.5946, 12.9716, 77.5946)).toBe(0);
  });

  it("matches known spherical earth distances and handles antimeridian wraparound", () => {
    // 1 degree of latitude on a 6,371,000 m sphere = 111,194.93 m
    const oneDegLat = haversineDistanceMeters(0, 0, 1, 0);
    expect(oneDegLat).toBeCloseTo(111194.93, 1);

    // Crossing the antimeridian at the equator: 0.002 deg ~= 222.39 m
    const antimeridian = haversineDistanceMeters(0, 179.999, 0, -179.999);
    expect(antimeridian).toBeCloseTo(222.39, 1);
  });

  it("allows coordinates within geofence radius and rejects outside", () => {
    const inside = isWithinGeofence(12.9716, 77.5946, 100, 12.9721, 77.5946);
    expect(inside.allowed).toBe(true);
    expect(inside.distanceM).toBeGreaterThan(50);
    expect(inside.distanceM).toBeLessThan(60);

    const outside = isWithinGeofence(12.9716, 77.5946, 100, 12.9736, 77.5946);
    expect(outside.allowed).toBe(false);
    expect(outside.distanceM).toBeGreaterThan(200);

    const exactCenter = isWithinGeofence(12.9716, 77.5946, 0, 12.9716, 77.5946);
    expect(exactCenter).toEqual({ allowed: true, distanceM: 0 });
  });

  it("rejects out-of-range coordinates or negative geofence radius", () => {
    expect(() => haversineDistanceMeters(91, 0, 0, 0)).toThrow(RangeError);
    expect(() => haversineDistanceMeters(0, 181, 0, 0)).toThrow(RangeError);
    expect(() => haversineDistanceMeters(Number.NaN, 0, 0, 0)).toThrow(RangeError);
    expect(() => isWithinGeofence(12.9716, 77.5946, -10, 12.9716, 77.5946)).toThrow(RangeError);
  });
});

describe("device", () => {
  const originalSecret = process.env.QR_SIGNING_SECRET;

  beforeEach(() => {
    process.env.QR_SIGNING_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.QR_SIGNING_SECRET;
    } else {
      process.env.QR_SIGNING_SECRET = originalSecret;
    }
  });

  it("exports expected DEVICE_COOKIE_NAME", () => {
    expect(DEVICE_COOKIE_NAME).toBe("att_device_id");
  });

  it("hashes device IDs deterministically with HMAC-SHA256", () => {
    const id = generateDeviceId();
    expect(id).toMatch(/^[0-9a-f-]{36}$/i);

    const hash1 = hashDeviceId(id);
    const hash2 = hashDeviceId(id);
    const otherHash = hashDeviceId("device-other-id");

    expect(hash1).toMatch(/^[0-9a-f]{64}$/);
    expect(hash1).toBe(hash2);
    expect(hash1).not.toBe(otherHash);
    expect(hash1).not.toBe(id);

    process.env.QR_SIGNING_SECRET = "rotated-test-qr-signing-secret-at-least-32-bytes";
    expect(hashDeviceId(id)).not.toBe(hash1);
  });

  it("throws when QR_SIGNING_SECRET or rawId is missing or secret is shorter than 32 characters", () => {
    expect(() => hashDeviceId("")).toThrow();
    expect(() => hashDeviceId("   ")).toThrow();

    delete process.env.QR_SIGNING_SECRET;
    expect(() => hashDeviceId("device-1")).toThrow(/QR_SIGNING_SECRET/);

    process.env.QR_SIGNING_SECRET = "short-secret";
    expect(() => hashDeviceId("device-1")).toThrow(/32 characters/);

    process.env.QR_SIGNING_SECRET = "   padded-short   ";
    expect(() => hashDeviceId("device-1")).toThrow(/32 characters/);
  });
});

describe("validation/session", () => {
  const validUuid = "550e8400-e29b-41d4-a716-446655440000";

  describe("createSessionSchema", () => {
    it("accepts valid session input with explicit coordinates and defaults", () => {
      const res = createSessionSchema.safeParse({
        course_id: validUuid,
        lat: 12.9716,
        lng: 77.5946,
        radius_m: 150,
      });
      expect(res.success).toBe(true);
      if (res.success) {
        expect(res.data.qr_interval_sec).toBe(120);
        expect(res.data.radius_m).toBe(150);
      }
    });

    it("accepts course-only session creation (relying on course defaults)", () => {
      const res = createSessionSchema.safeParse({ course_id: validUuid });
      expect(res.success).toBe(true);
      if (res.success) {
        expect(res.data.qr_interval_sec).toBe(120);
        expect(res.data.lat).toBeUndefined();
        expect(res.data.lng).toBeUndefined();
      }
    });

    it("rejects partial coordinates, blank coercion, invalid UUID, and out-of-range bounds", () => {
      expect(createSessionSchema.safeParse({ course_id: "not-a-uuid" }).success).toBe(false);
      expect(createSessionSchema.safeParse({ course_id: validUuid, lat: 12.97 }).success).toBe(false);
      expect(createSessionSchema.safeParse({ course_id: validUuid, lat: "", lng: "" }).success).toBe(false);
      expect(createSessionSchema.safeParse({ course_id: validUuid, lat: 95, lng: 77 }).success).toBe(false);
      expect(createSessionSchema.safeParse({ course_id: validUuid, radius_m: 5 }).success).toBe(false);
      expect(createSessionSchema.safeParse({ course_id: validUuid, radius_m: 6000 }).success).toBe(false);
      expect(createSessionSchema.safeParse({ course_id: validUuid, qr_interval_sec: 2 }).success).toBe(false);
      expect(createSessionSchema.safeParse({ course_id: validUuid, qr_interval_sec: 601 }).success).toBe(false);
    });
  });

  describe("checkinPayloadSchema", () => {
    it("validates and normalizes a valid student check-in payload", () => {
      const res = checkinPayloadSchema.safeParse({
        token: "abc.def",
        roll_no: "  CS2401 ",
        college_email: " Student@VelTech.EDU.IN ",
        phone: "+91 98765 43210",
        lat: "12.9716",
        lng: "77.5946",
        selfie_data_url: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
      });
      expect(res.success).toBe(true);
      if (res.success) {
        expect(res.data.roll_no).toBe("CS2401");
        expect(res.data.college_email).toBe("student@veltech.edu.in");
        expect(res.data.lat).toBe(12.9716);
        expect(res.data.lng).toBe(77.5946);
      }
    });

    it("rejects invalid email, non-veltech email, phone, coordinates, empty strings, or bad selfie data URL", () => {
      const base = {
        token: "abc.def",
        roll_no: "CS2401",
        college_email: "student@veltech.edu.in",
        phone: "9876543210",
        lat: 12.9716,
        lng: 77.5946,
      };

      expect(checkinPayloadSchema.safeParse({ ...base, token: "  " }).success).toBe(false);
      expect(checkinPayloadSchema.safeParse({ ...base, college_email: "not-an-email" }).success).toBe(false);
      expect(checkinPayloadSchema.safeParse({ ...base, college_email: "student@gmail.com" }).success).toBe(false);
      expect(checkinPayloadSchema.safeParse({ ...base, phone: "123" }).success).toBe(false);
      expect(checkinPayloadSchema.safeParse({ ...base, phone: "-------" }).success).toBe(false);
      expect(checkinPayloadSchema.safeParse({ ...base, lat: "" }).success).toBe(false);
      expect(checkinPayloadSchema.safeParse({ ...base, lng: 185 }).success).toBe(false);
      expect(
        checkinPayloadSchema.safeParse({ ...base, selfie_data_url: "data:text/html;base64,PHNjcmlwdD4=" }).success
      ).toBe(false);
    });
  });

  describe("overrideAttendanceSchema", () => {
    it("accepts override by record_id or roll_no with valid status", () => {
      expect(
        overrideAttendanceSchema.safeParse({
          record_id: validUuid,
          status: "rejected",
        }).success
      ).toBe(true);

      expect(
        overrideAttendanceSchema.safeParse({
          roll_no: "CS2401",
          college_email: "Student@VelTech.edu.in",
          phone: "9876543210",
          status: "excused",
        }).success
      ).toBe(true);
    });

    it("rejects missing identifier, invalid status, or malformed UUID", () => {
      expect(overrideAttendanceSchema.safeParse({ status: "present" }).success).toBe(false);
      expect(
        overrideAttendanceSchema.safeParse({ record_id: validUuid, status: "absent" }).success
      ).toBe(false);
      expect(
        overrideAttendanceSchema.safeParse({ record_id: "bad-id", status: "present" }).success
      ).toBe(false);
    });
  });
});