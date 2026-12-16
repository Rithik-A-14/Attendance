import crypto from "node:crypto";

export const DEVICE_COOKIE_NAME = "att_device_id";

/**
 * Generates an opaque random device identifier for the HTTP-only device lock cookie.
 */
export function generateDeviceId(): string {
  return crypto.randomUUID();
}

/**
 * Computes a deterministic HMAC-SHA256 hex digest of a raw device ID using QR_SIGNING_SECRET.
 */
export function hashDeviceId(rawId: string): string {
  const secret = process.env.QR_SIGNING_SECRET;
  if (!secret || secret.trim().length < 32) {
    throw new Error(
      "QR_SIGNING_SECRET environment variable must be set and at least 32 characters"
    );
  }

  if (typeof rawId !== "string" || rawId.trim().length === 0) {
    throw new Error("Device ID is required");
  }

  return crypto.createHmac("sha256", secret).update(rawId).digest("hex");
}
