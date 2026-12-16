import crypto from "node:crypto";

const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;

export interface SignQrTokenInput {
  sessionId: string;
  ttlSec?: number;
}

export interface SignedQrToken {
  token: string;
  expiresAt: string;
}

export type VerifyQrTokenResult =
  | {
      valid: true;
      sessionId: string;
      iat: number;
      exp: number;
    }
  | {
      valid: false;
      reason: string;
    };

interface QrTokenPayload {
  sessionId: string;
  iat: number;
  exp: number;
  nonce: string;
}

function readSigningSecret(): string | null {
  const secret = process.env.QR_SIGNING_SECRET;
  if (!secret || secret.trim().length < 32) {
    return null;
  }
  return secret;
}

/**
 * Signs a short-lived rotating QR check-in token using HMAC-SHA256.
 */
export function signQrToken({ sessionId, ttlSec = 15 }: SignQrTokenInput): SignedQrToken {
  const secret = readSigningSecret();
  if (!secret) {
    throw new Error(
      "QR_SIGNING_SECRET environment variable must be set and at least 32 characters"
    );
  }

  if (typeof sessionId !== "string" || sessionId.trim().length === 0) {
    throw new Error("sessionId is required");
  }

  if (typeof ttlSec !== "number" || !Number.isFinite(ttlSec)) {
    throw new Error("ttlSec must be a finite number");
  }

  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + ttlSec;

  const payload: QrTokenPayload = {
    sessionId: sessionId.trim(),
    iat,
    exp,
    nonce: crypto.randomBytes(8).toString("base64url"),
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sigB64 = crypto
    .createHmac("sha256", secret)
    .update(payloadB64)
    .digest("base64url");

  return {
    token: `${payloadB64}.${sigB64}`,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

/**
 * Verifies an HMAC-SHA256 signed QR check-in token and enforces expiration.
 */
export function verifyQrToken(token: string): VerifyQrTokenResult {
  const secret = readSigningSecret();
  if (!secret) {
    return {
      valid: false,
      reason: "Missing or invalid QR signing secret (minimum 32 characters)",
    };
  }

  if (typeof token !== "string") {
    return { valid: false, reason: "Malformed token" };
  }

  const parts = token.split(".");
  if (parts.length !== 2) {
    return { valid: false, reason: "Malformed token" };
  }

  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64 || !BASE64URL_RE.test(payloadB64) || !BASE64URL_RE.test(sigB64)) {
    return { valid: false, reason: "Malformed token" };
  }

  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(payloadB64)
    .digest();
  const providedSig = Buffer.from(sigB64, "base64url");

  if (
    providedSig.length !== expectedSig.length ||
    providedSig.toString("base64url") !== sigB64 ||
    !crypto.timingSafeEqual(providedSig, expectedSig)
  ) {
    return { valid: false, reason: "Invalid signature" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  } catch {
    return { valid: false, reason: "Malformed token payload" };
  }

  if (!parsed || typeof parsed !== "object") {
    return { valid: false, reason: "Malformed token payload" };
  }

  const record = parsed as Record<string, unknown>;
  if (
    typeof record.sessionId !== "string" ||
    record.sessionId.trim().length === 0 ||
    typeof record.iat !== "number" ||
    !Number.isFinite(record.iat) ||
    typeof record.exp !== "number" ||
    !Number.isFinite(record.exp)
  ) {
    return { valid: false, reason: "Malformed token payload" };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (nowSec >= record.exp) {
    return { valid: false, reason: "Token expired" };
  }

  return {
    valid: true,
    sessionId: record.sessionId,
    iat: record.iat,
    exp: record.exp,
  };
}
